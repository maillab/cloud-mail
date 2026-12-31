import { decodeHTML } from 'entities';

const emailUtils = {

	getDomain(email: unknown) {
		if (typeof email !== 'string') return '';
		const parts = email.split('@');
		return parts.length === 2 ? parts[1] : '';
	},

	getName(email: unknown) {
		if (typeof email !== 'string') return '';
		const parts = email.trim().split('@');
		return parts.length === 2 ? parts[0] : '';
	},

	getBaseEmail(email: string) {
		const parts = email.split('@');
		if (parts.length !== 2) return '';
		const localPart = parts[0].split('+')[0];
		return localPart + '@' + parts[1];
	},

	formatText(text?: string | null) {
		if (!text) return ''
		return text
			.split('\n')
			.map(line => {
				return line.replace(/[\u200B-\u200F\uFEFF\u034F\u200B-\u200F\u00A0\u3000\u00AD]/g, '')
					.replace(/\s+/g, ' ')
					.trim();
			})
			.join('\n')
			.replace(/\n{3,}/g, '\n')
			.trim();
	},

	htmlToText(content: string | null | undefined, separator = '\n') {
		if (!content) return '';
		let text = String(content)
			.replace(/<!--[\s\S]*?-->/g, ' ')
			.replace(/<(script|style|title|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
		// 列表只需空格，跳过正文的分段处理。
		if (separator !== ' ') {
			text = text.replace(/<\/?(?:br|p|div|li|tr|td|th|h[1-6]|blockquote|section|article|table|ul|ol)(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, separator);
		}
		text = text.replace(/<\/?[a-z!](?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, ' ');
		return this.formatText(decodeHTML(text).replace(/\u00a0/g, ' '));
	},

	htmlToListText(content?: string | null) {
		return this.htmlToText(content, ' ');
	}
};

export default emailUtils;
