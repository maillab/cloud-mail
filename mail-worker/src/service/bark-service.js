import { eq, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import barkConfig from '../entity/bark-config';
import settingService from './setting-service';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import domainUtils from '../utils/domain-uitls';
import {
	BARK_GROUP,
	buildBarkEmailMessage,
	buildBarkTestMessage,
	parseBarkPushUrls
} from '../utils/bark-utils';

const BARK_TIMEOUT_MS = 8000;

function classifyBarkFailure(error) {
	if (error?.type === 'http' || error?.barkStatus) {
		return {
			type: 'http',
			status: error.status ?? error.barkStatus,
			...(error.barkDetail ? { detail: error.barkDetail } : {})
		};
	}
	if (error?.type === 'timeout' || error?.name === 'TimeoutError' || error?.name === 'AbortError') {
		return { type: 'timeout' };
	}
	return { type: 'network' };
}

function summarizeFailures(failures) {
	return failures.map(item => item.type === 'http' ? `http_${item.status}` : item.type).join(', ');
}

function sanitizeBarkDetail(input, pushUrls) {
	let text = String(input ?? '');
	for (const pushUrl of pushUrls) {
		text = text.split(pushUrl).join('[url]');
		try {
			for (const segment of new URL(pushUrl).pathname.split('/').filter(Boolean)) {
				if (segment.length >= 4) {
					text = text.split(segment).join('[redacted]');
				}
			}
		} catch {
			// Invalid URLs are rejected before any request is sent.
		}
	}
	text = text.replace(/https:\/\/api\.push\.apple\.com\/3\/device\/[0-9a-f]+/gi, 'https://api.push.apple.com/3/device/[redacted]');
	return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function getTestFailureMessage(failures) {
	const first = failures[0] || { type: 'network' };
	if (first.type === 'http') {
		if (first.status === 400 || first.status === 401) return { key: 'barkTestFailedRejected' };
		if (first.status === 403) return { key: 'barkTestFailedForbidden' };
		if (first.status === 404) return { key: 'barkTestFailedNotFound' };
		if (first.status === 429) return { key: 'barkTestFailedRateLimited' };
		if (first.status >= 500) {
			return { key: 'barkTestFailedServer', values: { status: first.status }, detail: first.detail };
		}
		return { key: 'barkTestFailedHttp', values: { status: first.status } };
	}
	if (first.type === 'timeout') return { key: 'barkTestFailedTimeout' };
	return { key: 'barkTestFailedNetwork' };
}

export async function sendBarkNotifications({
	pushUrls,
	title,
	body,
	url,
	fetchImpl = fetch,
	timeoutMs = BARK_TIMEOUT_MS
}) {
	const results = await Promise.allSettled(pushUrls.map(async pushUrl => {
		const payload = {
			title,
			body,
			group: BARK_GROUP
		};
		if (url) {
			payload.url = url;
		}

		let response;
		try {
			response = await fetchImpl(pushUrl, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json; charset=utf-8' },
				body: JSON.stringify(payload),
				signal: AbortSignal.timeout(timeoutMs)
			});
		} catch (error) {
			throw Object.assign(new Error('Bark request failed'), classifyBarkFailure(error));
		}

		let data = null;
		let rawText = '';
		try {
			rawText = await response.text();
			data = rawText ? JSON.parse(rawText) : null;
		} catch {
			data = null;
		}
		const barkCode = typeof data?.code === 'number' ? data.code : null;
		if (!response.ok || (barkCode !== null && barkCode !== 200)) {
			const status = barkCode !== null && barkCode !== 200 ? barkCode : response.status;
			throw Object.assign(new Error('Bark request failed'), {
				type: 'http',
				status,
				...(status >= 500
					? { barkDetail: sanitizeBarkDetail(typeof data?.message === 'string' ? data.message : rawText, [pushUrl]) }
					: {})
			});
		}
	}));

	let success = 0;
	let failure = 0;
	const failures = [];
	for (const result of results) {
		if (result.status === 'fulfilled') {
			success += 1;
		} else {
			failure += 1;
			failures.push(classifyBarkFailure(result.reason));
		}
	}

	return { success, failure, failures };
}

function buildBarkClickUrl(settings, emailId) {
	const baseUrl = domainUtils.toOssDomain(settings.customDomain);
	if (!baseUrl) {
		return '';
	}
	return emailId
		? `${baseUrl}/inbox/messages?emailId=${encodeURIComponent(emailId)}`
		: `${baseUrl}/inbox`;
}

async function loadUserBarkSettings(c, userId) {
	const row = await orm(c)
		.select({ pushUrls: barkConfig.pushUrls, enabled: barkConfig.enabled })
		.from(barkConfig)
		.where(eq(barkConfig.userId, userId))
		.get();
	let pushUrls = [];
	if (row?.pushUrls) {
		try {
			pushUrls = parseBarkPushUrls(row.pushUrls);
		} catch {
			pushUrls = [];
		}
	}
	return {
		enabled: Number(row?.enabled) === 1,
		pushUrls
	};
}

const barkService = {
	async getSettings(c, userId) {
		return loadUserBarkSettings(c, userId);
	},

	async setSettings(c, userId, params = {}) {
		const enabled = params.enabled === true || params.enabled === 1 || params.enabled === '1' || params.enabled === 'true';
		const values = Array.isArray(params.pushUrls)
			? params.pushUrls
			: String(params.pushUrls ?? '').split(/[\n\r,，;；]+/);
		const rawUrls = values.map(value => String(value ?? '').trim()).filter(Boolean);
		let pushUrls;
		try {
			pushUrls = rawUrls.length ? parseBarkPushUrls(rawUrls) : [];
		} catch (error) {
			throw new BizError(t(error.message));
		}
		if (enabled && pushUrls.length === 0) {
			throw new BizError(t('barkPushUrlsRequired'));
		}

		const pushUrlsText = pushUrls.join('\n');
		const enabledValue = enabled ? 1 : 0;
		await orm(c).insert(barkConfig)
			.values({ userId, pushUrls: pushUrlsText, enabled: enabledValue })
			.onConflictDoUpdate({
				target: barkConfig.userId,
				set: {
					pushUrls: pushUrlsText,
					enabled: enabledValue,
					updateTime: sql`CURRENT_TIMESTAMP`
				}
			})
			.run();
		return { enabled, pushUrls };
	},

	async sendEmailToBark(c, emailRow) {
		try {
			const userId = Number(emailRow?.userId);
			if (!Number.isSafeInteger(userId) || userId <= 0) {
				return;
			}
			const userSettings = await loadUserBarkSettings(c, userId);
			if (!userSettings.enabled || userSettings.pushUrls.length === 0) {
				return;
			}
			const settings = await settingService.query(c);
			const pushUrls = userSettings.pushUrls;
			const message = buildBarkEmailMessage(emailRow);
			const result = await sendBarkNotifications({
				pushUrls,
				...message,
				url: buildBarkClickUrl(settings, emailRow.emailId)
			});

			if (result.failure > 0) {
				console.error(`Bark 推送失败: ${result.failure}/${pushUrls.length} (${summarizeFailures(result.failures)})`);
			}
		} catch (error) {
			console.error(`Bark 推送失败: ${error.message || 'unknown error'}`);
		}
	},

	async sendTest(c, userId) {
		const userSettings = await loadUserBarkSettings(c, userId);
		const pushUrls = userSettings.pushUrls;
		if (pushUrls.length === 0) {
			throw new BizError(t('barkNotConfigured'));
		}
		const settings = await settingService.query(c);

		const message = buildBarkTestMessage();
		const result = await sendBarkNotifications({
			pushUrls,
			...message,
			url: buildBarkClickUrl(settings)
		});

		if (result.success === 0) {
			const failure = getTestFailureMessage(result.failures);
			const firstFailure = result.failures[0];
			console.error(`Bark 测试失败: ${summarizeFailures(result.failures)}${firstFailure?.detail ? ` (${firstFailure.detail})` : ''}`);
			let message = t(failure.key, failure.values);
			if (failure.detail) {
				message += `${t('barkTestFailedServerDetailPrefix')}${failure.detail}`;
			}
			throw new BizError(message);
		}
		return result;
	}
};

export default barkService;
