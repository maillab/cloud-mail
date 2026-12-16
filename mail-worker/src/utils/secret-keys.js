// Purpose-separated secrets.
//
// `jwt_secret` signs session tokens and nothing else going forward. Stored
// credentials (authenticator seeds, provider secrets) and the image proxy each
// get their own Worker secret, so a leak of one does not unlock the others.
//
// Existing deployments keep working: every dedicated secret falls back to the
// legacy `jwt_secret` / `jwt_secret_previous` for READING data that was written
// before the split. New writes always use the first (dedicated) key, and
// stored credentials are re-encrypted under it the next time they are used.

const present = (list) => [...new Set(list.filter(value => typeof value === 'string' && value.length > 0))];

// Keys for encrypting stored credentials. Index 0 is the only key used to write.
export function encryptionKeys(env) {
	return present([env.encryption_key, env.encryption_key_previous, env.jwt_secret, env.jwt_secret_previous]);
}

// Keys for signing image-proxy links. Index 0 signs; all are accepted on verify
// because proxy links live for one hour.
export function proxyKeys(env) {
	return present([env.proxy_signing_key, env.jwt_secret]);
}

export const MIN_DEDICATED_SECRET_LENGTH = 32;

export function constantTimeEqual(a, b) {
	const left = String(a ?? '');
	const right = String(b ?? '');
	let diff = left.length ^ right.length;
	const length = Math.max(left.length, right.length);
	for (let i = 0; i < length; i++) {
		diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
	}
	return diff === 0;
}
