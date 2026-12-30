import { describe, it, expect, vi } from 'vitest';
import translateService from '../src/service/translate-service';
import {
	maskSettingResponse,
	normalizeTranslateSettingParams
} from '../src/service/setting-service';
import constant from '../src/const/constant';
import KvConst from '../src/const/kv-const';
import { translateProvider } from '../src/const/translation-const';

function jsonResponse(data) {
	return {
		ok: true,
		status: 200,
		async json() {
			return data;
		},
		async text() {
			return JSON.stringify(data);
		}
	};
}

function googleUnofficialResponse(translated) {
	return [[[translated, 'source', null, null, 1]], null, 'en'];
}

function createContext(settingOverrides = {}, envOverrides = {}) {
	const kvStore = new Map();
	const setting = {
		version: constant.SETTING_VERSION,
		emailPrefixFilter: '',
		resendTokens: {},
		translateProvider: translateProvider.GOOGLE,
		translateTargetLang: '',
		translateRateLimit: 20,
		translateAiModel: '',
		googleTranslateKey: '',
		microsoftTranslateKey: '',
		microsoftTranslateRegion: '',
		deeplxEndpoint: '',
		deeplxToken: '',
		loginDomain: 0,
		...settingOverrides
	};
	const kv = {
		async get(key) {
			if (key === KvConst.SETTING) {
				return JSON.parse(JSON.stringify(setting));
			}
			return kvStore.has(key) ? kvStore.get(key) : null;
		},
		async put(key, value) {
			kvStore.set(key, value);
		}
	};
	const cache = new Map();
	const c = {
		env: {
			kv,
			domain: ['example.com'],
			...envOverrides
		},
		get(key) {
			return cache.get(key);
		},
		set(key, value) {
			cache.set(key, value);
		}
	};
	return { c, kvStore, setting };
}

describe('email translation service', () => {
	it('translates subject and HTML body while preserving markup', async () => {
		const fetchFn = vi.fn(async url => {
			const q = new URL(url).searchParams.get('q');
			expect(q).toBe('Welcome\nHello\nworld');
			return jsonResponse(googleUnofficialResponse('欢迎\n你好\n世界'));
		});
		const { c } = createContext();
		const data = await translateService.translate(c, {
			subject: 'Welcome',
			content: '<p>Hello <b>world</b>!</p>',
			text: '',
			targetLang: 'zh-CN'
		}, 7, { fetchFn });

		expect(data.subject).toBe('欢迎');
		expect(data.content).toBe('<p>你好 <b>世界</b>!</p>');
		expect(data.text).toBe('');
		expect(data.provider).toBe('google');
		expect(data.targetLang).toBe('zh-CN');
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('translates plain text and preserves outer whitespace', async () => {
		const fetchFn = vi.fn(async url => {
			expect(new URL(url).searchParams.get('q')).toBe('Hi\nHello world');
			return jsonResponse(googleUnofficialResponse('嗨\n你好世界'));
		});
		const { c } = createContext();
		const data = await translateService.translate(c, {
			subject: 'Hi',
			content: '',
			text: '  Hello world  ',
			targetLang: 'zh-CN'
		}, 7, { fetchFn });
		expect(data.subject).toBe('嗨');
		expect(data.text).toBe('  你好世界  ');
	});

	it('fails when no provider is enabled', async () => {
		const { c } = createContext({
			translateProvider: translateProvider.NONE
		});
		await expect(translateService.translate(c, {
			subject: 'Hello',
			text: 'Body',
			targetLang: 'zh-CN'
		}, 7, { fetchFn: vi.fn() })).rejects.toMatchObject({ code: 403 });
	});

	it('fails when provider credentials are missing', async () => {
		const { c } = createContext({
			translateProvider: translateProvider.MICROSOFT
		});
		await expect(translateService.translate(c, {
			subject: 'Hello',
			text: 'Body',
			targetLang: 'zh-CN'
		}, 7, { fetchFn: vi.fn() })).rejects.toMatchObject({
			name: 'BizError',
			message: expect.stringMatching(/not fully configured/i)
		});
	});

	it('rejects unsupported target languages', async () => {
		const { c } = createContext();
		await expect(translateService.translate(c, {
			subject: 'Hello',
			text: 'Body',
			targetLang: 'not-a-language'
		}, 7, { fetchFn: vi.fn() })).rejects.toMatchObject({
			name: 'BizError',
			message: expect.stringMatching(/Unsupported target language/i)
		});
	});

	it('enforces per-user rate limits with KV counters', async () => {
		const fetchFn = vi.fn(async () => jsonResponse(googleUnofficialResponse('你好')));
		const { c } = createContext({ translateRateLimit: 1 });
		const params = {
			subject: 'Hello',
			text: '',
			content: '',
			targetLang: 'zh-CN'
		};
		await translateService.translate(c, params, 7, { fetchFn, now: 60000 });
		expect(fetchFn).toHaveBeenCalledTimes(1);
		await expect(translateService.translate(c, params, 7, { fetchFn, now: 60000 }))
			.rejects.toMatchObject({ code: 429 });
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('rejects oversized content before calling the provider', async () => {
		const fetchFn = vi.fn();
		const { c } = createContext();
		await expect(translateService.translate(c, {
			subject: 'Hello',
			text: 'a'.repeat(30001),
			targetLang: 'zh-CN'
		}, 7, { fetchFn })).rejects.toMatchObject({
			name: 'BizError',
			message: expect.stringMatching(/too long/i)
		});
		expect(fetchFn).not.toHaveBeenCalled();
	});
});

describe('translation settings helpers', () => {
	const secretValues = {
		secretKey: 'secretkeyvalue',
		s3AccessKey: 's3accesskeyvalue',
		s3SecretKey: 's3secretkeyvalue',
		tgBotToken: 'tgbottokenvalue',
		googleTranslateKey: 'googletranslatekeyvalue',
		microsoftTranslateKey: 'microsofttranslatekeyvalue',
		deeplxToken: 'deeplxtokenvalue',
		resendToken: 'resendtokenvalue123456'
	};
	it('masks translation secrets and computes translateEnabled', () => {
		const masked = maskSettingResponse({
			secretKey: secretValues.secretKey,
			resendTokens: { 'example.com': secretValues.resendToken },
			s3AccessKey: secretValues.s3AccessKey,
			s3SecretKey: secretValues.s3SecretKey,
			tgBotToken: secretValues.tgBotToken,
			googleTranslateKey: secretValues.googleTranslateKey,
			microsoftTranslateKey: secretValues.microsoftTranslateKey,
			deeplxToken: secretValues.deeplxToken,
			translateProvider: translateProvider.GOOGLE,
			translateTargetLang: 'zh-CN'
		});
		expect(masked.googleTranslateKey).toBe(secretValues.googleTranslateKey.slice(0, 6) + '******');
		expect(masked.microsoftTranslateKey).toBe(secretValues.microsoftTranslateKey.slice(0, 6) + '******');
		expect(masked.deeplxToken).toBe(secretValues.deeplxToken.slice(0, 6) + '******');
		expect(masked.secretKey).toBe(secretValues.secretKey.slice(0, 6) + '******');
		expect(masked.resendTokens['example.com']).toBe(secretValues.resendToken.slice(0, 12) + '******');
		expect(masked.translateEnabled).toBe(true);
		expect(masked.translateTargetLang).toBe('zh-CN');
	});

	it('marks disabled provider as disabled and hides empty secrets', () => {
		const masked = maskSettingResponse({
			secretKey: '',
			resendTokens: {},
			translateProvider: translateProvider.NONE,
			googleTranslateKey: '',
			microsoftTranslateKey: '',
			deeplxToken: ''
		});
		expect(masked.translateEnabled).toBe(false);
		expect(masked.googleTranslateKey).toBeNull();
		expect(masked.microsoftTranslateKey).toBeNull();
		expect(masked.deeplxToken).toBeNull();
	});

	it('normalizes and validates translation setting updates', () => {
		expect(normalizeTranslateSettingParams({
			translateProvider: 'google',
			translateTargetLang: 'zh',
			translateRateLimit: '99999',
			deeplxEndpoint: 'deeplx.example.com',
			googleTranslateKey: 'AIzaSy******',
			microsoftTranslateKey: 'ms-sec******',
			deeplxToken: 'dx-sec******'
		})).toEqual({
			translateProvider: 'google',
			translateTargetLang: 'zh-CN',
			translateRateLimit: 1000,
			deeplxEndpoint: 'https://deeplx.example.com'
		});

		expect(normalizeTranslateSettingParams({
			translateTargetLang: '',
			translateRateLimit: -5
		})).toEqual({
			translateTargetLang: '',
			translateRateLimit: 20
		});
	});

	it('rejects invalid provider and target language updates', () => {
		expect(() => normalizeTranslateSettingParams({
			translateProvider: 'unknown'
		})).toThrow(/Invalid translation provider/i);
		expect(() => normalizeTranslateSettingParams({
			translateTargetLang: 'xx'
		})).toThrow(/Unsupported target language/i);
	});
});
