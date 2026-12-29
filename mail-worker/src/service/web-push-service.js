import { and, eq } from 'drizzle-orm';
import orm from '../entity/orm';
import setting from '../entity/setting';
import pushSubscription from '../entity/push-subscription';
import settingService from './setting-service';
import { settingConst } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import {
	buildWebPushRequest,
	generateVapidKeys,
	normalizePushOrigin,
	validatePushSubscription
} from '../utils/web-push-crypto';

const WEB_PUSH_TIMEOUT_MS = 10_000;

function errorMessage(error) {
	return error?.message || 'unknown error';
}

function truncateText(value, maxLength) {
	return Array.from(String(value ?? '').replace(/\s+/g, ' ').trim()).slice(0, maxLength).join('');
}

function buildEmailPushPayload(subscription, emailRow) {
	const subject = truncateText(emailRow.subject, 140) || 'New mail';
	const toEmail = truncateText(emailRow.toEmail, 160) || '-';
	const fromAddress = truncateText(emailRow.sendEmail || emailRow.senderEmail, 160) || '-';
	const fromName = truncateText(emailRow.name, 80);
	const from = fromName && fromName.toLowerCase() !== fromAddress.toLowerCase()
		? `${fromName} <${fromAddress}>`
		: fromAddress;

	return {
		type: 'new_mail',
		title: subject,
		body: `From: ${from}\nTo: ${toEmail}`,
		emailId: emailRow.emailId,
		accountId: emailRow.accountId,
		url: `${subscription.origin}/inbox/messages?emailId=${encodeURIComponent(emailRow.emailId)}`,
		tag: `mail-${emailRow.emailId}`
	};
}

async function sendToSubscriptions(c, subscriptions, payloadFactory) {
	if (!subscriptions.length) {
		return { success: 0, failure: 0, removed: 0 };
	}

	const settings = await settingService.query(c);
	const vapid = {
		publicKey: settings.vapidPublicKey,
		privateKey: settings.vapidPrivateKey,
		subject: settings.vapidSubject || `mailto:${c.env?.admin || 'admin@localhost'}`
	};
	if (!vapid.publicKey || !vapid.privateKey) {
		throw new Error('webPushVapidMissing');
	}

	const db = orm(c);
	const results = await Promise.allSettled(subscriptions.map(async subscription => {
		const payload = typeof payloadFactory === 'function'
			? payloadFactory(subscription)
			: payloadFactory;
		const request = await buildWebPushRequest({ subscription, payload, vapid });
		const response = await fetch(request.url, {
			...request.init,
			signal: AbortSignal.timeout(WEB_PUSH_TIMEOUT_MS)
		});

		if (response.status === 404 || response.status === 410) {
			await db.delete(pushSubscription)
				.where(eq(pushSubscription.pushId, subscription.pushId))
				.run();
			return 'removed';
		}
		if (!response.ok) {
			throw new Error(`HTTP ${response.status}`);
		}

		await db.update(pushSubscription)
			.set({ lastSuccessAt: new Date().toISOString() })
			.where(eq(pushSubscription.pushId, subscription.pushId))
			.run();
		return 'success';
	}));

	let success = 0;
	let failure = 0;
	let removed = 0;
	for (const item of results) {
		if (item.status === 'fulfilled') {
			if (item.value === 'success') success += 1;
			else removed += 1;
		} else {
			failure += 1;
			console.error(`Web Push 投递失败: ${errorMessage(item.reason)}`);
		}
	}

	return { success, failure, removed };
}

const webPushService = {
	async getConfig(c) {
		const settings = await settingService.query(c);
		const configured = !!(settings.vapidPublicKey && settings.vapidPrivateKey);
		const enabled = settings.webPushStatus === settingConst.webPushStatus.OPEN && configured;
		return {
			enabled,
			configured,
			publicKey: enabled ? settings.vapidPublicKey : ''
		};
	},

	async resetVapidKeys(c) {
		const settings = await settingService.query(c);
		const keys = await generateVapidKeys();
		const adminEmail = c.get?.('user')?.email || c.env?.admin || 'admin@localhost';
		const subject = settings.vapidSubject || `mailto:${adminEmail}`;

		await orm(c).update(setting).set({
			vapidPublicKey: keys.publicKey,
			vapidPrivateKey: keys.privateKey,
			vapidSubject: subject
		}).run();
		await orm(c).delete(pushSubscription).run();
		await settingService.refresh(c);
		return { publicKey: keys.publicKey, subject };
	},

	async subscribe(c, userId, body) {
		const config = await this.getConfig(c);
		if (!config.enabled) {
			throw new BizError(t('webPushDisabled'));
		}

		let subscription;
		let origin;
		try {
			subscription = await validatePushSubscription(body?.subscription);
			origin = normalizePushOrigin(body?.origin || c.req.header('Origin'));
		} catch (error) {
			const key = ['webPushInvalidEndpoint', 'webPushInvalidOrigin', 'webPushInvalidSubscription'].includes(error.message)
				? error.message
				: 'webPushInvalidSubscription';
			throw new BizError(t(key));
		}

		const userAgent = String(c.req.header('User-Agent') || '').slice(0, 255);
		const now = new Date().toISOString();
		await orm(c).insert(pushSubscription).values({
			userId,
			endpoint: subscription.endpoint,
			p256dh: subscription.p256dh,
			auth: subscription.auth,
			expirationTime: subscription.expirationTime,
			origin,
			userAgent,
			createdAt: now,
			updatedAt: now,
			lastSuccessAt: null
		}).onConflictDoUpdate({
			target: pushSubscription.endpoint,
			set: {
				userId,
				p256dh: subscription.p256dh,
				auth: subscription.auth,
				expirationTime: subscription.expirationTime,
				origin,
				userAgent,
				updatedAt: now,
				lastSuccessAt: null
			}
		}).run();

		return { subscribed: true };
	},

	async unsubscribe(c, userId, endpoint) {
		if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048) {
			return { subscribed: false };
		}
		await orm(c).delete(pushSubscription).where(and(
			eq(pushSubscription.endpoint, endpoint),
			eq(pushSubscription.userId, userId)
		)).run();
		return { subscribed: false };
	},

	async getStatus(c, userId, endpoint) {
		const config = await this.getConfig(c);
		if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048) {
			return { subscribed: false, enabled: config.enabled };
		}
		const row = await orm(c).select({ pushId: pushSubscription.pushId })
			.from(pushSubscription)
			.where(and(
				eq(pushSubscription.endpoint, endpoint),
				eq(pushSubscription.userId, userId)
			))
			.get();
		return { subscribed: !!row, enabled: config.enabled };
	},

	async sendTest(c, userId, endpoint) {
		const settings = await settingService.query(c);
		if (settings.webPushStatus !== settingConst.webPushStatus.OPEN
			|| !settings.vapidPublicKey || !settings.vapidPrivateKey) {
			throw new BizError(t('webPushDisabled'));
		}

		const conditions = [eq(pushSubscription.userId, userId)];
		if (endpoint) {
			conditions.push(eq(pushSubscription.endpoint, endpoint));
		}
		const subscriptions = await orm(c).select().from(pushSubscription)
			.where(and(...conditions))
			.all();
		if (!subscriptions.length) {
			throw new BizError(t('webPushNoSubscription'));
		}

		const result = await sendToSubscriptions(c, subscriptions, subscription => ({
			type: 'test',
			title: 'Cloud Mail',
			body: 'Web Push 测试通知 / Test notification',
			url: `${subscription.origin}/settings`,
			tag: 'web-push-test'
		}));
		if (result.success === 0) {
			throw new BizError(t('webPushTestFailed'));
		}
		return { sent: result.success, removed: result.removed };
	},

	async notifyNewEmail(c, emailRow) {
		if (!emailRow?.userId || !emailRow?.emailId) {
			return { success: 0, failure: 0, removed: 0 };
		}
		const settings = await settingService.query(c);
		if (settings.webPushStatus !== settingConst.webPushStatus.OPEN
			|| !settings.vapidPublicKey || !settings.vapidPrivateKey) {
			return { success: 0, failure: 0, removed: 0 };
		}

		const subscriptions = await orm(c).select().from(pushSubscription)
			.where(eq(pushSubscription.userId, emailRow.userId))
			.all();
		return sendToSubscriptions(c, subscriptions, subscription =>
			buildEmailPushPayload(subscription, emailRow));
	}
};

export function notifyNewMailWebPush(env, ctx, emailRow) {
	if (!emailRow?.userId || !emailRow?.emailId || !env?.db) {
		return;
	}
	const task = webPushService.notifyNewEmail({ env }, emailRow).catch(error => {
		console.error(`Web Push 推送失败: ${errorMessage(error)}`);
	});
	if (ctx && typeof ctx.waitUntil === 'function') {
		ctx.waitUntil(task);
	} else {
		void task;
	}
}

export function notifyNewMailWebPushFromContext(c, emailRow) {
	let ctx;
	try {
		ctx = c.executionCtx;
	} catch {
		ctx = undefined;
	}
	notifyNewMailWebPush(c.env, ctx, emailRow);
}

export default webPushService;
