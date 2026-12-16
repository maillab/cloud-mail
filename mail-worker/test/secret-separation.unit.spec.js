import { describe, expect, it } from 'vitest';
import securityService from '../src/service/security-service.js';
import proxyService from '../src/service/proxy-service.js';
import { decryptSecret, encryptSecret } from '../src/utils/security-crypto.js';
import { encryptionKeys, proxyKeys } from '../src/utils/secret-keys.js';

const OLD_JWT = 'old-jwt-secret-used-before-the-split-0123456789';
const NEW_JWT = 'new-jwt-secret-signing-only-0123456789abcdef';
const ENC = 'dedicated-encryption-key-0123456789abcdefghij';
const SEED = 'JBSWY3DPEHPK3PXP';

const c = (env) => ({ env });

describe('stored-credential encryption is separated from the token secret', () => {
	it('keeps authenticator seeds written before the split readable (no account is orphaned)', async () => {
		const legacy = await encryptSecret(SEED, OLD_JWT);
		const env = { jwt_secret: OLD_JWT, encryption_key: ENC };
		const { value, keyIndex } = await securityService.decryptWithKeyIndex(c(env), legacy);
		expect(value).toBe(SEED);
		expect(keyIndex).toBeGreaterThan(0);
	});

	it('survives a jwt_secret rotation when the old value is kept as jwt_secret_previous', async () => {
		const legacy = await encryptSecret(SEED, OLD_JWT);
		const env = { jwt_secret: NEW_JWT, jwt_secret_previous: OLD_JWT, encryption_key: ENC };
		expect((await securityService.decryptWithKeyIndex(c(env), legacy)).value).toBe(SEED);
	});

	it('writes new secrets only under the dedicated key', async () => {
		const env = { jwt_secret: NEW_JWT, encryption_key: ENC };
		const stored = await securityService.encrypt(c(env), SEED);
		expect(await decryptSecret(stored, ENC)).toBe(SEED);
		await expect(decryptSecret(stored, NEW_JWT)).rejects.toThrow();
	});

	it('a leaked jwt_secret cannot decrypt credentials stored after the split', async () => {
		const env = { jwt_secret: NEW_JWT, encryption_key: ENC };
		const stored = await securityService.encrypt(c(env), SEED);
		const attacker = { jwt_secret: NEW_JWT };
		const result = await securityService.decryptWithKeyIndex(c(attacker), stored);
		expect(result.value).toBeNull();
	});

	it('moves a legacy seed onto the new key with compare-and-set, never overwriting a concurrent change', async () => {
		const legacy = await encryptSecret(SEED, OLD_JWT);
		const writes = [];
		const row = { mfa_secret_enc: legacy };
		const env = {
			jwt_secret: OLD_JWT,
			encryption_key: ENC,
			db: { prepare: (sql) => ({ bind: (...v) => ({ run: async () => {
				writes.push({ sql, v });
				if (row.mfa_secret_enc === v[2]) { row.mfa_secret_enc = v[0]; return { meta: { changes: 1 } }; }
				return { meta: { changes: 0 } };
			} }) }) }
		};
		await securityService.reencryptMfaSecret(c(env), 5, legacy, SEED);
		expect(await decryptSecret(row.mfa_secret_enc, ENC)).toBe(SEED);

		// A stale caller (the row has since changed) must not clobber it.
		const current = row.mfa_secret_enc;
		await securityService.reencryptMfaSecret(c(env), 5, legacy, SEED);
		expect(row.mfa_secret_enc).toBe(current);
	});

	it('without a dedicated key behaves exactly as before (safe default for existing deployments)', () => {
		expect(encryptionKeys({ jwt_secret: OLD_JWT, jwt_secret_previous: 'p' })).toEqual([OLD_JWT, 'p']);
	});
});

describe('image proxy signing is separated from the token secret', () => {
	const url = 'https://example.com/a.png';
	const exp = String(Math.floor(Date.now() / 1000) + 600);

	async function sign(env, index) {
		const key = await proxyService.signingKey(env, index);
		const sig = await crypto.subtle.sign('HMAC', key, proxyService.signatureInput(url, exp));
		return btoa(String.fromCharCode(...new Uint8Array(sig)));
	}

	it('signs with the dedicated key and not with jwt_secret once configured', async () => {
		const env = { jwt_secret: NEW_JWT, proxy_signing_key: ENC };
		expect(proxyKeys(env)[0]).toBe(ENC);
		expect(await sign(env, 0)).not.toBe(await sign({ jwt_secret: NEW_JWT }, 0));
	});

	it('still validates links minted under the legacy derivation until they expire', async () => {
		const legacySig = await sign({ jwt_secret: NEW_JWT }, 0);
		const env = { jwt_secret: NEW_JWT, proxy_signing_key: ENC };
		expect(await sign(env, 1)).toBe(legacySig);
	});
});
