import test from 'node:test';
import assert from 'node:assert/strict';
import {
	base64UrlToBytes,
	buildWebPushRequest,
	bytesToBase64Url,
	createVapidAuthorization,
	encryptWebPushPayload,
	generateVapidKeys,
	normalizePushOrigin,
	normalizeVapidSubject,
	validatePushEndpoint,
	validatePushSubscription
} from '../src/utils/web-push-crypto.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

test('matches the RFC 8291 aes128gcm encryption example', async () => {
	const uaPublic = base64UrlToBytes('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4');
	const asPublic = base64UrlToBytes('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
	const asPublicB64 = bytesToBase64Url(asPublic);
	const ephemeralPrivateKey = await crypto.subtle.importKey(
		'jwk',
		{
			kty: 'EC',
			crv: 'P-256',
			x: bytesToBase64Url(asPublic.subarray(1, 33)),
			y: bytesToBase64Url(asPublic.subarray(33, 65)),
			d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'
		},
		{ name: 'ECDH', namedCurve: 'P-256' },
		false,
		['deriveBits']
	);

	const body = await encryptWebPushPayload({
		plaintext: 'When I grow up, I want to be a watermelon',
		p256dh: bytesToBase64Url(uaPublic),
		auth: 'BTBZMqHH6r4Tts7J_aSIgg',
		salt: 'DGv6ra1nlYgDCS1FRnbzlw',
		ephemeralPrivateKey,
		ephemeralPublicKeyRaw: asPublicB64
	});

	const expected = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN';
	assert.equal(bytesToBase64Url(body), expected);
});

test('generates VAPID keys and signs a verifiable ES256 token', async () => {
	const keys = await generateVapidKeys();
	assert.doesNotMatch(keys.privateKey, /"key_ops"/);
	const endpoint = 'https://fcm.googleapis.com/fcm/send/test-endpoint';
	const now = 1_700_000_000;
	const authorization = await createVapidAuthorization({
		endpoint,
		subject: 'mailto:admin@example.com',
		publicKey: keys.publicKey,
		privateKey: keys.privateKey,
		now
	});
	const match = /^vapid t=([^,]+), k=(.+)$/.exec(authorization);
	assert.ok(match);
	assert.equal(match[2], keys.publicKey);

	const [header, payload, signature] = match[1].split('.');
	assert.deepEqual(JSON.parse(decoder.decode(base64UrlToBytes(header))), { typ: 'JWT', alg: 'ES256' });
	assert.deepEqual(JSON.parse(decoder.decode(base64UrlToBytes(payload))), {
		aud: 'https://fcm.googleapis.com',
		exp: now + 12 * 60 * 60,
		sub: 'mailto:admin@example.com'
	});

	const publicRaw = base64UrlToBytes(keys.publicKey);
	const verifyKey = await crypto.subtle.importKey(
		'jwk',
		{
			kty: 'EC',
			crv: 'P-256',
			x: bytesToBase64Url(publicRaw.subarray(1, 33)),
			y: bytesToBase64Url(publicRaw.subarray(33, 65)),
			ext: true
		},
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['verify']
	);
	const valid = await crypto.subtle.verify(
		{ name: 'ECDSA', hash: 'SHA-256' },
		verifyKey,
		base64UrlToBytes(signature),
		encoder.encode(`${header}.${payload}`)
	);
	assert.equal(valid, true);
});

test('builds a Web Push POST request with the standard headers', async () => {
	const keys = await generateVapidKeys();
	const request = await buildWebPushRequest({
		subscription: {
			endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint',
			p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
			auth: 'BTBZMqHH6r4Tts7J_aSIgg'
		},
		payload: { type: 'new_mail', title: 'Hello', body: 'World' },
		vapid: { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: 'mailto:admin@example.com' },
		now: 1_700_000_000
	});

	assert.equal(request.url, 'https://fcm.googleapis.com/fcm/send/test-endpoint');
	assert.equal(request.init.method, 'POST');
	assert.equal(request.init.headers['Content-Encoding'], 'aes128gcm');
	assert.equal(request.init.headers['Content-Type'], 'application/octet-stream');
	assert.equal(request.init.headers.TTL, '86400');
	assert.match(request.init.headers.Authorization, /^vapid t=.+, k=.+$/);
	const body = request.init.body;
	assert.equal(body[20], 65);
	assert.equal(new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(16, false), 4096);
});

test('validates push endpoints, origins, subjects, and subscriptions', async () => {
	assert.equal(validatePushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), 'https://fcm.googleapis.com/fcm/send/abc');
	assert.equal(validatePushEndpoint('https://web.push.apple.com/abc'), 'https://web.push.apple.com/abc');
	assert.equal(validatePushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=abc'), 'https://wns2-par02p.notify.windows.com/w/?token=abc');
	assert.throws(() => validatePushEndpoint('http://fcm.googleapis.com/fcm/send/abc'), /webPushInvalidEndpoint/);
	assert.throws(() => validatePushEndpoint('https://example.com/push'), /webPushInvalidEndpoint/);
	assert.throws(() => validatePushEndpoint('https://user@fcm.googleapis.com/fcm/send/abc'), /webPushInvalidEndpoint/);

	assert.equal(normalizePushOrigin('https://mail.example.com/path'), 'https://mail.example.com');
	assert.equal(normalizePushOrigin('http://localhost:3001'), 'http://localhost:3001');
	assert.throws(() => normalizePushOrigin('http://mail.example.com'), /webPushInvalidOrigin/);

	assert.equal(normalizeVapidSubject(' mailto:admin@example.com '), 'mailto:admin@example.com');
	assert.equal(normalizeVapidSubject('https://mail.example.com'), 'https://mail.example.com');
	assert.throws(() => normalizeVapidSubject('admin@example.com'), /webPushInvalidSubject/);

	const subscription = await validatePushSubscription({
		endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
		expirationTime: null,
		keys: {
			p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
			auth: 'BTBZMqHH6r4Tts7J_aSIgg'
		}
	});
	assert.equal(subscription.expirationTime, null);
	await assert.rejects(() => validatePushSubscription({
		endpoint: 'https://example.com/push',
		keys: { p256dh: 'bad', auth: 'bad' }
	}), /webPushInvalidEndpoint/);
	await assert.rejects(() => validatePushSubscription({
		endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
		keys: { p256dh: 'bad', auth: 'bad' }
	}), /webPushInvalidSubscription/);
});
