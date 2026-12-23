import { parseHTML } from 'linkedom';
import domainUtils from '../utils/domain-uitls';

// 整段移除的危险标签（含 SVG/MathML/样式与易引发解析差异的标签）
const FORBIDDEN_TAGS = [
	'script', 'iframe', 'object', 'embed', 'frame', 'frameset', 'base', 'form', 'meta',
	'link', 'style', 'svg', 'math', 'template', 'noscript', 'textarea', 'title', 'xmp',
	'input', 'button', 'select'
];
// 需要校验协议的属性
const URL_ATTRS = ['href', 'xlink:href', 'src', 'action', 'formaction', 'background', 'poster', 'data', 'srcdoc'];
// 链接类属性,连 data: 协议一并拒绝
const HREF_ATTRS = ['href', 'xlink:href', 'action', 'formaction', 'srcdoc'];
// 危险协议(javascript: / vbscript: / data:text/html / data:image/svg+xml 等)
const DANGEROUS_PROTOCOL = /^(javascript|vbscript|file|blob):|^data:(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml)/i;
// 禁止覆盖整屏或注入表达式的内联样式属性
const DANGEROUS_INLINE_STYLE = /(^|;)\s*(position|inset|top|right|bottom|left|z-index|behavior|-moz-binding)\s*:[^;]*/gi;
const DANGEROUS_STYLE_VALUE = /(expression\s*\(|javascript\s*:|vbscript\s*:|@import|url\s*\(\s*['"]?\s*(javascript|vbscript|data:text\/html))/i;

function sanitizeInlineStyle(rawStyle = '') {
	if (typeof rawStyle !== 'string' || !rawStyle) return '';
	let cleaned = rawStyle.replace(/[\r\n<>]/g, ' ');
	if (DANGEROUS_STYLE_VALUE.test(cleaned)) return '';
	cleaned = cleaned.replace(DANGEROUS_INLINE_STYLE, ';');
	return cleaned.replace(/"/g, '&quot;').trim();
}

export default function emailHtmlTemplate(html, domain) {

	const { document } = parseHTML(String(html || ''));

	// 取出 <body> 的 style 并安全清洗后挂到容器属性上，不再拼接进 <style>
	const bodyStyle = sanitizeInlineStyle(document.body?.getAttribute?.('style') || '');

	// 清洗邮件HTML:移除危险标签、on* 事件属性与危险协议,防止存储型XSS
	document.querySelectorAll(FORBIDDEN_TAGS.join(',')).forEach(el => el.remove());

	document.querySelectorAll('*').forEach(el => {

		Array.from(el.attributes).forEach(attr => {

			const name = attr.name.toLowerCase();

			// 移除所有 on* 事件属性与 srcdoc/formaction
			if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') {
				el.removeAttribute(attr.name);
				return;
			}

			if (name === 'style') {
				const safeStyle = sanitizeInlineStyle(attr.value || '');
				if (safeStyle) {
					el.setAttribute(attr.name, safeStyle);
				} else {
					el.removeAttribute(attr.name);
				}
				return;
			}

			if (!URL_ATTRS.includes(name) && !name.endsWith(':href')) {
				return;
			}

			// 去掉空白/控制字符(charCode <= 32),避免 javascript: 被拆分绕过
			const value = [...(attr.value || '')].filter(ch => ch.charCodeAt(0) > 32).join('');

			if (DANGEROUS_PROTOCOL.test(value) || (HREF_ATTRS.includes(name) && /^data:/i.test(value))) {
				el.removeAttribute(attr.name);
			}

		});

		if (el.tagName?.toLowerCase() === 'a' && el.hasAttribute('href')) {
			el.setAttribute('target', '_blank');
			el.setAttribute('rel', 'noopener noreferrer nofollow');
		}

	});

	let cleanedHtml = document.body ? document.body.innerHTML : document.toString();
	cleanedHtml = cleanedHtml.replace(/<\/?body[^>]*>/gi, '');
	cleanedHtml = cleanedHtml.replace(/{{domain}}/g, domainUtils.toOssDomain(domain) + '/');

	return `<!DOCTYPE html>
<html lang='en'>
<head>
    <meta charset='UTF-8'>
    <meta name='viewport' content='width=device-width, initial-scale=1.0'>
    <style>
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        html, body {
            background: #FFF;
            width: 100%;
            min-height: 100%;
            font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            font-size: 14px;
            line-height: 1.5;
            color: #13181D;
            word-break: break-word;
        }

        .content-box {
            padding: 15px 10px;
            width: 100%;
            overflow: auto;
        }

        h1, h2, h3, h4 {
            font-size: 18px;
            font-weight: 700;
        }

        p {
            margin: 0;
        }

        a {
            text-decoration: none;
            color: #0E70DF;
        }

        img:not(table img) {
            max-width: 100% !important;
            height: auto !important;
        }
    </style>
</head>
<body>
    <div class='content-box'${bodyStyle ? ` style="${bodyStyle}"` : ''}>
        ${cleanedHtml}
    </div>
</body>
</html>`
}
