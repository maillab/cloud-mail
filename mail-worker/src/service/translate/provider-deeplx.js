import { translateProvider, getProviderTargetLang } from '../../const/translation-const';
import { fetchWithTimeout, translateTextsByLines } from './provider-utils';
import { TranslateProviderError } from './provider-utils';

const MAX_CHARS = 2500;
const MAX_ITEMS = 20;

function buildEndpoint(endpoint) {
	let url = String(endpoint ?? '').trim();
	if (!url) {
		throw new TranslateProviderError('DeepLX endpoint is not configured');
	}
	if (!/^https?:\/\//i.test(url)) {
		url = `https://${url}`;
	}
	url = url.replace(/\/+$/g, '');
	if (!/\/translate$/i.test(url)) {
		url = `${url}/translate`;
	}
	return url;
}

export default {
	id: translateProvider.DEEPLX,

	isConfigured(config = {}) {
		return Boolean(String(config.deeplxEndpoint ?? '').trim());
	},

	async translate({ texts, targetLang, config = {}, fetchFn, timeoutMs }) {
		if (!texts.length) {
			return [];
		}
		if (!this.isConfigured(config)) {
			throw new TranslateProviderError('DeepLX endpoint is not configured');
		}
		const providerTargetLang = getProviderTargetLang(translateProvider.DEEPLX, targetLang);
		if (!providerTargetLang) {
			throw new TranslateProviderError('Unsupported target language');
		}
		const endpoint = buildEndpoint(config.deeplxEndpoint);
		const headers = {
			'Content-Type': 'application/json'
		};
		if (config.deeplxToken) {
			headers.Authorization = `Bearer ${config.deeplxToken}`;
		}

		const translateChunk = async text => {
			const response = await fetchWithTimeout(fetchFn, endpoint, {
				method: 'POST',
				headers,
				body: JSON.stringify({
					text,
					source_lang: 'auto',
					target_lang: providerTargetLang
				})
			}, timeoutMs);
			const data = await response.json();
			if (data?.code !== undefined && Number(data.code) !== 200) {
				throw new TranslateProviderError(data?.message || `DeepLX error ${data.code}`, Number(data.code) || 0);
			}
			const translated = data?.data ?? data?.result;
			if (typeof translated === 'string') {
				return translated;
			}
			if (Array.isArray(translated) && typeof translated[0] === 'string') {
				return translated.join('');
			}
			throw new TranslateProviderError('Invalid DeepLX response');
		};

		return translateTextsByLines({
			texts,
			translateChunk,
			maxChars: MAX_CHARS,
			maxItems: MAX_ITEMS
		});
	}
};
