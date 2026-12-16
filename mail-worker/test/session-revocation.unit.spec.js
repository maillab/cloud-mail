import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ctx, fakeKv, signIn, TEST_SECRET } from './helpers/harness.js';
import jwtUtils from '../src/utils/jwt-utils.js';
import constant from '../src/const/constant.js';

// ---- in-memory D1 that understands only the user_session statements we use ----
function fakeDb() {
	const sessions = []; // { id, user_id, token_id, revoked_at, revoked_reason }
	const run = (sql, v) => {
		const s = sql.replace(/\s+/g, ' ').trim();
		if (s.startsWith('UPDATE user_session SET revoked_at')) {
			const [reason, userId, tokenId] = v;
			const exceptMode = s.includes('token_id !=');
			const exactMode = s.includes('AND token_id = ?');
			for (const r of sessions) {
				if (r.user_id !== userId || r.revoked_at) continue;
				if (exactMode && r.token_id !== tokenId) continue;
				if (exceptMode && r.token_id === tokenId) continue;
				r.revoked_at = 'now';
				r.revoked_reason = reason;
			}
		}
	};
	return {
		sessions,
		prepare(sql) {
			const s = sql.replace(/\s+/g, ' ').trim();
			return {
				bind: (...v) => ({
					first: async () => {
						if (s.includes('token_id = ? AND revoked_at IS NOT NULL')) {
							return sessions.find(r => r.token_id === v[0] && r.revoked_at) || null;
						}
						if (s.includes('user_id = ? AND token_id = ? AND revoked_at IS NULL')) {
							return sessions.find(r => r.user_id === v[0] && r.token_id === v[1] && !r.revoked_at) || null;
						}
						return null;
					},
					run: async () => { run(sql, v); return { meta: { changes: 1 } }; },
					all: async () => ({ results: [] })
				})
			};
		}
	};
}

const liveUser = { value: null };
vi.mock('../src/service/perm-service.js', () => ({ default: { userPermKeys: async () => [] } }));
vi.mock('../src/service/audit-service.js', () => ({ default: { log: async () => {} } }));
vi.mock('../src/service/user-service.js', async (importActual) => {
	const actual = await importActual();
	return { default: { ...actual.default, selectById: async () => liveUser.value, updateUserInfo: async () => {} } };
});
vi.mock('../src/entity/orm.js', () => {
	const chain = { update: () => chain, set: () => chain, where: () => chain, run: async () => ({}), select: () => chain, from: () => chain, get: async () => null };
	return { default: () => chain };
});

const { default: app } = await import('../src/hono/hono.js');
await import('../src/security/security.js');
const { default: userService } = await import('../src/service/user-service.js');
const { default: loginService } = await import('../src/service/login-service.js');
app.get('/whoami', (c) => c.json({ ok: true }));

let env;
const USER = 21;

function addSession(token) {
	env.db.sessions.push({ id: env.db.sessions.length + 1, user_id: USER, token_id: token, revoked_at: null });
}
async function whoami(jwt) {
	const res = await app.request('/whoami', { headers: { authorization: jwt } }, env, ctx);
	return res.json();
}
// KV is eventually consistent and entries can be evicted; the middleware then
// leans on D1. This is the window the old code left open.
const evictKv = () => env.kv.delete(`auth-uid:${USER}`);

beforeEach(() => {
	env = { kv: fakeKv(), db: fakeDb(), jwt_secret: TEST_SECRET };
	liveUser.value = { userId: USER, email: 'u@example.com', isDel: 0, status: 0, onboardingCompletedAt: 'x' };
});

describe('sessions end when they are supposed to', () => {
	it('baseline: a live session works, even when KV has lost it (D1 fallback intact)', async () => {
		const jwt = await signIn(env, USER, { tokenId: 'a' });
		addSession('a');
		await evictKv();
		expect((await whoami(jwt)).ok).toBe(true);
	});

	it('logout ends the session durably: the token is rejected even after KV is wiped', async () => {
		const jwt = await signIn(env, USER, { tokenId: 'a' });
		addSession('a');
		expect((await whoami(jwt)).ok).toBe(true);

		const c = { env, req: { header: () => jwt }, get: () => undefined };
		await loginService.logout(c, USER);
		await evictKv();

		expect((await whoami(jwt)).code).toBe(401);
		expect(env.db.sessions[0].revoked_reason).toBe('logout');
	});

	it('suspending an account ends every session, including ones KV has forgotten', async () => {
		const jwt = await signIn(env, USER, { tokenId: 'a' });
		addSession('a');
		addSession('b');
		await userService.setStatus({ env, req: { header: () => jwt }, get: () => undefined }, { userId: USER, status: 1 });
		expect(env.db.sessions.every(s => s.revoked_at)).toBe(true);
		await evictKv();
		expect((await whoami(jwt)).code).toBe(401);
	});

	it('refuses a suspended account even if its session row was never revoked', async () => {
		const jwt = await signIn(env, USER, { tokenId: 'a' });
		addSession('a');
		await evictKv();
		liveUser.value = { ...liveUser.value, status: 1 };
		expect((await whoami(jwt)).code).toBe(401);
	});

	it('an administrator setting a new password signs the member out everywhere', async () => {
		const jwt = await signIn(env, USER, { tokenId: 'a' });
		addSession('a');
		await userService.setPwd({ env, req: { header: () => jwt }, get: (k) => (k === 'user' ? { userId: 1 } : undefined) }, { userId: USER, password: 'a-new-long-password' });
		await evictKv();
		expect((await whoami(jwt)).code).toBe(401);
	});

	it('changing your own password keeps this device and ends the others', async () => {
		const mine = await signIn(env, USER, { tokenId: 'mine' });
		const other = await jwtUtils.generateSessionToken({ env }, { userId: USER, token: 'other', gen: 1 });
		addSession('mine');
		addSession('other');
		const c = { env, req: { header: () => mine }, get: (k) => (k === 'user' ? { userId: USER } : undefined) };
		await userService.resetPassword(c, { password: 'a-new-long-password' }, USER);
		await evictKv();
		expect((await whoami(other)).code).toBe(401);
		expect((await whoami(mine)).ok).toBe(true);
	});
});

describe('session tokens expire', () => {
	it('newly issued session tokens carry an expiry equal to the session lifetime', async () => {
		const jwt = await jwtUtils.generateSessionToken({ env: { jwt_secret: TEST_SECRET } }, { userId: 1, token: 't', gen: 1 });
		const payload = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
		expect(payload.exp - payload.iat).toBe(constant.TOKEN_EXPIRE);
	});

	it('an already-expired token is rejected', async () => {
		const expired = await jwtUtils.generateToken({ env }, { userId: USER, token: 'a', gen: 1 }, -10);
		await env.kv.put(`auth-uid:${USER}`, JSON.stringify({ tokens: ['a'], user: { userId: USER }, scope: 'full', refreshTime: new Date().toISOString() }));
		expect((await whoami(expired)).code).toBe(401);
	});

	async function legacyToken(ageSeconds) {
		// A token minted by the old code: signed, no `exp`, only `iat`.
		const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
		const iat = Math.floor(Date.now() / 1000) - ageSeconds;
		const body = btoa(JSON.stringify({ userId: USER, token: 'a', gen: 1, iat })).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
		const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(TEST_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
		const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${body}`)));
		const sigB64 = btoa(String.fromCharCode(...sig)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
		return `${header}.${body}.${sigB64}`;
	}

	it('keeps signed-in members signed in: a recent no-exp token still works', async () => {
		await env.kv.put(`auth-uid:${USER}`, JSON.stringify({ tokens: ['a'], user: { userId: USER }, scope: 'full', refreshTime: new Date().toISOString() }));
		expect((await whoami(await legacyToken(3 * 86400))).ok).toBe(true);
	});

	it('but a no-exp token older than the session lifetime is finally rejected', async () => {
		await env.kv.put(`auth-uid:${USER}`, JSON.stringify({ tokens: ['a'], user: { userId: USER }, scope: 'full', refreshTime: new Date().toISOString() }));
		addSession('a');
		expect((await whoami(await legacyToken(constant.TOKEN_EXPIRE + 3600))).code).toBe(401);
	});
});
