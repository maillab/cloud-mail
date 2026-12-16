// Credentials kept in the `setting` row are write-only through the API.
//
// A read returns only whether a value exists (a fixed placeholder, never any
// part of the real value: even a short prefix of a token helps an attacker and
// is shown to everyone who can open settings). A write that sends the
// placeholder, or nothing, leaves the stored value untouched, so the settings
// screen can be re-saved without wiping credentials it was never shown.

export const SECRET_MASK = '********';

// Flat settings columns that hold credentials.
export const SECRET_FIELDS = [
	'secretKey',            // Cloudflare Turnstile secret
	's3AccessKey',
	's3SecretKey',
	'tgBotToken',
	'webhookSecret',
	'linuxdoClientSecret',
	'githubClientSecret',
	'googleClientSecret'
];

export function isMaskedOrBlank(value) {
	if (value === undefined || value === null) return true;
	const text = String(value).trim();
	return text === '' || text === SECRET_MASK || /\*{4,}/.test(text);
}

// Copy of a settings row that is safe to send to a browser.
export function maskSettingSecrets(row) {
	const safe = { ...row };
	for (const field of SECRET_FIELDS) {
		safe[field] = row[field] ? SECRET_MASK : null;
	}
	const tokens = row.resendTokens || {};
	safe.resendTokens = Object.fromEntries(
		Object.entries(tokens).filter(([, v]) => v).map(([domain]) => [domain, SECRET_MASK])
	);
	return safe;
}

// Drops secret fields the caller did not actually change. `clearSecrets` is the
// explicit way to remove one.
export function applySecretWrites(params, existing) {
	const next = { ...params };
	const clear = new Set(Array.isArray(params.clearSecrets) ? params.clearSecrets : []);
	delete next.clearSecrets;

	for (const field of SECRET_FIELDS) {
		if (clear.has(field)) {
			next[field] = '';
		} else if (field in next && isMaskedOrBlank(next[field])) {
			delete next[field];
		}
	}

	if (next.resendTokens && typeof next.resendTokens === 'object') {
		const merged = { ...(existing.resendTokens || {}) };
		for (const [domain, token] of Object.entries(next.resendTokens)) {
			if (isMaskedOrBlank(token)) {
				// blank means "remove", mask means "unchanged"
				if (token === '' || token === null) merged[domain] = '';
				continue;
			}
			merged[domain] = token;
		}
		next.resendTokens = merged;
	}
	return next;
}
