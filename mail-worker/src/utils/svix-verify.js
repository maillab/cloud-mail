// Verifies Svix-style webhook signatures (used by Resend).
//
// signed content = `${svix-id}.${svix-timestamp}.${raw body}`
// signature      = base64(HMAC-SHA256(key, signed content)), key = base64 of the
//                  secret after its `whsec_` prefix.
// The svix-signature header may carry several space separated `v1,<sig>` values
// (during secret rotation); any one matching is enough.

const encoder = new TextEncoder();
const TOLERANCE_SECONDS = 5 * 60;

function fromBase64(value) {
	const raw = atob(value);
	const bytes = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return bytes;
}

function toBase64(buffer) {
	return btoa(String.fromCharCode(...new Uint8Array(buffer)));
}

function constantTimeEqual(a, b) {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function signSvixPayload(secret, id, timestamp, body) {
	const keyBytes = fromBase64(String(secret).replace(/^whsec_/, ''));
	const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${id}.${timestamp}.${body}`));
	return toBase64(signature);
}

// Returns true only for a fresh, correctly signed request.
export async function verifySvixSignature({ secret, id, timestamp, signatureHeader, body, now = Date.now() }) {
	if (!secret || !id || !timestamp || !signatureHeader || typeof body !== 'string') return false;

	const ts = Number(timestamp);
	if (!Number.isFinite(ts)) return false;
	if (Math.abs(Math.floor(now / 1000) - ts) > TOLERANCE_SECONDS) return false;

	let expected;
	try {
		expected = await signSvixPayload(secret, id, timestamp, body);
	} catch {
		return false;
	}

	return String(signatureHeader).split(' ').some(part => {
		const [version, sig] = part.split(',');
		return version === 'v1' && Boolean(sig) && constantTimeEqual(sig, expected);
	});
}
