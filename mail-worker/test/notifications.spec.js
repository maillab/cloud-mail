import { env, SELF } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dbInit } from '../src/init/init';
import settingService from '../src/service/setting-service';
import barkService, { sendBarkNotifications } from '../src/service/bark-service';
import webPushService from '../src/service/web-push-service';
import userService from '../src/service/user-service';

const SUBSCRIPTION_KEYS = {
	p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
	auth: 'BTBZMqHH6r4Tts7J_aSIgg'
};

function makeContext() {
	const store = new Map();
	return {
		env,
		req: {
			header(name) {
				return name.toLowerCase() === 'user-agent' ? 'vitest-worker' : undefined;
			}
		},
		get(key) {
			if (key === 'user') return { userId: 1, email: 'admin@example.com' };
			return store.get(key);
		},
		set(key, value) {
			store.set(key, value);
		}
	};
}

function subscription(endpoint) {
	return { endpoint, expirationTime: null, keys: SUBSCRIPTION_KEYS };
}

beforeEach(async () => {
	await dbInit.init({ env });
	await env.kv.delete('setting:');
	await env.db.prepare(`UPDATE setting SET
		web_push_status = 1,
		vapid_subject = '',
		vapid_public_key = '',
		vapid_private_key = '',
		custom_domain = ''`).run();
	await env.db.prepare('DELETE FROM bark_config').run();
	await env.db.prepare('DELETE FROM push_subscription').run();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('notification settings migration', () => {
	it('creates per-user Bark config, Web Push settings, and the push subscription table', async () => {
		const columns = (await env.db.prepare('PRAGMA table_info(setting)').all()).results.map(row => row.name);
		expect(columns).toEqual(expect.arrayContaining([
			'web_push_status',
			'vapid_subject',
			'vapid_public_key',
			'vapid_private_key'
		]));
		expect(columns).not.toEqual(expect.arrayContaining([
			'bark_server_url',
			'bark_device_keys',
			'bark_push_urls',
			'bark_status'
		]));
		const barkColumns = (await env.db.prepare('PRAGMA table_info(bark_config)').all()).results.map(row => row.name);
		expect(barkColumns).toEqual(expect.arrayContaining(['user_id', 'push_urls', 'enabled']));
		const table = await env.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'push_subscription'").first();
		expect(table?.name).toBe('push_subscription');
	});

	it('auto-generates stable VAPID keys and never returns the private key', async () => {
		const c = makeContext();
		await settingService.query(c);
		await settingService.set(c, { webPushStatus: 0, vapidSubject: '' });

		const raw = await env.db.prepare('SELECT vapid_public_key, vapid_private_key, vapid_subject, web_push_status FROM setting').first();
		expect(raw.web_push_status).toBe(0);
		expect(raw.vapid_subject).toBe('mailto:admin@example.com');
		expect(raw.vapid_public_key).toMatch(/^[A-Za-z0-9_-]{80,100}$/);
		expect(JSON.parse(raw.vapid_private_key).d).toBeTruthy();

		const firstPublicKey = raw.vapid_public_key;
		const firstPrivateKey = raw.vapid_private_key;
		const setting = await settingService.get(c);
		expect(setting.webPushConfigured).toBe(true);
		expect(setting.vapidPrivateKey).toBeUndefined();
		expect(setting.vapidPublicKey).toBeUndefined();

		// Generic settings writes cannot overwrite VAPID material.
		await settingService.set(c, { vapidPrivateKey: 'attacker', vapidPublicKey: 'attacker', title: 'Cloud Mail' });
		const unchanged = await env.db.prepare('SELECT vapid_public_key, vapid_private_key FROM setting').first();
		expect(unchanged.vapid_public_key).toBe(firstPublicKey);
		expect(unchanged.vapid_private_key).toBe(firstPrivateKey);
	});

	it('protects the new notification endpoints behind authentication', async () => {
		for (const [method, path] of [
			['GET', '/api/push/config'],
			['POST', '/api/push/subscribe'],
			['POST', '/api/push/unsubscribe'],
			['POST', '/api/push/status'],
			['POST', '/api/push/test'],
			['POST', '/api/push/vapid/reset'],
			['GET', '/api/my/bark'],
			['PUT', '/api/my/bark'],
			['POST', '/api/my/bark/test']
		]) {
			const response = await SELF.fetch(`https://example.com${path}`, { method });
			expect(response.status).toBe(200);
			expect((await response.json()).code).toBe(401);
		}
	});
});

describe('Bark notifications', () => {
	it('stores full push URLs per user and sends only to that user’s URLs', async () => {
		const c = makeContext();
		await settingService.query(c);
		await settingService.set(c, { customDomain: 'mail.example.com' });
		await barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: [
				'https://bark.example.com/key-one/',
				'https://bark.example.com:18001/base/key-two',
				'https://bark.example.com/key-one'
			]
		});
		await barkService.setSettings(c, 102, {
			enabled: true,
			pushUrls: ['https://bark.example.com/other-key']
		});

		const visible = await barkService.getSettings(c, 101);
		expect(visible).toEqual({
			enabled: true,
			pushUrls: [
				'https://bark.example.com/key-one',
				'https://bark.example.com:18001/base/key-two'
			]
		});
		expect(await barkService.getSettings(c, 103)).toEqual({ enabled: false, pushUrls: [] });
		const raw = await env.db.prepare('SELECT user_id, push_urls, enabled FROM bark_config WHERE user_id = 101').first();
		expect(raw).toMatchObject({
			user_id: 101,
			push_urls: 'https://bark.example.com/key-one\nhttps://bark.example.com:18001/base/key-two',
			enabled: 1
		});

		const calls = [];
		vi.stubGlobal('fetch', async (url, init) => {
			calls.push({ url, init, body: JSON.parse(init.body) });
			return new Response('{"code":200}', { status: 200 });
		});
		await barkService.sendEmailToBark({ env }, {
			userId: 101,
			emailId: 9,
			subject: 'Hello from tests',
			toEmail: 'me@example.com',
			sendEmail: 'sender@example.com',
			name: 'Sender',
			text: 'private body',
			code: '123456'
		});

		expect(calls).toHaveLength(2);
		expect(calls.map(call => call.url)).toEqual([
			'https://bark.example.com/key-one',
			'https://bark.example.com:18001/base/key-two'
		]);
		for (const call of calls) {
			expect(call.init.method).toBe('POST');
			expect(call.body.device_key).toBeUndefined();
			expect(call.body.title).toBe('Hello from tests');
			expect(call.body.body).toContain('me@example.com');
			expect(call.body.group).toBe('Cloud Mail');
			expect(call.body.url).toBe('https://mail.example.com/inbox/messages?emailId=9');
			expect(JSON.stringify(call.body)).not.toMatch(/private body|123456/);
		}

		calls.length = 0;
		await barkService.sendEmailToBark({ env }, {
			userId: 102,
			emailId: 10,
			subject: 'Other user',
			toEmail: 'other@example.com',
			sendEmail: 'sender@example.com'
		});
		expect(calls.map(call => call.url)).toEqual(['https://bark.example.com/other-key']);

		calls.length = 0;
		await barkService.sendEmailToBark({ env }, {
			userId: 103,
			emailId: 11,
			subject: 'Unconfigured user',
			toEmail: 'none@example.com',
			sendEmail: 'sender@example.com'
		});
		expect(calls).toHaveLength(0);
	});

	it('supports enabling, disabling, updating, and clearing URLs per user', async () => {
		const c = makeContext();
		await settingService.query(c);
		expect(await barkService.getSettings(c, 101)).toEqual({ enabled: false, pushUrls: [] });
		expect(await barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: ['https://bark.example.com/key-one/']
		})).toEqual({ enabled: true, pushUrls: ['https://bark.example.com/key-one'] });

		await expect(barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: []
		})).rejects.toThrow();

		const calls = [];
		vi.stubGlobal('fetch', async (url, init) => {
			calls.push({ url, body: JSON.parse(init.body) });
			return new Response('{"code":200}', { status: 200 });
		});
		await barkService.setSettings(c, 101, {
			enabled: false,
			pushUrls: ['https://bark.example.com/key-one/']
		});
		expect(await barkService.getSettings(c, 101)).toEqual({
			enabled: false,
			pushUrls: ['https://bark.example.com/key-one']
		});
		await barkService.sendEmailToBark({ env }, {
			userId: 101,
			emailId: 11,
			subject: 'Disabled user',
			toEmail: 'me@example.com'
		});
		expect(calls).toHaveLength(0);

		await barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: ['https://bark.example.com/new-key/']
		});
		expect(await barkService.getSettings(c, 101)).toEqual({
			enabled: true,
			pushUrls: ['https://bark.example.com/new-key']
		});
		await barkService.setSettings(c, 101, { enabled: false, pushUrls: [] });
		expect(await barkService.getSettings(c, 101)).toEqual({ enabled: false, pushUrls: [] });
		await expect(barkService.sendTest(c, 101)).rejects.toThrow();
	});

	it('rejects unsafe or empty-path URLs, and does not fail mail on delivery errors', async () => {
		const c = makeContext();
		await settingService.query(c);
		await expect(barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: ['http://bark.example.com/key']
		})).rejects.toThrow(/HTTPS/);
		await expect(barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: ['https://bark.example.com/']
		})).rejects.toThrow(/HTTPS/);
		await expect(barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: ['https://bark.example.com/push']
		})).rejects.toThrow(/HTTPS/);

		await barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: ['https://bark.example.com/key-one/']
		});
		vi.stubGlobal('fetch', async () => new Response('failed', { status: 500 }));
		await expect(barkService.sendEmailToBark({ env }, {
			userId: 101,
			emailId: 12,
			subject: 'Still delivered',
			toEmail: 'me@example.com'
		})).resolves.toBeUndefined();
		await expect(barkService.sendTest(c, 101)).rejects.toThrow();
	});

	it('classifies Bark failures without exposing device keys', async () => {
		const deviceKey = 'secret-device-key';
		const appleToken = 'a'.repeat(64);
		const body = JSON.stringify({ code: 400, message: `failed to get [${deviceKey}] device token` });
		const serverErrorBody = JSON.stringify({
			code: 500,
			message: `push failed for https://api.day.app/${deviceKey}: Post "https://api.push.apple.com/3/device/${appleToken}": unexpected EOF`
		});

		const result = await sendBarkNotifications({
			pushUrls: [`https://api.day.app/${deviceKey}`],
			title: 'Test',
			body: 'Test',
			fetchImpl: async () => new Response(body, { status: 400 })
		});
		expect(result).toEqual({ success: 0, failure: 1, failures: [{ type: 'http', status: 400 }] });
		expect(JSON.stringify(result)).not.toContain(deviceKey);

		// Some compatible servers return HTTP 200 with an error code in JSON.
		const codeOnly = await sendBarkNotifications({
			pushUrls: [`https://api.day.app/${deviceKey}`],
			title: 'Test',
			body: 'Test',
			fetchImpl: async () => new Response(body, { status: 200 })
		});
		expect(codeOnly.failures).toEqual([{ type: 'http', status: 400 }]);

		const serverFailure = await sendBarkNotifications({
			pushUrls: [`https://api.day.app/${deviceKey}`],
			title: 'Test',
			body: 'Test',
			fetchImpl: async () => new Response(serverErrorBody, { status: 500 })
		});
		expect(serverFailure.failures).toHaveLength(1);
		expect(serverFailure.failures[0]).toMatchObject({ type: 'http', status: 500 });
		expect(serverFailure.failures[0].detail).toContain('https://api.push.apple.com/3/device/[redacted]');
		expect(JSON.stringify(serverFailure)).not.toContain(deviceKey);
		expect(JSON.stringify(serverFailure)).not.toContain(appleToken);

		const c = makeContext();
		await settingService.query(c);
		await barkService.setSettings(c, 101, {
			enabled: true,
			pushUrls: [`https://api.day.app/${deviceKey}/`]
		});

		const errorFor = async fetchImpl => {
			vi.stubGlobal('fetch', fetchImpl);
			try {
				await barkService.sendTest(c, 101);
				return '';
			} catch (error) {
				return error.message;
			}
		};

		let message = await errorFor(async () => new Response(body, { status: 400 }));
		expect(message).toMatch(/Device Key is invalid or expired/i);
		expect(message).not.toContain(deviceKey);
		message = await errorFor(async () => new Response('', { status: 403 }));
		expect(message).toMatch(/denied access/i);
		message = await errorFor(async () => { throw new DOMException('timed out', 'TimeoutError'); });
		expect(message).toMatch(/timed out/i);
		message = await errorFor(async () => { throw new TypeError('fetch failed'); });
		expect(message).toMatch(/Could not reach/i);
		message = await errorFor(async () => new Response(serverErrorBody, { status: 500 }));
		expect(message).toMatch(/HTTP 500/);
		expect(message).toContain('https://api.push.apple.com/3/device/[redacted]');
		expect(message).not.toContain(deviceKey);
		expect(message).not.toContain(appleToken);
	});
});

describe('Web Push notifications', () => {
	it('binds subscriptions to the current user and only pushes to that user', async () => {
		const c = makeContext();
		await settingService.query(c);
		await settingService.set(c, { webPushStatus: 0 });

		const config = await webPushService.getConfig(c);
		expect(config.enabled).toBe(true);
		expect(config.publicKey).toBeTruthy();

		const userOneSubscription = subscription('https://fcm.googleapis.com/fcm/send/user-one');
		const userTwoSubscription = subscription('https://fcm.googleapis.com/fcm/send/user-two');
		await webPushService.subscribe(c, 101, { subscription: userOneSubscription, origin: 'https://mail.example.com' });
		await webPushService.subscribe(c, 102, { subscription: userTwoSubscription, origin: 'https://mail.example.com' });

		expect(await webPushService.getStatus(c, 101, userOneSubscription.endpoint)).toEqual({ subscribed: true, enabled: true });
		expect(await webPushService.getStatus(c, 102, userOneSubscription.endpoint)).toEqual({ subscribed: false, enabled: true });

		// Another user cannot remove someone else's subscription.
		await webPushService.unsubscribe(c, 102, userOneSubscription.endpoint);
		expect((await webPushService.getStatus(c, 101, userOneSubscription.endpoint)).subscribed).toBe(true);

		const calls = [];
		vi.stubGlobal('fetch', async (url, init) => {
			calls.push({ url, init });
			return new Response(null, { status: 201 });
		});
		const result = await webPushService.notifyNewEmail(c, {
			userId: 101,
			emailId: 42,
			accountId: 7,
			subject: 'A new mail',
			toEmail: 'me@example.com',
			sendEmail: 'sender@example.com',
			name: 'Sender'
		});

		expect(result).toEqual({ success: 1, failure: 0, removed: 0 });
		expect(calls).toHaveLength(1);
		expect(calls[0].url).toBe(userOneSubscription.endpoint);
		expect(calls[0].init.method).toBe('POST');
		expect(calls[0].init.headers['Content-Encoding']).toBe('aes128gcm');
		expect(calls[0].init.headers.Authorization).toMatch(/^vapid t=.+, k=.+$/);
		expect(calls[0].init.body).toBeInstanceOf(Uint8Array);
		expect(calls[0].init.body.byteLength).toBeGreaterThan(120);

		const stored = await env.db.prepare('SELECT user_id, origin, last_success_at FROM push_subscription WHERE endpoint = ?')
			.bind(userOneSubscription.endpoint)
			.first();
		expect(stored.user_id).toBe(101);
		expect(stored.origin).toBe('https://mail.example.com');
		expect(stored.last_success_at).toBeTruthy();
	});

	it('removes expired subscriptions on 410 and isolates other devices', async () => {
		const c = makeContext();
		await settingService.query(c);
		await settingService.set(c, { webPushStatus: 0 });
		const expired = subscription('https://updates.push.services.mozilla.com/wpush/v2/expired');
		const healthy = subscription('https://web.push.apple.com/healthy');
		await webPushService.subscribe(c, 201, { subscription: expired, origin: 'https://mail.example.com' });
		await webPushService.subscribe(c, 201, { subscription: healthy, origin: 'https://mail.example.com' });

		vi.stubGlobal('fetch', async url => new Response(null, { status: url === expired.endpoint ? 410 : 201 }));
		const result = await webPushService.notifyNewEmail(c, {
			userId: 201,
			emailId: 43,
			accountId: 8,
			subject: 'Test expired endpoint',
			toEmail: 'me@example.com',
			sendEmail: 'sender@example.com'
		});
		expect(result).toEqual({ success: 1, failure: 0, removed: 1 });
		const remaining = await env.db.prepare('SELECT endpoint FROM push_subscription WHERE user_id = 201').all();
		expect(remaining.results.map(row => row.endpoint)).toEqual([healthy.endpoint]);

		vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }));
		await expect(webPushService.sendTest(c, 201, healthy.endpoint)).rejects.toThrow();
	});

	it('rotates VAPID keys and invalidates every subscription', async () => {
		const c = makeContext();
		await settingService.query(c);
		await settingService.set(c, { webPushStatus: 0 });
		const oldConfig = await webPushService.getConfig(c);
		await webPushService.subscribe(c, 301, {
			subscription: subscription('https://fcm.googleapis.com/fcm/send/reset'),
			origin: 'https://mail.example.com'
		});

		const rotated = await webPushService.resetVapidKeys(c);
		expect(rotated.publicKey).not.toBe(oldConfig.publicKey);
		const newConfig = await webPushService.getConfig(c);
		expect(newConfig.publicKey).toBe(rotated.publicKey);
		expect(newConfig.enabled).toBe(true);
		const count = await env.db.prepare('SELECT COUNT(*) AS count FROM push_subscription').first();
		expect(count.count).toBe(0);
	});

	it('removes notification subscriptions and Bark config when the user is deleted', async () => {
		const c = makeContext();
		await settingService.query(c);
		await settingService.set(c, { webPushStatus: 0 });
		const inserted = await env.db.prepare(
			"INSERT INTO user (email, password, salt, type) VALUES ('delete-me@example.com', 'hash', 'salt', 1)"
		).run();
		const userId = inserted.meta.last_row_id;
		const endpoint = 'https://fcm.googleapis.com/fcm/send/delete-me';
		await webPushService.subscribe(c, userId, {
			subscription: subscription(endpoint),
			origin: 'https://mail.example.com'
		});
		await barkService.setSettings(c, userId, {
			enabled: true,
			pushUrls: ['https://bark.example.com/delete-me']
		});
		expect((await webPushService.getStatus(c, userId, endpoint)).subscribed).toBe(true);

		await userService.delete(c, userId);
		expect((await webPushService.getStatus(c, userId, endpoint)).subscribed).toBe(false);
		const row = await env.db.prepare('SELECT COUNT(*) AS count FROM push_subscription WHERE user_id = ?').bind(userId).first();
		expect(row.count).toBe(0);
		const barkRow = await env.db.prepare('SELECT COUNT(*) AS count FROM bark_config WHERE user_id = ?').bind(userId).first();
		expect(barkRow.count).toBe(0);
	});
});
