import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ctx, fakeKv, signIn, TEST_SECRET } from './helpers/harness.js';

const permKeys = { value: [] };
const calls = { resetPassword: 0, resetMfa: 0 };

vi.mock('../src/service/perm-service.js', () => ({
	default: { userPermKeys: async () => permKeys.value }
}));
vi.mock('../src/service/audit-service.js', () => ({ default: { log: async () => {} } }));
vi.mock('../src/service/user-service.js', () => ({
	default: {
		selectById: async (c, id) => ({ userId: id, email: `user${id}@example.com`, isDel: 0, status: 0, onboardingCompletedAt: 'x' }),
		updateUserInfo: async () => {}
	}
}));
vi.mock('../src/service/security-service.js', () => ({
	default: {
		isSessionRevoked: async () => false,
		touchSession: async () => {},
		mfaSecret: async () => 'JBSWY3DPEHPK3PXP',
		assertNotLastSecurityAdmin: async () => {},
		adminResetPassword: async () => { calls.resetPassword++; return 'Temp-Password-123'; },
		adminResetMfa: async () => { calls.resetMfa++; }
	}
}));
vi.mock('../src/utils/totp-utils.js', () => ({ default: { verifyTotp: async () => true } }));

const { default: app } = await import('../src/hono/hono.js');
await import('../src/security/security.js');
await import('../src/api/security-api.js');

let env;
let jwt;

async function post(path, body) {
	const res = await app.request(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization: jwt },
		body: JSON.stringify(body)
	}, env, ctx);
	return res.json();
}

beforeEach(async () => {
	env = { kv: fakeKv(), jwt_secret: TEST_SECRET, db: {} };
	jwt = await signIn(env, 7);
	calls.resetPassword = 0;
	calls.resetMfa = 0;
});

describe('member security resets require explicit permission', () => {
	it('denies POST /user/resetPassword to an ordinary member and changes nothing', async () => {
		permKeys.value = ['email:send', 'email:query'];
		const body = await post('/user/resetPassword', { userId: 1 });
		expect(body.code).toBe(403);
		expect(body.data?.temporaryPassword).toBeUndefined();
		expect(calls.resetPassword).toBe(0);
	});

	it('denies POST /user/resetMfa to an ordinary member and changes nothing', async () => {
		permKeys.value = ['email:send', 'email:query'];
		const body = await post('/user/resetMfa', { userId: 1, reason: 'lost phone', stepUpCode: '123456' });
		expect(body.code).toBe(403);
		expect(calls.resetMfa).toBe(0);
	});

	it('does not accept the wrong reset permission for the other action', async () => {
		permKeys.value = ['user:reset-mfa'];
		expect((await post('/user/resetPassword', { userId: 1 })).code).toBe(403);
		permKeys.value = ['user:reset-password'];
		expect((await post('/user/resetMfa', { userId: 1, reason: 'lost phone', stepUpCode: '1' })).code).toBe(403);
		expect(calls.resetPassword + calls.resetMfa).toBe(0);
	});

	it('still lets a holder of the dedicated permission perform the reset', async () => {
		permKeys.value = ['user:reset-password'];
		const body = await post('/user/resetPassword', { userId: 1 });
		expect(body.code).toBe(200);
		expect(body.data.temporaryPassword).toBe('Temp-Password-123');
		expect(calls.resetPassword).toBe(1);
	});

	it('refuses to let a member reset their own password through the admin route without the permission', async () => {
		permKeys.value = [];
		const body = await post('/user/resetPassword', { userId: 7 });
		expect(body.code).toBe(403);
		expect(calls.resetPassword).toBe(0);
	});
});
