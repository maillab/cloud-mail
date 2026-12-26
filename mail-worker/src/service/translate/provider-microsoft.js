import { translateProvider, getProviderTargetLang } from '../../const/translation-const';
import { fetchWithTimeout, chunkArrayByLimit } from './provider-utils';
import { TranslateProviderError } from './provider-utils';

const TRANSLATE_URL = 'https://api.cognitive.microsofttranslator.com/translate';
const MAX_CHARS = 12000;
const MAX_ITEMS = 50;

export default {
	id: translateProvider.MICROSOFT,

	isConfigured(config = {}) {
		return Boolean(config.microsoftApiKey && config.microsoftRegion);
	},

	async translate({ texts, targetLang, config = {}, fetchFn, timeoutMs }) {
		if (!texts.length) {
			return [];
		}
		if (!this.isConfigured(config)) {
			throw new TranslateProviderError('Microsoft Translator is not configured');
		}
		const providerTargetLang = getProviderTargetLang(translateProvider.MICROSOFT, targetLang);
		if (!providerTargetLang) {
			throw new TranslateProviderError('Unsupported target language');
		}
		const url = `${TRANSLATE_URL}?api-version=3.0&to=${encodeURIComponent(providerTargetLang)}`;
		const results = new Array(texts.length);
		const chunks = chunkArrayByLimit(texts, MAX_CHARS, MAX_ITEMS);
		for (const chunk of chunks) {
			const response = await fetchWithTimeout(fetchFn, url, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Ocp-Apim-Subscription-Key': config.microsoftApiKey,
					'Ocp-Apim-Subscription-Region': config.microsoftRegion
				},
				body: JSON.stringify(chunk.texts.map(text => ({ Text: text })))
			}, timeoutMs);
			const data = await response.json();
			if (!Array.isArray(data) || data.length !== chunk.texts.length) {
				throw new TranslateProviderError('Invalid Microsoft Translator response');
			}
			data.forEach((item, index) => {
				const translated = item?.translations?.[0]?.text;
				if (typeof translated !== 'string') {
					throw new TranslateProviderError('Invalid Microsoft Translator response');
				}
				results[chunk.start + index] = translated;
			});
		}
		return results;
	}
};
