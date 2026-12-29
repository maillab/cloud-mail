const encoder = new TextEncoder();

const P256_PUBLIC_KEY_LENGTH = 65;
const PUSH_RECORD_SIZE = 4096;
const MAX_PUSH_PLAINTEXT_BYTES = 3993;
const PUSH_ENDPOINT_HOSTS = [
	'fcm.googleapis.com',
	'updates.push.services.mozilla.com',
	'push.services.mozilla.com',
	'web.push.apple.com'
];

export function base64UrlToBytes(value) {
	const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/');
	const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

export function bytesToBase64Url(input) {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function concatBytes(...parts) {
	const length = parts.reduce((total, part) => total + part.length, 0);
	const result = new Uint8Array(length);
	let offset = 0;
	for (const part of parts) {
		result.set(part, offset);
		offset += part.length;
	}
	return result;
}

function publicKeyFromJwk(jwk) {
	if (!jwk?.x || !jwk?.y) {
		throw new Error('Invalid P-256 key');
	}
	const x = base64UrlToBytes(jwk.x);
	const y = base64UrlToBytes(jwk.y);
	if (x.length !== 32 || y.length !== 32) {
		throw new Error('Invalid P-256 key');
	}
	return concatBytes(new Uint8Array([4]), x, y);
}

export async function generateVapidKeys() {
	const keyPair = await crypto.subtle.generateKey(
		{ name: 'ECDSA', namedCurve: 'P-256' },
		true,
		['sign', 'verify']
	);
	const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
	const storedJwk = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d };
	return {
		publicKey: bytesToBase64Url(publicKeyFromJwk(storedJwk)),
		privateKey: JSON.stringify(storedJwk)
	};
}

export async function createVapidAuthorization({
	endpoint,
	subject,
	publicKey,
	privateKey,
	now = Math.floor(Date.now() / 1000),
	expiresIn = 12 * 60 * 60
}) {
	if (!subject) {
		throw new Error('webPushInvalidSubject');
	}

	let jwk;
	try {
		jwk = JSON.parse(privateKey);
	} catch {
		throw new Error('webPushVapidMissing');
	}
	if (!jwk?.x || !jwk?.y || !jwk?.d) {
		throw new Error('webPushVapidMissing');
	}

	const signingKey = await crypto.subtle.importKey(
		'jwk',
		{ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);

	const header = { typ: 'JWT', alg: 'ES256' };
	const claims = {
		aud: new URL(endpoint).origin,
		exp: Math.floor(now) + expiresIn,
		sub: subject
	};
	const unsignedToken = `${bytesToBase64Url(encoder.encode(JSON.stringify(header)))}.${bytesToBase64Url(encoder.encode(JSON.stringify(claims)))}`;
	const signature = await crypto.subtle.sign(
		{ name: 'ECDSA', hash: 'SHA-256' },
		signingKey,
		encoder.encode(unsignedToken)
	);

	return `vapid t=${unsignedToken}.${bytesToBase64Url(new Uint8Array(signature))}, k=${publicKey}`;
}

async function hkdf({ ikm, salt, info, length }) {
	const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'HKDF', hash: 'SHA-256', salt, info },
		key,
		length * 8
	);
	return new Uint8Array(bits);
}

async function importP256PublicKey(raw) {
	if (raw.length !== P256_PUBLIC_KEY_LENGTH || raw[0] !== 4) {
		throw new Error('Invalid P-256 public key');
	}
	const jwk = {
		kty: 'EC',
		crv: 'P-256',
		x: bytesToBase64Url(raw.subarray(1, 33)),
		y: bytesToBase64Url(raw.subarray(33, 65)),
		ext: true
	};
	return crypto.subtle.importKey(
		'jwk',
		jwk,
		{ name: 'ECDH', namedCurve: 'P-256' },
		false,
		[]
	);
}

export async function encryptWebPushPayload({
	plaintext,
	p256dh,
	auth,
	salt,
	ephemeralPrivateKey,
	ephemeralPublicKeyRaw
}) {
	const plaintextBytes = typeof plaintext === 'string' ? encoder.encode(plaintext) : plaintext;
	if (plaintextBytes.length > MAX_PUSH_PLAINTEXT_BYTES) {
		throw new Error('Web Push payload is too large');
	}

	const uaPublic = typeof p256dh === 'string' ? base64UrlToBytes(p256dh) : p256dh;
	const authSecret = typeof auth === 'string' ? base64UrlToBytes(auth) : auth;
	if (uaPublic.length !== P256_PUBLIC_KEY_LENGTH || uaPublic[0] !== 4 || authSecret.length !== 16) {
		throw new Error('Invalid Web Push subscription keys');
	}

	let saltBytes;
	if (!salt) {
		saltBytes = crypto.getRandomValues(new Uint8Array(16));
	} else {
		saltBytes = typeof salt === 'string' ? base64UrlToBytes(salt) : salt;
	}
	if (saltBytes.length !== 16) {
		throw new Error('Invalid Web Push salt');
	}

	let privateKey = ephemeralPrivateKey;
	if (!privateKey) {
		const keyPair = await crypto.subtle.generateKey(
			{ name: 'ECDH', namedCurve: 'P-256' },
			true,
			['deriveBits']
		);
		privateKey = keyPair.privateKey;
	}

	const asPublic = ephemeralPublicKeyRaw
		? (typeof ephemeralPublicKeyRaw === 'string' ? base64UrlToBytes(ephemeralPublicKeyRaw) : ephemeralPublicKeyRaw)
		: publicKeyFromJwk(await crypto.subtle.exportKey('jwk', privateKey));
	if (asPublic.length !== P256_PUBLIC_KEY_LENGTH || asPublic[0] !== 4) {
		throw new Error('Invalid ephemeral public key');
	}

	const uaKey = await importP256PublicKey(uaPublic);
	const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
		{ name: 'ECDH', public: uaKey },
		privateKey,
		256
	));

	const keyInfo = concatBytes(encoder.encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic);
	const ikm = await hkdf({ ikm: ecdhSecret, salt: authSecret, info: keyInfo, length: 32 });
	const cek = await hkdf({
		ikm,
		salt: saltBytes,
		info: concatBytes(encoder.encode('Content-Encoding: aes128gcm'), new Uint8Array([0])),
		length: 16
	});
	const nonce = await hkdf({
		ikm,
		salt: saltBytes,
		info: concatBytes(encoder.encode('Content-Encoding: nonce'), new Uint8Array([0])),
		length: 12
	});

	const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
	const encrypted = new Uint8Array(await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv: nonce },
		aesKey,
		concatBytes(plaintextBytes, new Uint8Array([2]))
	));

	const header = new Uint8Array(21 + P256_PUBLIC_KEY_LENGTH);
	header.set(saltBytes, 0);
	new DataView(header.buffer).setUint32(16, PUSH_RECORD_SIZE, false);
	header[20] = P256_PUBLIC_KEY_LENGTH;
	header.set(asPublic, 21);

	return concatBytes(header, encrypted);
}

export async function buildWebPushRequest({
	subscription,
	payload,
	vapid,
	ttl = 24 * 60 * 60,
	now,
	salt,
	ephemeralPrivateKey,
	ephemeralPublicKeyRaw
}) {
	const plaintext = typeof payload === 'string' ? payload : JSON.stringify(payload);
	const body = await encryptWebPushPayload({
		plaintext,
		p256dh: subscription.p256dh,
		auth: subscription.auth,
		salt,
		ephemeralPrivateKey,
		ephemeralPublicKeyRaw
	});
	const authorization = await createVapidAuthorization({
		endpoint: subscription.endpoint,
		subject: vapid.subject,
		publicKey: vapid.publicKey,
		privateKey: vapid.privateKey,
		now
	});

	return {
		url: subscription.endpoint,
		init: {
			method: 'POST',
			headers: {
				Authorization: authorization,
				'Content-Encoding': 'aes128gcm',
				'Content-Type': 'application/octet-stream',
				TTL: String(ttl),
				Urgency: 'normal'
			},
			body
		}
	};
}

export function normalizeVapidSubject(input) {
	const value = String(input ?? '').trim();
	if (!value) {
		return '';
	}
	if (/^mailto:[^\s@]+@[^\s@]+$/i.test(value) || /^https:\/\/\S+$/i.test(value)) {
		return value;
	}
	throw new Error('webPushInvalidSubject');
}

export function normalizePushOrigin(input) {
	let url;
	try {
		url = new URL(String(input ?? ''));
	} catch {
		throw new Error('webPushInvalidOrigin');
	}
	const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
	if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) || url.username || url.password) {
		throw new Error('webPushInvalidOrigin');
	}
	return url.origin;
}

export function validatePushEndpoint(endpoint) {
	if (typeof endpoint !== 'string' || endpoint.length > 2048) {
		throw new Error('webPushInvalidEndpoint');
	}
	let url;
	try {
		url = new URL(endpoint);
	} catch {
		throw new Error('webPushInvalidEndpoint');
	}
	if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
		throw new Error('webPushInvalidEndpoint');
	}
	const host = url.hostname.toLowerCase();
	const allowed = PUSH_ENDPOINT_HOSTS.some(domain => host === domain || host.endsWith(`.${domain}`))
		|| host.endsWith('.notify.windows.com');
	if (!allowed) {
		throw new Error('webPushInvalidEndpoint');
	}
	return endpoint;
}

export async function validatePushSubscription(subscription) {
	if (!subscription || typeof subscription !== 'object') {
		throw new Error('webPushInvalidSubscription');
	}
	const endpoint = validatePushEndpoint(subscription.endpoint);
	const p256dh = subscription.keys?.p256dh;
	const auth = subscription.keys?.auth;
	if (typeof p256dh !== 'string' || typeof auth !== 'string') {
		throw new Error('webPushInvalidSubscription');
	}

	let publicBytes;
	let authBytes;
	try {
		publicBytes = base64UrlToBytes(p256dh);
		authBytes = base64UrlToBytes(auth);
		await importP256PublicKey(publicBytes);
	} catch {
		throw new Error('webPushInvalidSubscription');
	}
	if (authBytes.length !== 16) {
		throw new Error('webPushInvalidSubscription');
	}

	let expirationTime = null;
	if (subscription.expirationTime !== null && subscription.expirationTime !== undefined) {
		if (!Number.isFinite(subscription.expirationTime) || subscription.expirationTime < 0) {
			throw new Error('webPushInvalidSubscription');
		}
		expirationTime = Math.floor(subscription.expirationTime);
	}

	return { endpoint, p256dh, auth, expirationTime };
}
