import {
	translateProvider,
	getTargetLanguage,
	DEFAULT_TRANSLATE_AI_MODEL
} from '../../const/translation-const';
import { splitTextChunks } from './provider-utils';
import { TranslateProviderError } from './provider-utils';

const MAX_CHARS = 2000;
const MAX_ITEMS = 20;

function parseAiTranslations(response) {
	let content = response;
	if (!Array.isArray(content)) {
		if (content && typeof content === 'object') {
			content = content.response ?? content.result ?? content.text ?? content.translations;
		}
	}
	if (Array.isArray(content)) {
		if (content.every(item => typeof item === 'string')) {
			return content;
		}
		throw new TranslateProviderError('Invalid Workers AI response');
	}
	if (typeof content !== 'string') {
		throw new TranslateProviderError('Invalid Workers AI response');
	}
	let text = content.trim();
	const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	if (fenced) {
		text = fenced[1].trim();
	}
	if (!text.startsWith('[')) {
		const start = text.indexOf('[');
		const end = text.lastIndexOf(']');
		if (start >= 0 && end > start) {
			text = text.slice(start, end + 1);
		}
	}
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch (e) {
		throw new TranslateProviderError('Invalid Workers AI response');
	}
	if (Array.isArray(parsed) && parsed.every(item => typeof item === 'string')) {
		return parsed;
	}
	if (parsed && Array.isArray(parsed.translations) && parsed.translations.every(item => typeof item === 'string')) {
		return parsed.translations;
	}
	throw new TranslateProviderError('Invalid Workers AI response');
}

export default {
	id: translateProvider.CLOUDFLARE_AI,

	isConfigured(config = {}, env = {}) {
		return Boolean(env?.ai && typeof env.ai.run === 'function');
	},

	async translate({ texts, targetLang, config = {}, env }) {
		if (!texts.length) {
			return [];
		}
		if (!this.isConfigured(config, env)) {
			throw new TranslateProviderError('Workers AI binding is not configured');
		}
		const language = getTargetLanguage(targetLang);
		if (!language) {
			throw new TranslateProviderError('Unsupported target language');
		}
		const model = String(config.aiModel || '').trim() || env?.ai_model || DEFAULT_TRANSLATE_AI_MODEL;
		const results = new Array(texts.length).fill('');

		const items = [];
		texts.forEach((value, index) => {
			const text = String(value ?? '');
			if (!text) {
				return;
			}
			if (text.length > MAX_CHARS) {
				for (const chunk of splitTextChunks(text, MAX_CHARS)) {
					if (chunk.text) {
						items.push({ resultIndex: index, text: chunk.text, sep: chunk.sep, append: true });
					} else {
						results[index] += chunk.sep;
					}
				}
				return;
			}
			items.push({ resultIndex: index, text, sep: '', append: false });
		});

		const systemPrompt = `You are a professional translation engine. Translate every string in the input JSON array into ${language.name} (${language.code}). Keep URLs, email addresses, numbers, placeholders, and markup unchanged. Return only a JSON array of translated strings with exactly the same length and order as the input. Do not add explanations.`;

		const flush = async batch => {
			if (!batch.length) {
				return;
			}
			const response = await env.ai.run(model, {
				messages: [
					{ role: 'system', content: systemPrompt },
					{ role: 'user', content: JSON.stringify(batch.map(item => item.text)) }
				],
				temperature: 0,
				max_tokens: 3072
			});
			const translations = parseAiTranslations(response);
			if (translations.length !== batch.length) {
				throw new TranslateProviderError('Invalid Workers AI response');
			}
			translations.forEach((translated, index) => {
				const item = batch[index];
				if (item.append) {
					results[item.resultIndex] += translated + item.sep;
				} else {
					results[item.resultIndex] = translated;
				}
			});
		};

		let batch = [];
		let batchChars = 0;
		for (const item of items) {
			if (batch.length && (batch.length >= MAX_ITEMS || batchChars + item.text.length > MAX_CHARS)) {
				await flush(batch);
				batch = [];
				batchChars = 0;
			}
			batch.push(item);
			batchChars += item.text.length;
		}
		await flush(batch);

		return results;
	}
};
