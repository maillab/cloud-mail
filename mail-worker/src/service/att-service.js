import orm from '../entity/orm';
import { att } from '../entity/att';
import { and, eq, inArray, desc } from 'drizzle-orm';
import r2Service from './r2-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { attConst } from '../const/entity-const';
import { parseHTML } from 'linkedom';
import { v4 as uuidv4 } from 'uuid';
import domainUtils from '../utils/domain-uitls';
import settingService from "./setting-service";
import proxyService from './proxy-service';
import { IMMUTABLE_CACHE_CONTROL, isDangerousAttType, isSafeInlineAtt, sanitizeDispositionFilename } from '../utils/att-headers';
import { isPublicAssetKey } from '../utils/edge-cache';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

const CHUNK_SIZE = 90;
// D1 enforces 100 bound params per statement; attachments table inserts up to 15 columns per row.
const ATT_INSERT_CHUNK = 5;
const MAX_INLINE_IMAGES = 10;

const attService = {

	async insertRows(c, rows) {
		if (!Array.isArray(rows) || rows.length === 0) return;
		for (let i = 0; i < rows.length; i += ATT_INSERT_CHUNK) {
			const chunk = rows.slice(i, i + ATT_INSERT_CHUNK);
			await orm(c).insert(att).values(chunk).run();
		}
	},

	// Include embedded images even though they are hidden from the download list.
	async copyForRecipient(c, sourceId, { userId, accountId, emailId }) {
		await c.env.db.prepare(`
			INSERT INTO attachments (user_id, account_id, email_id, key, filename, mime_type, size,
				status, type, disposition, related, content_id, encoding)
			SELECT ?, ?, ?, key, filename, mime_type, size, status, type, disposition, related, content_id, encoding
			FROM attachments WHERE email_id = ?
		`).bind(userId, accountId, emailId, sourceId).run();
	},

	async addAtt(c, attachments) {
		if (!Array.isArray(attachments) || attachments.length === 0) return;

		const stored = new Set();
		for (const attachment of attachments) {
			if (stored.has(attachment.key)) continue;
			stored.add(attachment.key);

			const safeFilename = sanitizeDispositionFilename(attachment.filename);
			const metadate = {
				contentType: isDangerousAttType(attachment.mimeType)
					? 'application/octet-stream'
					: attachment.mimeType,
			};

			if (attachment.contentId) {
				metadate.cacheControl = IMMUTABLE_CACHE_CONTROL;
				metadate.contentDisposition = isSafeInlineAtt(attachment.mimeType)
					? `inline; filename="${safeFilename}"`
					: `attachment; filename="${safeFilename}"`;
			} else {
				metadate.contentDisposition = `attachment; filename="${safeFilename}"`;
			}

			await r2Service.putObj(c, attachment.key, attachment.content, metadate);

		}

		await this.insertRows(c, attachments);
	},

	async toImageUrlHtml(c, content, userId) {

		const { r2Domain } = await settingService.query(c);

		const { document } = parseHTML(content);

		const images = Array.from(document.querySelectorAll('img'));

		let imageDataList = [];
		let inlineCount = 0;
		const ossDomain = domainUtils.toOssDomain(r2Domain);

		for (const img of images) {

			//邮件正文base64图片转cid附件
			const src = img.getAttribute('src');
			if (src && src.startsWith('data:image')) {
				if (++inlineCount > MAX_INLINE_IMAGES) throw new BizError(t('imageAttLimit'));
				const file = fileUtils.decodeDataUrl(src);
				const buff = file.bytes;
				const cid = uuidv4().replace(/-/g, '');
				const key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(buff) + fileUtils.getExtFileName(file.name);

				img.setAttribute('src', 'cid:' + cid);

				imageDataList.push({
					key,
					filename: sanitizeDispositionFilename(file.name),
					mimeType: file.type,
					size: buff.byteLength,
					buff,
					content: file.data,
					contentId: cid
				});
			}

			// TinyMCE 可能把路径收成 ../attachments 或 /attachments
			const proxyUrl = proxyService.fromProxyPath(src);
			if (proxyUrl) {
				img.setAttribute('src', proxyUrl);
			}

			const attKey = this.fromAttSrc(src);
			const fromOss = ossDomain && src && src.startsWith(ossDomain);

			//邮件正文站内图片转cid附件
			if (fromOss || attKey) {

				const cid = uuidv4().replace(/-/g, '');
				img.setAttribute('src', 'cid:' + cid);

				imageDataList.push({
					key: fromOss ? src.replace(ossDomain + '/', '') : attKey,
					contentId: cid,
					type: attConst.type.EMBED
				});

			}

			const hasInlineWidth = img.hasAttribute('width');
			const style = img.getAttribute('style') || '';
			const hasStyleWidth = /(^|\s)width\s*:\s*[^;]+/.test(style);

			if (!hasInlineWidth && !hasStyleWidth) {
				const newStyle = (style ? style.trim().replace(/;$/, '') + '; ' : '') + 'max-width: 100%;';
				img.setAttribute('style', newStyle);
			}
		}

		// 查询已有内嵌 URL 图片信息（强制校验归属 userId，防止越权读取他人附件）
		const keys = [...new Set(imageDataList.filter(item => !item.content && item.key).map(item => item.key))];
		const dbImageList = await this.selectOneByKeys(c, keys, userId);

		// A repeated inline image needs only one object read and one buffer.
		const byKey = new Map(dbImageList.map(item => [item.key, item]));
		const imageBuffers = new Map();
		for (const image of imageDataList) {
			if (image.content) continue;
			const dbImage = byKey.get(image.key);
			if (!dbImage) continue;
			if (inlineCount >= MAX_INLINE_IMAGES) throw new BizError(t('imageAttLimit'));
			image.size = dbImage.size;
			image.filename = dbImage.filename;
			image.mimeType = dbImage.mimeType;
			image.contentType = dbImage.mimeType;
			if (!imageBuffers.has(image.key)) {
				const obj = await r2Service.getObj(c, image.key);
				imageBuffers.set(image.key, obj instanceof ArrayBuffer ? obj : await obj?.arrayBuffer());
			}
			image.content = imageBuffers.get(image.key);
			if (image.content) inlineCount++;
		}

		imageDataList = imageDataList.filter(image => image.content);

		return { imageDataList, html: document.toString() };
	},

	async saveSendAtt(c, attList, userId, accountId, emailId, stored = new Map()) {
		if (!Array.isArray(attList) || attList.length === 0) return;

		const attDataList = [];

		for (const item of attList) {
			const safeFilename = sanitizeDispositionFilename(item.filename);
			const rawMime = item.type || item.contentType || 'application/octet-stream';
			// Reuse only server-derived object keys for this send, never keys from the request.
			let saved = stored.get(item);
			if (!saved) {
				const bytes = fileUtils.base64ToUint8Array(item.content);
				const key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(bytes) + fileUtils.getExtFileName(safeFilename);
				if (!stored.has(key)) {
					await r2Service.putObj(c, key, bytes, {
						contentType: isDangerousAttType(rawMime) ? 'application/octet-stream' : rawMime,
						cacheControl: IMMUTABLE_CACHE_CONTROL,
						contentDisposition: 'attachment; filename="' + safeFilename + '"'
					});
					stored.set(key, true);
				}
				saved = { key, size: bytes.byteLength };
				stored.set(item, saved);
			}
			attDataList.push({
				userId,
				accountId,
				emailId,
				key: saved.key,
				size: saved.size,
				filename: safeFilename,
				mimeType: rawMime,
				type: attConst.type.ATT
			});
		}

		await this.insertRows(c, attDataList);
	},

	async saveArticleAtt(c, attDataList, userId, accountId, emailId, stored = new Map()) {
		if (!Array.isArray(attDataList) || attDataList.length === 0) return;

		for (const attData of attDataList) {
			attData.userId = userId;
			attData.emailId = emailId;
			attData.accountId = accountId;
			attData.type = attConst.type.EMBED;
			if (!attData.buff || stored.has(attData.key)) {
				continue;
			}
			const safeFilename = sanitizeDispositionFilename(attData.filename);
			await r2Service.putObj(c, attData.key, attData.buff, {
				contentType: isDangerousAttType(attData.mimeType)
					? 'application/octet-stream'
					: attData.mimeType,
				cacheControl: IMMUTABLE_CACHE_CONTROL,
				contentDisposition: isSafeInlineAtt(attData.mimeType)
					? `inline; filename="${safeFilename}"`
					: `attachment; filename="${safeFilename}"`
			});
			stored.set(attData.key, true);
			delete attData.buff;
		}

		await this.insertRows(c, attDataList);

	},

	async selectByEmailIds(c, emailIds) {
		if (!emailIds || emailIds.length === 0) return [];
		if (emailIds.length <= CHUNK_SIZE) {
			return orm(c).select().from(att).where(
				and(
					inArray(att.emailId, emailIds),
					eq(att.type, attConst.type.ATT)
				)
			).all();
		}
		const allRows = [];
		for (let i = 0; i < emailIds.length; i += CHUNK_SIZE) {
			const chunk = emailIds.slice(i, i + CHUNK_SIZE);
			const rows = await orm(c).select().from(att).where(
				and(inArray(att.emailId, chunk), eq(att.type, attConst.type.ATT))
			).all();
			allRows.push(...rows);
		}
		return allRows;
	},

	async removeUnreferenced(c, candidates) {
		const keysToCheck = candidates.filter(key => isPublicAssetKey(key) && key.startsWith('attachments/'));
		if (!keysToCheck.length) return;
		const stillUsedKeys = new Set();

		for (let i = 0; i < keysToCheck.length; i += CHUNK_SIZE) {
			const chunk = keysToCheck.slice(i, i + CHUNK_SIZE);
			const placeholders = chunk.map(() => '?').join(', ');
			const res = await c.env.db.prepare(
				`SELECT DISTINCT key FROM attachments WHERE key IN (${placeholders})`
			).bind(...chunk).all();
			for (const row of res.results || []) {
				stillUsedKeys.add(row.key);
			}
		}

		const delKeyList = keysToCheck.filter(k => !stillUsedKeys.has(k));

		if (delKeyList.length > 0) {
			try {
				await this.batchDelete(c, delKeyList);
			} catch (e) {
				console.error('删除附件文件失败：', e);
			}
		}
	},

	async batchDelete(c, keys) {
		if (!keys.length) return;

		const BATCH_SIZE = 1000;

		for (let i = 0; i < keys.length; i += BATCH_SIZE) {
			const batch = keys.slice(i, i + BATCH_SIZE);
			await r2Service.delete(c, batch);
		}
	},

	selectOneByKeys(c, keys, userId) {
		if (!keys || keys.length === 0) {
			return [];
		}
		const conds = [inArray(att.key, keys.slice(0, CHUNK_SIZE))];
		if (userId != null) {
			conds.push(eq(att.userId, userId));
		}
		return orm(c).select().from(att).where(and(...conds)).orderBy(desc(att.attId)).groupBy(att.key).all();
	},

	// attachments/、/attachments/、../attachments/ 及带签名 query 的路径都收成合法存储 key。
	fromAttSrc(src) {
		if (!src) {
			return null;
		}
		const marker = 'attachments/';
		const idx = String(src).indexOf(marker);
		if (idx === -1) {
			return null;
		}
		const clean = String(src).slice(idx).split(/[?#]/)[0];
		return isPublicAssetKey(clean) ? clean : null;
	}
};

export default attService;
