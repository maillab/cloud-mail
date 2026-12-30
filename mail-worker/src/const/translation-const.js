export const translateProvider = {
	NONE: 'none',
	CLOUDFLARE_AI: 'cloudflare-ai',
	GOOGLE: 'google',
	MICROSOFT: 'microsoft',
	DEEPLX: 'deeplx'
};

export const TRANSLATE_PROVIDER_VALUES = Object.values(translateProvider);

export const DEFAULT_TRANSLATE_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
export const DEFAULT_TRANSLATE_RATE_LIMIT = 20;

export const TRANSLATE_TARGET_LANGUAGES = [
	{ code: 'zh-CN', name: 'Simplified Chinese', google: 'zh-CN', microsoft: 'zh-Hans', deeplx: 'ZH' },
	{ code: 'zh-TW', name: 'Traditional Chinese', google: 'zh-TW', microsoft: 'zh-Hant', deeplx: 'ZH-HANT' },
	{ code: 'en', name: 'English', google: 'en', microsoft: 'en', deeplx: 'EN' },
	{ code: 'ja', name: 'Japanese', google: 'ja', microsoft: 'ja', deeplx: 'JA' },
	{ code: 'ko', name: 'Korean', google: 'ko', microsoft: 'ko', deeplx: 'KO' },
	{ code: 'fr', name: 'French', google: 'fr', microsoft: 'fr', deeplx: 'FR' },
	{ code: 'de', name: 'German', google: 'de', microsoft: 'de', deeplx: 'DE' },
	{ code: 'es', name: 'Spanish', google: 'es', microsoft: 'es', deeplx: 'ES' },
	{ code: 'ru', name: 'Russian', google: 'ru', microsoft: 'ru', deeplx: 'RU' },
	{ code: 'pt', name: 'Portuguese', google: 'pt', microsoft: 'pt', deeplx: 'PT-BR' },
	{ code: 'it', name: 'Italian', google: 'it', microsoft: 'it', deeplx: 'IT' },
	{ code: 'ar', name: 'Arabic', google: 'ar', microsoft: 'ar', deeplx: 'AR' },
	{ code: 'nl', name: 'Dutch', google: 'nl', microsoft: 'nl', deeplx: 'NL' },
	{ code: 'pl', name: 'Polish', google: 'pl', microsoft: 'pl', deeplx: 'PL' },
	{ code: 'tr', name: 'Turkish', google: 'tr', microsoft: 'tr', deeplx: 'TR' },
	{ code: 'uk', name: 'Ukrainian', google: 'uk', microsoft: 'uk', deeplx: 'UK' },
	{ code: 'vi', name: 'Vietnamese', google: 'vi', microsoft: 'vi', deeplx: 'VI' },
	{ code: 'th', name: 'Thai', google: 'th', microsoft: 'th', deeplx: 'TH' },
	{ code: 'id', name: 'Indonesian', google: 'id', microsoft: 'id', deeplx: 'ID' }
];

const TARGET_LANGUAGE_ALIASES = {
	zh: 'zh-CN',
	'zh-cn': 'zh-CN',
	'zh-hans': 'zh-CN',
	'zh-sg': 'zh-CN',
	'zh-tw': 'zh-TW',
	'zh-hant': 'zh-TW',
	'zh-hk': 'zh-TW',
	'en-us': 'en',
	'en-gb': 'en',
	'ja-jp': 'ja',
	'ko-kr': 'ko',
	'pt-br': 'pt',
	'pt-pt': 'pt'
};

export function normalizeTargetLang(value) {
	const raw = String(value ?? '').trim();
	if (!raw) {
		return null;
	}
	const lower = raw.toLowerCase().replace(/_/g, '-');
	const canonical = TARGET_LANGUAGE_ALIASES[lower] || raw;
	const matched = TRANSLATE_TARGET_LANGUAGES.find(item => item.code.toLowerCase() === canonical.toLowerCase());
	return matched ? matched.code : null;
}

export function getTargetLanguage(value) {
	const code = normalizeTargetLang(value);
	if (!code) {
		return null;
	}
	return TRANSLATE_TARGET_LANGUAGES.find(item => item.code === code) || null;
}

export function getProviderTargetLang(provider, value) {
	const language = getTargetLanguage(value);
	if (!language) {
		return null;
	}
	if (provider === translateProvider.GOOGLE) {
		return language.google;
	}
	if (provider === translateProvider.MICROSOFT) {
		return language.microsoft;
	}
	if (provider === translateProvider.DEEPLX) {
		return language.deeplx;
	}
	return language.code;
}
