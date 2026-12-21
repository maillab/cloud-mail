import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { beforeEach, expect, it, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import worker from '../src/index';
import loginService from '../src/service/login-service';
import settingService from '../src/service/setting-service';
import emailService from '../src/service/email-service';
import { ensureSchema } from '../src/init/schema-migrations';
import { translateMail } from '../src/service/translation-service';
import { cleanTranslations } from '../src/service/translation-cache';
import { prepareTranslation, translatePrepared, TranslationTimeout } from '../src/service/translation-engine';
import { translationConfig } from '../src/service/translation-config';
import { applyTranslation } from '../../mail-vue/src/utils/mail-translation';

let c, ai, config;
const request = (params = {}, options = {}, scope = 'personal') =>
	translateMail(c, { ...config, ...options }, { emailId: 1, ...params }, scope);

function reply(lines) {
	return { choices: [{ message: { content: JSON.stringify({ source: 'en', lines }) } }] };
}

beforeEach(async () => {
	await reset();
	ai = { run: vi.fn(async (_, input) =>
		reply(JSON.parse(input.messages[1].content).map(line => line.replace('Hello', '你好').replace('Pay', '支付')))) };
	c = {
		env: { db: env.db, kv: env.kv, domain: ['test.org'], admin: 'owner@test.org', ai },
		get: key => key === 'user' ? { userId: 1 } : undefined
	};
	config = (await settingService.query(c)).translation;
	await env.db.prepare("INSERT INTO email(user_id, account_id, subject, text, code) VALUES (1, 1, 'Hello', ?, '836291')")
		.bind('Pay $123.50 to abc@example.org\n\nYour code 836291. Order AB-1234 https://example.org/a?q=3').run();
});

it('migrates an old settings row idempotently and validates persisted configuration', async () => {
	await env.db.prepare('ALTER TABLE setting DROP COLUMN translation').run();
	await ensureSchema(c, { force: true });
	await ensureSchema(c, { force: true });
	expect(await env.db.prepare('SELECT translation FROM setting').first('translation')).toBe('{}');
	expect(config).toMatchObject({ target: 'zh-CN', daily: 100, days: 30, auto: false, maxChars: 30000 });
	await settingService.set(c, { translation: { ...config, target: 'fr', auto: true } });
	expect((await settingService.query(c)).translation).toMatchObject({ target: 'fr', auto: true });
	for (const bad of [{ daily: -5 }, { maxChars: 60001 }, { target: 'constructor' }, { model: 'bad' }, { auto: 1 }]) {
		expect(() => translationConfig(bad)).toThrow();
	}
});

it('masks identifiers and restores them while keeping original records unchanged', async () => {
	const result = await request();
	const prompt = ai.run.mock.calls[0][1].messages[1].content;
	expect(prompt).not.toMatch(/836291|123\.50|example\.org|AB-1234/);
	expect(result.subject).toBe('你好');
	expect(result.lines).toEqual(['支付 $123.50 to abc@example.org', '', result.input.lines[2]]);
	expect(await env.db.prepare('SELECT subject FROM email').first('subject')).toBe('Hello');
});

it('does not read a cached message outside the authorized scope', async () => {
	await request();
	await env.db.prepare('UPDATE email SET user_id = 2').run();
	await expect(request()).rejects.toMatchObject({ code: 404 });
	expect((await request({}, {}, 'all')).cached).toBe(true);
	await env.db.prepare('UPDATE email SET user_id = 1, is_del = 1').run();
	await expect(request()).rejects.toMatchObject({ code: 404 });
	expect(ai.run).toHaveBeenCalledTimes(1);
});

it('separates target languages, refreshes, invalidates and deletes cached translations', async () => {
	await request();
	expect((await request()).cached).toBe(true);
	expect((await request({ target: 'fr' })).cached).toBe(false);
	expect((await request({ refresh: true })).cached).toBe(false);
	await env.db.prepare('UPDATE translation_cache SET expires = 0').run();
	await cleanTranslations(c.env);
	expect((await request()).cached).toBe(false);
	const key = await env.db.prepare('SELECT cache_key FROM translation_cache').first('cache_key');
	await emailService.physicsDelete(c, { emailIds: '1' });
	expect(await env.kv.get(key)).toBeNull();
	await expect(request()).rejects.toMatchObject({ code: 404 });
});

it('enforces the daily limit across concurrent requests and leaves hits available', async () => {
	const results = await Promise.allSettled([request({ refresh: true }, { daily: 1 }), request({ refresh: true }, { daily: 1 })]);
	expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
	expect(results.find(r => r.status === 'rejected').reason.code).toBe(429);
	expect((await request({}, { daily: 1 })).cached).toBe(true);
	expect(ai.run).toHaveBeenCalledTimes(1);
});

it('skips same-language mail and permits a forced translation', async () => {
	ai.run.mockResolvedValueOnce({ response: { source: 'zh-CN', lines: [] } });
	expect((await request()).skipped).toBe(true);
	expect((await request({ refresh: true })).subject).toBe('你好');
});

it('rejects disabled, invalid, missing and too long messages before calling AI', async () => {
	await expect(request({}, { enabled: false })).rejects.toMatchObject({ code: 400 });
	await expect(request({ target: '__proto__' })).rejects.toMatchObject({ code: 400 });
	await expect(request({ emailId: 999 })).rejects.toMatchObject({ code: 404 });
	await expect(request({}, { maxChars: 10 })).rejects.toMatchObject({ code: 413 });
	expect(ai.run).not.toHaveBeenCalled();
});

it('keeps HTML attributes and inert text, including when falling back on mismatched nodes', async () => {
	const html = '<style>body{color:red}</style><p>Hello &amp; welcome</p><a href="https://test.org/reset">Pay</a><img src="cid:one">';
	await env.db.prepare('UPDATE email SET content = ?').bind(html).run();
	const result = await request();
	expect(result.input.lines).toEqual(['Hello & welcome', 'Pay']);
	expect(ai.run.mock.calls[0][1].messages[1].content).not.toMatch(/color|reset|cid/);
	for (const mode of ['translated', 'both']) {
		const { document } = parseHTML('<html><body>' + html + '</body></html>');
		document.body.normalize();
		result.lines[1] = '<img src="unsafe">';
		applyTranslation(document.body, result, mode);
		expect(document.body.querySelector('a').getAttribute('href')).toBe('https://test.org/reset');
		expect(document.body.querySelectorAll('img')).toHaveLength(1);
		expect(document.body.textContent).toContain('你好');
		expect(document.body.textContent.includes('Hello')).toBe(mode === 'both');
		applyTranslation(document.body, result, mode);
		expect(document.body.querySelector('img')).toBeNull();
	}
});

it('fails closed on omitted markers, incomplete output, and model errors without caching them', async () => {
	ai.run.mockResolvedValueOnce(reply(['Hello','Pay','Code'])).mockResolvedValueOnce(reply(['Hello'])).mockRejectedValueOnce(new Error('offline'));
	for (let i = 0; i < 3; i++) await expect(request()).rejects.toMatchObject({ code: 502 });
	expect((await request()).cached).toBe(false);
});

it('splits long paragraphs without truncating and counts a single request', async () => {
	const text = 'A long sentence. '.repeat(600);
	await env.db.prepare('UPDATE email SET text = ?').bind(text).run();
	const result = await request({}, { daily: 1, cache: false });
	expect(result.lines[0]).toBe(text);
	expect(ai.run.mock.calls.length).toBeGreaterThan(2);
	expect(await env.db.prepare('SELECT used FROM translation_usage').first('used')).toBe(1);
});

it('guards HTTP endpoints and only translates database content, never client-supplied text', async () => {
	c.req = { header: () => undefined };
	c.env.jwt_secret = 'unit-test-only';
	const credentials = { email: c.env.admin, password: 'test-password' };
	await loginService.register(c, credentials);
	const token = await loginService.login(c, credentials);
	async function api(path, auth, method = 'POST') {
		const headers = auth ? { Authorization: token } : {};
		const body = method === 'POST' ? JSON.stringify({ emailId: 1, text: 'Untrusted body' }) : undefined;
		const res = await worker.fetch(new Request('https://test.org/api/' + path, { method, headers, body }), c.env, {});
		return res.json();
	}
	expect((await api('email/translate', false)).code).toBe(401);
	expect((await api('email/translate', true)).data.subject).toBe('你好');
	expect(ai.run.mock.calls[0][1].messages[1].content).not.toContain('Untrusted body');
	expect((await api('allEmail/translate', true)).data.cached).toBe(true);
	expect((await api('setting/testTranslation', true)).code).toBe(200);
	expect((await api('setting/translationCache', true, 'DELETE')).code).toBe(200);
	expect((await api('email/translate', true)).data.cached).toBe(false);
	c.env.admin = 'new-owner@test.org';
	for (const path of ['allEmail/translate','setting/testTranslation','setting/translationCache']) {
		const response = await api(path, true, path.endsWith('Cache') ? 'DELETE' : 'POST');
		expect(response.code).toBe(403);
	}
});

it('preserves target-language batches in mixed messages without truncation', async () => {
	const first = '中'.repeat(1800);
	await env.db.prepare("UPDATE email SET subject = '', text = ?").bind(first + 'Hello'.repeat(250)).run();
	ai.run.mockResolvedValueOnce({ response: { source: 'zh-CN', lines: [] } });
	expect((await request()).lines[0]).toContain(first + '你好');
});

function longMail() {
	return prepareTranslation({ subject: '', lines: 'abcdefghijk'.split('').map(ch => ch.repeat(1500)) });
}

it('runs a bounded pool, preserves order, and skips repeated calls for identical text', async () => {
	const input = { subject: 'Hello', lines: ['Hello', 'Hello', 'Pay'] };
	const repeated = prepareTranslation(input);
	expect(repeated.batches[0].map(entry => entry.part)).toEqual(['Hello', 'Pay']);
	const result = await translatePrepared(ai, config, 'zh-CN', repeated, false);
	expect(result.lines).toEqual(['你好', '你好', '支付']);
	const options = ai.run.mock.calls[0][1];
	expect(options.chat_template_kwargs).toEqual({ enable_thinking: false });
	expect(options.max_completion_tokens).toBe(512);
	let concurrent = 0, peak = 0;
	ai.run.mockImplementation(async (_, params) => {
		peak = Math.max(peak, ++concurrent);
		const [line] = JSON.parse(params.messages[1].content);
		await new Promise(resolve => setTimeout(resolve, line.startsWith('a') ? 30 : 1));
		concurrent--;
		return { response: { source: line.startsWith('a') ? 'de' : 'en', lines: [line[0]] } };
	});
	const many = await translatePrepared(ai, config, 'zh-CN', longMail(), false);
	expect(peak).toBe(3);
	expect(many.source).toBe('de');
	expect(many.lines.join('')).toBe('abcdefghijk');
});

it('times out a stalled call, discards late results and stops scheduling batches', async () => {
	vi.useFakeTimers();
	try {
		ai.run.mockImplementation(() => new Promise(() => {}));
		const pending = translatePrepared(ai, config, 'zh-CN', longMail(), false);
		const check = expect(pending).rejects.toBeInstanceOf(TranslationTimeout);
		await vi.advanceTimersByTimeAsync(20000);
		await check;
		expect(ai.run).toHaveBeenCalledTimes(3);
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.useRealTimers();
	}
});

it('limits total AI wait even when individual batches finish in time', async () => {
	vi.useFakeTimers();
	try {
		ai.run.mockImplementation((_, params) => new Promise(resolve =>
			setTimeout(() => resolve(reply(JSON.parse(params.messages[1].content))), 16000)));
		const pending = translatePrepared(ai, config, 'zh-CN', longMail(), false);
		const check = expect(pending).rejects.toBeInstanceOf(TranslationTimeout);
		await vi.advanceTimersByTimeAsync(45000);
		await check;
		await vi.advanceTimersByTimeAsync(10000);
		expect(ai.run).toHaveBeenCalledTimes(9);
	} finally {
		vi.useRealTimers();
	}
});

it('serves the result without waiting for KV and still registers cache persistence', async () => {
	let complete;
	const tasks = [];
	c.executionCtx = { waitUntil: p => tasks.push(p) };
	const kv = c.env.kv;
	c.env.kv = {
		get: (...args) => kv.get(...args),
		put: (...args) => new Promise(resolve => { complete = () => resolve(kv.put(...args)); })
	};
	expect((await request()).subject).toBe('你好');
	expect(tasks).toHaveLength(1);
	complete();
	await Promise.all(tasks);
	expect((await request()).cached).toBe(true);
});
