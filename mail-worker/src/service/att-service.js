import orm from '../entity/orm';
import { att } from '../entity/att';
import { and, eq, isNull, inArray, desc } from 'drizzle-orm';
import r2Service from './r2-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { attConst } from '../const/entity-const';
import { parseHTML } from 'linkedom';
import { v4 as uuidv4 } from 'uuid';
import domainUtils from '../utils/domain-uitls';
import settingService from "./setting-service";
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

// 正文内嵌图片的数量上限，与 email-service 的 SEND_LIMIT.INLINE_IMAGE_COUNT 一致
const INLINE_IMAGE_MAX = 10;

const attService = {

	async addAtt(c, attachments) {

		for (let attachment of attachments) {

			let metadate = {
				contentType: attachment.mimeType,
			}

			if (!attachment.contentId) {
				metadate.contentDisposition = `attachment;filename="${fileUtils.sanitizeFilename(attachment.filename, 'attachment')}"`
			} else {
				metadate.contentDisposition = `inline;filename="${fileUtils.sanitizeFilename(attachment.filename, 'inline')}"`
				metadate.cacheControl = `max-age=259200`
			}

			await r2Service.putObj(c, attachment.key, attachment.content, metadate);

		}

		await this.insertAttList(c, attachments);
	},

	// D1 单条语句最多 100 个绑定参数，附件最多 15 列，按每批 6 行分片插入（6 * 15 = 90 < 100）
	async insertAttList(c, attList) {

		if (!attList || attList.length === 0) {
			return;
		}

		const batchSize = 6;

		for (let i = 0; i < attList.length; i += batchSize) {
			await orm(c).insert(att).values(attList.slice(i, i + batchSize)).run();
		}
	},

	list(c, params, userId) {
		const { emailId } = params;

		return orm(c).select().from(att).where(
			and(
				eq(att.emailId, emailId),
				eq(att.userId, userId),
				eq(att.type, attConst.type.ATT),
				isNull(att.contentId)
			)
		).all();
	},

	async toImageUrlHtml(c, content, userId) {

		const { r2Domain } = await settingService.query(c);

		const { document } = parseHTML(typeof content === 'string' ? content : '');

		const images = Array.from(document.querySelectorAll('img'));

		let imageDataList = [];

		for (const img of images) {

			// 数量上限必须在**本轮抓取之前**判断。
			// 原来是在调用方等整个 toImageUrlHtml 跑完才数数量，而每一张站内图都要
			// 去 KV/R2 取一次对象并读进内存 —— 正文里塞几百个 <img> 就能在检查到来之前
			// 先完成几百次子请求和全量缓冲，把内存和子请求配额打满。
			// 注意判断的是 imageDataList（只统计真正要转成附件的图），
			// 所以正文里有大量外链图片的正常邮件不会被误伤。
			if (imageDataList.length >= INLINE_IMAGE_MAX) {
				throw new BizError(t('imageAttLimit'));
			}

			//邮件正文base64图片转cid附件
			const src = img.getAttribute('src');
			if (src && src.startsWith('data:image')) {
				const file = fileUtils.base64ToFile(src);
				const buff = await file.arrayBuffer();
				const cid = uuidv4().replace(/-/g, '');
				const key = constant.ATTACHMENT_PREFIX + fileUtils.genObjectName() + fileUtils.getExtFileName(file.name);

				img.setAttribute('src', 'cid:' + cid);

				const attData = {};
				attData.key = key;
				attData.filename = file.name;
				attData.mimeType = file.type;
				attData.size = file.size;
				attData.buff = buff;
				attData.content = fileUtils.base64ToDataStr(src);
				attData.contentId = cid;

				imageDataList.push(attData);
			}

			//邮件正文站内图片转cid附件
			const ossDomain = domainUtils.toOssDomain(r2Domain);
			if (src && ((ossDomain && src.startsWith(ossDomain + '/')) || src.startsWith('attachments/'))) {

				let key = '';
				if (ossDomain && src.startsWith(ossDomain + '/')) {
					key = src.replace(ossDomain + '/', '');
				} else if (src.startsWith('attachments/')) {
					key = src;
				}

				if (!key || !key.startsWith(constant.ATTACHMENT_PREFIX) || key.includes('..') || key.includes('\\') || key.includes('\0')) {
					continue;
				}

				const cid = uuidv4().replace(/-/g, '')
				img.setAttribute('src', 'cid:' + cid);

				const attData = {
					key,
					contentId: cid,
					type: attConst.type.EMBED
				};
				imageDataList.push(attData);

			}

			const hasInlineWidth = img.hasAttribute('width');
			const style = img.getAttribute('style') || '';
			const hasStyleWidth = /(^|\s)width\s*:\s*[^;]+/.test(style);

			if (!hasInlineWidth && !hasStyleWidth) {
				const newStyle = (style ? style.trim().replace(/;$/, '') + '; ' : '') + 'max-width: 100%;';
				img.setAttribute('style', newStyle);
			}
		}

		//查询已有内嵌url图片信息（严格限定为当前用户自己的附件，防越权读取他人附件）
		const keys = [...new Set(imageDataList.filter(item => !item.content).map(item => item.key))];
		const dbImageList  = await this.selectOneByKeys(c, keys, userId);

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
			image.contentType = dbImage.mimeType;

			const obj = await r2Service.getObj(c, image.key);
			// 对象不存在时 service 会返回 404 Response
			if (!obj || obj.status === 404) {
				return;
			}

			image.content = obj instanceof ArrayBuffer ? obj : await obj.arrayBuffer();
		}))

		imageDataList = imageDataList.filter(image => image.content);

		return { imageDataList, html: document.toString() };
	},

	async saveSendAtt(c, attList, userId, accountId, emailId) {

		const attDataList = [];

		for (let att of attList) {
			att.buff = fileUtils.base64ToUint8Array(att.content);
			att.key = constant.ATTACHMENT_PREFIX + fileUtils.genObjectName() + fileUtils.getExtFileName(att.filename);
			const attData = { userId, accountId, emailId };
			attData.key = att.key;
			attData.size = att.buff.length;
			attData.filename = att.filename;
			attData.mimeType = att.type;
			attData.type = attConst.type.ATT;
			attDataList.push(attData);
		}

		await this.insertAttList(c, attDataList);

		for (let att of attList) {
			await r2Service.putObj(c, att.key, att.buff, {
				contentType: att.type,
				contentDisposition: `attachment;filename="${fileUtils.sanitizeFilename(att.filename, 'attachment')}"`
			});
		}

	},

	async saveArticleAtt(c, attDataList, userId, accountId, emailId) {

		for (let attData of attDataList) {
			attData.userId = userId;
			attData.emailId = emailId;
			attData.accountId = accountId;
			attData.type = attConst.type.EMBED;
			if (!attData.buff) {
				continue;
			}
			await r2Service.putObj(c, attData.key, attData.buff, {
				contentType: attData.mimeType,
				cacheControl: `max-age=259200`,
				contentDisposition: `inline;filename="${fileUtils.sanitizeFilename(attData.filename, 'inline')}"`
			});
			delete attData.buff;
		}

		await this.insertAttList(c, attDataList);

	},

	async removeByUserIds(c, userIds) {
		await this.removeAttByField(c, 'user_id', userIds);
	},

	async removeByEmailIds(c, emailIds) {
		await this.removeAttByField(c, 'email_id', emailIds);
	},

	selectByEmailIds(c, emailIds) {
		return orm(c).select().from(att).where(
			and(
				inArray(att.emailId, emailIds),
				eq(att.type, attConst.type.ATT)
			))
			.all();
	},

	async removeAttByField(c, fieldName, fieldValues) {

		// 每个 id 会生成 2 条语句，且 in 查询受 D1 100 个绑定参数限制，按每批 90 个 id 分片执行
		const batchSize = 90;

		const delKeyList = [];

		for (let i = 0; i < fieldValues.length; i += batchSize) {

			const values = fieldValues.slice(i, i + batchSize);
			const sqlList = [];

			values.forEach(value => {

				sqlList.push(

					c.env.db.prepare(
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

				sqlList.push(c.env.db.prepare(`DELETE FROM attachments WHERE ${fieldName} = ?`).bind(value))

			});

			const attListResult = await c.env.db.batch(sqlList);

			delKeyList.push(...attListResult.flatMap(r => r.results ? r.results.map(row => row.key) : []));

		}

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

	async removeByAccountId(c, accountId) {
		await this.removeAttByField(c, "account_id", [accountId])
	},

	selectOneByKeys(c, keys, userId) {
		if (!keys || keys.length === 0) {
			return []
		}
		const conditions = [inArray(att.key, keys)];
		if (userId !== undefined && userId !== null) {
			conditions.push(eq(att.userId, userId));
		}
		return orm(c).select().from(att).where(and(...conditions)).orderBy(desc(att.attId)).groupBy(att.key).all();
	}
};

export default attService;
