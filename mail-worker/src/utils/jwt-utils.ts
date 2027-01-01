import { env, request } from '../hono/context';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const base64url = (input: ArrayBuffer | Uint8Array) => {
	const str = btoa(String.fromCharCode(...new Uint8Array(input)));
	return str.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
};

const base64urlDecode = (str: string) => {
	str = str.replace(/-/g, '+').replace(/_/g, '/');
	while (str.length % 4) str += '=';
	return Uint8Array.from(atob(str), c => c.charCodeAt(0));
};

// importKey 收到空密钥只会抛 "Imported HMAC key length (0)..."，看不出是 jwt_secret
// 没配；verifyToken 又把这条错误吞成“登录失效”。这里先给出能直接行动的报错。
const secretOf = () => {
	const secret = env().jwt_secret;
	if (typeof secret !== 'string' || secret.trim() === '') {
		throw new BizError(t('jwtSecretNotConfigured'), 500);
	}
	return secret;
};

const jwtUtils = {
	async getToken() {
		const jwt = request()?.header(constant.TOKEN_HEADER);
		const result = await this.verifyToken(jwt);
		return result?.token;
	},

	async generateToken(payload: Record<string, unknown>, expiresInSeconds?: number) {
		const secret = secretOf();

		const header = {
			alg: 'HS256',
			typ: 'JWT'
		};

		const now = Math.floor(Date.now() / 1000);
		const exp = expiresInSeconds ? now + expiresInSeconds : undefined;

		const fullPayload = {
			...payload,
			iat: now,
			...(exp ? { exp } : {})
		};

		const headerStr = base64url(encoder.encode(JSON.stringify(header)));
		const payloadStr = base64url(encoder.encode(JSON.stringify(fullPayload)));
		const data = `${headerStr}.${payloadStr}`;

		const key = await crypto.subtle.importKey(
			'raw',
			encoder.encode(secret),
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign']
		);

		const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
		const signatureStr = base64url(signature);

		return `${data}.${signatureStr}`;
	},

	async verifyToken(token?: string) {
		if (!token) return null;
		const secret = secretOf();
		try {
			const [headerB64, payloadB64, signatureB64] = token.split('.');

			if (!headerB64 || !payloadB64 || !signatureB64) return null;

			const data = `${headerB64}.${payloadB64}`;
			const key = await crypto.subtle.importKey(
				'raw',
				encoder.encode(secret),
				{ name: 'HMAC', hash: 'SHA-256' },
				false,
				['verify']
			);

			const valid = await crypto.subtle.verify(
				'HMAC',
				key,
				base64urlDecode(signatureB64),
				encoder.encode(data)
			);

			if (!valid) return null;

			const payloadJson = decoder.decode(base64urlDecode(payloadB64));
			const payload = JSON.parse(payloadJson);

			const now = Math.floor(Date.now() / 1000);
			if (payload.exp && payload.exp < now) return null;

			return payload;

		} catch (err) {
			console.log(err)
			return null;
		}
	}
};

export default jwtUtils;
