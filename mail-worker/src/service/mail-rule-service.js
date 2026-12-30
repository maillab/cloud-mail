import { and, asc, eq, inArray, isNotNull, lte, max, sql } from 'drizzle-orm';
import dayjs from 'dayjs';
import orm from '../entity/orm';
import mailRule from '../entity/mail-rule';
import folder from '../entity/folder';
import email from '../entity/email';
import { emailConst, isDel } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import {
	MAIL_RULE_MAX_PER_USER,
	buildRulePlan,
	defaultRulePlan,
	normalizeRuleInput,
	parseRuleRow,
	ruleMatches
} from '../utils/mail-rule-utils';

const AUTO_REPLY_COOLDOWN_SECONDS = 24 * 60 * 60;
const AUTO_REPLY_HOUR_LIMIT = 20;
const AUTO_REPLY_DAY_LIMIT = 100;
const FORWARD_DEDUPE_SECONDS = 7 * 24 * 60 * 60;

function nowText() {
	return dayjs().format('YYYY-MM-DD HH:mm:ss');
}

function forwardedKey(messageId) {
	return `mail_rule:forwarded:${encodeURIComponent(String(messageId)).slice(0, 380)}`;
}

function autoReplyKeys(userId, ruleId, sender, now) {
	const dateKey = now.toISOString().slice(0, 10);
	const hourKey = now.toISOString().slice(0, 13);
	const senderKey = encodeURIComponent(String(sender || '').toLowerCase()).slice(0, 180);
	return {
		cooldown: `mail_rule:reply:cooldown:${userId}:${ruleId}:${senderKey}`,
		hour: `mail_rule:reply:hour:${userId}:${hourKey}`,
		day: `mail_rule:reply:day:${userId}:${dateKey}`
	};
}

const mailRuleService = {
	async selectRows(c, userId, enabledOnly = false) {
		const conditions = [eq(mailRule.userId, userId)];
		if (enabledOnly) conditions.push(eq(mailRule.enabled, 1));
		return orm(c).select().from(mailRule)
			.where(and(...conditions))
			.orderBy(asc(mailRule.sort), asc(mailRule.ruleId))
			.all();
	},

	async list(c, userId) {
		const rows = await this.selectRows(c, userId);
		return rows.map(parseRuleRow);
	},

	async validateFolders(c, userId, actions) {
		const action = actions.find(item => item.type === 'move' && item.folderId > 0);
		if (!action) return;
		const target = await orm(c).select({ folderId: folder.folderId }).from(folder)
			.where(and(eq(folder.userId, userId), eq(folder.folderId, action.folderId)))
			.get();
		if (!target) throw new BizError(t('folderMissing'));
	},

	async add(c, userId, input) {
		let data;
		try {
			data = normalizeRuleInput(input);
		} catch (error) {
			throw new BizError(t(error.message));
		}
		await this.validateFolders(c, userId, data.actions);

		const db = orm(c);
		const total = await db.select({ count: sql`count(*)` }).from(mailRule)
			.where(eq(mailRule.userId, userId)).get();
		if (Number(total?.count || 0) >= MAIL_RULE_MAX_PER_USER) {
			throw new BizError(t('mailRuleLimit'));
		}
		const last = await db.select({ maxSort: max(mailRule.sort) }).from(mailRule)
			.where(eq(mailRule.userId, userId)).get();
		const now = nowText();
		const inserted = await db.insert(mailRule).values({
			userId,
			name: data.name,
			enabled: data.enabled ? 1 : 0,
			sort: Number(last?.maxSort || 0) + 1,
			matchMode: data.matchMode,
			conditionsJson: JSON.stringify(data.conditions),
			actionsJson: JSON.stringify(data.actions),
			notify: data.notify ? 1 : 0,
			createTime: now,
			updateTime: now
		}).returning({ ruleId: mailRule.ruleId }).get();
		return inserted.ruleId;
	},

	async update(c, userId, input) {
		const ruleId = Number(input?.ruleId);
		if (!Number.isSafeInteger(ruleId) || ruleId <= 0) throw new BizError(t('mailRuleInvalid'));
		let data;
		try {
			data = normalizeRuleInput(input);
		} catch (error) {
			throw new BizError(t(error.message));
		}
		await this.validateFolders(c, userId, data.actions);

		const db = orm(c);
		const existing = await db.select({ ruleId: mailRule.ruleId }).from(mailRule)
			.where(and(eq(mailRule.userId, userId), eq(mailRule.ruleId, ruleId))).get();
		if (!existing) throw new BizError(t('mailRuleMissing'));

		await db.update(mailRule).set({
			name: data.name,
			enabled: data.enabled ? 1 : 0,
			matchMode: data.matchMode,
			conditionsJson: JSON.stringify(data.conditions),
			actionsJson: JSON.stringify(data.actions),
			notify: data.notify ? 1 : 0,
			updateTime: nowText()
		}).where(and(eq(mailRule.userId, userId), eq(mailRule.ruleId, ruleId))).run();
	},

	async delete(c, userId, ruleId) {
		const id = Number(ruleId);
		if (!Number.isSafeInteger(id) || id <= 0) throw new BizError(t('mailRuleInvalid'));
		await orm(c).delete(mailRule).where(and(eq(mailRule.userId, userId), eq(mailRule.ruleId, id))).run();
	},

	async sort(c, userId, params) {
		const ruleId = Number(params?.ruleId);
		const direction = params?.direction;
		if (!Number.isSafeInteger(ruleId) || ruleId <= 0 || !['up', 'down'].includes(direction)) return;
		const db = orm(c);
		const rows = await db.select({ ruleId: mailRule.ruleId, sort: mailRule.sort }).from(mailRule)
			.where(eq(mailRule.userId, userId))
			.orderBy(asc(mailRule.sort), asc(mailRule.ruleId)).all();
		const index = rows.findIndex(row => row.ruleId === ruleId);
		if (index < 0) return;
		const targetIndex = direction === 'up' ? index - 1 : index + 1;
		if (targetIndex < 0 || targetIndex >= rows.length) return;
		[rows[index], rows[targetIndex]] = [rows[targetIndex], rows[index]];
		const updateTime = nowText();
		await db.batch(rows.map((row, position) => db.update(mailRule)
			.set({ sort: position + 1, updateTime })
			.where(and(eq(mailRule.userId, userId), eq(mailRule.ruleId, row.ruleId)))));
	},

	async disableByFolder(c, userId, folderId) {
		const id = Number(folderId);
		if (!Number.isSafeInteger(id) || id <= 0) return;
		const db = orm(c);
		const rows = await db.select({ ruleId: mailRule.ruleId, actionsJson: mailRule.actionsJson }).from(mailRule)
			.where(and(eq(mailRule.userId, userId), eq(mailRule.enabled, 1))).all();
		const ids = [];
		for (const row of rows) {
			let actions = [];
			try {
				actions = JSON.parse(row.actionsJson || '[]');
			} catch {
				actions = [];
			}
			if (Array.isArray(actions) && actions.some(action => action.type === 'move' && Number(action.folderId) === id)) {
				ids.push(row.ruleId);
			}
		}
		if (!ids.length) return;
		await db.update(mailRule).set({ enabled: 0, updateTime: nowText() })
			.where(and(eq(mailRule.userId, userId), inArray(mailRule.ruleId, ids))).run();
	},

	async planForIncoming(c, userId, context) {
		if (!userId) return defaultRulePlan();
		try {
			const now = new Date();
			const evalContext = { ...context };
			if (!evalContext.isAutoGenerated && evalContext.messageId && c.env?.kv) {
				try {
					if (await c.env.kv.get(forwardedKey(evalContext.messageId))) evalContext.alreadyForwarded = true;
				} catch {
					// A KV error only disables forward loop dedupe, not rule evaluation.
				}
			}
			const rules = (await this.selectRows(c, userId, true)).map(parseRuleRow);
			for (const rule of rules) {
				if (!rule.enabled || !ruleMatches(rule, evalContext, now)) continue;
				const plan = buildRulePlan(rule, evalContext, now);
				if (plan.folderId > 0) {
					const target = await orm(c).select({ folderId: folder.folderId }).from(folder)
						.where(and(eq(folder.userId, userId), eq(folder.folderId, plan.folderId))).get();
					if (!target) plan.folderId = 0;
				}
				return plan;
			}
		} catch (error) {
			console.error('Mail rule evaluation failed:', error.message);
		}
		return defaultRulePlan();
	},

	async markForwarded(c, messageId) {
		if (!messageId || !c.env?.kv) return;
		try {
			await c.env.kv.put(forwardedKey(messageId), '1', { expirationTtl: FORWARD_DEDUPE_SECONDS });
		} catch (error) {
			console.error('Mail rule forward dedupe failed:', error.message);
		}
	},

	async canAutoReply(c, { userId, ruleId, sender, now = new Date() }) {
		if (!userId || !ruleId || !sender || !c.env?.kv) return false;
		try {
			const keys = autoReplyKeys(userId, ruleId, sender, now);
			const [cooldown, hourCount, dayCount] = await Promise.all([
				c.env.kv.get(keys.cooldown),
				c.env.kv.get(keys.hour),
				c.env.kv.get(keys.day)
			]);
			if (cooldown) return false;
			if (Number(hourCount || 0) >= AUTO_REPLY_HOUR_LIMIT) return false;
			if (Number(dayCount || 0) >= AUTO_REPLY_DAY_LIMIT) return false;
			return true;
		} catch (error) {
			console.error('Mail rule auto-reply limit check failed:', error.message);
			return false;
		}
	},

	async markAutoReply(c, { userId, ruleId, sender, now = new Date() }) {
		if (!userId || !ruleId || !sender || !c.env?.kv) return;
		try {
			const keys = autoReplyKeys(userId, ruleId, sender, now);
			const [hourCount, dayCount] = await Promise.all([
				c.env.kv.get(keys.hour),
				c.env.kv.get(keys.day)
			]);
			await c.env.kv.put(keys.cooldown, '1', { expirationTtl: AUTO_REPLY_COOLDOWN_SECONDS });
			await c.env.kv.put(keys.hour, String(Number(hourCount || 0) + 1), { expirationTtl: 7200 });
			await c.env.kv.put(keys.day, String(Number(dayCount || 0) + 1), { expirationTtl: 90000 });
		} catch (error) {
			console.error('Mail rule auto-reply limit update failed:', error.message);
		}
	},

	async processScheduledTrash(c) {
		const db = orm(c);
		const nowIso = new Date().toISOString();
		const batchSize = 95;
		let total = 0;
		while (true) {
			const pending = await db.select({ emailId: email.emailId }).from(email)
				.where(and(
					eq(email.isDel, isDel.NORMAL),
					isNotNull(email.scheduledTrashTime),
					lte(email.scheduledTrashTime, nowIso)
				))
				.limit(batchSize).all();
			if (!pending.length) break;
			const ids = pending.map(row => row.emailId);
			const moved = await db.update(email).set({
				isDel: emailConst.TRASH,
				trashTime: sql`CURRENT_TIMESTAMP`,
				scheduledTrashTime: null
			}).where(and(
				eq(email.isDel, isDel.NORMAL),
				inArray(email.emailId, ids)
			)).returning({ emailId: email.emailId }).all();
			total += moved.length;
			if (pending.length < batchSize || moved.length === 0) break;
		}
		return total;
	}
};

export default mailRuleService;
