import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import worker from '../src/index';
import { describe, it, expect, beforeEach } from 'vitest';
import settingService from '../src/service/setting-service';
import userService from '../src/service/user-service';
import loginService from '../src/service/login-service';
import KvConst from '../src/const/kv-const';

const admin = 'owner@example.com';
const password = 'sample-test-password';
function context(extra = {}) {
	return { env: { db: env.db, kv: env.kv, domain: ['example.com'], admin, ...extra } };
}
const rows = table => env.db.prepare('SELECT * FROM ' + table).all().then(result => result.results);

beforeEach(() => reset());

describe('Personal mailbox initialization', () => {
	it('creates tables and one admin on first access and keeps existing data on reinitialization', async () => {
		const [first, other] = await Promise.all([settingService.query(context({ password })), settingService.query(context({ password }))]);
		expect(first.domainList).toEqual(['@example.com']);
		expect(other).not.toBe(first);
		expect(await rows('user')).toHaveLength(1);
		expect(await rows('account')).toMatchObject([{ email: admin, user_id: 1 }]);
		const [original] = await rows('user');
		await env.db.prepare("UPDATE setting SET title = 'My inbox', auto_refresh = 1").run();
		await env.kv.put(KvConst.SETTING, '{}');
		const migrated = await settingService.query(context({ password: 'other-password' }));
		expect(migrated.title).toBe('My inbox');
		expect(migrated.autoRefresh).toBe(1);
		expect(await rows('user')).toEqual([original]);
		expect(await rows('account')).toHaveLength(1);
	});

	it('allows the configured admin to register only once if no password is configured', async () => {
		const c = context();
		expect((await settingService.websiteConfig(c)).allowAdminRegister).toBe(true);
		await expect(loginService.register(c, { email: 'another@example.com', password })).rejects.toThrow();
		await loginService.register(c, { email: admin, password });
		expect((await settingService.websiteConfig(context())).allowAdminRegister).toBe(false);
		await expect(loginService.register(context(), { email: admin, password })).rejects.toThrow();
		expect(await rows('account')).toMatchObject([{ email: admin }]);
	});

	it('links only the winning mailbox when two first writes race', async () => {
		await settingService.query(context());
		const created = await Promise.all([admin, 'other@example.com'].map(email =>
			userService.createFirstAdmin(context(), email, password, 1)
		));
		expect(created.filter(Boolean)).toHaveLength(1);
		const users = await rows('user');
		expect(users).toHaveLength(1);
		expect(await rows('account')).toMatchObject([{ user_id: users[0].user_id, email: users[0].email }]);
	});

	it('rolls back the user if the mailbox insert fails', async () => {
		await settingService.query(context());
		await env.db.prepare('INSERT INTO account (user_id, email) VALUES (99, ?)').bind(admin).run();
		await expect(userService.createFirstAdmin(context(), admin, password, 1)).rejects.toThrow(/UNIQUE/);
		expect(await rows('user')).toHaveLength(0);
	});

	it('migrates older settings and preserves existing messages', async () => {
		await env.db.batch([
			env.db.prepare('CREATE TABLE setting (title TEXT, auto_refresh_time INTEGER)'),
			env.db.prepare("INSERT INTO setting VALUES ('Legacy', 0)")
		]);
		const c = context();
		const settings = await settingService.query(c);
		expect(settings.title).toBe('Legacy');
		expect(settings.autoRefresh).toBe(1);
		await env.db.prepare("INSERT INTO email (account_id, user_id, subject, unread) VALUES (1, 1, 'Saved', 0)").run();
		await settingService.initialize(context());
		expect(await rows('email')).toMatchObject([{ subject: 'Saved', unread: 0 }]);
	});

	it('retries on the next request if initialization fails before caching', async () => {
		await env.db.prepare('CREATE TABLE user (invalid TEXT)').run();
		await expect(settingService.query(context())).rejects.toThrow();
		expect(await env.kv.get(KvConst.SETTING)).toBeNull();
		await env.db.prepare('DROP TABLE user').run();
		expect((await settingService.query(context())).title).toBe('Cloud Mail');
	});

	it('serves the first public request without a setup URL and protects the legacy route', async () => {
		const bindings = context({ jwt_secret: 'test-only' }).env;
		const request = path => worker.fetch(new Request('https://mail.example.com/api/' + path), bindings, {});
		expect((await request('init/incorrect')).status).toBe(403);
		expect(await env.kv.get(KvConst.SETTING)).toBeNull();
		const response = await request('setting/websiteConfig');
		expect(await response.json()).toMatchObject({ code: 200, data: { allowAdminRegister: true } });
		expect(await (await request('init/test-only')).text()).toBe('success');
		expect(await rows('setting')).toHaveLength(1);
	});

	it('accepts a multipart email as the first event and saves its attachment', async () => {
		const raw = [
			'From: Example <news@example.org>', 'To: ' + admin, 'Subject: First message',
			'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="mail-test"', '',
			'--mail-test', 'Content-Type: text/plain; charset=UTF-8', '', 'Hello from a local test',
			'--mail-test', 'Content-Type: application/octet-stream; name="sample.bin"',
			'Content-Disposition: attachment; filename="sample.bin"', 'Content-Transfer-Encoding: base64',
			'', 'AQID', '--mail-test--', ''
		].join('\r\n');
		const bytes = new TextEncoder().encode(raw);
		let rejection;
		await worker.email({
			from: 'news@example.org', to: admin, raw: new Response(bytes).body, rawSize: bytes.length,
			setReject(reason) { rejection = reason; }
		}, context({ password, jwt_secret: 'test-only' }).env, {});
		expect(rejection).toBeUndefined();
		expect(await rows('email')).toMatchObject([{ subject: 'First message', user_id: 1, is_del: 0 }]);
		const [attachment] = await rows('attachments');
		expect(attachment).toMatchObject({ filename: 'sample.bin', size: 3 });
		expect(new Uint8Array(await env.kv.get(attachment.key, 'arrayBuffer'))).toEqual(new Uint8Array([1, 2, 3]));
	});
});
