import { parseHTML } from 'linkedom';

export const MAX_TRANSLATE_TEXT_LENGTH = 30000;
export const MAX_TRANSLATE_HTML_LENGTH = 150000;
export const MAX_TRANSLATE_SEGMENTS = 400;
export const MAX_TRANSLATE_SUBJECT_LENGTH = 2000;

const SKIP_TAGS = new Set([
	'script',
	'style',
	'noscript',
	'template',
	'head',
	'title',
	'textarea',
	'svg',
	'math',
	'code',
	'pre',
	'kbd',
	'samp'
]);

const URL_OR_EMAIL_RE = /^(?:https?:\/\/\S+|www\.\S+|mailto:\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/i;

export function splitWhitespace(text) {
	const value = String(text ?? '');
	if (!value) {
		return { leading: '', core: '', trailing: '' };
	}
	const leadingMatch = value.match(/^\s*/);
	const trailingMatch = value.match(/\s*$/);
	const leading = leadingMatch ? leadingMatch[0] : '';
	const trailing = trailingMatch ? trailingMatch[0] : '';
	if (leading.length >= value.length) {
		return { leading: value, core: '', trailing: '' };
	}
	return {
		leading,
		core: value.slice(leading.length, value.length - trailing.length),
		trailing
	};
}

export function shouldTranslateCore(core) {
	const value = String(core ?? '').trim();
	if (!value || !/\p{L}/u.test(value)) {
		return false;
	}
	if (URL_OR_EMAIL_RE.test(value)) {
		return false;
	}
	return true;
}

export function extractHtmlSegments(html) {
	const source = String(html ?? '');
	const isDocument = /<body[\s>]/i.test(source);
	const hadDoctype = /^\s*<!doctype/i.test(source);
	const wrapped = isDocument
		? source
		: `<!DOCTYPE html><html><body>${source}</body></html>`;
	const { document } = parseHTML(wrapped);
	const segments = [];
	const root = document.body || document.documentElement;

	const walk = node => {
		if (!node) {
			return;
		}
		if (node.nodeType === 3) {
			const raw = node.textContent ?? '';
			const { leading, core, trailing } = splitWhitespace(raw);
			if (!core) {
				return;
			}
			const normalizedCore = core.replace(/\s+/g, ' ').trim();
			if (!shouldTranslateCore(normalizedCore)) {
				return;
			}
			segments.push({
				node,
				leading,
				core: normalizedCore,
				trailing,
				original: raw
			});
			return;
		}
		if (node.nodeType !== 1) {
			return;
		}
		const tag = String(node.tagName || '').toLowerCase();
		if (SKIP_TAGS.has(tag)) {
			return;
		}
		const translateAttr = node.getAttribute?.('translate');
		if (translateAttr && translateAttr.toLowerCase() === 'no') {
			return;
		}
		const className = node.getAttribute?.('class') || '';
		if (/(^|\s)notranslate(\s|$)/i.test(className)) {
			return;
		}
		for (const child of Array.from(node.childNodes || [])) {
			walk(child);
		}
	};

	walk(root);

	return {
		document,
		segments,
		isDocument,
		hadDoctype
	};
}

export function applyHtmlTranslations(extracted, translations) {
	const { document, segments, isDocument, hadDoctype } = extracted;
	segments.forEach((segment, index) => {
		const translated = String(translations?.[index] ?? '').trim();
		if (!translated) {
			return;
		}
		segment.node.textContent = segment.leading + translated + segment.trailing;
	});
	if (isDocument) {
		const html = document.documentElement?.outerHTML ?? '';
		return hadDoctype ? `<!DOCTYPE html>${html}` : html;
	}
	return document.body?.innerHTML ?? '';
}
