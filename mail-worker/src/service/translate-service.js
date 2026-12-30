import settingService from './setting-service';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import KvConst from '../const/kv-const';
import {
	DEFAULT_TRANSLATE_RATE_LIMIT,
	normalizeTargetLang,
	translateProvider
} from '../const/translation-const';
import { getTranslateProvider } from './translate';
import {
	MAX_TRANSLATE_HTML_LENGTH,
	MAX_TRANSLATE_SEGMENTS,
	MAX_TRANSLATE_SUBJECT_LENGTH,
	MAX_TRANSLATE_TEXT_LENGTH,
	applyHtmlTranslations,
	extractHtmlSegments,
	shouldTranslateCore,
	splitWhitespace
} from './translate/translate-utils';

export function getProviderConfig(settingRow = {}) {
	return {
		aiModel: settingRow.translateAiModel || '',
		googleApiKey: settingRow.googleTranslateKey || '',
		microsoftApiKey: settingRow.microsoftTranslateKey || '',
		microsoftRegion: settingRow.microsoftTranslateRegion || '',
		deeplxEndpoint: settingRow.deeplxEndpoint || '',
		deeplxToken: settingRow.deeplxToken || ''
	};
}

const translateService = {
	getProviderConfig,

	async checkRateLimit(c, settingRow, userId, options = {}) {
		const rawLimit = settingRow.translateRateLimit ?? DEFAULT_TRANSLATE_RATE_LIMIT;
		const limit = Number(rawLimit);
		if (!Number.isFinite(limit) || limit <= 0 || userId == null) {
			return;
		}
		const kv = c.env?.kv;
		if (!kv?.get || !kv?.put) {
			return;
		}
		const now = options.now ?? Date.now();
		const windowId = Math.floor(now / 60000);
		const key = `${KvConst.TRANSLATE_RATE}${userId}:${windowId}`;
		const count = Number(await kv.get(key)) || 0;
		if (count >= limit) {
			throw new BizError(t('translateRateLimit'), 429);
		}
		await kv.put(key, String(count + 1), { expirationTtl: 120 });
	},

	async translate(c, params = {}, userId, options = {}) {
		params = params && typeof params === 'object' ? params : {};
		const settingRow = await settingService.query(c);
		const providerId = settingRow.translateProvider || translateProvider.NONE;
		if (providerId === translateProvider.NONE) {
			throw new BizError(t('translateDisabled'), 403);
		}
		const provider = getTranslateProvider(providerId);
		if (!provider) {
			throw new BizError(t('translateUnsupportedProvider'));
		}
		const targetLang = normalizeTargetLang(params.targetLang || settingRow.translateTargetLang);
		if (!targetLang) {
			throw new BizError(t('translateUnsupportedLang'));
		}
		const config = getProviderConfig(settingRow);
		if (!provider.isConfigured(config, c.env)) {
			throw new BizError(t('translateProviderNotConfigured'));
		}

		const subject = typeof params.subject === 'string' ? params.subject : '';
		const content = typeof params.content === 'string' ? params.content : '';
		const text = typeof params.text === 'string' ? params.text : '';

		if (subject.length > MAX_TRANSLATE_SUBJECT_LENGTH) {
			throw new BizError(t('translateContentTooLong'));
		}
		if (text.length > MAX_TRANSLATE_TEXT_LENGTH) {
			throw new BizError(t('translateContentTooLong'));
		}
		if (content.length > MAX_TRANSLATE_HTML_LENGTH) {
			throw new BizError(t('translateContentTooLong'));
		}

		const texts = [];
		let subjectParts = null;
		let subjectIndex = -1;
		if (subject) {
			subjectParts = splitWhitespace(subject);
			const subjectCore = subjectParts.core.replace(/\s+/g, ' ').trim();
			if (subjectCore && shouldTranslateCore(subjectCore)) {
				subjectParts.core = subjectCore;
				subjectIndex = texts.length;
				texts.push(subjectCore);
			} else {
				subjectParts = null;
			}
		}

		const useHtml = Boolean(content.trim());
		let htmlExtraction = null;
		let segmentsStart = texts.length;
		let textParts = null;
		let textIndex = -1;
		if (useHtml) {
			htmlExtraction = extractHtmlSegments(content);
			const totalChars = htmlExtraction.segments.reduce((sum, segment) => sum + segment.core.length, 0);
			if (htmlExtraction.segments.length > MAX_TRANSLATE_SEGMENTS || totalChars > MAX_TRANSLATE_TEXT_LENGTH) {
				throw new BizError(t('translateContentTooLong'));
			}
			for (const segment of htmlExtraction.segments) {
				texts.push(segment.core);
			}
		} else if (text) {
			textParts = splitWhitespace(text);
			if (textParts.core && shouldTranslateCore(textParts.core)) {
				textIndex = texts.length;
				texts.push(textParts.core);
			} else {
				textParts = null;
			}
		}

		if (!texts.length) {
			return {
				subject,
				content,
				text,
				targetLang,
				provider: providerId
			};
		}

		await this.checkRateLimit(c, settingRow, userId, options);

		let translations;
		try {
			translations = await provider.translate({
				texts,
				targetLang,
				config,
				env: c.env,
				fetchFn: options.fetchFn,
				timeoutMs: options.timeoutMs
			});
		} catch (e) {
			if (e instanceof BizError) {
				throw e;
			}
			console.error('Email translation failed:', e);
			if (e?.timeout) {
				throw new BizError(t('translateTimeout'));
			}
			if (e?.status) {
				throw new BizError(t('translateProviderError', { status: e.status }));
			}
			throw new BizError(t('translateFailed'));
		}

		if (!Array.isArray(translations) || translations.length !== texts.length) {
			throw new BizError(t('translateFailed'));
		}

		const translatedSubject = subjectIndex >= 0
			? (() => {
				const value = String(translations[subjectIndex] ?? '').trim();
				return value || subject;
			})()
			: subject;

		let translatedContent = content;
		if (useHtml && htmlExtraction.segments.length > 0) {
			translatedContent = applyHtmlTranslations(
				htmlExtraction,
				translations.slice(segmentsStart, segmentsStart + htmlExtraction.segments.length)
			);
		}

		let translatedText = text;
		if (!useHtml && textIndex >= 0) {
			const value = String(translations[textIndex] ?? '').trim();
			if (value) {
				translatedText = textParts.leading + value + textParts.trailing;
			}
		}

		return {
			subject: translatedSubject,
			content: translatedContent,
			text: translatedText,
			targetLang,
			provider: providerId
		};
	}
};

export default translateService;
