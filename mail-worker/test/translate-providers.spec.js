import { describe, it, expect, vi } from 'vitest';
import googleProvider from '../src/service/translate/provider-google';
import microsoftProvider from '../src/service/translate/provider-microsoft';
import deeplxProvider from '../src/service/translate/provider-deeplx';
import cloudflareAiProvider from '../src/service/translate/provider-cloudflare-ai';

function jsonResponse(data, ok = true, status = 200) {
	return {
		ok,
		status,
		async json() {
			return data;
		},
		async text() {
			return typeof data === 'string' ? data : JSON.stringify(data);
		}
	};
}

function googleUnofficialResponse(translated) {
	return [[[translated, 'source', null, null, 1]], null, 'en'];
}

describe('Google Translate provider', () => {
	it('translates via the unofficial endpoint', async () => {
		const fetchFn = vi.fn(async url => {
			const params = new URL(url).searchParams;
			expect(params.get('client')).toBe('gtx');
			expect(params.get('sl')).toBe('auto');
			expect(params.get('tl')).toBe('zh-CN');
			expect(params.get('q')).toBe('Hello');
			return jsonResponse(googleUnofficialResponse('你好'));
		});
		const result = await googleProvider.translate({
			texts: ['Hello'],
			targetLang: 'zh-CN',
			config: {},
			fetchFn
		});
		expect(result).toEqual(['你好']);
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('batches multiple short segments with newline separators', async () => {
		const fetchFn = vi.fn(async url => {
			expect(new URL(url).searchParams.get('q')).toBe('Hello\nWorld');
			return jsonResponse(googleUnofficialResponse('你好\n世界'));
		});
		const result = await googleProvider.translate({
			texts: ['Hello', 'World'],
			targetLang: 'zh-CN',
			config: {},
			fetchFn
		});
		expect(result).toEqual(['你好', '世界']);
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('falls back to per-item requests when batch line mapping fails', async () => {
		const fetchFn = vi.fn(async url => {
			const q = new URL(url).searchParams.get('q');
			if (q === 'A\nB') {
				return jsonResponse(googleUnofficialResponse('merged'));
			}
			return jsonResponse(googleUnofficialResponse(q === 'A' ? '甲' : '乙'));
		});
		const result = await googleProvider.translate({
			texts: ['A', 'B'],
			targetLang: 'zh-CN',
			config: {},
			fetchFn
		});
		expect(result).toEqual(['甲', '乙']);
		expect(fetchFn).toHaveBeenCalledTimes(3);
	});

	it('uses the official API when an API key is configured', async () => {
		let captured;
		const fetchFn = vi.fn(async (url, options) => {
			captured = { url, options };
			return jsonResponse({
				data: {
					translations: [{ translatedText: '你好 &amp; 世界' }]
				}
			});
		});
		const result = await googleProvider.translate({
			texts: ['Hello & world'],
			targetLang: 'zh-CN',
			config: { googleApiKey: 'my-key' },
			fetchFn
		});
		expect(result).toEqual(['你好 & 世界']);
		expect(captured.url).toContain('key=my-key');
		expect(JSON.parse(captured.options.body)).toEqual({
			q: ['Hello & world'],
			target: 'zh-CN',
			format: 'text'
		});
	});

	it('surfaces HTTP errors with status', async () => {
		const fetchFn = vi.fn(async () => jsonResponse('unauthorized', false, 401));
		await expect(googleProvider.translate({
			texts: ['Hello'],
			targetLang: 'zh-CN',
			config: {},
			fetchFn
		})).rejects.toMatchObject({ status: 401 });
	});
});

describe('Microsoft Translator provider', () => {
	it('requires key and region and sends Azure headers', async () => {
		expect(microsoftProvider.isConfigured({})).toBe(false);
		expect(microsoftProvider.isConfigured({ microsoftApiKey: 'key' })).toBe(false);
		expect(microsoftProvider.isConfigured({ microsoftApiKey: 'key', microsoftRegion: 'eastasia' })).toBe(true);

		let captured;
		const fetchFn = vi.fn(async (url, options) => {
			captured = { url, options };
			return jsonResponse([
				{ translations: [{ text: '你好', to: 'zh-Hans' }] },
				{ translations: [{ text: '世界', to: 'zh-Hans' }] }
			]);
		});
		const result = await microsoftProvider.translate({
			texts: ['Hello', 'World'],
			targetLang: 'zh-CN',
			config: {
				microsoftApiKey: 'azure-key',
				microsoftRegion: 'eastasia'
			},
			fetchFn
		});
		expect(result).toEqual(['你好', '世界']);
		expect(captured.url).toContain('api-version=3.0');
		expect(captured.url).toContain('to=zh-Hans');
		expect(captured.options.headers['Ocp-Apim-Subscription-Key']).toBe('azure-key');
		expect(captured.options.headers['Ocp-Apim-Subscription-Region']).toBe('eastasia');
		expect(JSON.parse(captured.options.body)).toEqual([
			{ Text: 'Hello' },
			{ Text: 'World' }
		]);
	});

	it('rejects malformed responses', async () => {
		const fetchFn = vi.fn(async () => jsonResponse([]));
		await expect(microsoftProvider.translate({
			texts: ['Hello'],
			targetLang: 'zh-CN',
			config: { microsoftApiKey: 'key', microsoftRegion: 'eastasia' },
			fetchFn
		})).rejects.toThrow(/Invalid Microsoft/);
	});
});

describe('DeepLX provider', () => {
	const deeplxToken = 'deeplxtesttoken';
	it('posts text and target language to the self-hosted endpoint', async () => {
		let captured;
		const fetchFn = vi.fn(async (url, options) => {
			captured = { url, options };
			return jsonResponse({ code: 200, data: '你好' });
		});
		const result = await deeplxProvider.translate({
			texts: ['Hello'],
			targetLang: 'zh-CN',
			config: { deeplxEndpoint: 'https://deeplx.example.com/' },
			fetchFn
		});
		expect(result).toEqual(['你好']);
		expect(captured.url).toBe('https://deeplx.example.com/translate');
		expect(JSON.parse(captured.options.body)).toEqual({
			text: 'Hello',
			source_lang: 'auto',
			target_lang: 'ZH'
		});
	});

	it('supports full /translate endpoint URLs and optional bearer token', async () => {
		let captured;
		const fetchFn = vi.fn(async (url, options) => {
			captured = { url, options };
			return jsonResponse({ code: 200, data: '你好' });
		});
		await deeplxProvider.translate({
			texts: ['Hello'],
			targetLang: 'en',
			config: {
				deeplxEndpoint: 'http://localhost:1188/translate',
				deeplxToken: deeplxToken
			},
			fetchFn
		});
		expect(captured.url).toBe('http://localhost:1188/translate');
		expect(captured.options.headers.Authorization).toBe('Bearer ' + deeplxToken);
		expect(JSON.parse(captured.options.body).target_lang).toBe('EN');
	});

	it('bubbles up DeepLX error codes', async () => {
		const fetchFn = vi.fn(async () => jsonResponse({ code: 429, message: 'limited' }));
		await expect(deeplxProvider.translate({
			texts: ['Hello'],
			targetLang: 'zh-CN',
			config: { deeplxEndpoint: 'https://deeplx.example.com' },
			fetchFn
		})).rejects.toMatchObject({ status: 429 });
	});

	it('validates response payloads', async () => {
		const fetchFn = vi.fn(async () => jsonResponse({ code: 200 }));
		await expect(deeplxProvider.translate({
			texts: ['Hello'],
			targetLang: 'zh-CN',
			config: { deeplxEndpoint: 'https://deeplx.example.com' },
			fetchFn
		})).rejects.toThrow(/Invalid DeepLX/);
	});
});

describe('Cloudflare Workers AI provider', () => {
	it('requires the AI binding', () => {
		expect(cloudflareAiProvider.isConfigured({}, {})).toBe(false);
		expect(cloudflareAiProvider.isConfigured({}, { ai: { run: () => {} } })).toBe(true);
	});

	it('sends a JSON translation prompt and parses a fenced JSON array', async () => {
		const run = vi.fn(async (model, input) => {
			expect(model).toBe('@cf/custom-model');
			expect(input.messages[0].content).toContain('Simplified Chinese');
			expect(JSON.parse(input.messages[1].content)).toEqual(['Hello', 'World']);
			return { response: '```json\n["你好","世界"]\n```' };
		});
		const result = await cloudflareAiProvider.translate({
			texts: ['Hello', 'World'],
			targetLang: 'zh-CN',
			config: { aiModel: '@cf/custom-model' },
			env: { ai: { run } }
		});
		expect(result).toEqual(['你好', '世界']);
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('splits long text into multiple requests and preserves separators', async () => {
		const run = vi.fn(async (model, input) => {
			const chunk = JSON.parse(input.messages[1].content);
			return { response: JSON.stringify(chunk.map(text => text.toUpperCase())) };
		});
		const longText = 'word '.repeat(1000).trim();
		const result = await cloudflareAiProvider.translate({
			texts: [longText],
			targetLang: 'zh-CN',
			config: {},
			env: { ai: { run } }
		});
		expect(run.mock.calls.length).toBeGreaterThan(1);
		expect(result).toHaveLength(1);
		expect(result[0].length).toBe(longText.length);
		expect(result[0].startsWith('WORD WORD')).toBe(true);
	});

	it('uses ai_model env fallback and rejects mismatched arrays', async () => {
		const run = vi.fn(async model => {
			expect(model).toBe('@cf/meta/llama-3.1-8b-instruct-fast');
			return { response: '["only-one"]' };
		});
		await expect(cloudflareAiProvider.translate({
			texts: ['Hello', 'World'],
			targetLang: 'zh-CN',
			config: {},
			env: { ai: { run }, ai_model: '@cf/meta/llama-3.1-8b-instruct-fast' }
		})).rejects.toThrow(/Invalid Workers AI/);
	});
});
