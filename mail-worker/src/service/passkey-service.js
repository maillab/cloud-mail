import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse
} from '@simplewebauthn/server';
import { and, desc, eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import orm from '../entity/orm';
import passkey from '../entity/passkey';
import user from '../entity/user';
import BizError from '../error/biz-error';
import KvConst from '../const/kv-const';
import { isDel, settingConst, userConst } from '../const/entity-const';
import settingService from './setting-service';
import loginService from './login-service';
import userService from './user-service';
import { t } from '../i18n/i18n';

const CHALLENGE_TTL_SECONDS = 300;
const MAX_NAME_LENGTH = 50;
const MAX_PASSKEYS_PER_USER = 10;

const encoder = new TextEncoder();

export function bytesToBase64url(bytes) {
	let binary = '';
	const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	for (let i = 0; i < arr.length; i++) {
		binary += String.fromCharCode(arr[i]);
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64urlToBytes(str) {
	const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
	const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function normalizeName(rawName) {
	const trimmed = typeof rawName === 'string' ? rawName.trim() : '';
	if (trimmed.length > MAX_NAME_LENGTH) {
		throw new BizError(t('passkeyNameTooLong'));
	}
	return trimmed || 'Passkey';
}

function parseTransports(value) {
	if (!value) return [];
	if (Array.isArray(value)) return value;
	try {
		const parsed = JSON.parse(value);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

const passkeyService = {

	async ensureEnabled(c) {
		const setting = await settingService.query(c);
		if (setting.passkeySwitch !== settingConst.passkeySwitch.OPEN) {
			throw new BizError(t('passkeyDisabled'), 403);
		}
		return setting;
	},

	getRpConfig(c, setting) {
		const reqUrl = new URL(c.req.url);
		const originHeader = c.req.header('Origin');
		let expectedOrigin = reqUrl.origin;
		let rpID = reqUrl.hostname;

		if (originHeader) {
			try {
				const originUrl = new URL(originHeader);
				expectedOrigin = originUrl.origin;
				rpID = originUrl.hostname;
			} catch {
				throw new BizError(t('passkeyInvalidOrigin'), 400);
			}
		}

		return {
			rpName: setting?.title || 'Cloud Mail',
			rpID,
			expectedOrigin
		};
	},

	async storeChallenge(c, payload) {
		const challengeId = uuidv4();
		await c.env.kv.put(
			KvConst.PASSKEY_CHALLENGE + challengeId,
			JSON.stringify(payload),
			{ expirationTtl: CHALLENGE_TTL_SECONDS }
		);
		return challengeId;
	},

	async consumeChallenge(c, challengeId, expectedType, expectedUserId = null) {
		if (!challengeId || typeof challengeId !== 'string') {
			throw new BizError(t('passkeyChallengeInvalid'), 400);
		}
		const key = KvConst.PASSKEY_CHALLENGE + challengeId;
		const stored = await c.env.kv.get(key, { type: 'json' });
		await c.env.kv.delete(key);

		if (!stored || stored.type !== expectedType) {
			throw new BizError(t('passkeyChallengeInvalid'), 400);
		}
		if (expectedUserId !== null && stored.userId !== expectedUserId) {
			throw new BizError(t('passkeyChallengeInvalid'), 400);
		}
		return stored;
	},

	async list(c, userId) {
		await this.ensureEnabled(c);
		const rows = await orm(c)
			.select({
				passkeyId: passkey.passkeyId,
				name: passkey.name,
				transports: passkey.transports,
				createTime: passkey.createTime,
				lastUsedTime: passkey.lastUsedTime
			})
			.from(passkey)
			.where(eq(passkey.userId, userId))
			.orderBy(desc(passkey.passkeyId))
			.all();

		return rows.map((row) => ({
			...row,
			transports: parseTransports(row.transports)
		}));
	},

	async generateRegisterOptions(c, userId) {
		const setting = await this.ensureEnabled(c);
		const userRow = await userService.selectById(c, userId);
		if (!userRow || userRow.isDel === isDel.DELETE || userRow.status === userConst.status.BAN) {
			throw new BizError(t('notExistUser'), 404);
		}

		const existing = await orm(c)
			.select({
				credentialId: passkey.credentialId,
				transports: passkey.transports
			})
			.from(passkey)
			.where(eq(passkey.userId, userId))
			.all();

		if (existing.length >= MAX_PASSKEYS_PER_USER) {
			throw new BizError(t('passkeyLimitReached'));
		}

		const { rpName, rpID, expectedOrigin } = this.getRpConfig(c, setting);

		const options = await generateRegistrationOptions({
			rpName,
			rpID,
			userName: userRow.email,
			userID: encoder.encode(String(userRow.userId)),
			attestationType: 'none',
			excludeCredentials: existing.map((item) => ({
				id: item.credentialId,
				transports: parseTransports(item.transports)
			})),
			authenticatorSelection: {
				residentKey: 'preferred',
				userVerification: 'preferred'
			}
		});

		const challengeId = await this.storeChallenge(c, {
			type: 'register',
			userId,
			challenge: options.challenge,
			rpID,
			origin: expectedOrigin
		});

		return { challengeId, options };
	},

	async verifyRegister(c, userId, params) {
		await this.ensureEnabled(c);
		const { challengeId, response, name } = params || {};
		const passkeyName = normalizeName(name);
		const stored = await this.consumeChallenge(c, challengeId, 'register', userId);

		let verification;
		try {
			verification = await verifyRegistrationResponse({
				response,
				expectedChallenge: stored.challenge,
				expectedOrigin: stored.origin,
				expectedRPID: stored.rpID,
				requireUserVerification: false
			});
		} catch {
			throw new BizError(t('passkeyRegisterFailed'), 400);
		}

		if (!verification?.verified || !verification.registrationInfo) {
			throw new BizError(t('passkeyRegisterFailed'), 400);
		}

		const { credential } = verification.registrationInfo;
		const credentialId = credential.id;
		const publicKey = bytesToBase64url(credential.publicKey);
		const counter = credential.counter ?? 0;
		const transports = JSON.stringify(response?.response?.transports || credential.transports || []);

		const existing = await orm(c)
			.select({ passkeyId: passkey.passkeyId })
			.from(passkey)
			.where(eq(passkey.credentialId, credentialId))
			.get();

		if (existing) {
			throw new BizError(t('passkeyAlreadyExists'), 409);
		}

		const inserted = await orm(c)
			.insert(passkey)
			.values({
				userId,
				credentialId,
				publicKey,
				counter,
				transports,
				name: passkeyName
			})
			.returning({
				passkeyId: passkey.passkeyId,
				name: passkey.name,
				createTime: passkey.createTime,
				lastUsedTime: passkey.lastUsedTime
			})
			.get();

		return inserted;
	},

	async rename(c, userId, params) {
		await this.ensureEnabled(c);
		const passkeyId = Number(params?.passkeyId);
		if (!Number.isSafeInteger(passkeyId) || passkeyId <= 0) {
			throw new BizError(t('passkeyNotFound'), 404);
		}
		const trimmed = typeof params?.name === 'string' ? params.name.trim() : '';
		if (!trimmed) {
			throw new BizError(t('passkeyNameRequired'), 400);
		}
		if (trimmed.length > MAX_NAME_LENGTH) {
			throw new BizError(t('passkeyNameTooLong'), 400);
		}

		const updated = await orm(c)
			.update(passkey)
			.set({ name: trimmed })
			.where(and(eq(passkey.passkeyId, passkeyId), eq(passkey.userId, userId)))
			.returning({
				passkeyId: passkey.passkeyId,
				name: passkey.name
			})
			.get();

		if (!updated) {
			throw new BizError(t('passkeyNotFound'), 404);
		}
		return updated;
	},

	async delete(c, userId, passkeyIdRaw) {
		await this.ensureEnabled(c);
		const passkeyId = Number(passkeyIdRaw);
		if (!Number.isSafeInteger(passkeyId) || passkeyId <= 0) {
			throw new BizError(t('passkeyNotFound'), 404);
		}

		const deleted = await orm(c)
			.delete(passkey)
			.where(and(eq(passkey.passkeyId, passkeyId), eq(passkey.userId, userId)))
			.returning({ passkeyId: passkey.passkeyId })
			.get();

		if (!deleted) {
			throw new BizError(t('passkeyNotFound'), 404);
		}
	},

	async generateLoginOptions(c, params) {
		const setting = await this.ensureEnabled(c);
		const { rpID, expectedOrigin } = this.getRpConfig(c, setting);
		const email = typeof params?.email === 'string' ? params.email.trim() : '';

		let allowCredentials;
		if (email) {
			const userRow = await userService.selectByEmailIncludeDel(c, email);
			if (userRow && userRow.isDel !== isDel.DELETE && userRow.status !== userConst.status.BAN) {
				const creds = await orm(c)
					.select({
						credentialId: passkey.credentialId,
						transports: passkey.transports
					})
					.from(passkey)
					.where(eq(passkey.userId, userRow.userId))
					.all();
				if (creds.length > 0) {
					allowCredentials = creds.map((item) => ({
						id: item.credentialId,
						transports: parseTransports(item.transports)
					}));
				}
			}
			// Do not reveal whether the email exists or has passkeys when lookup yields none.
			if (!allowCredentials) {
				allowCredentials = [];
			}
		}

		const options = await generateAuthenticationOptions({
			rpID,
			userVerification: 'preferred',
			...(allowCredentials ? { allowCredentials } : {})
		});

		const challengeId = await this.storeChallenge(c, {
			type: 'login',
			challenge: options.challenge,
			rpID,
			origin: expectedOrigin
		});

		return { challengeId, options };
	},

	async verifyLogin(c, params) {
		await this.ensureEnabled(c);
		const { challengeId, response } = params || {};
		const stored = await this.consumeChallenge(c, challengeId, 'login');

		const credentialId = response?.id;
		if (!credentialId || typeof credentialId !== 'string') {
			throw new BizError(t('passkeyLoginFailed'), 401);
		}

		const row = await orm(c)
			.select({
				passkeyId: passkey.passkeyId,
				credentialId: passkey.credentialId,
				publicKey: passkey.publicKey,
				counter: passkey.counter,
				transports: passkey.transports,
				user
			})
			.from(passkey)
			.innerJoin(user, eq(passkey.userId, user.userId))
			.where(eq(passkey.credentialId, credentialId))
			.get();

		if (!row) {
			throw new BizError(t('passkeyLoginFailed'), 401);
		}

		const userRow = row.user;
		if (userRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'), 403);
		}
		if (userRow.status === userConst.status.BAN) {
			throw new BizError(t('isBanUser'), 403);
		}

		let verification;
		try {
			verification = await verifyAuthenticationResponse({
				response,
				expectedChallenge: stored.challenge,
				expectedOrigin: stored.origin,
				expectedRPID: stored.rpID,
				requireUserVerification: false,
				credential: {
					id: row.credentialId,
					publicKey: base64urlToBytes(row.publicKey),
					counter: row.counter,
					transports: parseTransports(row.transports)
				}
			});
		} catch {
			throw new BizError(t('passkeyLoginFailed'), 401);
		}

		if (!verification?.verified || !verification.authenticationInfo) {
			throw new BizError(t('passkeyLoginFailed'), 401);
		}

		await orm(c)
			.update(passkey)
			.set({
				counter: verification.authenticationInfo.newCounter,
				lastUsedTime: new Date().toISOString().replace('T', ' ').slice(0, 19)
			})
			.where(eq(passkey.passkeyId, row.passkeyId))
			.run();

		return loginService.issueToken(c, userRow);
	}
};

export default passkeyService;
