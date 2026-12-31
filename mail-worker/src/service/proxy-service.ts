import type { HtmlTag } from '../utils/html-tags';
import type { ServiceContext } from '../hono/context';
import { scanTags, renderTags } from '../utils/html-tags';
import { and, eq, or, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import email from '../entity/email';
import settingService from './setting-service';

// 邮件外链图片代理。

// 可能带远程图地址的属性；data-* 覆盖懒加载写法。
const ATTRS = ['src', 'poster', 'background', 'data-src', 'data-original', 'data-lazy-src'];

const PROXY_BLOCKED_MEDIA_TYPES = new Set([
	'image/svg+xml', 'text/html', 'text/css',
	'application/pdf',
	'application/javascript', 'application/x-javascript', 'application/ecmascript', 'application/x-ecmascript',
	'text/javascript', 'text/ecmascript', 'text/xml', 'application/xml'
]);

const PROXY_IMAGE_EXTENSIONS = new Map([
	['avif', 'image/avif'], ['bmp', 'image/bmp'], ['gif', 'image/gif'],
	['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['jpe', 'image/jpeg'], ['jfif', 'image/jpeg'],
	['pjpeg', 'image/pjpeg'], ['png', 'image/png'], ['webp', 'image/webp'],
	['apng', 'image/apng'], ['ico', 'image/x-icon']
]);

const PROXY_IP_PLACEHOLDER = '192.0.2.1';
const PROXY_MAX_REDIRECTS = 20;
const PROXY_REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

type RewriteUrl = (raw: string) => string | null | Promise<string | null>;

const proxyService = {

	// Telegram 邮件预览使用邮件 ID，让代理端按邮件正文验证图片 URL。
	async rewriteHtml(c: ServiceContext, html: string, emailId: number): Promise<string> {
		if (!html || !emailId) {
			return html;
		}
		const { r2Domain } = await settingService.query(c);
		return this.applyRewrite(html, this.rewriter(emailId, r2Domain), r2Domain);
	},

	// 发出邮件前把 /proxy?url= 还原成原始外链，避免引用正文把代理地址带给收件人。
	restoreHtml(html: string): string {
		if (!html) {
			return html;
		}
		return this.applyRestore(html);
	},

	// Worker 入口 /proxy：邮件正文包含目标 URL 时，代拉图片。
	async fetchImage(c: ServiceContext, params: URLSearchParams): Promise<Response> {
		const rawUrl = params.get('url');
		const emailId = params.get('emailId');
		if (!rawUrl || !/^[1-9]\d{0,12}$/.test(emailId || '')) return new Response(null, { status: 403 });
		try {
			const target = this.proxyTarget(rawUrl);
			if (!target) return new Response(null, { status: 400 });
			const sourceForms = [rawUrl, rawUrl.replace(/&/g, '&amp;'), rawUrl.replace(/^https:/i, '')];
			const match = await orm(c).select({ emailId: email.emailId }).from(email)
				.where(and(
					eq(email.emailId, Number(emailId)),
					or(...sourceForms.map(source => sql`instr(${email.content}, ${source}) > 0`))
				))
				.limit(1)
				.get();
			if (!match) return new Response(null, { status: 403 });

			return this.fetchValidatedImage(target);
		} catch {
			return new Response(null, { status: 502 });
		}
	},

	// 获取经过校验的图片。
	async fetchValidatedImage(initialTarget: URL): Promise<Response> {
		try {
			let target = initialTarget;

			const requestOptions = {
				redirect: 'manual',
				// 使用文档保留地址覆盖可修改的访客 IP 头。
				headers: {
					'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
					'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/jxl,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
					'Accept-Encoding': 'gzip, deflate, br, zstd',
					'X-Real-IP': PROXY_IP_PLACEHOLDER,
					'CF-Connecting-IP': PROXY_IP_PLACEHOLDER
				}
			};

			let res = await fetch(target.href, requestOptions);

			for (let redirects = 0; PROXY_REDIRECT_STATUSES.has(res.status); redirects++) {
				const location = res.headers.get('Location');
				await res.body?.cancel();
				if (redirects >= PROXY_MAX_REDIRECTS) {
					return new Response(null, { status: 502 });
				}
				target = this.proxyTarget(location, target);
				if (!target) {
					return new Response(null, { status: 502 });
				}
				res = await fetch(target.href, requestOptions);
			}

			if (!res.ok) {
				return res;
			}

			let type = res.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();

			if (!type || type === 'application/octet-stream') {
				// 从最终 URL 去掉查询参数和片段后，按结尾扩展名推断图片类型。
				const urlWithoutQuery = target.href.split(/[?#]/, 1)[0];
				const extension = urlWithoutQuery.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
				type = PROXY_IMAGE_EXTENSIONS.get(extension) || 'application/octet-stream';
			}

			if (!res.body || (type !== 'image/svg+xml' && (PROXY_BLOCKED_MEDIA_TYPES.has(type) || type.endsWith('+xml')))) {
				await res.body?.cancel();
				return new Response(null, { status: 415 });
			}

			if (type === 'image/svg+xml') {
				const svg = await this.sanitizeSvg(await res.text());
				if (!svg) return new Response(null, { status: 415 });
				return new Response(svg, {
					status: res.status,
					headers: new Headers({
						'Content-Type': 'image/svg+xml',
						'X-Content-Type-Options': 'nosniff',
						'Content-Security-Policy': "sandbox; default-src 'none'",
						'Referrer-Policy': 'no-referrer',
						'Cache-Control': 'public, max-age=3600'
					})
				});
			}

			const headers = new Headers({
				'Content-Type': type,
				'X-Content-Type-Options': 'nosniff',
				'Content-Security-Policy': "sandbox; default-src 'none'",
				'Referrer-Policy': 'no-referrer',
				'Cache-Control': 'public, max-age=3600'
			});

			const disposition = res.headers.get('Content-Disposition');
			if (disposition) {
				headers.set('Content-Disposition', disposition);
			}

			let body = res.body;
			const length = res.headers.get('Content-Length');
			const encoding = res.headers.get('Content-Encoding')?.toLowerCase();

			// Workers 从固定长度流生成 Content-Length。压缩响应的上游长度可能与解码后的内容不同。
			if (length && /^\d+$/.test(length) && Number.isSafeInteger(Number(length)) && (!encoding || encoding === 'identity')) {
				const { readable, writable } = new FixedLengthStream(Number(length));
				// 传输错误会通过 readable 传给客户端。
				body.pipeTo(writable).catch(() => {});
				body = readable;
			}

			return new Response(body, { status: res.status, headers });
		} catch {
			return new Response(null, { status: 502 });
		}
	},

	// 清理 SVG 内容。
	sanitizeSvg(source: string): string {
		let svg = String(source || '').match(/<svg\b[\s\S]*<\/svg\s*>/i)?.[0];
		if (!svg) return '';

		svg = svg.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '');
		svg = svg.replace(/<(script|iframe|object|embed|foreignObject|audio|video|image|use|style|link|meta|animate|animateMotion|animateTransform|set|feImage)\b[^>]*>[\s\S]*?<\/\1\s*>|<(?:script|iframe|object|embed|foreignObject|audio|video|image|use|style|link|meta|animate|animateMotion|animateTransform|set|feImage)\b[^>]*\/?>/gi, '');
		svg = svg.replace(/\s+(?:on[a-z0-9_:-]*|style|srcdoc|xml:base)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
		svg = svg.replace(/\s+((?:xlink:)?href)\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/gi, (attribute, name, quotedValue, doubleQuotedValue, singleQuotedValue) => {
			const value = doubleQuotedValue ?? singleQuotedValue ?? quotedValue;
			return value.startsWith('#') ? attribute : '';
		});
		svg = svg.replace(/\s+([^\s=/>]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (attribute, name) => {
			return /url\s*\(/i.test(attribute) ? '' : attribute;
		});

		return svg;
	},

	// ---------- 私有方法 ----------

	rewriter(emailId: number, r2Domain: string): (raw: string) => string | null {
		return raw => {
			const restored = this.fromProxyPath(raw);
			const url = restored || (this.shouldProxyUrl(raw, r2Domain) ? this.absoluteUrl(raw) : null);
			if (!url) return null;
			return '/proxy?' + new URLSearchParams({ url, emailId: String(emailId) });
		};
	},

	// 解析可代理地址。
	proxyTarget(rawUrl: string, base?: URL): URL | null {
		if (!rawUrl?.trim()) {
			return null;
		}
		try {
			const url = new URL(rawUrl, base);
			const host = url.hostname.replace(/\.$/, '');
			if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
				return null;
			}
			// 过滤 IP 字面量和本地域名，不解析 DNS 记录。
			if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host) ||
				/\.(localhost|local|internal)$/.test(host)) {
				return null;
			}
			return url;
		} catch {
			return null;
		}
	},

	// 扫描媒体标签。
	mediaTags(html: string): ReturnType<typeof scanTags> {
		return scanTags(html, (name, tail, closing) => name === 'picture' || (!closing &&
			(/^(img|source|video|audio|track|input|style)$/.test(name) || /\s(?:style|background)\s*=/i.test(tail))));
	},

	// 在生成代理链接前移除疑似追踪图：宽或高为 0，或宽高均为 1px 的外链图片。
	// 检查普通、懒加载和响应式图片来源，也识别已经改写过的代理链接。
	removeTrackingImages(tags: HtmlTag[], r2Domain: string): void {
		const external = (url: string) => this.fromProxyPath(url) || this.shouldProxyUrl(url, r2Domain);
		const hasExternal = (tag: HtmlTag) => ATTRS.some(key => external(tag.attrs.get(key))) ||
			tag.attrs.get('srcset')?.split(',').some(part => external(part.trim().split(/\s+/, 1)[0]));
		const tiny = (tag: HtmlTag) => {
			const width = this.imageDimension(tag, 'width');
			const height = this.imageDimension(tag, 'height');
			return width === 0 || height === 0 || (width === 1 && height === 1);
		};

		let picture;
		for (const tag of tags) {
			if (tag.name === 'picture') {
				if (!tag.closing) {
					picture = { start: tag, external: false, tiny: false };
				} else {
					if (picture?.tiny && picture.external) {
						picture.start.remove = true;
						picture.start.end = tag.end;
					}
					picture = null;
				}
			} else if (tag.name === 'source' && picture && hasExternal(tag)) {
				picture.external = true;
			} else if (tag.name === 'img' && tiny(tag)) {
				if (picture) picture.tiny = true;
				if (hasExternal(tag)) {
					tag.remove = true;
					if (picture) picture.external = true;
				}
			}
		}
	},

	// 优先读取内联样式，再回退到对应的 HTML 属性。
	// 仅识别过滤规则所需的 0 和 1px，其余值返回 undefined。
	imageDimension(img: HtmlTag, name: string): number | undefined {
		const style = img.attrs.get('style') || '';
		const dimension = style.split(';').reverse().find(rule => rule.split(':', 1)[0].trim().toLowerCase() === name);
		const value = (dimension?.split(':')[1] || img.attrs.get(name) || '').replace(/\s*!important$/i, '').trim();
		if (/^(?:0+(?:\.0+)?|\.0+)(?:px|%)?$/i.test(value)) {
			return 0;
		}
		if (/^0*1(?:\.0+)?(?:px)?$/i.test(value)) {
			return 1;
		}
	},

	// Telegram 预览将图片属性、srcset 和 CSS url 改成同源代理地址。
	async applyRewrite(html: string, rewriteUrl: RewriteUrl, r2Domain: string): Promise<string> {
		const tags = this.mediaTags(html);
		this.removeTrackingImages(tags, r2Domain);
		const updates = [];
		for (const tag of tags) {
			if (tag.remove || tag.closing) continue;
			const { attrs } = tag;
			for (const key of ATTRS) {
				if (!attrs.has(key)) continue;
				updates.push(Promise.resolve(rewriteUrl(attrs.get(key))).then(path => {
					if (path) attrs.set(key, path);
				}));
			}
			if (attrs.has('srcset')) {
				updates.push(this.rewriteSrcset(attrs.get('srcset'), rewriteUrl).then(value => attrs.set('srcset', value)));
			}
			if (attrs.has('style')) {
				updates.push(this.rewriteCssUrls(attrs.get('style'), rewriteUrl).then(value => attrs.set('style', value)));
			}
			if (tag.name === 'style') {
				updates.push(this.rewriteCssUrls(tag.body, rewriteUrl).then(value => { tag.body = value; }));
			}
		}
		await Promise.all(updates);
		return renderTags(html, tags);
	},

	// 把正文里的 /proxy?url= 还原成原始地址。
	applyRestore(html: string): string {
		const tags = this.mediaTags(html);
		for (const tag of tags) {
			const { attrs } = tag;
			for (const key of ATTRS) {
				const original = this.fromProxyPath(attrs.get(key));
				if (original) attrs.set(key, original);
			}
			if (attrs.has('srcset')) attrs.set('srcset', this.restoreSrcset(attrs.get('srcset')));
			if (attrs.has('style')) attrs.set('style', this.restoreCssUrls(attrs.get('style')));
			if (tag.name === 'style') tag.body = this.restoreCssUrls(tag.body);
		}
		return renderTags(html, tags);
	},

	// 从新旧代理链接中还原原图地址，兼容编辑器输出的相对地址。
	fromProxyPath(raw: string): string | null {
		if (!raw || !String(raw).includes('proxy?')) {
			return null;
		}
		try {
			const path = new URL(raw, 'https://proxy.invalid/');
			if (path.pathname !== '/proxy') {
				return null;
			}
			const original = path.searchParams.get('url');
			return /^https?:\/\//i.test(original || '') ? original : null;
		} catch {
			return null;
		}
	},

	// 协议相对地址 //cdn.example/a.png 补成 https:。
	absoluteUrl(value: unknown): string {
		const trimmed = String(value).trim();
		if (trimmed.startsWith('//')) {
			return 'https:' + trimmed;
		}
		return trimmed;
	},

	// 只代理 http(s) 外链；跳过 CID、data/blob、本站附件、已代理地址、自有 R2。
	shouldProxyUrl(raw: string, r2Domain: string): boolean {
		if (!raw) {
			return false;
		}
		const value = String(raw).trim();
		if (!value || value.startsWith('{{domain}}') || /^(data:|blob:|cid:)/i.test(value)) {
			return false;
		}
		if (value.includes('proxy?url=')) {
			return false;
		}
		if (value.startsWith('//')) {
			return this.shouldProxyUrl('https:' + value, r2Domain);
		}
		if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
			return false;
		}

		let parsed;
		try {
			parsed = new URL(value);
		} catch {
			return false;
		}
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			return false;
		}
		const origin = this.r2Origin(r2Domain);
		return !(origin && parsed.origin === origin);
	},

	// 改写 srcset 里每一段 URL，保留 1x / 2x 等描述符。
	async rewriteSrcset(srcset: string, rewriteUrl: RewriteUrl): Promise<string> {
		const parts = await Promise.all(String(srcset).split(',').map(async part => {
			const bits = part.trim().split(/\s+/);
			const path = await rewriteUrl(bits[0]);
			if (path) {
				bits[0] = path;
			}
			return bits.join(' ');
		}));
		return parts.join(', ');
	},

	// 还原 srcset 里每一段代理地址。
	restoreSrcset(srcset: string): string {
		return String(srcset).split(',').map(part => {
			const bits = part.trim().split(/\s+/);
			const original = this.fromProxyPath(bits[0]);
			if (original) {
				bits[0] = original;
			}
			return bits.join(' ');
		}).join(', ');
	},

	// 改写 style / <style> 中的 url(...)，一般是背景图。
	async rewriteCssUrls(css: string, rewriteUrl: RewriteUrl): Promise<string> {
		if (!css) {
			return css;
		}
		const pattern = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
		const paths = await Promise.all(Array.from(css.matchAll(pattern), match => rewriteUrl(match[2])));
		let index = 0;
		return css.replace(pattern, (match, quote) => {
			const path = paths[index++];
			return path ? 'url(' + quote + path + quote + ')' : match;
		});
	},

	// 还原 CSS url(...) 里的代理地址。
	restoreCssUrls(css: string): string {
		if (!css) {
			return css;
		}
		return String(css).replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, quote, url) => {
			const original = this.fromProxyPath(url);
			if (!original) {
				return match;
			}
			return `url(${quote}${original}${quote})`;
		});
	},

	// 把配置里的 R2 域名收成 origin，用来识别自有对象存储上的图。
	r2Origin(r2Domain: string): string {
		if (!r2Domain) {
			return '';
		}
		try {
			const withScheme = /^https?:\/\//i.test(r2Domain) ? r2Domain : `https://${r2Domain}`;
			return new URL(withScheme).origin;
		} catch {
			return '';
		}
	}
};

export default proxyService;
