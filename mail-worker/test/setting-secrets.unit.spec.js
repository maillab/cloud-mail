import { beforeEach, describe, expect, it, vi } from 'vitest';

const writes = [];
vi.mock('../src/entity/orm.js', () => {
	const chain = {
		update: () => chain,
		set: (values) => { writes.push(values); return chain; },
		returning: () => chain,
		select: () => chain,
		from: () => chain,
		run: async () => ({}),
		get: async () => ({ resendTokens: '{}' })
	};
	return { default: () => chain };
});
vi.mock('../src/service/verify-record-service.js', () => ({ default: { selectListByIP: async () => [] } }));
vi.mock('../src/service/r2-service.js', () => ({ default: { storageType: async () => 'r2' } }));

const { default: settingService } = await import('../src/service/setting-service.js');

const SECRETS = {
	secretKey: '0x4AAAAAAAturnstile-secret-value',
	s3AccessKey: 'AKIAEXAMPLEACCESSKEY1234',
	s3SecretKey: 's3-secret-key-abcdefghijklmnopqrstuvwxyz',
	tgBotToken: '1234567890:AAEtelegram-bot-token-abcdefghijklmnop',
	webhookSecret: 'webhook-shared-secret-value-0001',
	linuxdoClientSecret: 'linuxdo-client-secret-abcdef123456',
	githubClientSecret: 'github-client-secret-abcdef123456',
	googleClientSecret: 'GOCSPX-google-client-secret-abcdef'
};
const RESEND = { 'getxpass.net': 're_resendSecretTokenForGetxpass0001' };

let stored;
const context = () => ({
	env: { domain: '["getxpass.net"]', db: {}, kv: { get: async () => null, put: async () => {} } },
	get: (k) => (k === 'setting' ? stored : undefined),
	set: (k, v) => { if (k === 'setting') stored = v; }
});

beforeEach(() => {
	writes.length = 0;
	stored = {
		...SECRETS,
		resendTokens: { ...RESEND },
		regVerifyCount: 1, addVerifyCount: 1, loginVerifyCount: 1,
		title: 'XPass HQ'
	};
});

describe('GET /setting/query never reveals credentials', () => {
	it('contains no part of any stored secret, not even a prefix', async () => {
		const body = JSON.stringify(await settingService.get(context()));
		for (const secret of [...Object.values(SECRETS), ...Object.values(RESEND)]) {
			// Old behaviour leaked 6, 12 or 20 leading characters; none may remain (8 chars is enough to prove it).
			expect(body).not.toContain(secret.slice(0, 8));
			expect(body).not.toContain(secret);
		}
	});

	it('tells the form a value exists without showing it, and null when unset', async () => {
		stored.githubClientSecret = '';
		const out = await settingService.get(context());
		expect(out.googleClientSecret).toBe('********');
		expect(out.webhookSecret).toBe('********');
		expect(out.githubClientSecret).toBeNull();
		expect(out.resendTokens['getxpass.net']).toBe('********');
	});

	it('does not alter the cached row other code relies on', async () => {
		await settingService.get(context());
		expect(stored.webhookSecret).toBe(SECRETS.webhookSecret);
		expect(stored.resendTokens['getxpass.net']).toBe(RESEND['getxpass.net']);
	});
});

describe('saving settings cannot wipe credentials the form never saw', () => {
	it('keeps a secret when the form sends the placeholder or an empty value', async () => {
		await settingService.set(context(), {
			title: 'New title',
			webhookSecret: '********',
			googleClientSecret: '',
			githubClientSecret: undefined,
			tgBotToken: '  '
		});
		expect(writes[0].title).toBe('New title');
		for (const field of ['webhookSecret', 'googleClientSecret', 'githubClientSecret', 'tgBotToken']) {
			expect(field in writes[0]).toBe(false);
		}
	});

	it('replaces a secret only when a genuinely new value is supplied', async () => {
		await settingService.set(context(), { webhookSecret: 'a-brand-new-shared-secret-0002' });
		expect(writes[0].webhookSecret).toBe('a-brand-new-shared-secret-0002');
	});

	it('clears a secret only on an explicit request', async () => {
		await settingService.set(context(), { clearSecrets: ['tgBotToken'] });
		expect(writes[0].tgBotToken).toBe('');
		expect('clearSecrets' in writes[0]).toBe(false);
	});

	it('leaves a Resend token alone when the placeholder comes back, updates on a new one, removes on blank', async () => {
		await settingService.set(context(), { resendTokens: { 'getxpass.net': '********' } });
		expect(JSON.parse(writes[0].resendTokens)).toEqual(RESEND);

		await settingService.set(context(), { resendTokens: { 'getxpass.net': 're_replacementToken00000000002' } });
		expect(JSON.parse(writes[1].resendTokens)['getxpass.net']).toBe('re_replacementToken00000000002');

		await settingService.set(context(), { resendTokens: { 'getxpass.net': '' } });
		expect(JSON.parse(writes[2].resendTokens)).toEqual({});
	});
});
