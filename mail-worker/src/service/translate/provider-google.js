import { translateProvider, getProviderTargetLang } from '../../const/translation-const';
import {
	fetchWithTimeout,
	chunkArrayByLimit,
	translateTextsByLines,
	decodeHtmlEntities
} from './provider-utils';
import { TranslateProviderError } from './provider-utils';

const UNOFFICIAL_URL = 'https://translate.googleapis.com/translate_a/single';
const OFFICIAL_URL = 'https://translation.googleapis.com/language/translate/v2';
const UNOFFICIAL_MAX_CHARS = 1000;
const UNOFFICIAL_MAX_ITEMS = 20;
const OFFICIAL_MAX_CHARS = 12000;
const OFFICIAL_MAX_ITEMS = 50;

async function translateUnofficialChunk(text, targetLang, fetchFn, timeoutMs) {
	const params = new URLSearchParams({
		client: 'gtx',
		sl: 'auto',
		tl: targetLang,
		dt: 't',
		q: text
	});
	const response = await fetchWithTimeout(fetchFn, `${UNOFFICIAL_URL}?${params.toString()}`, {
		method: 'GET'
	}, timeoutMs);
	const data = await response.json();
	if (!Array.isArray(data?.[0])) {
		throw new TranslateProviderError('Invalid Google Translate response');
	}
	return data[0].map(part => (Array.isArray(part) ? String(part[0] ?? '') : '')).join('');
}

async function translateUnofficial({ texts, targetLang, fetchFn, timeoutMs }) {
	return translateTextsByLines({
		texts,
		translateChunk: text => translateUnofficialChunk(text, targetLang, fetchFn, timeoutMs),
		maxChars: UNOFFICIAL_MAX_CHARS,
		maxItems: UNOFFICIAL_MAX_ITEMS
	});
}

async function translateOfficial({ texts, targetLang, config, fetchFn, timeoutMs }) {
	const results = new Array(texts.length);
	const chunks = chunkArrayByLimit(texts, OFFICIAL_MAX_CHARS, OFFICIAL_MAX_ITEMS);
	for (const chunk of chunks) {
		const url = `${OFFICIAL_URL}?key=${encodeURIComponent(config.googleApiKey)}`;
		const response = await fetchWithTimeout(fetchFn, url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				q: chunk.texts,
				target: targetLang,
				format: 'text'
			})
		}, timeoutMs);
		const data = await response.json();
		const translations = data?.data?.translations;
		if (!Array.isArray(translations) || translations.length !== chunk.texts.length) {
			throw new TranslateProviderError('Invalid Google Translate response');
		}
		translations.forEach((item, index) => {
			results[chunk.start + index] = decodeHtmlEntities(item?.translatedText ?? '');
		});
	}
	return results;
}

export default {
	id: translateProvider.GOOGLE,

	isConfigured() {
		return true;
	},

	async translate({ texts, targetLang, config = {}, fetchFn, timeoutMs }) {
		if (!texts.length) {
			return [];
		}
		const providerTargetLang = getProviderTargetLang(translateProvider.GOOGLE, targetLang);
		if (!providerTargetLang) {
			throw new TranslateProviderError('Unsupported target language');
		}
		if (config.googleApiKey) {
			return translateOfficial({
				texts,
				targetLang: providerTargetLang,
				config,
				fetchFn,
				timeoutMs
			});
		}
		return translateUnofficial({
			texts,
			targetLang: providerTargetLang,
			fetchFn,
			timeoutMs
		});
	}
};
