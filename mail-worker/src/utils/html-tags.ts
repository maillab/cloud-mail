import { decodeHTMLAttribute, escapeAttribute } from 'entities';

// 只解析需要改写的标签，保留原文的其余部分。跳过注释和原始文本中的伪标签。
export interface HtmlTag {
	name: string;
	attrs: Map<string, string>;
	closing: boolean;
	selfClosing: boolean;
	body: string;
	start: number;
	end: number;
	remove?: boolean;
}

export function scanTags(html: string, select: (name: string, tail: string, closing: boolean) => boolean): HtmlTag[] {
	const start = /<!--|<(\/?)([a-z][\w:-]*)(?=[\s/>])/gi;
	const end = /(?:[^"'<>]|"[^"]*"|'[^']*')*>/y;
	const rawEnd = /<\/(script|style|textarea|title)\s*>/gi;
	const tags = [];
	let match;
	while ((match = start.exec(html))) {
		if (match[0] === '<!--') {
			const close = html.indexOf('-->', start.lastIndex);
			if (close < 0) break;
			start.lastIndex = close + 3;
			continue;
		}
		const name = match[2].toLowerCase();
		end.lastIndex = start.lastIndex;
		const tail = end.exec(html);
		if (!tail) continue;
		start.lastIndex = end.lastIndex;
		const closing = Boolean(match[1]);
		let body = '';
		if (!closing && /^(script|style|textarea|title)$/.test(name)) {
			rawEnd.lastIndex = start.lastIndex;
			let close;
			while ((close = rawEnd.exec(html)) && close[1].toLowerCase() !== name) {}
			body = html.slice(start.lastIndex, close?.index);
			start.lastIndex = close ? rawEnd.lastIndex : html.length;
		}
		if (!select(name, tail[0], closing)) continue;
		const attrs = new Map();
		for (const attr of tail[0].matchAll(/([^\s"'=<>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
			const key = attr[1].toLowerCase();
			if (!attrs.has(key)) attrs.set(key, decodeHTMLAttribute(attr[2] ?? attr[3] ?? attr[4] ?? ''));
		}
		tags.push({ name, attrs, closing, selfClosing: tail[0].endsWith('/>'), body, start: match.index, end: start.lastIndex });
	}
	return tags;
}

export function renderTags(html: string, tags: HtmlTag[]) {
	const chunks = [];
	let offset = 0;
	for (const tag of tags) {
		if (tag.start < offset) continue;
		chunks.push(html.slice(offset, tag.start));
		offset = tag.end;
		if (tag.remove) continue;
		if (tag.closing) {
			chunks.push(html.slice(tag.start, tag.end));
			continue;
		}
		chunks.push('<', tag.name);
		for (const [name, value] of tag.attrs) {
			chunks.push(' ', name, '="', escapeAttribute(value), '"');
		}
		chunks.push(tag.selfClosing ? ' />' : '>');
		if (/^(style|textarea|title|script)$/.test(tag.name)) {
			chunks.push(tag.body, '</', tag.name, '>');
		}
	}
	chunks.push(html.slice(offset));
	return chunks.join('');
}

export function imageTags(html: string) {
	return scanTags(html, (name, _, closing) => !closing && name === 'img');
}
