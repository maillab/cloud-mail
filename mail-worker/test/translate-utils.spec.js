import { describe, it, expect } from 'vitest';
import {
	applyHtmlTranslations,
	extractHtmlSegments,
	shouldTranslateCore,
	splitWhitespace
} from '../src/service/translate/translate-utils';
import {
	getProviderTargetLang,
	normalizeTargetLang,
	translateProvider
} from '../src/const/translation-const';

describe('translation language helpers', () => {
	it('normalizes aliases and rejects unsupported languages', () => {
		expect(normalizeTargetLang('zh')).toBe('zh-CN');
		expect(normalizeTargetLang('zh_hans')).toBe('zh-CN');
		expect(normalizeTargetLang('zh-Hant')).toBe('zh-TW');
		expect(normalizeTargetLang('en-US')).toBe('en');
		expect(normalizeTargetLang('ja')).toBe('ja');
		expect(normalizeTargetLang('xx')).toBeNull();
		expect(normalizeTargetLang('')).toBeNull();
	});

	it('maps target language codes per provider', () => {
		expect(getProviderTargetLang(translateProvider.GOOGLE, 'zh-CN')).toBe('zh-CN');
		expect(getProviderTargetLang(translateProvider.MICROSOFT, 'zh-CN')).toBe('zh-Hans');
		expect(getProviderTargetLang(translateProvider.MICROSOFT, 'zh-TW')).toBe('zh-Hant');
		expect(getProviderTargetLang(translateProvider.DEEPLX, 'zh-CN')).toBe('ZH');
		expect(getProviderTargetLang(translateProvider.DEEPLX, 'pt')).toBe('PT-BR');
		expect(getProviderTargetLang(translateProvider.GOOGLE, 'xx')).toBeNull();
	});
});

describe('translation text helpers', () => {
	it('splits whitespace and skips non-translatable text', () => {
		expect(splitWhitespace('  Hello world \n')).toEqual({
			leading: '  ',
			core: 'Hello world',
			trailing: ' \n'
		});
		expect(shouldTranslateCore('12345')).toBe(false);
		expect(shouldTranslateCore('https://example.com')).toBe(false);
		expect(shouldTranslateCore('user@example.com')).toBe(false);
		expect(shouldTranslateCore('Hello 世界')).toBe(true);
	});
});

describe('email HTML translation extraction', () => {
	it('translates text nodes while preserving document structure and skipped regions', () => {
		const html = '<!DOCTYPE html><html><head><style>.x{color:red}</style></head><body>'
			+ '<p class="a">Hello <b>world</b>!</p>'
			+ '<script>alert(1)</script>'
			+ '<style>.y{}</style>'
			+ '<div translate="no">Keep</div>'
			+ '<div class="notranslate">Keep too</div>'
			+ '<pre>pre text</pre>'
			+ '<a href="https://example.com">Link</a>'
			+ '</body></html>';
		const extracted = extractHtmlSegments(html);
		expect(extracted.segments.map(segment => segment.core)).toEqual(['Hello', 'world', 'Link']);
		const output = applyHtmlTranslations(extracted, ['你好', '世界', '链接']);
		expect(output).toContain('<!DOCTYPE html>');
		expect(output).toContain('<p class="a">你好 <b>世界</b>!</p>');
		expect(output).toContain('<style>.x{color:red}</style>');
		expect(output).toContain('<script>alert(1)</script>');
		expect(output).toContain('<div translate="no">Keep</div>');
		expect(output).toContain('<div class="notranslate">Keep too</div>');
		expect(output).toContain('<pre>pre text</pre>');
		expect(output).toContain('<a href="https://example.com">链接</a>');
	});

	it('preserves fragments without a body wrapper', () => {
		const extracted = extractHtmlSegments('<p>Hello <strong>world</strong></p>');
		expect(extracted.segments.map(segment => segment.core)).toEqual(['Hello', 'world']);
		const output = applyHtmlTranslations(extracted, ['你好', '世界']);
		expect(output).toBe('<p>你好 <strong>世界</strong></p>');
	});

	it('keeps original text when a translation is empty', () => {
		const extracted = extractHtmlSegments('<p>Hello</p>');
		const output = applyHtmlTranslations(extracted, ['']);
		expect(output).toBe('<p>Hello</p>');
	});
});
