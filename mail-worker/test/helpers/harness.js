// Shared fakes for request-level security tests. Nothing here talks to a real
// Cloudflare resource: KV and D1 are in-memory stand-ins.
import jwtUtils from '../../src/utils/jwt-utils.js';

export const TEST_SECRET = 'unit-test-signing-secret-0123456789abcdef';

export function fakeKv(initial = {}) {
	const store = new Map(Object.entries(initial));
	return {
		store,
		async get(key, opts) {
			const v = store.get(key);
			if (v === undefined) return null;
			return opts?.type === 'json' ? JSON.parse(v) : v;
		},
		async put(key, value) { store.set(key, String(value)); },
		async delete(key) { store.delete(key); }
	};
}

export const ctx = { waitUntil() {}, passThroughOnException() {} };

// Issues a real signed session token and the matching KV session record, so
// the production middleware accepts the request exactly as it would live.
export async function signIn(env, userId, { scope = 'full', tokenId = `tok-${userId}` } = {}) {
	const jwt = await jwtUtils.generateToken({ env }, { userId, token: tokenId, gen: 1 });
	await env.kv.put(`auth-uid:${userId}`, JSON.stringify({
		tokens: [tokenId],
		user: { userId, email: `user${userId}@example.com` },
		scope,
		refreshTime: new Date().toISOString()
	}));
	return jwt;
}
