import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import attService from '../src/service/att-service';
import analysisService from '../src/service/analysis-service';
import settingService from '../src/service/setting-service';
import emailService from '../src/service/email-service';
import kvObjService from '../src/service/kv-obj-service';
import { putEdgeCache } from '../src/utils/edge-cache';
import { replaceAsync } from '../src/utils/bounded-replace';
import { signContentAssets, verifyAssetSignature } from '../src/utils/asset-sign';

beforeEach(() => reset());

function context(extra = {}) {
	return { env: { db: env.db, kv: env.kv, domain: ['example.org'], admin: 'owner@example.org',
		password: 'test-password', jwt_secret: 'test-only', ...extra } };
}

describe('Resource usage', () => {
	it('coalesces a burst of dashboard requests, expires inactive snapshots and tolerates KV failures', async () => {
		const c = context({ analysis_cache: true });
		await settingService.query(c);
		const get = vi.fn(async () => null);
		const put = vi.fn(async () => { throw new Error('quota'); });
		c.env.kv = { get, put };
		const results = await Promise.all(Array.from({ length: 12 }, () => analysisService.echarts(c, { timeZone: 'UTC' })));
		expect(results[0].numberCount.accountTotal).toBe(1);
		expect(get).toHaveBeenCalledTimes(1);
		expect(put).toHaveBeenCalledTimes(1);
		expect(put.mock.calls[0][2].expirationTtl).toBe(3600);
		get.mockRejectedValueOnce(new Error('unavailable'));
		expect((await analysisService.echarts(c, { timeZone: 'UTC' })).numberCount.accountTotal).toBe(1);
		expect(put).toHaveBeenCalledTimes(1);
	});

	it('executes one query per additional summary page and keeps the legacy response by default', async () => {
		const c = context();
		await settingService.query(c);
		await env.db.batch(Array.from({ length: 65 }, (_, i) => env.db.prepare(
			'INSERT INTO email (account_id, user_id, subject, text) VALUES (1, 1, ?, ?)'
		).bind('mail-' + i, 'summary')));
		const queries = [];
		c.env.db = { prepare(sql) { queries.push(sql); return env.db.prepare(sql); } };
		for (const [method, type] of [['list', 0], ['allList', 'all']]) {
			const params = { type, size: 30, full: 0, allReceive: 0, accountId: 1 };
			queries.length = 0;
			const first = await emailService[method](c, params, 1);
			expect(first.total).toBe(65);
			expect(first.latestEmail.emailId).toBe(65);
			expect(queries).toHaveLength(3);
			const emailId = first.list.at(-1).emailId;
			queries.length = 0;
			const page = await emailService[method](c, { ...params, emailId, pageOnly: '1' }, 1);
			expect(queries).toHaveLength(1);
			expect(page.list).toHaveLength(30);
			expect(page.list[0].emailId).toBe(35);
			expect(page.list[0].listText).toBe('summary');
			expect(page.list[0]).not.toHaveProperty('content');
			expect(page).not.toHaveProperty('latestEmail');
			const oldClient = await emailService[method](c, { ...params, emailId }, 1);
			expect(oldClient.total).toBe(65);
			expect(oldClient.list).toEqual(page.list);
		}
	});

	it('catches up across several batches without gaps while keeping the legacy latest page', async () => {
		const c = context();
		await settingService.query(c);
		for (const count of [60, 48]) {
			await env.db.batch(Array.from({ length: count }, () => env.db.prepare(
				"INSERT INTO email (account_id, user_id, text) VALUES (1, 1, 'message')"
			)));
		}
		for (const method of ['latest', 'allEmailLatest']) {
			const params = { emailId: 1, full: '0', accountId: 1, allReceive: 0 };
			const legacy = await emailService[method](c, params, 1);
			expect(legacy[0].emailId).toBe(108);
			const ids = [];
			for (const count of [50, 50, 7]) {
				const page = await emailService[method](c, { ...params, catchUp: '1' }, 1);
				expect(page).toHaveLength(count);
				expect(page[0].listText).toBe('message');
				params.emailId = page[0].emailId;
				ids.push(...page.map(item => item.emailId).reverse());
			}
			expect(ids).toEqual(Array.from({ length: 107 }, (_, i) => i + 2));
		}
	});

	it('streams KV objects and handles legacy metadata without buffering for a length', async () => {
		const c = context();
		const bytes = new Uint8Array([3, 1, 4]);
		await kvObjService.putObj(c, 'static/test.png', bytes, { contentType: 'image/png' });
		const current = await kvObjService.getObj(c, 'static/test.png');
		expect(current.headers.get('Content-Length')).toBe('3');
		expect(new Uint8Array(await current.arrayBuffer())).toEqual(bytes);
		await env.kv.put('static/old.png', bytes);
		const legacy = await kvObjService.getObj(c, 'static/old.png');
		expect(new Uint8Array(await legacy.arrayBuffer())).toEqual(bytes);
	});

	it('does not clone unknown, oversized, or private bodies for the edge cache', async () => {
		const key = new Request('https://mail.example.org/static/test');
		for (const headers of [{}, { 'Content-Length': '2097153' }, { 'Content-Length': '3', 'Cache-Control': 'private' }]) {
			const clone = vi.fn();
			putEdgeCache({ waitUntil: vi.fn() }, key, {
				status: 200, ok: true, body: {}, headers: new Headers(headers), clone
			});
			expect(clone).not.toHaveBeenCalled();
		}
		const tasks = [];
		const small = new Response('abc', { headers: { 'Content-Length': '3' } });
		putEdgeCache({ waitUntil: p => tasks.push(p) }, key, small);
		expect(tasks.length).toBe(1);
		await Promise.all(tasks);
		expect(await small.text()).toBe('abc');
	});

	it('updates a background once, keeps identical uploads, and preserves the old file on D1 failure', async () => {
		const c = context();
		await settingService.query(c);
		const original = c.env.kv;
		const put = vi.fn((...args) => original.put(...args));
		c.env.kv = { put, get: (...args) => original.get(...args), delete: (...args) => original.delete(...args) };
		const data = { background: 'data:image/png;base64,AQID' };
		const key = await settingService.setBackground(c, data);
		expect(await settingService.setBackground(c, data)).toBe(key);
		expect(put).toHaveBeenCalledTimes(2);
		expect((await original.get(key, 'arrayBuffer')).byteLength).toBe(3);
		await env.db.prepare('DROP TABLE setting').run();
		await expect(settingService.setBackground(c, { background: '' })).rejects.toThrow();
		expect((await original.get(key, 'arrayBuffer')).byteLength).toBe(3);
	});

	it('limits asynchronous HTML rewrites without losing order or signed attachment URLs', async () => {
		let running = 0;
		let peak = 0;
		const input = Array.from({ length: 1024 }, (_, i) => '#' + i).join(' ');
		const output = await replaceAsync(input, /#(\d+)/g, async (token, value) => {
			peak = Math.max(peak, ++running);
			await Promise.resolve();
			running--;
			return Number(value) % 2 ? token : '[' + value + ']';
		});
		expect(peak).toBe(16);
		expect(output).toBe(input.replace(/#(\d+)/g, (token, value) => Number(value) % 2 ? token : '[' + value + ']'));
		const c = context();
		const html = '<img src="{{domain}}attachments/a.png">'.repeat(80);
		const signed = await signContentAssets(c.env, html, '');
		const urls = Array.from(signed.matchAll(/src="\{\{domain\}\}([^"]+)"/g), m => m[1]);
		expect(urls.length).toBe(80);
		expect(new Set(urls).size).toBe(1);
		expect(await verifyAssetSignature(c.env, 'attachments/a.png', new URL(urls[0], 'https://mail.example.org/').searchParams)).toBe(true);
	});

	it('rolls back failed deletions and only removes an object after its last reference', async () => {
		const c = context();
		await settingService.query(c);
		const file = { content: 'AQID', filename: 'shared.bin', type: 'application/octet-stream' };
		const stored = new Map();
		const put = vi.spyOn(kvObjService, 'putObj');
		try {
			for (const id of [1, 2]) {
				await env.db.prepare('INSERT INTO email (account_id, user_id, subject) VALUES (?, 1, ?)').bind(id, 'item-' + id).run();
				await env.db.prepare('INSERT INTO star (user_id, email_id) VALUES (1, ?)').bind(id).run();
				await attService.saveSendAtt(c, [file], 1, id, id, stored);
			}
			expect(put).toHaveBeenCalledTimes(1);
		} finally {
			put.mockRestore();
		}
		const key = (await env.db.prepare('SELECT key FROM attachments').first()).key;
		await env.db.prepare("CREATE TRIGGER block_delete BEFORE DELETE ON email BEGIN SELECT RAISE(ABORT, 'test failure'); END").run();
		await expect(emailService.physicsDelete(c, { emailIds: '1' })).rejects.toThrow();
		await expect(emailService.physicsDeleteUserIds(c, [1])).rejects.toThrow();
		await expect(emailService.physicsDeleteByAccountId(c, 2)).rejects.toThrow();
		for (const table of ['email', 'star', 'attachments']) {
			const count = await env.db.prepare('SELECT count(*) AS n FROM ' + table).first();
			expect(count.n).toBe(2);
		}
		await env.db.prepare('DROP TRIGGER block_delete').run();
		await emailService.physicsDelete(c, { emailIds: '1' });
		expect(await env.kv.get(key, 'arrayBuffer')).toBeTruthy();
		await emailService.physicsDeleteByAccountId(c, 2);
		expect(await env.kv.get(key, 'arrayBuffer')).toBeNull();
		for (const table of ['email', 'star', 'attachments']) {
			expect((await env.db.prepare('SELECT count(*) AS n FROM ' + table).first()).n).toBe(0);
		}
	});

	it('keeps cleanup opt-in and respects the cutoff and exclusions', async () => {
		const c = context();
		await settingService.query(c);
		await env.db.batch([
			env.db.prepare("INSERT INTO email (account_id, user_id, create_time) VALUES (1, 1, '2000-01-01'), (2, 2, '2000-01-01'), (2, 2, CURRENT_TIMESTAMP)")
		]);
		await emailService.autoClean(c);
		expect((await env.db.prepare('SELECT count(*) AS n FROM email').first()).n).toBe(3);
		await env.db.prepare("UPDATE setting SET auto_clean_days = 30, auto_clean_exclude = 'owner@example.org'").run();
		await settingService.refresh(c);
		await emailService.autoClean(c);
		const remaining = await env.db.prepare('SELECT email_id FROM email ORDER BY email_id').all();
		expect(remaining.results).toEqual([{ email_id: 1 }, { email_id: 3 }]);
	});

	it('honors a long, mixed-case auto-clean exclusion list without exceeding D1 bindings', async () => {
		const c = context();
		await settingService.query(c);
		const names = Array.from({ length: 104 }, (_, i) => 'keep' + i + '@example.org');
		for (const group of [names.slice(0, 52), names.slice(52)]) {
			await env.db.batch(group.map(name => env.db.prepare(
				"INSERT INTO user (email, password, salt) VALUES (?, 'test', 'test')"
			).bind(name)));
		}
		await env.db.prepare("INSERT INTO email (account_id, user_id, create_time) VALUES (1, 1, '2000-01-01'), (2, 105, '2000-01-01')").run();
		await env.db.prepare('UPDATE setting SET auto_clean_days = 1, auto_clean_exclude = ?')
			.bind(names.join('，').toUpperCase()).run();
		await settingService.refresh(c);
		await emailService.autoClean(c);
		expect((await env.db.prepare('SELECT user_id FROM email').all()).results).toEqual([{ user_id: 105 }]);
	});

	it('preserves full messages and attachments when the sender asks for a summary', async () => {
		const c = context();
		await settingService.query(c);
		const payload = {
			briefResult: true, accountId: 1, name: 'Owner', receiveEmail: ['owner@example.org'],
			subject: 'Internal', content: '<p>Sample</p>', text: 'Sample',
			attachments: [{ content: 'AQID', filename: 'a.bin', type: 'application/octet-stream' }]
		};
		const result = await emailService.send(c, payload, 1);
		expect(result[0].listText).toBe('Sample');
		expect(result[0]).not.toHaveProperty('content');
		const saved = await env.db.prepare('SELECT subject, content FROM email').all();
		expect(saved.results).toHaveLength(2);
		expect(saved.results.every(row => row.content.includes('Sample'))).toBe(true);
		expect((await env.db.prepare('SELECT count(*) AS n FROM attachments').first()).n).toBe(2);
	});

	it('keeps inline images with every recipient, including when sending separately', async () => {
		const c = context();
		await settingService.query(c);
		const payload = {
			accountId: 1, name: 'Owner', receiveEmail: ['owner@example.org', 'owner+tag@example.org'],
			manyType: 'divide', briefResult: true, subject: 'Photo', text: 'Photo',
			content: '<p>Photo</p><img src="data:image/png;base64,AQID">',
			attachments: [{ content: 'BAUG', filename: 'a.bin', type: 'application/octet-stream' }]
		};
		const put = vi.spyOn(kvObjService, 'putObj');
		let result;
		try {
			result = await emailService.send(c, payload, 1);
			expect(put).toHaveBeenCalledTimes(2);
		} finally {
			put.mockRestore();
		}
		expect(result.emails).toHaveLength(2);
		expect(result.failedRecipients).toEqual([]);
		const rows = await env.db.prepare('SELECT email_id, type, key FROM attachments ORDER BY email_id, type').all();
		expect(rows.results.map(row => row.type)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
		const imageKey = rows.results[1].key;
		await emailService.physicsDelete(c, { emailIds: result.emails.map(item => item.emailId).join(',') });
		expect(await env.kv.get(imageKey, 'arrayBuffer')).toBeTruthy();
		const detail = await emailService.detail(c, { emailId: 2 }, 1);
		expect(detail.content).toContain(imageKey);
		expect(detail.attList).toHaveLength(1);
		expect(detail.attList[0].filename).toBe('a.bin');
		await emailService.physicsDelete(c, { emailIds: '2,4' });
		expect(await env.kv.get(imageKey, 'arrayBuffer')).toBeNull();
	});

	it('still returns a signed attachment and the complete body to legacy senders', async () => {
		const c = context();
		await settingService.query(c);
		const [row] = await emailService.send(c, {
			accountId: 1, receiveEmail: ['owner@example.org'], subject: 'Legacy', text: 'Photo',
			content: '<p>Photo</p>', attachments: [{ content: 'AQID', filename: 'file.bin' }]
		}, 1);
		expect(row.content).toContain('Photo');
		expect(row.text).toBe('Photo');
		expect(row.attList).toHaveLength(1);
		expect(row.attList[0].url).toContain('sig=');
	});

	it('stops at the inline image limit before storing a message', async () => {
		const c = context();
		await settingService.query(c);
		await expect(emailService.send(c, {
			accountId: 1, receiveEmail: ['owner@example.org'], subject: 'Photo', text: 'Photo',
			content: '<img src="data:image/png;base64,AQID">'.repeat(11)
		}, 1)).rejects.toThrow();
		expect((await env.db.prepare('SELECT count(*) AS n FROM email').first()).n).toBe(0);
	});
});
