import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	settingQuery: vi.fn(),
	userSelectById: vi.fn(),
	userSelectByEmailIncludeDel: vi.fn(),
	issueToken: vi.fn(),
	orm: vi.fn(),
	generateRegistrationOptions: vi.fn(),
	verifyRegistrationResponse: vi.fn(),
	generateAuthenticationOptions: vi.fn(),
	verifyAuthenticationResponse: vi.fn(),
}));

vi.mock('../src/service/setting-service', () => ({
	default: { query: mocks.settingQuery },
}));

vi.mock('../src/service/user-service', () => ({
	default: {
		selectById: mocks.userSelectById,
		selectByEmailIncludeDel: mocks.userSelectByEmailIncludeDel,
	},
}));

vi.mock('../src/service/login-service', () => ({
	default: { issueToken: mocks.issueToken },
}));

vi.mock('../src/entity/orm', () => ({
	default: mocks.orm,
}));

vi.mock('@simplewebauthn/server', () => ({
	generateRegistrationOptions: mocks.generateRegistrationOptions,
	verifyRegistrationResponse: mocks.verifyRegistrationResponse,
	generateAuthenticationOptions: mocks.generateAuthenticationOptions,
	verifyAuthenticationResponse: mocks.verifyAuthenticationResponse,
}));

import passkeyService, { base64urlToBytes, bytesToBase64url } from '../src/service/passkey-service';
import KvConst from '../src/const/kv-const';
import { isDel, settingConst, userConst } from '../src/const/entity-const';

function createKv() {
	const store = new Map();
	return {
		store,
		put: vi.fn(async (key, value) => {
			store.set(key, value);
		}),
		get: vi.fn(async (key, opts) => {
			if (!store.has(key)) return null;
			const raw = store.get(key);
			return opts?.type === 'json' ? JSON.parse(raw) : raw;
		}),
		delete: vi.fn(async (key) => {
			store.delete(key);
		}),
	};
}

function createContext({ origin = 'https://mail.example.com', url = 'https://mail.example.com/passkey/test', kv = createKv() } = {}) {
	return {
		env: { kv, db: {} },
		req: {
			url,
			header: (name) => (name === 'Origin' ? origin : undefined),
		},
		get: vi.fn(() => 'en'),
	};
}

function createDbMock({ getResult = null, allResult = [], returningGetResult = null, returningAllResult = null } = {}) {
	const run = vi.fn(async () => ({ success: true }));
	const get = vi.fn(async () => getResult);
	const all = vi.fn(async () => allResult);
	const returning = vi.fn(() => ({
		get: vi.fn(async () => returningGetResult),
		all: vi.fn(async () => returningAllResult),
	}));
	const where = vi.fn(() => ({
		get,
		all,
		run,
		returning,
		orderBy: vi.fn(() => ({ all })),
	}));
	const innerJoin = vi.fn(() => ({ where }));
	const from = vi.fn(() => ({ where, innerJoin }));
	const set = vi.fn(() => ({ where }));
	const values = vi.fn(() => ({ returning, run }));

	return {
		select: vi.fn(() => ({ from })),
		insert: vi.fn(() => ({ values })),
		update: vi.fn(() => ({ set })),
		delete: vi.fn(() => ({ where })),
		_spies: { run, get, all, set, values, where, returning },
	};
}

describe('passkey-service', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.settingQuery.mockResolvedValue({
			title: 'Cloud Mail',
			passkeySwitch: settingConst.passkeySwitch.OPEN,
		});
	});

	it('round-trips base64url bytes cleanly', () => {
		const original = new Uint8Array([0, 1, 2, 62, 63, 250, 251, 255]);
		const encoded = bytesToBase64url(original);
		expect(encoded).not.toMatch(/[+/=]/);
		expect(Array.from(base64urlToBytes(encoded))).toEqual(Array.from(original));
	});

	it('blocks all operations server-side when passkeySwitch is closed (default)', async () => {
		mocks.settingQuery.mockResolvedValue({
			title: 'Cloud Mail',
			passkeySwitch: settingConst.passkeySwitch.CLOSE,
		});
		const c = createContext();

		await expect(passkeyService.list(c, 1)).rejects.toMatchObject({ code: 403 });
		await expect(passkeyService.generateRegisterOptions(c, 1)).rejects.toMatchObject({ code: 403 });
		await expect(passkeyService.verifyRegister(c, 1, {})).rejects.toMatchObject({ code: 403 });
		await expect(passkeyService.generateLoginOptions(c, {})).rejects.toMatchObject({ code: 403 });
		await expect(passkeyService.verifyLogin(c, {})).rejects.toMatchObject({ code: 403 });
		await expect(passkeyService.rename(c, 1, { passkeyId: 1, name: 'Key' })).rejects.toMatchObject({ code: 403 });
		await expect(passkeyService.delete(c, 1, 1)).rejects.toMatchObject({ code: 403 });
	});

	it('derives rpID and expectedOrigin from Origin header and rejects invalid Origin', () => {
		const c = createContext({ origin: 'https://custom.domain.dev' });
		expect(passkeyService.getRpConfig(c, { title: 'My Mail' })).toEqual({
			rpName: 'My Mail',
			rpID: 'custom.domain.dev',
			expectedOrigin: 'https://custom.domain.dev',
		});

		const badCtx = createContext({ origin: 'not-a-valid-url' });
		expect(() => passkeyService.getRpConfig(badCtx, {})).toThrow();
	});

	it('stores challenges in KV with 300s TTL and deletes them on first consume (prevents replay)', async () => {
		const kv = createKv();
		const c = createContext({ kv });

		const challengeId = await passkeyService.storeChallenge(c, {
			type: 'login',
			challenge: 'abc-challenge',
			rpID: 'mail.example.com',
			origin: 'https://mail.example.com',
		});

		expect(kv.put).toHaveBeenCalledWith(
			KvConst.PASSKEY_CHALLENGE + challengeId,
			expect.any(String),
			{ expirationTtl: 300 }
		);

		const first = await passkeyService.consumeChallenge(c, challengeId, 'login');
		expect(first.challenge).toBe('abc-challenge');
		expect(kv.delete).toHaveBeenCalledWith(KvConst.PASSKEY_CHALLENGE + challengeId);

		// Replay must fail
		await expect(passkeyService.consumeChallenge(c, challengeId, 'login')).rejects.toMatchObject({ code: 400 });
	});

	it('rejects challenge consumption for wrong type or wrong userId', async () => {
		const kv = createKv();
		const c = createContext({ kv });

		const id1 = await passkeyService.storeChallenge(c, { type: 'register', userId: 10, challenge: 'c1' });
		await expect(passkeyService.consumeChallenge(c, id1, 'login')).rejects.toMatchObject({ code: 400 });

		const id2 = await passkeyService.storeChallenge(c, { type: 'register', userId: 10, challenge: 'c2' });
		await expect(passkeyService.consumeChallenge(c, id2, 'register', 99)).rejects.toMatchObject({ code: 400 });
	});

	it('returns empty allowCredentials for unknown email to avoid user enumeration', async () => {
		const c = createContext();
		mocks.userSelectByEmailIncludeDel.mockResolvedValue(null);
		mocks.generateAuthenticationOptions.mockResolvedValue({ challenge: 'login-ch', allowCredentials: [] });

		const res = await passkeyService.generateLoginOptions(c, { email: 'nobody@example.com' });
		expect(res.challengeId).toBeTruthy();
		expect(mocks.generateAuthenticationOptions).toHaveBeenCalledWith(
			expect.objectContaining({
				rpID: 'mail.example.com',
				allowCredentials: [],
			})
		);
	});

	it('verifies login, updates counter, and reuses loginService.issueToken', async () => {
		const kv = createKv();
		const c = createContext({ kv });
		const challengeId = await passkeyService.storeChallenge(c, {
			type: 'login',
			challenge: 'login-ch',
			rpID: 'mail.example.com',
			origin: 'https://mail.example.com',
		});

		const userRow = {
			userId: 7,
			email: 'alice@example.com',
			isDel: isDel.NORMAL,
			status: userConst.status.NORMAL,
		};
		const db = createDbMock({
			getResult: {
				passkeyId: 42,
				credentialId: 'cred-1',
				publicKey: bytesToBase64url(new Uint8Array([1, 2, 3, 4])),
				counter: 3,
				transports: '["internal"]',
				user: userRow,
			},
		});
		mocks.orm.mockReturnValue(db);
		mocks.verifyAuthenticationResponse.mockResolvedValue({
			verified: true,
			authenticationInfo: { newCounter: 4 },
		});
		mocks.issueToken.mockResolvedValue('jwt-token-123');

		const token = await passkeyService.verifyLogin(c, {
			challengeId,
			response: { id: 'cred-1' },
		});

		expect(token).toBe('jwt-token-123');
		expect(db._spies.set).toHaveBeenCalledWith(expect.objectContaining({ counter: 4 }));
		expect(mocks.issueToken).toHaveBeenCalledWith(c, userRow);
	});

	it('rejects duplicate credentialId during verifyRegister', async () => {
		const kv = createKv();
		const c = createContext({ kv });
		const challengeId = await passkeyService.storeChallenge(c, {
			type: 'register',
			userId: 7,
			challenge: 'reg-ch',
			rpID: 'mail.example.com',
			origin: 'https://mail.example.com',
		});

		mocks.verifyRegistrationResponse.mockResolvedValue({
			verified: true,
			registrationInfo: {
				credential: {
					id: 'dup-cred',
					publicKey: new Uint8Array([9, 8, 7]),
					counter: 0,
					transports: ['internal'],
				},
			},
		});

		const db = createDbMock({ getResult: { passkeyId: 1 } });
		mocks.orm.mockReturnValue(db);

		await expect(
			passkeyService.verifyRegister(c, 7, { challengeId, response: { response: {} }, name: 'MacBook' })
		).rejects.toMatchObject({ code: 409 });
	});

	it('rejects rename/delete when passkey does not belong to current user', async () => {
		const c = createContext();
		const db = createDbMock({ returningGetResult: null });
		mocks.orm.mockReturnValue(db);

		await expect(passkeyService.rename(c, 1, { passkeyId: 99, name: 'New Name' })).rejects.toMatchObject({ code: 404 });
		await expect(passkeyService.delete(c, 1, 99)).rejects.toMatchObject({ code: 404 });
	});
});
