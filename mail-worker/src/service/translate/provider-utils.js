export class TranslateProviderError extends Error {
	constructor(message, status = 0, options = {}) {
		super(message);
		this.name = 'TranslateProviderError';
		this.status = status || 0;
		if (options.timeout) {
			this.timeout = true;
		}
	}
}

const DEFAULT_TIMEOUT_MS = 15000;

export async function fetchWithTimeout(fetchFn, url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
	const doFetch = fetchFn || ((...args) => globalThis.fetch(...args));
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await doFetch(url, { ...options, signal: controller.signal });
		if (!response.ok) {
			let detail = '';
			try {
				detail = String(await response.text()).slice(0, 300);
			} catch (e) {
				// ignore body read failure
			}
			throw new TranslateProviderError(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`, response.status);
		}
		return response;
	} catch (e) {
		if (e instanceof TranslateProviderError) {
			throw e;
		}
		if (e?.name === 'AbortError') {
			throw new TranslateProviderError('Request timeout', 0, { timeout: true });
		}
		throw e;
	} finally {
		clearTimeout(timer);
	}
}

export function chunkArrayByLimit(texts, maxChars, maxItems) {
	const chunks = [];
	let current = [];
	let currentChars = 0;
	for (let i = 0; i < texts.length; i++) {
		const text = String(texts[i] ?? '');
		if (current.length && (current.length >= maxItems || currentChars + text.length > maxChars)) {
			chunks.push({ start: i - current.length, texts: current });
			current = [];
			currentChars = 0;
		}
		current.push(text);
		currentChars += text.length;
	}
	if (current.length) {
		chunks.push({ start: texts.length - current.length, texts: current });
	}
	return chunks;
}

export function splitTextChunks(text, maxChars) {
	const chunks = [];
	let index = 0;
	while (index < text.length) {
		if (text.length - index <= maxChars) {
			chunks.push({ text: text.slice(index), sep: '' });
			break;
		}
		const slice = text.slice(index, index + maxChars);
		const whitespaceIndex = Math.max(slice.lastIndexOf(' '), slice.lastIndexOf('\n'), slice.lastIndexOf('\t'));
		if (whitespaceIndex >= Math.floor(slice.length / 2)) {
			const cut = index + whitespaceIndex;
			let next = cut;
			while (next < text.length && /\s/.test(text[next])) {
				next++;
			}
			chunks.push({ text: text.slice(index, cut), sep: text.slice(cut, next) });
			index = next;
		} else {
			chunks.push({ text: slice, sep: '' });
			index += maxChars;
		}
	}
	return chunks;
}

export async function translateLongText(text, translateChunk, maxChars) {
	if (text.length <= maxChars) {
		return await translateChunk(text);
	}
	let output = '';
	for (const chunk of splitTextChunks(text, maxChars)) {
		if (!chunk.text) {
			output += chunk.sep;
			continue;
		}
		output += await translateChunk(chunk.text) + chunk.sep;
	}
	return output;
}

/**
 * Translate an array of short strings by joining each batch with newlines.
 * If line counts cannot be mapped back, fall back to translating items one by one.
 */
export async function translateTextsByLines({ texts, translateChunk, maxChars, maxItems }) {
	const results = new Array(texts.length);
	let batch = [];
	let batchChars = 0;

	const flush = async () => {
		if (!batch.length) {
			return;
		}
		const currentBatch = batch;
		batch = [];
		batchChars = 0;
		try {
			const joined = currentBatch.map(item => item.text).join('\n');
			const translated = await translateChunk(joined);
			const normalized = String(translated ?? '').replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
			const lines = normalized.split('\n');
			if (lines.length === currentBatch.length) {
				currentBatch.forEach((item, index) => {
					results[item.index] = lines[index].trim();
				});
				return;
			}
		} catch (e) {
			// Retry item by item below so one malformed batch does not fail everything.
			if (currentBatch.length === 1) {
				throw e;
			}
		}
		for (const item of currentBatch) {
			const translated = await translateLongText(item.text, translateChunk, maxChars);
			results[item.index] = String(translated ?? '').trim();
		}
	};

	for (let i = 0; i < texts.length; i++) {
		const text = String(texts[i] ?? '');
		if (!text) {
			results[i] = '';
			continue;
		}
		if (text.includes('\n') || text.length > maxChars) {
			await flush();
			const translated = await translateLongText(text, translateChunk, maxChars);
			results[i] = String(translated ?? '').trim();
			continue;
		}
		if (batch.length && (batch.length >= maxItems || batchChars + text.length + 1 > maxChars)) {
			await flush();
		}
		batch.push({ text, index: i });
		batchChars += text.length + 1;
	}
	await flush();
	return results;
}

const HTML_ENTITIES = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0',
	ndash: '\u2013',
	mdash: '\u2014',
	hellip: '\u2026'
};

export function decodeHtmlEntities(text) {
	return String(text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
		const lower = entity.toLowerCase();
		if (lower.startsWith('#x')) {
			const code = Number.parseInt(lower.slice(2), 16);
			return Number.isFinite(code) ? safeFromCodePoint(code, match) : match;
		}
		if (lower.startsWith('#')) {
			const code = Number.parseInt(lower.slice(1), 10);
			return Number.isFinite(code) ? safeFromCodePoint(code, match) : match;
		}
		return HTML_ENTITIES[lower] ?? match;
	});
}

function safeFromCodePoint(code, fallback) {
	try {
		return String.fromCodePoint(code);
	} catch (e) {
		return fallback;
	}
}
