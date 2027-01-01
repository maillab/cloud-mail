import { env, userId } from '../hono/context';
import { t } from '../i18n/i18n';
import BizError from '../error/biz-error';
import type { ShareCreateDto, ShareListDto } from '../entity/dto/inbox-share';
import type { InboxShare, SharedInbox } from '../entity/vo/inbox-share';
import emailUtils from '../utils/email-utils';
import { scanTags } from '../utils/html-tags';

type Row = Omit<InboxShare, 'token'> & { nonce: string };
const fields = 'id, address, created_at AS createdAt, expires_at AS expiresAt, nonce';
const encoder = new TextEncoder();

// The database contains a revocable identifier, never a usable bearer link.
async function signingKey() {
	const secret = env().jwt_secret;
	if (!secret?.trim()) throw new BizError(t('jwtSecretNotConfigured'), 500);
	return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function signedData(nonce: string) {
	return encoder.encode('cloud-mail:inbox-share:v1:' + nonce);
}

async function present({ nonce, ...row }: Row, key: CryptoKey): Promise<InboxShare> {
	const mac = await crypto.subtle.sign('HMAC', key, signedData(nonce));
	const signature = btoa(String.fromCharCode(...new Uint8Array(mac))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	return { ...row, token: nonce + '.' + signature };
}

async function verify(token: string) {
	const match = /^([a-f0-9]{32})\.([a-zA-Z0-9_-]{43})$/.exec(token);
	if (!match) return null;
	const bytes = Uint8Array.from(atob(match[2].replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0));
	return await crypto.subtle.verify('HMAC', await signingKey(), bytes, signedData(match[1])) ? match[1] : null;
}

function nonce() {
	return crypto.randomUUID().replaceAll('-', '');
}

// Recheck ownership on every read, including when a formerly unclaimed address is registered.
const ownership = `EXISTS (SELECT 1 FROM user u WHERE u.user_id = s.owner_id
	AND u.email = ? COLLATE NOCASE AND u.status = 0 AND u.is_del = 0)
	AND NOT EXISTS (SELECT 1 FROM user u WHERE u.email = s.address COLLATE NOCASE)
	AND (s.account_id = 0 AND NOT EXISTS (SELECT 1 FROM account a WHERE a.email = s.address COLLATE NOCASE)
		OR EXISTS (SELECT 1 FROM account a WHERE a.account_id = s.account_id AND a.email = s.address COLLATE NOCASE
			AND a.user_id = s.owner_id AND a.is_del = 0 AND a.status = 0))`;

export async function acceptsSharedMail(address: string) {
	if (!env().admin) return false;
	const row = await env().db.prepare(`SELECT 1 FROM inbox_share s
		WHERE s.address = ? AND s.account_id = 0 AND s.expires_at > ? AND ` + ownership)
		.bind(address, Date.now(), env().admin).first();
	return Boolean(row);
}

export async function createShares(input: ShareCreateDto, domains: string[]) {
	const available = new Set(domains.map(domain => domain.replace(/^@/, '').toLowerCase()));
	const addresses = 'addresses' in input ? [...new Set(input.addresses)]
		: Array.from({ length: input.count }, () => 'mail-' + nonce().slice(0, 16) + '@' + input.domain);
	if (addresses.some(address => address.includes('+') || !available.has(emailUtils.getDomain(address)) ||
		address === env().admin?.toLowerCase())) throw new BizError(t('shareDomain'), 400);

	const key = await signingKey();
	const now = Date.now();
	const owner = userId();
	// A NULL account_id or a duplicate address rejects the entire D1 batch, never rotating an existing link.
	const insert = env().db.prepare(`INSERT INTO inbox_share
		(address, owner_id, account_id, nonce, after_id, created_at, expires_at)
		SELECT ?, ?, CASE
			WHEN EXISTS (SELECT 1 FROM user WHERE email = ? COLLATE NOCASE) THEN NULL
			WHEN a.account_id IS NULL THEN 0
			WHEN a.user_id = ? AND a.status = 0 AND a.is_del = 0 THEN a.account_id END,
			?, COALESCE((SELECT MAX(email_id) FROM email), 0), ?, ?
		FROM (SELECT 1) LEFT JOIN account a ON a.email = ? COLLATE NOCASE
		RETURNING ` + fields);
	try {
		const batch = await env().db.batch<Row>(addresses.map(address =>
			insert.bind(address, owner, address, owner, nonce(), now, now + input.hours * 3600000, address)));
		return Promise.all(batch.map(result => present(result.results[0], key)));
	} catch (error) {
		if (/constraint failed: inbox_share\.(address|account_id)/i.test(String(error))) {
			throw new BizError(t('shareConflict'), 409);
		}
		throw error;
	}
}

export async function listShares({ num, size, search }: ShareListDto) {
	const key = await signingKey();
	const where = ' FROM inbox_share s WHERE owner_id = ? AND instr(address, lower(?)) > 0';
	const args = [userId(), search];
	const [rows, count] = await Promise.all([
		env().db.prepare('SELECT ' + fields + ', (' + ownership + ') AS available' + where + ' ORDER BY id DESC LIMIT ? OFFSET ?')
			.bind(env().admin, ...args, size, (num - 1) * size).all<Row & { available: number }>(),
		env().db.prepare('SELECT count(*)' + where).bind(...args).first<number>('count(*)')
	]);
	return { items: await Promise.all(rows.results.map(({ available, ...row }) =>
		available ? present(row, key) : { id: row.id, address: row.address, createdAt: row.createdAt, expiresAt: row.expiresAt, token: '' })), total: count ?? 0 };
}

export async function rotateShare(id: number, hours: number) {
	const key = await signingKey();
	const now = Date.now();
	const row = await env().db.prepare(`UPDATE inbox_share AS s SET nonce = ?, created_at = ?, expires_at = ?,
		after_id = CASE WHEN expires_at <= ? THEN COALESCE((SELECT MAX(email_id) FROM email), 0) ELSE after_id END
		WHERE s.id = ? AND s.owner_id = ? AND ` + ownership + ' RETURNING ' + fields)
		.bind(nonce(), now, now + hours * 3600000, now, id, userId(), env().admin).first<Row>();
	if (!row) throw new BizError(t('shareMissing'), 404);
	return present(row, key);
}

export async function revokeShare(id: number) {
	await env().db.prepare('DELETE FROM inbox_share WHERE id = ? AND owner_id = ?').bind(id, userId()).run();
}

function safeLinks(html: string) {
	const urls = new Set<string>();
	for (const tag of scanTags(html, (name, _, closing) => name === 'a' && !closing)) {
		const href = tag.attrs.get('href')?.trim();
		if (!href || href.length > 2048 || !/^https?:\/\//i.test(href) || !URL.canParse(href)) continue;
		const url = new URL(href);
		if (!url.username && !url.password) urls.add(url.href);
		if (urls.size === 10) break;
	}
	return [...urls];
}

interface MessageRow {
	address: string;
	expiresAt: number;
	emailId: number | null;
	sender: string;
	subject: string;
	created: string;
	code: string;
	text: string | null;
	html: string | null;
}

export async function readShare(token: string): Promise<SharedInbox | null> {
	const id = await verify(token);
	if (!id || !env().admin) return null;
	// Only envelope recipients are authoritative. Never match To/Cc headers or expose attachments.
	const { results } = await env().db.prepare(`SELECT s.address, s.expires_at AS expiresAt, e.email_id AS emailId,
		substr(e.send_email,1,320) AS sender, substr(e.subject,1,512) AS subject, e.create_time AS created, substr(e.code,1,32) AS code,
		substr(e.text,1,24000) AS text, substr(e.content,1,48000) AS html
		FROM inbox_share s LEFT JOIN email e ON e.to_email = s.address COLLATE NOCASE
			AND e.email_id > s.after_id AND e.type = 0 AND e.is_del = 0 AND e.status IN (0,7)
			AND e.account_id = s.account_id AND e.user_id = CASE WHEN s.account_id = 0 THEN 0 ELSE s.owner_id END
		WHERE s.nonce = ? AND s.expires_at > ? AND ` + ownership + ' ORDER BY e.email_id DESC LIMIT 20')
		.bind(id, Date.now(), env().admin).all<MessageRow>();
	if (!results.length) return null;
	return {
		address: results[0].address,
		expiresAt: results[0].expiresAt,
		messages: results.filter(row => row.emailId !== null).map(row => ({
			sender: row.sender || '',
			subject: row.subject || '',
			created: row.created,
			code: row.code || '',
			body: emailUtils.formatText(row.text) || emailUtils.htmlToText(row.html),
			links: safeLinks(row.html || '')
		}))
	};
}
