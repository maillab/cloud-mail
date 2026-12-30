import verifyUtils from './verify-utils';

export const MAIL_RULE_MAX_PER_USER = 50;
export const MAIL_RULE_MAX_CONDITIONS = 10;
export const MAIL_RULE_MAX_ACTIONS = 8;
export const MAIL_RULE_MAX_VALUES = 50;
export const MAIL_RULE_MAX_VALUE_LENGTH = 500;
export const MAIL_RULE_MAX_FORWARDS = 5;
export const MAIL_RULE_MAX_NAME_LENGTH = 50;

export const MAIL_RULE_TEXT_FIELDS = [
	'sender', 'senderDomain', 'recipient', 'cc', 'recipientOrCc',
	'subject', 'body', 'attachmentName'
];
export const MAIL_RULE_SIZE_OPERATORS = ['gt', 'gte', 'lt', 'lte', 'eq'];
export const MAIL_RULE_TIME_OPERATORS = ['between', 'not_between'];
export const MAIL_RULE_MARK_STATES = ['read', 'unread', 'star', 'unstar'];
export const MAIL_RULE_ACTION_TYPES = ['move', 'mark', 'forward', 'auto_reply', 'delete', 'trash_after'];

function ruleError(key) {
	return new Error(key);
}

function normalizeTextValues(values) {
	const list = Array.isArray(values) ? values : (values == null ? [] : [values]);
	const result = [];
	const seen = new Set();
	for (const item of list) {
		const value = String(item ?? '').trim();
		if (!value) continue;
		if ([...value].length > MAIL_RULE_MAX_VALUE_LENGTH) throw ruleError('mailRuleValueTooLong');
		const key = value.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(value);
	}
	if (!result.length) throw ruleError('mailRuleConditionValueRequired');
	if (result.length > MAIL_RULE_MAX_VALUES) throw ruleError('mailRuleTooManyValues');
	return result;
}

function normalizeCondition(condition) {
	if (!condition || typeof condition !== 'object') throw ruleError('mailRuleConditionInvalid');
	const field = String(condition.field || '');
	const operator = String(condition.operator || '');

	if (MAIL_RULE_TEXT_FIELDS.includes(field)) {
		if (!['contains_any', 'not_contains_any'].includes(operator)) {
			throw ruleError('mailRuleOperatorInvalid');
		}
		return { field, operator, values: normalizeTextValues(condition.values) };
	}

	if (field === 'hasAttachment') {
		if (!['is_true', 'is_false'].includes(operator)) throw ruleError('mailRuleOperatorInvalid');
		return { field, operator };
	}

	if (field === 'size') {
		if (!MAIL_RULE_SIZE_OPERATORS.includes(operator)) throw ruleError('mailRuleOperatorInvalid');
		const value = Number(condition.value);
		const unit = String(condition.unit || 'KB').toUpperCase();
		if (!Number.isFinite(value) || value <= 0 || !['KB', 'MB'].includes(unit)) {
			throw ruleError('mailRuleSizeInvalid');
		}
		return { field, operator, value, unit };
	}

	if (field === 'receivedAt') {
		if (!MAIL_RULE_TIME_OPERATORS.includes(operator)) throw ruleError('mailRuleOperatorInvalid');
		const values = Array.isArray(condition.values) ? condition.values.map(item => String(item ?? '').trim()) : [];
		const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
		if (values.length !== 2 || !timePattern.test(values[0]) || !timePattern.test(values[1])) {
			throw ruleError('mailRuleTimeInvalid');
		}
		const offset = condition.offset === undefined ? 0 : Number(condition.offset);
		if (!Number.isInteger(offset) || offset < -840 || offset > 840) throw ruleError('mailRuleTimeInvalid');
		return { field, operator, values, offset };
	}

	throw ruleError('mailRuleFieldInvalid');
}

function normalizeActions(actions) {
	if (!Array.isArray(actions) || actions.length === 0) throw ruleError('mailRuleActionRequired');
	if (actions.length > MAIL_RULE_MAX_ACTIONS) throw ruleError('mailRuleTooManyActions');

	const result = [];
	let moveCount = 0;
	let deleteCount = 0;
	let trashAfterCount = 0;
	let autoReplyCount = 0;
	let readState = '';
	let starState = '';
	const forwarded = new Set();

	for (const action of actions) {
		if (!action || typeof action !== 'object') throw ruleError('mailRuleActionInvalid');
		const type = String(action.type || '');
		if (!MAIL_RULE_ACTION_TYPES.includes(type)) throw ruleError('mailRuleActionInvalid');

		if (type === 'move') {
			moveCount += 1;
			if (moveCount > 1) throw ruleError('mailRuleMoveDuplicate');
			const folderId = Number(action.folderId);
			if (!Number.isSafeInteger(folderId) || folderId < 0) throw ruleError('mailRuleActionInvalid');
			result.push({ type, folderId });
			continue;
		}

		if (type === 'mark') {
			const state = String(action.state || '');
			if (!MAIL_RULE_MARK_STATES.includes(state)) throw ruleError('mailRuleActionInvalid');
			if (['read', 'unread'].includes(state)) {
				if (readState) throw ruleError('mailRuleMarkConflict');
				readState = state;
			} else {
				if (starState) throw ruleError('mailRuleMarkConflict');
				starState = state;
			}
			result.push({ type, state });
			continue;
		}

		if (type === 'forward') {
			const to = String(action.to || '').trim();
			if (!verifyUtils.isEmail(to)) throw ruleError('mailRuleForwardInvalid');
			const key = to.toLowerCase();
			if (forwarded.has(key)) throw ruleError('mailRuleForwardDuplicate');
			forwarded.add(key);
			if (forwarded.size > MAIL_RULE_MAX_FORWARDS) throw ruleError('mailRuleTooManyForwards');
			result.push({ type, to });
			continue;
		}

		if (type === 'auto_reply') {
			autoReplyCount += 1;
			if (autoReplyCount > 1) throw ruleError('mailRuleAutoReplyDuplicate');
			const body = String(action.body ?? '').trim();
			const subject = String(action.subject ?? '').trim();
			if (!body || [...body].length > 2000) throw ruleError('mailRuleAutoReplyBodyInvalid');
			if ([...subject].length > 200) throw ruleError('mailRuleAutoReplySubjectInvalid');
			result.push({ type, subject, body });
			continue;
		}

		if (type === 'delete') {
			deleteCount += 1;
			if (deleteCount > 1) throw ruleError('mailRuleDeleteDuplicate');
			result.push({ type });
			continue;
		}

		if (type === 'trash_after') {
			trashAfterCount += 1;
			if (trashAfterCount > 1) throw ruleError('mailRuleTrashAfterDuplicate');
			if (Number(action.days ?? 30) !== 30) throw ruleError('mailRuleTrashAfterInvalid');
			result.push({ type, days: 30 });
		}
	}

	const hasDelete = result.some(action => action.type === 'delete');
	if (hasDelete && result.length > 1) throw ruleError('mailRuleDeleteExclusive');
	return result;
}

export function normalizeRuleInput(input) {
	if (!input || typeof input !== 'object') throw ruleError('mailRuleInvalid');
	const name = String(input.name ?? '').trim();
	if ([...name].length > MAIL_RULE_MAX_NAME_LENGTH) throw ruleError('mailRuleNameTooLong');

	const matchMode = input.matchMode === undefined ? 'all' : String(input.matchMode);
	if (!['all', 'any'].includes(matchMode)) throw ruleError('mailRuleMatchModeInvalid');

	if (!Array.isArray(input.conditions) || input.conditions.length === 0) {
		throw ruleError('mailRuleConditionsRequired');
	}
	if (input.conditions.length > MAIL_RULE_MAX_CONDITIONS) throw ruleError('mailRuleTooManyConditions');
	const conditions = input.conditions.map(normalizeCondition);
	const actions = normalizeActions(input.actions);

	const hasDelete = actions.some(action => action.type === 'delete');
	if (hasDelete && input.notify !== undefined && input.notify !== false && Number(input.notify) !== 0) {
		throw ruleError('mailRuleDeleteNotifyConflict');
	}
	const notify = hasDelete ? false : (input.notify === undefined ? true : Boolean(Number(input.notify) === 0 ? 0 : input.notify));

	return {
		name,
		enabled: input.enabled === undefined ? true : (input.enabled !== false && Number(input.enabled) !== 0),
		matchMode,
		conditions,
		actions,
		notify
	};
}

export function parseRuleRow(row) {
	let conditions = [];
	let actions = [];
	try {
		conditions = JSON.parse(row.conditionsJson || '[]');
		actions = JSON.parse(row.actionsJson || '[]');
	} catch {
		conditions = [];
		actions = [];
	}
	return {
		ruleId: row.ruleId,
		name: row.name || '',
		enabled: Boolean(row.enabled),
		sort: row.sort,
		matchMode: row.matchMode === 'any' ? 'any' : 'all',
		conditions: Array.isArray(conditions) ? conditions : [],
		actions: Array.isArray(actions) ? actions : [],
		notify: row.notify === undefined ? true : Boolean(row.notify),
		createTime: row.createTime,
		updateTime: row.updateTime
	};
}

function normalizeCandidates(value) {
	if (Array.isArray(value)) return value.map(item => String(item ?? '').toLowerCase()).filter(Boolean);
	return value == null ? [] : [String(value).toLowerCase()].filter(Boolean);
}

function parseTimeMinutes(value) {
	const [hours, minutes] = String(value).split(':').map(Number);
	return hours * 60 + minutes;
}

export function matchRuleCondition(condition, context, now = new Date()) {
	const field = condition?.field;
	const operator = condition?.operator;

	if (MAIL_RULE_TEXT_FIELDS.includes(field)) {
		const candidates = normalizeCandidates(context[field]);
		const values = (Array.isArray(condition.values) ? condition.values : []).map(value => String(value).toLowerCase());
		if (!values.length) return false;
		if (operator === 'contains_any') {
			return values.some(value => candidates.some(candidate => candidate.includes(value)));
		}
		if (operator === 'not_contains_any') {
			return values.every(value => candidates.every(candidate => !candidate.includes(value)));
		}
		return false;
	}

	if (field === 'hasAttachment') {
		const hasAttachment = Boolean(context.hasAttachment);
		return operator === 'is_true' ? hasAttachment : (operator === 'is_false' ? !hasAttachment : false);
	}

	if (field === 'size') {
		const actual = Number(context.size);
		const value = Number(condition.value);
		if (!Number.isFinite(actual) || !Number.isFinite(value)) return false;
		const threshold = value * (condition.unit === 'MB' ? 1024 * 1024 : 1024);
		switch (operator) {
			case 'gt': return actual > threshold;
			case 'gte': return actual >= threshold;
			case 'lt': return actual < threshold;
			case 'lte': return actual <= threshold;
			case 'eq': return actual === threshold;
			default: return false;
		}
	}

	if (field === 'receivedAt') {
		const values = Array.isArray(condition.values) ? condition.values : [];
		if (values.length !== 2) return false;
		const start = parseTimeMinutes(values[0]);
		const end = parseTimeMinutes(values[1]);
		if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
		const offset = Number(condition.offset || 0);
		const current = context?.receivedAt instanceof Date && !Number.isNaN(context.receivedAt.getTime())
			? context.receivedAt
			: now;
		const utcMinutes = current.getUTCHours() * 60 + current.getUTCMinutes();
		const localMinutes = ((utcMinutes - offset) % 1440 + 1440) % 1440;
		const inRange = start <= end
			? (localMinutes >= start && localMinutes <= end)
			: (localMinutes >= start || localMinutes <= end);
		return operator === 'between' ? inRange : (operator === 'not_between' ? !inRange : false);
	}

	return false;
}

export function ruleMatches(rule, context, now = new Date()) {
	const conditions = Array.isArray(rule?.conditions) ? rule.conditions : [];
	if (!conditions.length) return false;
	const results = conditions.map(condition => matchRuleCondition(condition, context, now));
	return rule.matchMode === 'any' ? results.some(Boolean) : results.every(Boolean);
}

export function defaultRulePlan() {
	return {
		matched: false,
		ruleId: null,
		folderId: 0,
		unread: 0,
		star: false,
		notify: true,
		forwardTargets: [],
		autoReply: null,
		deleteMail: false,
		scheduledTrashTime: null
	};
}

export function buildRulePlan(rule, context, now = new Date()) {
	const plan = defaultRulePlan();
	plan.matched = true;
	plan.ruleId = rule.ruleId;
	plan.notify = rule.notify !== false;

	for (const action of rule.actions || []) {
		if (action.type === 'move') {
			plan.folderId = Number(action.folderId) || 0;
		} else if (action.type === 'mark') {
			if (action.state === 'read') plan.unread = 1;
			if (action.state === 'unread') plan.unread = 0;
			if (action.state === 'star') plan.star = true;
			if (action.state === 'unstar') plan.star = false;
		} else if (action.type === 'forward') {
			if (action.to) plan.forwardTargets.push(action.to);
		} else if (action.type === 'auto_reply') {
			plan.autoReply = { subject: action.subject || '', body: action.body || '' };
		} else if (action.type === 'delete') {
			plan.deleteMail = true;
		} else if (action.type === 'trash_after') {
			plan.scheduledTrashTime = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
		}
	}

	if (plan.deleteMail) {
		plan.folderId = 0;
		plan.unread = 0;
		plan.star = false;
		plan.notify = false;
		plan.forwardTargets = [];
		plan.autoReply = null;
		plan.scheduledTrashTime = null;
	}

	const recipient = String(context?.recipient || '').toLowerCase();
	plan.forwardTargets = [...new Map(plan.forwardTargets.map(to => [to.toLowerCase(), to])).values()]
		.filter(to => to.toLowerCase() !== recipient);
	if (context?.isAutoGenerated) {
		plan.autoReply = null;
		plan.forwardTargets = [];
	}
	if (context?.hasAutoForwardMarker || context?.alreadyForwarded) {
		plan.forwardTargets = [];
	}
	return plan;
}
