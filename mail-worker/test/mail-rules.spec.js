import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { dbInit } from '../src/init/init';
import mailRuleService from '../src/service/mail-rule-service';
import folderService from '../src/service/folder-service';
import emailService from '../src/service/email-service';
import settingService from '../src/service/setting-service';
import { emailConst, isDel } from '../src/const/entity-const';

function makeContext() {
	const store = new Map();
	return {
		env,
		req: { header: () => undefined },
		get: key => store.get(key),
		set: (key, value) => store.set(key, value)
	};
}

async function addFolder(userId, name) {
	const res = await env.db.prepare(
		'INSERT INTO folder (user_id, name, sort, create_time) VALUES (?, ?, ?, CURRENT_TIMESTAMP)'
	).bind(userId, name, 1).run();
	return res.meta.last_row_id;
}

function textRule(overrides = {}) {
	return {
		name: '账单归档',
		enabled: true,
		matchMode: 'all',
		conditions: [
			{ field: 'sender', operator: 'contains_any', values: ['@bank.com'] }
		],
		actions: [{ type: 'move', folderId: 0 }],
		notify: true,
		...overrides
	};
}

beforeEach(async () => {
	await dbInit.init({ env });
	await env.kv.delete('setting:');
	for (const table of ['mail_rule', 'folder', 'email', 'star', 'attachments']) {
		try {
			await env.db.prepare(`DELETE FROM ${table}`).run();
		} catch {
			// Table name can differ when a fresh test install has not created it yet.
		}
	}
});

describe('incoming mail rules storage and CRUD', () => {
	it('creates mail_rule and email scheduling columns', async () => {
		const tables = await env.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
		expect(tables.results.map(row => row.name)).toEqual(expect.arrayContaining(['mail_rule']));
		const columns = (await env.db.prepare('PRAGMA table_info(email)').all()).results.map(row => row.name);
		expect(columns).toEqual(expect.arrayContaining(['scheduled_trash_time', 'auto_reply']));
		const ruleColumns = (await env.db.prepare('PRAGMA table_info(mail_rule)').all()).results.map(row => row.name);
		expect(ruleColumns).toEqual(expect.arrayContaining([
			'user_id', 'name', 'enabled', 'sort', 'match_mode', 'conditions_json', 'actions_json', 'notify'
		]));
	});

	it('supports add, list, update, sorting, and delete with per-user isolation', async () => {
		const c = makeContext();
		const firstId = await mailRuleService.add(c, 10, textRule({ name: '规则一' }));
		const secondId = await mailRuleService.add(c, 10, textRule({
			name: '规则二',
			conditions: [{ field: 'subject', operator: 'contains_any', values: ['发票'] }]
		}));
		await mailRuleService.add(c, 11, textRule({ name: '其他用户规则' }));

		let list = await mailRuleService.list(c, 10);
		expect(list.map(rule => rule.name)).toEqual(['规则一', '规则二']);
		expect(list[0].ruleId).toBe(firstId);

		await mailRuleService.sort(c, 10, { ruleId: secondId, direction: 'up' });
		list = await mailRuleService.list(c, 10);
		expect(list.map(rule => rule.ruleId)).toEqual([secondId, firstId]);

		await mailRuleService.update(c, 10, {
			...textRule({ name: '已更新规则', notify: false }),
			ruleId: firstId
		});
		list = await mailRuleService.list(c, 10);
		expect(list.find(rule => rule.ruleId === firstId)).toMatchObject({ name: '已更新规则', notify: false });

		await mailRuleService.delete(c, 10, firstId);
		await mailRuleService.delete(c, 10, secondId);
		expect(await mailRuleService.list(c, 10)).toEqual([]);
		expect(await mailRuleService.list(c, 11)).toHaveLength(1);
	});

	it('validates folder ownership, action conflicts, and destructive delete limits', async () => {
		const c = makeContext();
		const ownFolder = await addFolder(21, '我的文件夹');
		const otherFolder = await addFolder(22, '别人的文件夹');
		const ruleId = await mailRuleService.add(c, 21, textRule({ actions: [{ type: 'move', folderId: ownFolder }] }));
		expect(ruleId).toBeGreaterThan(0);

		await expect(mailRuleService.add(c, 21, textRule({
			actions: [{ type: 'move', folderId: otherFolder }]
		}))).rejects.toThrow();
		await expect(mailRuleService.add(c, 21, textRule({
			actions: [{ type: 'mark', state: 'read' }, { type: 'mark', state: 'unread' }]
		}))).rejects.toThrow();
		await expect(mailRuleService.add(c, 21, textRule({
			actions: [{ type: 'forward', to: 'one@example.com' }, { type: 'forward', to: 'ONE@example.com' }]
		}))).rejects.toThrow();
		await expect(mailRuleService.add(c, 21, textRule({
			actions: [{ type: 'delete' }],
			notify: true
		}))).rejects.toThrow();
		await expect(mailRuleService.add(c, 21, textRule({
			actions: [{ type: 'delete' }, { type: 'move', folderId: ownFolder }],
			notify: false
		}))).rejects.toThrow();

		const deleteRuleId = await mailRuleService.add(c, 21, textRule({
			name: '彻底删除规则',
			actions: [{ type: 'delete' }],
			notify: false
		}));
		expect(deleteRuleId).toBeGreaterThan(0);

		await expect(mailRuleService.add(c, 21, textRule({
			conditions: [{ field: 'subject', operator: 'contains_any', values: [] }]
		}))).rejects.toThrow();
	});
});

describe('incoming mail rule matching and plans', () => {
	it('applies all/any modes, multi-values, move, mark, notify, forward, auto-reply, and trash schedule', async () => {
		const c = makeContext();
		const folderId = await addFolder(31, '账单');
		const comprehensiveRuleId = await mailRuleService.add(c, 31, {
			name: '综合规则',
			enabled: true,
			matchMode: 'all',
			conditions: [
				{ field: 'sender', operator: 'contains_any', values: ['@bank.com', 'noreply@example.com'] },
				{ field: 'subject', operator: 'not_contains_any', values: ['广告', '推广'] },
				{ field: 'hasAttachment', operator: 'is_false' }
			],
			actions: [
				{ type: 'move', folderId },
				{ type: 'mark', state: 'read' },
				{ type: 'mark', state: 'star' },
				{ type: 'forward', to: 'archive@example.com' },
				{ type: 'auto_reply', subject: '', body: '已收到' },
				{ type: 'trash_after', days: 30 }
			],
			notify: false
		});

		const now = new Date('2026-12-30T12:00:00.000Z');
		const plan = await mailRuleService.planForIncoming(c, 31, {
			sender: ['Noreply@example.com', 'Bank'],
			senderDomain: 'example.com',
			recipient: ['me@example.com'],
			cc: [],
			recipientOrCc: ['me@example.com'],
			subject: '本月账单',
			body: '请查看账单',
			attachmentName: [],
			hasAttachment: false,
			size: 1024,
			receivedAt: now,
			isAutoGenerated: false,
			messageId: 'msg-1'
		});
		expect(plan).toMatchObject({
			matched: true,
			ruleId: comprehensiveRuleId,
			folderId,
			unread: 1,
			star: true,
			notify: false,
			forwardTargets: ['archive@example.com'],
			autoReply: { subject: '', body: '已收到' },
			deleteMail: false
		});
		expect(new Date(plan.scheduledTrashTime).getTime() - Date.now()).toBeGreaterThan(29 * 24 * 3600 * 1000);
		expect(new Date(plan.scheduledTrashTime).getTime() - Date.now()).toBeLessThan(31 * 24 * 3600 * 1000);

		// Subject contains an excluded word -> no match.
		const blocked = await mailRuleService.planForIncoming(c, 31, {
			sender: ['noreply@example.com'],
			subject: '广告账单',
			hasAttachment: false,
			attachmentName: [],
			recipient: ['me@example.com']
		});
		expect(blocked).toMatchObject({ matched: false, folderId: 0, notify: true, forwardTargets: [], autoReply: null });

		// Any condition mode: only one of two conditions needs to match.
		const otherFolder = await addFolder(32, '任一条件文件夹');
		await mailRuleService.add(c, 32, {
			name: '任一条件',
			matchMode: 'any',
			conditions: [
				{ field: 'senderDomain', operator: 'contains_any', values: ['partner.com'] },
				{ field: 'attachmentName', operator: 'contains_any', values: ['invoice'] }
			],
			actions: [{ type: 'move', folderId: otherFolder }],
			notify: true
		});
		const anyPlan = await mailRuleService.planForIncoming(c, 32, {
			sender: ['someone@other.com'],
			senderDomain: 'other.com',
			recipient: ['me@example.com'],
			attachmentName: ['Invoice-2026.pdf'],
			hasAttachment: true,
			subject: 'hello'
		});
		expect(anyPlan).toMatchObject({ matched: true, folderId: otherFolder, notify: true });

		// Negative multi-values require all values to be absent.
		await mailRuleService.add(c, 33, {
			name: '排除推广',
			matchMode: 'all',
			conditions: [{ field: 'subject', operator: 'not_contains_any', values: ['广告', '推广'] }],
			actions: [{ type: 'mark', state: 'unread' }]
		});
		expect((await mailRuleService.planForIncoming(c, 33, { subject: '正常通知', recipient: ['me@example.com'] })).matched).toBe(true);
		expect((await mailRuleService.planForIncoming(c, 33, { subject: '推广信息', recipient: ['me@example.com'] })).matched).toBe(false);
	});

	it('handles recipient/cc, size, time, forwarded dedupe, and auto-generated suppression', async () => {
		const c = makeContext();
		await mailRuleService.add(c, 41, {
			name: '大小与时间',
			matchMode: 'all',
			conditions: [
				{ field: 'recipientOrCc', operator: 'contains_any', values: ['boss@example.com'] },
				{ field: 'size', operator: 'gte', value: 2, unit: 'MB' },
				{ field: 'receivedAt', operator: 'between', values: ['09:00', '18:00'], offset: -480 }
			],
			actions: [
				{ type: 'forward', to: 'archive@example.com' },
				{ type: 'auto_reply', body: '收到' }
			]
		});
		const atNoonChina = new Date('2026-12-30T04:00:00.000Z');
		const base = {
			sender: ['sender@example.com'],
			recipient: ['me@example.com'],
			cc: ['boss@example.com'],
			recipientOrCc: ['me@example.com', 'boss@example.com'],
			subject: '测试',
			size: 2 * 1024 * 1024,
			receivedAt: atNoonChina,
			messageId: 'msg-need-dedupe'
		};
		let plan = await mailRuleService.planForIncoming(c, 41, base);
		expect(plan).toMatchObject({ matched: true, forwardTargets: ['archive@example.com'] });
		expect(plan.autoReply).toEqual({ subject: '', body: '收到' });

		// Already forwarded message IDs suppress re-forwarding.
		await mailRuleService.markForwarded(c, base.messageId);
		plan = await mailRuleService.planForIncoming(c, 41, base);
		expect(plan.forwardTargets).toEqual([]);
		expect(plan.autoReply).not.toBeNull();

		// Auto-generated messages do not trigger auto-reply/auto-forward.
		plan = await mailRuleService.planForIncoming(c, 41, { ...base, messageId: 'msg-auto', isAutoGenerated: true });
		expect(plan.autoReply).toBeNull();
		expect(plan.forwardTargets).toEqual([]);

		// Outside the configured local time range -> no match.
		plan = await mailRuleService.planForIncoming(c, 41, { ...base, receivedAt: new Date('2026-12-30T14:00:00.000Z') });
		expect(plan.matched).toBe(false);
	});

	it('plans permanent delete without storage side effects and enforces its exclusions', async () => {
		const c = makeContext();
		await mailRuleService.add(c, 51, {
			name: '直接删除',
			matchMode: 'all',
			conditions: [{ field: 'sender', operator: 'contains_any', values: ['spam@example.com'] }],
			actions: [{ type: 'delete' }],
			notify: false
		});
		const plan = await mailRuleService.planForIncoming(c, 51, {
			sender: ['spam@example.com'],
			recipient: ['me@example.com'],
			subject: '中奖'
		});
		expect(plan).toMatchObject({ matched: true, deleteMail: true, notify: false, forwardTargets: [], autoReply: null, scheduledTrashTime: null });

		const other = await mailRuleService.planForIncoming(c, 51, { sender: ['friend@example.com'], recipient: ['me@example.com'] });
		expect(other.deleteMail).toBe(false);
	});
});

describe('incoming mail rule lifecycle', () => {
	it('applies folder, mark, and trash schedule while storing internal mail', async () => {
		const c = makeContext();
		await settingService.query(c);
		const userInsert = await env.db.prepare(
			"INSERT INTO user (email, password, salt, type) VALUES ('rule-user-91@example.com', 'hash', 'salt', 1)"
		).run();
		const userId = userInsert.meta.last_row_id;
		const folderId = await addFolder(userId, '规则文件夹');
		await env.db.prepare(
			"INSERT INTO account (email, user_id, status) VALUES ('rule-user-91@example.com', ?, 0)"
		).bind(userId).run();
		await mailRuleService.add(c, userId, {
			name: '内部邮件规则',
			matchMode: 'all',
			conditions: [{ field: 'subject', operator: 'contains_any', values: ['归档'] }],
			actions: [
				{ type: 'move', folderId },
				{ type: 'mark', state: 'read' },
				{ type: 'mark', state: 'star' },
				{ type: 'trash_after', days: 30 }
			],
			notify: false
		});
		const sentData = {
			emailId: 999999,
			sendEmail: 'sender@example.com',
			name: 'Sender',
			senderEmail: 'sender@example.com',
			subject: '请归档这封邮件',
			text: '正文',
			content: '<p>正文</p>',
			cc: '[]',
			bcc: '[]',
			recipient: '[]',
			messageId: 'site-rule-msg-1',
			autoReply: 0
		};
		const rows = await emailService.HandleOnSiteEmail(c, ['rule-user-91@example.com'], sentData, []);
		expect(rows).toHaveLength(1);
		const stored = await env.db.prepare('SELECT * FROM email WHERE email_id = ?').bind(rows[0].emailId).first();
		expect(stored.folder_id).toBe(folderId);
		expect(stored.unread).toBe(1);
		expect(stored.scheduled_trash_time).toBeTruthy();
		expect(stored.auto_reply).toBe(0);
		const starred = await env.db.prepare('SELECT COUNT(*) AS count FROM star WHERE email_id = ?').bind(rows[0].emailId).first();
		expect(starred.count).toBe(1);
	});

	it('drops internal mail before storage when a permanent delete rule matches', async () => {
		const c = makeContext();
		await settingService.query(c);
		const userInsert = await env.db.prepare(
			"INSERT INTO user (email, password, salt, type) VALUES ('rule-user-92@example.com', 'hash', 'salt', 1)"
		).run();
		const userId = userInsert.meta.last_row_id;
		await env.db.prepare(
			"INSERT INTO account (email, user_id, status) VALUES ('rule-user-92@example.com', ?, 0)"
		).bind(userId).run();
		await mailRuleService.add(c, userId, {
			name: '删除垃圾邮件',
			matchMode: 'all',
			conditions: [{ field: 'sender', operator: 'contains_any', values: ['spam@example.com'] }],
			actions: [{ type: 'delete' }],
			notify: false
		});
		const rows = await emailService.HandleOnSiteEmail(c, ['rule-user-92@example.com'], {
			emailId: 999999,
			sendEmail: 'spam@example.com',
			name: 'Spam',
			senderEmail: 'spam@example.com',
			subject: '中奖通知',
			text: 'spam',
			content: '<p>spam</p>',
			cc: '[]',
			bcc: '[]',
			recipient: '[]',
			messageId: 'site-rule-msg-2',
			autoReply: 0
		}, []);
		expect(rows).toEqual([]);
		const count = await env.db.prepare('SELECT COUNT(*) AS count FROM email WHERE user_id = ?').bind(userId).first();
		expect(count.count).toBe(0);
	});

	it('disables rules referencing a deleted folder', async () => {
		const c = makeContext();
		const folderId = await addFolder(61, '待删除文件夹');
		const ruleId = await mailRuleService.add(c, 61, textRule({ actions: [{ type: 'move', folderId }] }));
		await folderService.delete(c, 61, folderId);
		const rules = await mailRuleService.list(c, 61);
		expect(rules.find(rule => rule.ruleId === ruleId).enabled).toBe(false);
		const folder = await env.db.prepare('SELECT folder_id FROM folder WHERE folder_id = ?').bind(folderId).first();
		expect(folder).toBeNull();
	});

	it('moves only due normal emails into trash and clears schedule on manual delete/restore', async () => {
		const c = makeContext();
		const insert = async (subject, isDelState, scheduled) => {
			const res = await env.db.prepare(`INSERT INTO email
				(send_email, name, sender_email, account_id, user_id, subject, text, content, is_del, scheduled_trash_time)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			).bind('sender@example.com', 'Sender', 'sender@example.com', 1, 71, subject, 'text', '<p>text</p>', isDelState, scheduled).run();
			return res.meta.last_row_id;
		};
		const past = new Date(Date.now() - 60_000).toISOString();
		const future = new Date(Date.now() + 60_000 * 60).toISOString();
		const dueId = await insert('到期邮件', isDel.NORMAL, past);
		const futureId = await insert('未到期邮件', isDel.NORMAL, future);
		const manualId = await insert('手动删除邮件', isDel.NORMAL, future);

		const moved = await mailRuleService.processScheduledTrash(c);
		expect(moved).toBe(1);
		const due = await env.db.prepare('SELECT is_del, trash_time, scheduled_trash_time FROM email WHERE email_id = ?').bind(dueId).first();
		expect(due.is_del).toBe(emailConst.TRASH);
		expect(due.trash_time).toBeTruthy();
		expect(due.scheduled_trash_time).toBeNull();
		const futureRow = await env.db.prepare('SELECT is_del, scheduled_trash_time FROM email WHERE email_id = ?').bind(futureId).first();
		expect(futureRow.is_del).toBe(isDel.NORMAL);
		expect(futureRow.scheduled_trash_time).toBe(future);

		await emailService.delete(c, { emailIds: String(manualId) }, 71);
		let manual = await env.db.prepare('SELECT is_del, scheduled_trash_time FROM email WHERE email_id = ?').bind(manualId).first();
		expect(manual.is_del).toBe(emailConst.TRASH);
		expect(manual.scheduled_trash_time).toBeNull();
		await emailService.restore(c, { emailIds: String(manualId) }, 71);
		manual = await env.db.prepare('SELECT is_del, scheduled_trash_time, trash_time FROM email WHERE email_id = ?').bind(manualId).first();
		expect(manual.is_del).toBe(isDel.NORMAL);
		expect(manual.scheduled_trash_time).toBeNull();
		expect(manual.trash_time).toBeNull();
	});

	it('enforces auto-reply cooldown in KV and protects the rules API with login', async () => {
		const c = makeContext();
		const args = { userId: 81, ruleId: 5, sender: 'Sender@Example.com', now: new Date('2026-12-30T04:00:00.000Z') };
		expect(await mailRuleService.canAutoReply(c, args)).toBe(true);
		await mailRuleService.markAutoReply(c, args);
		expect(await mailRuleService.canAutoReply(c, args)).toBe(false);

		const response = await SELF.fetch('https://example.com/api/mailRule/list');
		expect(response.status).toBe(200);
		expect((await response.json()).code).toBe(401);
	});

	it('builds a safe auto-reply, enforces cooldown, and skips self/invalid senders', async () => {
		const c = makeContext();
		const originalSend = emailService.send;
		const calls = [];
		emailService.send = async (ctx, params, userId) => {
			calls.push({params, userId});
			return [];
		};
		try {
			const row = {
				emailId: 123,
				accountId: 1,
				userId: 83,
				toEmail: 'me@example.com',
				toName: 'Me',
				sendEmail: 'sender@example.com',
				subject: 'Hello'
			};
			const action = {type: 'auto_reply', subject: '', body: 'Thanks <3\nBye'};
			expect(await emailService.sendRuleAutoReply(c, row, action, 7)).toBe(true);
			expect(calls).toHaveLength(1);
			expect(calls[0].params).toMatchObject({
				accountId: 1,
				sendType: 'reply',
				emailId: 123,
				receiveEmail: ['sender@example.com'],
				subject: '自动回复：Hello',
				text: 'Thanks <3\nBye',
				autoReply: 1
			});
			expect(calls[0].params.content).toContain('Thanks &lt;3');
			expect(calls[0].params.content).toContain('<br>');
			expect(await emailService.sendRuleAutoReply(c, row, action, 7)).toBe(false);
			expect(await emailService.sendRuleAutoReply(c, {...row, sendEmail: 'me@example.com'}, action, 8)).toBe(false);
			expect(await emailService.sendRuleAutoReply(c, {...row, sendEmail: 'not-an-email'}, action, 9)).toBe(false);
		} finally {
			emailService.send = originalSend;
		}
	});
});
