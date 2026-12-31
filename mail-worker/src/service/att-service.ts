import { db, env } from '../hono/context';
import type { Att } from '../entity/att';
import type { AttachmentDto } from '../entity/dto/att';
import type { EmailIdDto } from '../entity/dto/email';
import type { InlineHtmlVo } from '../entity/vo/att';
import { att } from '../entity/att';
import { and, eq, isNull, inArray, desc } from 'drizzle-orm';
import r2Service from './r2-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { attConst } from '../const/entity-const';
import { imageTags, renderTags } from '../utils/html-tags';
import { v4 as uuidv4 } from 'uuid';
import domainUtils from '../utils/domain-uitls';
import settingService from "./setting-service";
import proxyService from './proxy-service';
import { ATT_CACHE_CONTROL, isDangerousAttType, isSafeInlineAtt } from '../utils/att-headers';
import { sleep } from '../utils/time-utils';

// 邮件附件。

const attService = {

	// 计算附件存储键与大小。
	async prepareAttachments(attachments: AttachmentDto[]): Promise<void> {
		for (const attachment of attachments) {
			if (attachment.content == null) {
				throw new TypeError('Missing attachment content');
			}
			attachment.key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(typeof attachment.content === 'string' ? new TextEncoder().encode(attachment.content) : attachment.content) + fileUtils.getExtFileName(attachment.filename);
			attachment.size = attachment.content instanceof ArrayBuffer ? attachment.content.byteLength : attachment.content.length;
		}
	},

	// 上传收件附件。
	async uploadAttachments(attachments: AttachmentDto[], emailId: number): Promise<void> {
		const maxAttempts = 3;
		for (const [index, attachment] of attachments.entries()) {
			if (!attachment.key || attachment.content == null) {
				throw new TypeError('Unprepared attachment');
			}
			const metadata: R2HTTPMetadata = {
				contentType: isDangerousAttType(attachment.mimeType)
					? 'application/octet-stream'
					: attachment.mimeType ?? 'application/octet-stream',
			}

			if (attachment.contentId) {
				metadata.cacheControl = ATT_CACHE_CONTROL
				metadata.contentDisposition = isSafeInlineAtt(attachment.mimeType)
					? `inline;filename=${attachment.filename}`
					: `attachment;filename=${attachment.filename}`
			} else {
				metadata.contentDisposition = `attachment;filename=${attachment.filename}`
			}

			for (let attempt = 1; attempt <= maxAttempts; attempt++) {
				try {
					await r2Service.putObj(attachment.key, attachment.content, metadata);
					break;
				} catch (error) {
					if (attempt === maxAttempts) {
						console.error({ operation: 'attachment.upload', emailId, index, attempt }, error);
						break;
					}
					await sleep(attempt * 1000);
				}
			}
		}
	},

	// 列出普通附件。
	list(params: EmailIdDto, userId: number): Promise<Att[]> {
		const { emailId } = params;

		return db().select().from(att).where(
			and(
				eq(att.emailId, emailId),
				eq(att.userId, userId),
				eq(att.type, attConst.type.ATT),
				isNull(att.contentId)
			)
		).all();
	},

	// 提取正文图片并换成 CID 引用。
	async toImageUrlHtml(content: string): Promise<InlineHtmlVo> {

		const { r2Domain } = await settingService.query();

		const images = imageTags(content);

		let imageDataList = [];

		for (const img of images) {

			//邮件正文base64图片转cid附件
			const src = img.attrs.get('src');
			if (src && src.startsWith('data:image')) {
				const file = fileUtils.base64ToFile(src);
				const buff = await file.arrayBuffer();
				const cid = uuidv4().replace(/-/g, '');
				const key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(buff) + fileUtils.getExtFileName(file.name);

				img.attrs.set('src', 'cid:' + cid);

				const attData: AttachmentDto = {};
				attData.key = key;
				attData.filename = file.name;
				attData.mimeType = file.type;
				attData.size = file.size;
				attData.buff = buff;
				attData.content = fileUtils.base64ToDataStr(src);
				attData.contentId = cid;

				imageDataList.push(attData);
			}

			// TinyMCE 可能把路径收成 ../attachments 或 /attachments
			const proxyUrl = proxyService.fromProxyPath(src);
			if (proxyUrl) {
				img.attrs.set('src', proxyUrl);
			}

			const attKey = this.fromAttSrc(src);
			const ossDomain = domainUtils.toOssDomain(r2Domain);
			const fromOss = ossDomain && src && src.startsWith(ossDomain);

			//邮件正文站内图片转cid附件
			if (fromOss || attKey) {

				const cid = uuidv4().replace(/-/g, '')
				img.attrs.set('src', 'cid:' + cid);

				const attData: AttachmentDto = {};

				if (fromOss) {
					attData.key = src.replace(ossDomain + '/','');
				}

				if (attKey) {
					attData.key = attKey;
				}

				attData.contentId = cid;
				attData.type = attConst.type.EMBED;
				imageDataList.push(attData);

			}

			const hasInlineWidth = img.attrs.has('width');
			const style = img.attrs.get('style') || '';
			const hasStyleWidth = /(^|\s)width\s*:\s*[^;]+/.test(style);

			if (!hasInlineWidth && !hasStyleWidth) {
				const newStyle = (style ? style.trim().replace(/;$/, '') + '; ' : '') + 'max-width: 100%;';
				img.attrs.set('style', newStyle);
			}
		}

		//查询已有内嵌url图片信息
		const keys = [...new Set(imageDataList.filter(item => !item.content).map(item => item.key).filter(key => key !== undefined))];
		const dbImageList  = await this.selectOneByKeys(keys);

		//设置给当前附件
		await Promise.all(imageDataList.map(async image => {
			if (image.content) {
				return;
			}

			const dbImage = dbImageList.find(dbImage => image.key === dbImage.key);
			if (!dbImage) {
				return;
			}

			image.size = dbImage.size;
			image.filename = dbImage.filename;
			image.mimeType = dbImage.mimeType;
			image.contentType = dbImage.mimeType ?? undefined;

			const obj = await r2Service.getObj(dbImage.key);
			if (!obj) {
				return;
			}

			image.content = obj instanceof ArrayBuffer ? obj : await obj.arrayBuffer();
		}))

		imageDataList = imageDataList.filter(image => image.content);

		return { imageDataList, html: renderTags(content, images) };
	},

	// 准备待发送的附件。
	async prepareSendAttachments(attachments: AttachmentDto[]): Promise<AttachmentDto[]> {
		const files = [];
		for (const { content, filename, type, contentType, mimeType } of attachments) {
			if (typeof content !== 'string') {
				throw new TypeError('Expected a base64 attachment');
			}
			const buff = fileUtils.base64ToUint8Array(content);
			const key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(buff) + fileUtils.getExtFileName(filename);
			files.push({ key, filename, mimeType: contentType || mimeType || (typeof type === 'string' ? type : undefined), size: buff.length, type: attConst.type.ATT, buff });
		}
		return files;
	},

	// 上传发件图片与文件。
	async uploadSentAttachments(images: AttachmentDto[], files: AttachmentDto[]): Promise<void> {
		for (const attData of images) {
			if (!attData.buff || !attData.key) {
				continue;
			}
			await r2Service.putObj(attData.key, attData.buff, {
				contentType: isDangerousAttType(attData.mimeType)
					? 'application/octet-stream'
					: attData.mimeType ?? 'application/octet-stream',
				cacheControl: ATT_CACHE_CONTROL,
				contentDisposition: isSafeInlineAtt(attData.mimeType)
					? `inline;filename=${attData.filename}`
					: `attachment;filename=${attData.filename}`
			});
		}
		for (const file of files) {
			if (!file.buff || !file.key) continue;
			await r2Service.putObj(file.key, file.buff, {
				contentType: file.mimeType ?? undefined,
				contentDisposition: `attachment;filename=${file.filename}`
			});
		}

	},

	// 按用户批量清理附件。
	async removeByUserIds(userIds: number[]): Promise<void> {
		await this.removeAttByField('user_id', userIds);
	},

	// 按邮件批量清理附件。
	async removeByEmailIds(emailIds: number[]): Promise<void> {
		await this.removeAttByField('email_id', emailIds);
	},

	// 查询邮件的文件附件。
	selectByEmailIds(emailIds: number[]): Promise<Att[]> {
		return db().select().from(att).where(
			and(
				inArray(att.emailId, emailIds),
				eq(att.type, attConst.type.ATT)
			))
			.all();
	},

	// 按关联字段清理附件记录与文件。
	async removeAttByField(fieldName: string, fieldValues: number[]): Promise<void> {

		const d1 = env().db;
		const sqlList: D1PreparedStatement[] = [];

		fieldValues.forEach(value => {

			sqlList.push(

				d1.prepare(
					`SELECT a.key, a.att_id
						FROM attachments a
							   JOIN (SELECT key
									 FROM attachments
									 GROUP BY key
									 HAVING COUNT (*) = 1) t
									ON a.key = t.key
						WHERE a.${fieldName} = ?;`
					).bind(value)
			)

			sqlList.push(d1.prepare(`DELETE FROM attachments WHERE ${fieldName} = ?`).bind(value))

		});

		const attListResult = await d1.batch<{ key: string }>(sqlList);

		const delKeyList = attListResult.flatMap(r => r.results ? r.results.map(row => row.key) : []);

		if (delKeyList.length > 0) {
			try {
				await this.batchDelete(delKeyList);
			} catch (e) {
				console.error('Failed to delete attachment files', e);
			}
		}

	},

	// 分批移除存储对象。
	async batchDelete(keys: string[]): Promise<void> {
		if (!keys.length) return;

		const BATCH_SIZE = 1000;

		for (let i = 0; i < keys.length; i += BATCH_SIZE) {
			const batch = keys.slice(i, i + BATCH_SIZE);
			await r2Service.delete(batch);
		}

	},

	// 清理邮箱附件。
	async removeByAccountId(accountId: number): Promise<void> {
		await this.removeAttByField("account_id", [accountId])
	},

	// 按存储键查询最近的附件。
	selectOneByKeys(keys: string[]): Att[] | Promise<Att[]> {
		if (!keys || keys.length === 0) {
			return []
		}
		return db().select().from(att).where(inArray(att.key, keys)).orderBy(desc(att.attId)).groupBy(att.key).all();
	},

	// attachments/、/attachments/、../attachments/ 都收成存储 key。
	fromAttSrc(src?: string): string | null {
		if (!src) {
			return null;
		}
		const marker = 'attachments/';
		const idx = String(src).indexOf(marker);
		if (idx === -1) {
			return null;
		}
		return String(src).slice(idx);
	}
};

export default attService;
