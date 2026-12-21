import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { languages } from './translation-config';
import { extractMail, prepareTranslation, translatePrepared, TranslationTimeout } from './translation-engine';
import { readTranslation, saveTranslation } from './translation-cache';
import { isDel } from '../const/entity-const';

function fail(c, key, status) {
	throw new BizError(t(key, null, c), status);
}

async function reserve(c, limit) {
	// A single statement for all sessions. Charge once per mail, including retries
	// and failures once the request has reached the AI service.
	const row = await c.env.db.prepare(`INSERT INTO translation_usage(day, used) VALUES(date('now'), 1)
		ON CONFLICT(day) DO UPDATE SET used = used + 1 WHERE used < ? RETURNING used`).bind(limit).first();
	if (!row) fail(c, 'trLimit', 429);
}

export async function translateMail(c, config, params, scope) {
	const ai = c.env.ai || c.env.AI;
	if (!config.enabled || !ai?.run) fail(c, 'trUnavailable', 400);
	const { emailId, target = config.target, refresh = false } = params || {};
	if (typeof target !== 'string' || !Object.hasOwn(languages, target) || typeof refresh !== 'boolean') fail(c, 'trInvalid', 400);
	let mail;
	if (scope === 'test') {
		mail = { subject: 'Cloud Mail', text: target === 'en'
			? '你的验证码是 836291，有效期为 10 分钟。'
			: 'Your verification code is 836291. It expires in 10 minutes.' };
	} else {
		if (!Number.isSafeInteger(emailId) || emailId < 1) fail(c, 'trInvalid', 400);
		const sql = 'SELECT subject, content, text, code FROM email WHERE email_id = ?';
		mail = scope === 'all'
			? await c.env.db.prepare(sql).bind(emailId).first()
			: await c.env.db.prepare(sql + ' AND user_id = ? AND is_del = ?').bind(emailId, c.get('user').userId, isDel.NORMAL).first();
		if (!mail) fail(c, 'trMissing', 404);
	}
	const input = extractMail(mail);
	const size = input.subject.length + input.lines.join('\n').length;
	if (scope !== 'test' && size > config.maxChars) fail(c, 'trLong', 413);
	const useCache = config.cache && scope !== 'test';
	let fingerprint;
	if (useCache) {
		const bytes = new TextEncoder().encode(JSON.stringify([config.model, config.skipSame, mail.code, input]));
		fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).join('-');
		if (!refresh) {
			const cached = await readTranslation(c.env, emailId, target, fingerprint).catch(() => null);
			if (cached) return { input, ...cached, cached: true };
		}
	}
	const prepared = prepareTranslation(input, mail.code);
	if (!prepared.batches.length) fail(c, 'trEmpty', 400);
	if (prepared.batches.length > 32) fail(c, 'trLong', 413);
	await reserve(c, config.daily);
	let output;
	const started = Date.now();
	try {
		output = await translatePrepared(ai, config, target, prepared, config.skipSame && !refresh && scope !== 'test');
	} catch (err) {
		const timedOut = err instanceof TranslationTimeout;
		console.warn('Mail translation failed', {
			timedOut, batches: prepared.batches.length, elapsedMs: Date.now() - started
		});
		fail(c, timedOut ? 'trTimeout' : 'trFailed', timedOut ? 504 : 502);
	}
	if (useCache) {
		const save = saveTranslation(c.env, emailId, target, fingerprint, output, config.days)
			.catch(() => console.warn('Unable to cache translation'));
		if (c.executionCtx?.waitUntil) c.executionCtx.waitUntil(save);
		else await save;
	}
	return { input, ...output, cached: false };
}
