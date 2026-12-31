import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import type { RunnableQuery } from 'drizzle-orm/runnable-query';
import type { UserCountRow } from '../entity/row/user';
import type { Att, AttInto } from '../entity/att';
import type { Email, EmailInto } from '../entity/email';
import type { AttachmentDto } from '../entity/dto/att';
import type {
	MailSearchDto,
	EmailLatestDto,
	EmailListDto,
	AllEmailListDto,
	EmailBatchDeleteDto,
	AllEmailLatestDto,
	EmailIdsDto,
	EmailReadDto,
	EmailAccessDto,
	EmailSendDto,
	EmailStatusDto,
	CloudflareEmailDto,
	DeliveryDto,
	SentEmailDto,
	DeliveryContextDto
} from '../entity/dto/email';
import type { BinaryAttachmentVo, CloudflareAttachmentVo } from '../entity/vo/att';
import type {
	EmailListVo,
	EmailDetailVo,
	EmailPartialSendVo,
	CloudflareSendVo,
	DeliveryVo
} from '../entity/vo/email';
import type { ServiceContext } from '../hono/context';
import type { SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { CreateEmailOptions, CreateEmailResponse, CreateBatchResponse, Attachment } from 'resend';
import orm from '../entity/orm';
import email from '../entity/email';
import { emailListRow, allEmailListRow, latestEmailRow, type AdminEmailRow } from '../entity/row/email';
import { accountConst, attConst, emailConst, isDel, roleConst, settingConst, timeSortConst } from '../const/entity-const';
import { getTableColumns, isNull, and, desc, eq, gt, inArray, notInArray, lt, count, asc, sql, or, like, lte, gte } from 'drizzle-orm';
import { star } from '../entity/star';
import settingService from './setting-service';
import accountService from './account-service';
import BizError from '../error/biz-error';
import emailUtils from '../utils/email-utils';
import fileUtils from '../utils/file-utils';
import { Resend } from 'resend';
import attService from './att-service';
import { imageTags, renderTags } from '../utils/html-tags';
import userService from './user-service';
import roleService from './role-service';
import user from '../entity/user';
import starService from './star-service';
import dayjs from 'dayjs';
import kvConst from '../const/kv-const';
import { t } from '../i18n/i18n'
import domainUtils from '../utils/domain-uitls';
import account from "../entity/account";
import { att } from '../entity/att';
import telegramService from './telegram-service';
import webhookService from './webhook-service';
import forwardMime from '../utils/forward-mime';
import verifyUtils from '../utils/verify-utils';
import { notifyMailWsFromContext } from '../websocket/notify';
import proxyService from './proxy-service';

// 邮件查询、收发和清理。

const EMAIL_LIST_TEXT_LEN = 200;

const emailService = {

	// 生成列表摘要。
	toListText(item: Pick<EmailInto, 'text' | 'content'>): string {
		const raw = emailUtils.htmlToListText(item.content) || emailUtils.formatText(item.text);
		return raw.replace(/\s+/g, ' ').trim().slice(0, EMAIL_LIST_TEXT_LEN);
	},

	// 查询个人邮件和首屏统计。
	async list(c: ServiceContext, params: EmailListDto, userId: number): Promise<EmailListVo> {

		let {
			emailId,
			type,
			accountId,
			size,
			timeSort,
			allReceive,
			text,
			searchType,
			startDate,
			endDate,
		} = params;

		const trash = params.folder === 'trash';
		const folderId = params.folderId;
		const defaultMailbox = !trash && !folderId;
		if (defaultMailbox && allReceive === undefined) {
			let accountRow = await accountService.selectById(c, accountId);
			if (!accountRow) {
				throw new BizError(t('noUserAccount'));
			}
			allReceive = accountRow.allReceive ? accountConst.allReceive.OPEN : accountConst.allReceive.CLOSE;
		}

		// 列表和总数共用筛选条件，翻页游标仅限制当前页。
		const filters = this.emailListFilters({
			userId, accountId, type, allReceive: allReceive ?? accountConst.allReceive.CLOSE, trash, folderId, text, searchType, startDate, endDate
		});
		// 回收站按创建时间倒序翻页，同一秒创建的邮件用 ID 区分。
		let cursor;
		if (trash && emailId && params.createTime) {
			cursor = sql`(${email.createTime}, ${email.emailId}) < (${params.createTime}, ${emailId})`;
		} else if (!trash && emailId) {
			cursor = timeSort === timeSortConst.ASC ? gt(email.emailId, emailId) : lt(email.emailId, emailId);
		}

		// 回收站按当前页的邮件逐条查星标，避免关联星标表改变创建时间索引的扫描顺序。
		const starFilter = and(eq(star.emailId, email.emailId), eq(star.userId, userId));
		const starId = trash
			? sql<number>`(select ${star.starId} from ${star} where ${starFilter} limit 1)`
			: star.starId;
		const db = orm(c);
		const query = db
			.select({
				...emailListRow,
				starId
			})
			.from(email)
			.innerJoin(account, eq(account.accountId, email.accountId))
			.where(and(...filters, cursor));

		if (trash) {
			query.orderBy(desc(email.createTime), desc(email.emailId));
		} else {
			query.leftJoin(star, starFilter);
			query.orderBy(timeSort === timeSortConst.ASC ? asc(email.emailId) : desc(email.emailId));
		}

		const listQuery = query.limit(size);
		const queries: [typeof listQuery, ...BatchItem<'sqlite'>[]] = [listQuery];
		if (!cursor) {
			queries.push(db.select({ total: count() }).from(email)
				.innerJoin(account, eq(account.accountId, email.accountId))
				.where(and(...filters)));

			// 只有默认收发件箱需要增量收信的最新邮件 ID。
			if (defaultMailbox) {
				queries.push(db.select(latestEmailRow).from(email).where(and(
					eq(email.userId, userId),
					eq(email.type, type),
					eq(email.folderId, 0),
					eq(email.isDel, isDel.NORMAL),
					allReceive === accountConst.allReceive.OPEN ? undefined : eq(email.accountId, accountId)
				)).orderBy(desc(email.emailId)).limit(1));
			}
		}

		const [rows, totals, latest] = cursor ? [await listQuery.all()] : await db.batch(queries);
		await this.fillMissingSummaries(c, rows);
		const list = rows.map(item => ({
			...item,
			isStar: item.starId != null ? emailConst.isStar.YES : emailConst.isStar.NO
		}));

		if (cursor) return { list };
		const total = totals[0].total;
		if (!defaultMailbox) return { list, total };
		const latestEmail = latest[0] ?? { emailId: 0, accountId, userId };
		return { list, total, latestEmail };
	},

	// 个人详情限制邮件归属和可见状态，管理端由 all-email:query 权限独立授权。
	async message(c: ServiceContext, emailId: number, { userId, admin = false }: EmailAccessDto): Promise<EmailDetailVo> {

		if (!Number.isSafeInteger(emailId) || emailId <= 0) {
			throw new BizError(t('mailNotFound'), 404);
		}

		const db = orm(c);
		const match = eq(email.emailId, emailId);
		let item: Email | undefined;

		if (admin) {
			item = await db.select().from(email).where(match).get();
		} else {

			if (userId === undefined) {
				throw new BizError(t('authExpired'), 401);
			}
			item = await db.select(getTableColumns(email)).from(email)
				.innerJoin(account, eq(account.accountId, email.accountId))
				.where(and(match, eq(email.userId, userId), eq(account.userId, userId),
					eq(account.isDel, isDel.NORMAL), inArray(email.isDel, [isDel.NORMAL, emailConst.TRASH])))
				.get();
		}

		if (!item) {
			throw new BizError(t('mailNotFound'), 404);
		}

		return { ...item, attList: await attService.selectByEmailIds(c, [emailId]) };
	},

	// 时间范围先通过窄索引筛出 ID，避免逐行读取大字段之后的 create_time。
	createTimeCondition({ startDate, endDate, userId }: MailSearchDto & { userId?: number }): SQL | null {
		if (!startDate && !endDate) return null;
		const parts = [];
		if (userId) parts.push(sql`e.user_id = ${userId}`);
		if (startDate) parts.push(sql`e.create_time >= ${startDate}`);
		if (endDate) parts.push(sql`e.create_time <= ${endDate}`);
		return sql`${email.emailId} IN (SELECT e.email_id FROM email AS e WHERE ${sql.join(parts, sql` AND `)})`;
	},

	// 两个地址分别扫描各自的索引；UNION 去重，避免同时命中时重复计数。
	// 显式指定索引，避免 D1 为 UNION 合并排序而改用表扫描。
	emailAddressCondition(pattern: string): SQL {
		return sql`${email.emailId} IN (
			SELECT e.email_id FROM email AS e INDEXED BY idx_email_to_email_nocase WHERE e.to_email COLLATE NOCASE LIKE ${pattern}
			UNION
			SELECT e.email_id FROM email AS e INDEXED BY idx_email_send_email_nocase WHERE e.send_email COLLATE NOCASE LIKE ${pattern}
		)`;
	},

	// 构建邮箱与文件夹筛选条件。
	emailListFilters({
		userId,
		accountId,
		type,
		allReceive,
		trash,
		folderId,
		text,
		searchType,
		startDate,
		endDate,
	}: MailSearchDto & { userId: number; accountId: number; type: number; allReceive: number; trash: boolean; folderId: number }): SQL[] {
		const conditions = [
			eq(email.userId, userId),
			eq(email.isDel, trash ? emailConst.TRASH : isDel.NORMAL),
			eq(account.isDel, isDel.NORMAL),
		];
		// 自定义文件夹跨邮箱收纳收发件，显式匹配部分索引的条件。回收站包含所有文件夹。
		if (!trash && folderId) {
			conditions.push(eq(email.folderId, folderId), sql`${email.folderId} > 0`);
		} else if (!trash) {
			conditions.push(eq(email.folderId, 0), eq(email.type, type));
			if (allReceive !== accountConst.allReceive.OPEN) conditions.push(eq(email.accountId, accountId));
		}

		return conditions.concat(this.mailSearchFilters({ text, searchType, startDate, endDate }, userId));
	},

	// 构建搜索条件。
	mailSearchFilters({ text, searchType, startDate, endDate }: MailSearchDto, userId?: number): SQL[] {
		const conditions = [];
		if (text?.trim() && searchType) {
			const searchText = `%${text.trim()}%`;

			if (searchType === 'subject') {
				conditions.push(sql`${email.subject} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'content') {
				conditions.push(
					or(
						sql`${email.text} COLLATE NOCASE LIKE ${searchText}`,
						sql`${email.content} COLLATE NOCASE LIKE ${searchText}`,
					)
				);
			}

			if (searchType === 'sender') {
				conditions.push(sql`${email.name} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'senderAddress') {
				conditions.push(sql`${email.sendEmail} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'recipientAddress') {
				conditions.push(sql`${email.toEmail} COLLATE NOCASE LIKE ${searchText}`);
			}
		}

		const timeCond = this.createTimeCondition({ startDate, endDate, userId });
		if (timeCond) conditions.push(timeCond);

		return conditions.filter(condition => condition !== undefined);
	},

	// 构建管理端查询条件。
	allEmailListFilters({ emailId, name, subject, accountEmail, userEmail, type, timeSort, text, searchType, startDate, endDate }: AllEmailListDto): SQL[] {
		const conditions = [];

		if (type === 'send') {
			conditions.push(eq(email.type, emailConst.type.SEND));
		}

		if (type === 'receive') {
			conditions.push(eq(email.type, emailConst.type.RECEIVE));
		}

		if (type === 'delete') {
			conditions.push(eq(email.isDel, isDel.DELETE));
		}

		if (type === 'noone') {
			conditions.push(eq(email.status, emailConst.status.NOONE));
		}

		if (userEmail) {
			conditions.push(sql`${user.email} COLLATE NOCASE LIKE ${userEmail + '%'}`);
		}

		if (accountEmail) {
			conditions.push(this.emailAddressCondition(accountEmail + '%'));
		}

		if (name) {
			conditions.push(sql`${email.name} COLLATE NOCASE LIKE ${name + '%'}`);
		}

		if (subject) {
			conditions.push(sql`${email.subject} COLLATE NOCASE LIKE ${subject + '%'}`);
		}

		if (text?.trim() && searchType) {
			const searchText = `%${text.trim()}%`;

			if (searchType === 'subject') {
				conditions.push(sql`${email.subject} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'sender') {
				conditions.push(sql`${email.name} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'senderAddress') {
				conditions.push(sql`${email.sendEmail} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'user') {
				conditions.push(sql`${user.email} COLLATE NOCASE LIKE ${searchText}`);
			}

			if (searchType === 'account') {
				conditions.push(this.emailAddressCondition(searchText));
			}
		}

		const timeCond = this.createTimeCondition({ startDate, endDate });
		if (timeCond) conditions.push(timeCond);

		if (emailId) {
			conditions.push(timeSort === timeSortConst.ASC ? gt(email.emailId, emailId) : lt(email.emailId, emailId));
		}

		return conditions;
	},

	// 首次删除仅将正常邮件移入回收站（0 → 2）。重复删除不会重置移入时间。
	async delete(c: ServiceContext, { emailIds }: EmailIdsDto, userId: number): Promise<void> {
		await orm(c).update(email).set({ isDel: emailConst.TRASH, trashTime: sql`CURRENT_TIMESTAMP` })
			.where(this.userMailFilter(userId, emailIds, isDel.NORMAL)).run();
	},

	// 恢复时清空移入时间，原 accountId 和 type 决定邮件回到哪个邮箱的收件箱或已发送。
	async restore(c: ServiceContext, { emailIds }: EmailIdsDto, userId: number): Promise<void> {
		await orm(c).update(email).set({ isDel: isDel.NORMAL, trashTime: null })
			.where(this.userMailFilter(userId, emailIds, emailConst.TRASH)).run();
	},

	// 从回收站删除时才应用同步删除设置。关闭时标记为逻辑删除（2 → 1），开启时物理删除。
	async trashDelete(c: ServiceContext, { emailIds }: EmailIdsDto, userId: number): Promise<void> {
		const { syncDelete } = await settingService.query(c);
		const filter = this.userMailFilter(userId, emailIds, emailConst.TRASH);
		await this.deleteFromTrash(c, filter, syncDelete);
	},

	// 按条件清空回收站。
	async deleteFromTrash(c: ServiceContext, filter: SQL, syncDelete: number): Promise<number> {
		// 原子地移出回收站，只处理本次成功更新的邮件，避免误删并发恢复的邮件。
		const deleted = await orm(c).update(email)
			.set({ isDel: isDel.DELETE, trashTime: null })
			.where(filter)
			.returning({ emailId: email.emailId }).all();

		if (syncDelete === settingConst.syncDelete.OPEN && deleted.length) {
			await this.physicsDelete(c, { emailIds: deleted.map(row => row.emailId) });
		}

		return deleted.length;
	},

	// 保存来信并上传附件。
	async receive(c: ServiceContext, params: EmailInto, attachments: AttachmentDto[], r2domain: string): Promise<Email> {
		if (attachments.length) await attService.prepareAttachments(attachments);

		const cidAttList = attachments.filter(item => item.contentId);
		params.content = this.imgReplace(params.content ?? '', cidAttList, r2domain);
		const emailRow = await this.insertEmailWithAttachments(c, params, attachments);
		if (attachments.length) await attService.uploadAttachments(c, attachments, emailRow.emailId);
		return emailRow;
	},

	// 在同一批次写入邮件和附件。
	async insertEmailWithAttachments(c: ServiceContext, params: EmailInto, attachments: AttachmentDto[]): Promise<Email & Partial<EmailDetailVo>> {
		const db = orm(c);
		const insertEmail = db.insert(email).values({ ...params, summary: this.toListText(params) }).returning();
		const sent = params.type === emailConst.type.SEND;
		if (!attachments.length) {
			const row = await insertEmail.get();
			return sent ? { ...row, attList: [] } : row;
		}

		// 本批次只插入一封自增主键的邮件，事务内不会穿插其他邮件写入。
		const insertedEmail = db.select({ emailId: email.emailId }).from(email)
			.orderBy(desc(email.emailId)).limit(1);
		const emailId = sql`${insertedEmail}`;
		const statements: [typeof insertEmail, ...BatchItem<'sqlite'>[]] = [insertEmail];
		// D1 每条 SQL 最多绑定 100 个参数，分组插入但只提交一次。
		const batchSize = 6;
		for (let i = 0; i < attachments.length; i += batchSize) {
			const rows = attachments.slice(i, i + batchSize).map(item => {
				if (!item.key) {
					throw new TypeError('Missing attachment key');
				}
				return {
					...item, key: item.key, type: typeof item.type === 'number' ? item.type : undefined,
					related: item.related == null ? null : String(item.related),
					emailId, userId: params.userId, accountId: params.accountId
				};
			});
			const insert = db.insert(att).values(rows);
			statements.push(sent ? insert.returning() : insert);
		}
		const [[emailRow], ...groups] = await db.batch(statements);
		return sent ? { ...emailRow, attList: groups.flat().filter(item => item.type === attConst.type.ATT) } : emailRow;
	},

	// 去重并校验收件地址。
	normalizeAddressList(value: unknown): string[] {
		if (value == null || value === '') {
			return [];
		}
		const list = Array.isArray(value) ? value : [value];
		const result = [];
		const seen = new Set();
		for (const item of list) {
			const address = String(item ?? '').trim();
			if (!address) {
				continue;
			}
			if (!verifyUtils.isEmail(address)) {
				throw new BizError(t('notEmail'));
			}
			const key = address.toLowerCase();
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			result.push(address);
		}
		return result;
	},

	// 发送入口：公共校验、参数准备、渠道选择和结果汇总。
	async send(c: ServiceContext, params: EmailSendDto, userId: number): Promise<EmailDetailVo[] | EmailPartialSendVo> {
		let {
			accountId, //发送账号id
			name, //发件人名字
			sendType, //发件类型
			emailId, //邮件id，如果是回复邮件会带
			receiveEmail, //收件人邮箱
			ccEmail, //抄送
			bccEmail, //密送
			text, //邮件纯文本
			content, //邮件内容
			subject, //邮件标题
			attachments = [] //附件
		} = params;

		ccEmail = this.normalizeAddressList(ccEmail);
		bccEmail = this.normalizeAddressList(bccEmail);
		const takenAddress = new Set((receiveEmail || []).map(item => String(item).toLowerCase()));
		ccEmail = ccEmail.filter(address => !takenAddress.has(address.toLowerCase()));
		ccEmail.forEach(address => takenAddress.add(address.toLowerCase()));
		bccEmail = bccEmail.filter(address => !takenAddress.has(address.toLowerCase()));

		const { resendTokens, r2Domain, send, domainList } = await settingService.query(c);

		// 引用正文里的 /proxy?url= 还原成原始外链再发。
		content = proxyService.restoreHtml(content);
		let { imageDataList, html } = await attService.toImageUrlHtml(c, content);

		//判断是否关闭发件功能
		if (send === settingConst.send.CLOSE) {
			throw new BizError(t('disabledSend'), 403);
		}

		const userRow = await userService.selectById(c, userId);

		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}

		const roleRow = await roleService.selectById(c, userRow.type);

		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		// 分开发送不带抄送和密送。
		const separate = params.manyType === 'divide';
		if (separate) {
			ccEmail = [];
			bccEmail = [];
		}
		const copyCount = ccEmail.length + bccEmail.length;
		const quotaCount = receiveEmail.length + copyCount;

		//判断接收方是不是全部为站内邮箱
		const allInternal = [...receiveEmail, ...ccEmail, ...bccEmail].every(email => {
			const domain = '@' + emailUtils.getDomain(email);
			return domainList.includes(domain);
		});

		if (c.env.admin !== userRow.email) {

			//发件被禁用
			if (roleRow.sendType === roleConst.sendType.BAN) {
				throw new BizError(t('bannedSend'), 403);
			}

			//发件被禁用
			if (roleRow.sendType === roleConst.sendType.INTERNAL && !allInternal) {
				throw new BizError(t('onlyInternalSend'), 403);
			}

		}

		//如果不是管理员，权限设置了发送次数
		if (c.env.admin !== userRow.email && roleRow.sendCount) {

			if (Number(userRow.sendCount) >= roleRow.sendCount) {
				if (roleRow.sendType === roleConst.sendType.DAY) {
					throw new BizError(t('daySendLimit'), 403);
				}
				if (roleRow.sendType === roleConst.sendType.COUNT) {
					throw new BizError(t('totalSendLimit'), 403);
				}
			}

			if (Number(userRow.sendCount) + quotaCount > roleRow.sendCount) {
				if (roleRow.sendType === roleConst.sendType.DAY) {
					throw new BizError(t('daySendLack'), 403);
				}
				if (roleRow.sendType === roleConst.sendType.COUNT) {
					throw new BizError(t('totalSendLack'), 403);
				}
			}

		}

		const accountRow = await accountService.selectById(c, accountId);

		if (!accountRow) {
			throw new BizError(t('senderAccountNotExist'));
		}

		if (accountRow.userId !== userId) {
			throw new BizError(t('sendEmailNotCurUser'));
		}

		if (c.env.admin !== userRow.email) {
			//用户没有这个域名的使用权限
			if(!roleService.hasAvailDomainPerm(roleRow.availDomain, accountRow.email)) {
				throw new BizError(t('noDomainPermSend'),403)
			}

		}

		const domain = emailUtils.getDomain(accountRow.email);
		const resendToken = resendTokens[domain];
		const useCloudflareEmail = !!c.env.email;

		//如果接收方存在站外邮箱，又没有发信服务
		if (!useCloudflareEmail && !resendToken && !allInternal) {
			throw new BizError(t('noSendProvider'));
		}

		//没有发件人名字自动截取
		if (!name) {
			name = emailUtils.getName(accountRow.email);
		}

		let emailRow: Pick<Email, 'messageId'> = { messageId: null };

		//如果是回复邮件
		if (sendType === 'reply') {

			const original = emailId && await this.selectById(c, emailId);
			if (!original) {
				throw new BizError(t('notExistEmailReply'));
			}
			emailRow = original;

		}

		const sendParams = {
			name,
			accountEmail: accountRow.email,
			receiveEmail,
			ccEmail,
			bccEmail,
			subject,
			text,
			html,
			attachments: [...imageDataList, ...attachments],
			sendType,
			messageId: emailRow.messageId
		};

		if (imageDataList.length > 10) {
			throw new BizError(t('imageAttLimit'));
		}
		if (attachments.length > 10) {
			throw new BizError(t('attLimit'));
		}

		if (!allInternal) {
			const perMessageCount = (separate ? 1 : receiveEmail.length) + copyCount;
			if (perMessageCount > 50) {
				throw new BizError(t('recipientLimit'));
			}
		}

		// sendParams 用于渠道请求，saveParams 保留保存记录所需的账号、权限和附件数据。
		const recipientNames = await this.latestSenderNames(c, [...receiveEmail, ...ccEmail, ...bccEmail]);
		const context = {
			separate, allInternal, useCloudflareEmail, resendToken, sendParams,
			saveParams: {
				accountId, userId, name, subject, text, html,
				sendEmail: accountRow.email,
				ccEmail, bccEmail, recipientNames,
				messageId: emailRow.messageId,
				sendType, useCloudflareEmail, roleRow, r2Domain: r2Domain ?? '',
				imageDataList, attachments
			}
		};

		// 全部站内收件人走本地投递；存在站外收件人时优先 CF，其次 Resend。
		let deliveries: AsyncGenerator<DeliveryVo>;
		if (allInternal) {
			deliveries = this.sendInternal(c, context);
		} else if (useCloudflareEmail) {
			deliveries = this.sendCloudflare(c, context);
		} else {
			deliveries = this.sendResend(c, context);
		}

		const emailResults: EmailDetailVo[] = [];
		let sendError = '';

		// 渠道每完成一组发送并保存记录后返回结果，后续发送失败仍保留已完成部分。
		for await (const delivery of deliveries) {
			if ('error' in delivery) {
				sendError = delivery.error.message;
				break;
			}

			emailResults.push(...delivery.emails);
		}

		if (!separate) {
			if (sendError) {
				throw new BizError(sendError);
			}
			return emailResults;
		}

		// 分开发送只返回尚未完成的收件人，供前端保留并重试。
		const sentRecipients = emailResults.flatMap(item =>
			JSON.parse(item.recipient ?? '[]').map((recipient: { address: string }) => recipient.address)
		);
		return {
			emails: emailResults,
			failedRecipients: sendParams.receiveEmail.filter(address => !sentRecipients.includes(address)),
			error: sendError
		};
	},

	// 站内发送：普通发送共用一条发件记录，分开发送则每人一条，再写入站内收件箱。
	async *sendInternal(c: ServiceContext, { separate, sendParams, saveParams }: DeliveryContextDto): AsyncGenerator<DeliveryVo> {
		const recipientGroups = separate
			? sendParams.receiveEmail.map(address => [address])
			: [sendParams.receiveEmail];
		for (const receiveEmail of recipientGroups) {
			const emailResult = await this.saveSentEmail(c, { ...saveParams, receiveEmail });
			const inboxAddresses = [...receiveEmail, ...sendParams.ccEmail, ...sendParams.bccEmail];
			const emailRowList = await this.HandleOnSiteEmail(c, inboxAddresses, emailResult, emailResult.attList);
			await this.forwardOnSiteEmail(c, emailRowList, { sendParams: { ...sendParams, receiveEmail } });
			yield { emails: [emailResult] };
		}
	},

	// CF 发送：普通发送一次提交所有收件人，分开发送逐人调用并保存结果。
	async *sendCloudflare(c: ServiceContext, { separate, sendParams, saveParams }: DeliveryContextDto): AsyncGenerator<DeliveryVo> {
		const recipientGroups = separate
			? sendParams.receiveEmail.map(address => [address])
			: [sendParams.receiveEmail];
		for (const receiveEmail of recipientGroups) {
			let result;
			try {
				result = await this.sendByCloudflareEmail(c, { ...sendParams, receiveEmail });
			} catch (error) {
				if (!separate) {
					throw error;
				}
				// 分开发送遇到渠道错误即停止，已成功的记录由入口汇总。
				yield { error: { message: error instanceof Error ? error.message : String(error) } };
				return;
			}
			const emailResult = await this.saveSentEmail(c, {
				...saveParams, receiveEmail, providerId: result.data.id
			});
			yield { emails: [emailResult] };
		}
	},

	// Resend 分开发送一次最多提交 100 封独立邮件，普通发送仍调用单封接口。
	async *sendResend(c: ServiceContext, { separate, resendToken, sendParams, saveParams }: DeliveryContextDto): AsyncGenerator<DeliveryVo> {
		if (separate && sendParams.receiveEmail.length > 100) {
			throw new BizError(t('resendRecipientLimit'));
		}
		// 批量接口不支持附件，包含正文转换得到的内嵌附件。
		if (separate && sendParams.attachments.length > 0) {
			throw new BizError(t('resendSeparateAttachments'));
		}
		let result;
		try {
			result = separate
				? await this.sendBatchByResend(resendToken, sendParams)
				: await this.sendByResend(resendToken, sendParams);
		} catch (error) {
			if (!separate) {
				throw error;
			}
			yield { error: { message: error instanceof Error ? error.message : String(error) } };
			return;
		}
		if (result.error) {
			yield { error: result.error };
			return;
		}
		// 严格校验模式下，批量返回的邮件 ID 按提交顺序对应各收件人。
		const response = result.data;
		const items = 'data' in response
			? sendParams.receiveEmail.map((address, index) => ({
				receiveEmail: [address], id: response.data[index].id
			}))
			: [{ receiveEmail: sendParams.receiveEmail, id: response.id }];
		const emails = [];
		for (const item of items) {
			emails.push(await this.saveSentEmail(c, {
				...saveParams, receiveEmail: item.receiveEmail, providerId: item.id
			}));
		}
		yield { emails };
	},

	// Resolve all addresses once, including when sending separate messages.
	async latestSenderNames(c: ServiceContext, addresses: string[]): Promise<Map<string, string>> {
		const db = orm(c);
		const address = sql<string>`r.value`;
		const latest = db.select({ name: email.name })
			.from(email)
			.where(and(
				eq(sql`${email.sendEmail} COLLATE NOCASE`, address),
				eq(email.type, emailConst.type.RECEIVE),
				eq(email.isDel, isDel.NORMAL)
			))
			.orderBy(desc(email.emailId))
			.limit(1);

		const rows = await db.select({ address, name: sql<string>`${latest}` })
			.from(sql`json_each(${JSON.stringify(addresses)}) AS r`).all();
		return new Map(rows.map(({ address, name }) => [address, name?.trim() || emailUtils.getName(address)]));
	},

	// 三个渠道共用的发件记录保存：恢复正文图片 URL、保存附件并更新发送计数。
	async saveSentEmail(c: ServiceContext, params: SentEmailDto): Promise<EmailDetailVo> {

		const toRecipient = (address: string) => ({ address, name: params.recipientNames?.get(address) });

		const {
			accountId, userId, name, subject, text, html, sendEmail, receiveEmail,
			ccEmail = [], bccEmail = [],
			providerId, messageId, sendType, useCloudflareEmail,
			roleRow, r2Domain, attachments
		} = params;

		const imageDataList = params.imageDataList.map(item => ({
			...item, type: attConst.type.EMBED, contentId: `<${item.contentId?.replace(/^<|>$/g, '')}>`
		}));

		const emailData: EmailInto = {
			sendEmail, name, subject, text, accountId, userId,
			senderEmail: sendEmail,
			toEmail: receiveEmail.join(', '),
			content: this.imgReplace(html, imageDataList, r2Domain),
			status: useCloudflareEmail ? emailConst.status.DELIVERED : emailConst.status.SENT,
			type: emailConst.type.SEND,
			unread: emailConst.unread.READ,
			resendEmailId: providerId,
			recipient: JSON.stringify(receiveEmail.map(toRecipient)),
			cc: JSON.stringify(ccEmail.map(toRecipient)),
			bcc: JSON.stringify(bccEmail.map(toRecipient))
		};
		if (sendType === 'reply') {
			emailData.inReplyTo = messageId;
			emailData.relation = messageId;
		}
		const deliveredCount = receiveEmail.length + ccEmail.length + bccEmail.length;
		if (roleRow.sendCount && roleRow.sendType !== roleConst.sendType.INTERNAL) {
			await userService.incrUserSendCount(c, deliveredCount, userId);
		}

		const files = await attService.prepareSendAttachments(attachments ?? []);
		const emailResult = await this.insertEmailWithAttachments(c, emailData, [...imageDataList, ...files]);
		await attService.uploadSentAttachments(c, imageDataList, files);

		const dateStr = dayjs().format('YYYY-MM-DD');
		let daySendTotal = await c.env.kv.get(kvConst.SEND_DAY_COUNT + dateStr);

		//记录每天发件次数统计
		if (!daySendTotal) {
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(deliveredCount), { expirationTtl: 60 * 60 * 24 });
		} else  {
			daySendTotal = Number(daySendTotal) + deliveredCount
			await c.env.kv.put(kvConst.SEND_DAY_COUNT + dateStr, JSON.stringify(daySendTotal), { expirationTtl: 60 * 60 * 24 });
		}

		return { ...emailResult, attList: emailResult.attList ?? [] };
	},

	// 附件已在 Resend 处理器中校验，批量接口为每位收件人构造独立邮件。
	async sendBatchByResend(resendToken: string, params: DeliveryDto): Promise<CreateBatchResponse<{ batchValidation: 'strict' }>> {
		const resend = new Resend(resendToken);
		const sendForm: { from: string; subject: string; text: string; html: string; headers?: Record<string, string> } = {
			from: `${params.name} <${params.accountEmail}>`,
			subject: params.subject,
			text: params.text,
			html: params.html
		};
		if (params.sendType === 'reply' && params.messageId) {
			sendForm.headers = {
				'in-reply-to': params.messageId,
				'references': params.messageId
			};
		}
		return resend.batch.send(params.receiveEmail.map(address => ({
			...sendForm,
			to: [address],
			...(params.ccEmail.length > 0 ? { cc: params.ccEmail } : {}),
			...(params.bccEmail.length > 0 ? { bcc: params.bccEmail } : {})
		})), { batchValidation: 'strict' });
	},

	// 通过 Cloudflare 发送单封邮件。
	async sendByCloudflareEmail(c: ServiceContext, params: DeliveryDto): Promise<CloudflareSendVo> {
		const sendForm: CloudflareEmailDto = {
			from: { email: params.accountEmail, name: params.name },
			to: [...params.receiveEmail],
			subject: params.subject
		};

		if (params.ccEmail.length > 0) {
			sendForm.cc = [...params.ccEmail];
		}

		if (params.bccEmail.length > 0) {
			sendForm.bcc = [...params.bccEmail];
		}

		if (params.text) {
			sendForm.text = params.text;
		}

		if (params.html) {
			sendForm.html = params.html;
		}

		const attachments = await this.toCloudflareAttachments(params.attachments);
		if (attachments.length > 0) {
			sendForm.attachments = attachments;
		}

		if (params.sendType === 'reply' && params.messageId) {
			sendForm.headers = {
				'in-reply-to': params.messageId,
				'references': params.messageId
			};
		}

		const result = await c.env.email.send(sendForm);

		return {
			data: {
				id: result.messageId
			}
		};
	},

	// 通过 Resend 发送单封邮件。
	async sendByResend(resendToken: string, params: DeliveryDto): Promise<CreateEmailResponse> {
		const resend = new Resend(resendToken);

		const sendForm: CreateEmailOptions = {
			from: `${params.name} <${params.accountEmail}>`,
			to: [...params.receiveEmail],
			subject: params.subject,
			text: params.text,
			html: params.html,
			attachments: await this.toResendAttachments(params.attachments)
		};

		if (params.ccEmail.length > 0) {
			sendForm.cc = [...params.ccEmail];
		}

		if (params.bccEmail.length > 0) {
			sendForm.bcc = [...params.bccEmail];
		}

		if (params.sendType === 'reply' && params.messageId) {
			sendForm.headers = {
				'in-reply-to': params.messageId,
				'references': params.messageId
			};
		}

		return await resend.emails.send(sendForm);
	},

	// 转换为 Cloudflare 附件。
	async toCloudflareAttachments(attachments: AttachmentDto[]): Promise<CloudflareAttachmentVo[]> {
		const arrayBufferAttachments = await this.toArrayBufferAttachments(attachments);

		return arrayBufferAttachments.map(attachment => {
			const item: CloudflareAttachmentVo = {
				content: attachment.content,
				filename: attachment.filename ?? 'file',
				type: attachment.mimeType || attachment.contentType || (typeof attachment.type === 'string' && attachment.type) || 'application/octet-stream',
				disposition: attachment.contentId ? 'inline' : 'attachment'
			};

			if (attachment.contentId) {
				item.contentId = attachment.contentId?.replace(/^<|>$/g, '');
			}

			return item;
		});
	},

	// 转换为 Resend 附件。
	async toResendAttachments(attachments: AttachmentDto[] = []): Promise<Attachment[]> {
		const result = [];

		for (const attachment of attachments) {
			const content = await this.toAttachmentBase64(attachment);
			if (!content) {
				continue;
			}

			result.push({
				filename: attachment.filename ?? 'file',
				contentId: attachment.contentId ?? undefined,
				content,
				contentType: attachment.contentType || attachment.mimeType || (typeof attachment.type === 'string' && attachment.type) || 'application/octet-stream'
			});
		}

		return result;
	},

	// 转换为二进制附件。
	async toArrayBufferAttachments(attachments: AttachmentDto[] = []): Promise<BinaryAttachmentVo[]> {
		const result = [];

		for (const attachment of attachments) {
			const content = await this.toAttachmentArrayBuffer(attachment);
			if (!content) {
				continue;
			}

			result.push({ ...attachment, content });
		}

		return result;
	},

	// 获取附件的 Base64 内容。
	async toAttachmentBase64(attachment: AttachmentDto): Promise<string | null> {
		let content = attachment.content;

		if (!content) {
			return null;
		}

		if (typeof content === 'string') {
			if (content.startsWith('data:')) {
				content = content.split(',')[1] || content;
			}
			return content.replace(/\s+/g, '');
		}

		const arrayBuffer = await this.toAttachmentArrayBuffer(attachment);
		if (!arrayBuffer) {
			return null;
		}

		const bytes = new Uint8Array(arrayBuffer);
		let binary = '';

		for (let i = 0; i < bytes.length; i += 0x8000) {
			binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		}

		return btoa(binary);
	},

	// 读取附件二进制内容。
	async toAttachmentArrayBuffer(attachment: AttachmentDto): Promise<ArrayBuffer | null> {
		let content = attachment.content;

		if (!content) {
			return null;
		}

		if (content instanceof ArrayBuffer) {
			return content;
		}

		if (content instanceof Uint8Array) {
			return new Uint8Array(content).buffer;
		}

		if (typeof content === 'string') {
			if (content.startsWith('data:')) {
				content = content.split(',')[1] || content;
			}
			return fileUtils.base64ToUint8Array(content.replace(/\s+/g, '')).buffer;
		}

		return content;
	},

	//处理站内邮件发送
	async HandleOnSiteEmail(c: ServiceContext, receiveEmail: string[], sendEmailData: EmailDetailVo, attList: Att[]): Promise<Email[]> {

		const { noRecipient  } = await settingService.query(c);

		//查询所有收件人账号信息
		let accountList = await orm(c).select().from(account).where(inArray(sql`${account.email} COLLATE NOCASE`, receiveEmail)).all();

		// 对于含+未精确匹配的收件人，获取基础地址账号
		const plusEmails = receiveEmail.filter(
			e => e.includes('+') && !accountList.some(a => a.email.toLowerCase() === e.toLowerCase())
		);
		const baseAccounts = [];
		if (plusEmails.length > 0) {
			const baseEmails = [...new Set(
				plusEmails.map(e => emailUtils.getBaseEmail(e)).filter(Boolean)
			)];
			const existing = new Set(accountList.map(a => a.email.toLowerCase()));
			const needed = baseEmails.filter(e => !existing.has(e.toLowerCase()));
			if (needed.length > 0) {
				const rows = await orm(c).select().from(account)
					.where(inArray(sql`${account.email} COLLATE NOCASE`, needed)).all();
				baseAccounts.push(...rows);
			}
		}

		// 合并精确匹配和基础地址匹配的账号用于权限查询
		const allAccounts = [...accountList, ...baseAccounts];

		//查询所有收件人权限身份
		const userIds = allAccounts.map(accountRow => accountRow.userId);
		let roleList = await roleService.selectByUserIds(c, userIds);

		//封装数据库准备保存到数据库
		const emailDataList = [];

		for (const email of receiveEmail) {

			//把发件人邮件改成收件
			const emailValues: EmailInto = {...sendEmailData}
			emailValues.unread = emailConst.unread.UNREAD;
			emailValues.bcc = '[]';
			emailValues.status = emailConst.status.RECEIVE;
			emailValues.type = emailConst.type.RECEIVE;
			emailValues.toEmail = email;
			emailValues.toName = emailUtils.getName(email);
			delete emailValues.emailId;

			let accountRow = allAccounts.find(accountRow => accountRow.email.toLowerCase() === email.toLowerCase());

			// 精确匹配不到时回退到主地址（去掉 +tag）
			if (!accountRow && email.includes('+')) {
				const baseEmail = emailUtils.getBaseEmail(email);
				accountRow = allAccounts.find(accountRow => accountRow.email.toLowerCase() === baseEmail.toLowerCase());
			}

			//如果收件人存在就把邮件信息改成收件人的
			if (accountRow) {

				//设置给收件人保存
				emailValues.userId = accountRow.userId;
				emailValues.accountId = accountRow.accountId;
				emailValues.type = emailConst.type.RECEIVE;
				emailValues.status = emailConst.status.RECEIVE;

				const roleRow = roleList.find(roleRow => roleRow.userId === accountRow.userId);

				if (!roleRow) {
					throw new BizError(t('roleNotExist'));
				}
				const { banEmail, availDomain } = roleRow;

				//如果收件人没有这个域名的使用权限和有邮件拦截，就把邮件改为拒收状态
				if (email !== c.env.admin) {

					if (!roleService.hasAvailDomainPerm(availDomain, email)) {
						emailValues.status = emailConst.status.BOUNCED;
						emailValues.message = `The recipient <${email}> is not authorized to use this domain.`;
					} else if(roleService.isBanEmail(banEmail, sendEmailData.sendEmail ?? '')) {
						emailValues.status = emailConst.status.BOUNCED;
						emailValues.message = `The recipient <${email}> is disabled from receiving emails.`;
					}

				}

				emailDataList.push(emailValues);

			} else {

				//设置无收件人邮件信息
				emailValues.userId = 0;
				emailValues.accountId = 0;
				emailValues.type = emailConst.type.RECEIVE;
				emailValues.status = emailConst.status.NOONE;

				//如果无人收件关闭改为拒收
				if (noRecipient === settingConst.noRecipient.CLOSE) {
					emailValues.status = emailConst.status.BOUNCED;
					emailValues.message = `Recipient not found: <${email}>`;
				}

				emailDataList.push(emailValues);

			}

		}

		//保存邮件
		const receiveEmailList = emailDataList.filter(emailRow => emailRow.status === emailConst.status.RECEIVE || emailRow.status === emailConst.status.NOONE);
		const emailRowList = [];

		for (const emailData of receiveEmailList) {

			const emailRow = await orm(c).insert(email).values(emailData).returning().get();
			emailRowList.push(emailRow);
			// 站内信同样：有 userId 推收件箱，无人收件只推全部邮件。
			notifyMailWsFromContext(c, emailRow);

			//设置附件保存
			for (const attRow of attList) {
				const attValues: AttInto = {...attRow};
				attValues.emailId = emailRow.emailId;
				attValues.accountId = emailRow.accountId;
				attValues.userId = emailRow.userId;
				delete attValues.attId;
				await orm(c).insert(att).values(attValues).run();
			}

		}

		const bouncedEmail = emailDataList.find(emailRow => emailRow.status === emailConst.status.BOUNCED);


		const status = bouncedEmail ? emailConst.status.BOUNCED : emailConst.status.DELIVERED;
		let message = ''
		//如果有拒收邮件，就把发件人的邮件改成拒收
		if (bouncedEmail) {
			const messageJson = { message: bouncedEmail.message };
			message = JSON.stringify(messageJson);
		}

		await orm(c).update(email).set({ status, message: message }).where(eq(email.emailId, sendEmailData.emailId)).run();

		return emailRowList;
	},

	// 规则转发：只按所属用户登录邮箱匹配，名单仍存在 rule_email。
	matchForwardRule({ ruleEmail, userEmail }: { ruleEmail: string; userEmail?: string }): boolean {
		const users = String(ruleEmail || '').split(',').map(item => item.trim().toLowerCase()).filter(Boolean);
		return !!(userEmail && users.includes(String(userEmail).toLowerCase()));
	},

	//站内邮件不经过 email 事件，在这里按转发规则推送
	async forwardOnSiteEmail(c: ServiceContext, emailRowList: Email[], { sendParams }: Pick<DeliveryContextDto, 'sendParams'>): Promise<void> {

		const { tgBotStatus, tgChatId, forwardStatus, forwardEmail, webhookStatus, webhookUrl, webhookRetry, webhookSecret, ruleEmail, ruleType } = await settingService.query(c);

		if (ruleType === settingConst.ruleType.RULE) {
			const userIds = [...new Set(emailRowList.map(row => row.userId).filter(Boolean))];
			const userRows = userIds.length
				? await orm(c).select({ userId: user.userId, email: user.email }).from(user).where(inArray(user.userId, userIds)).all()
				: [];
			const userEmailById = Object.fromEntries(userRows.map(row => [row.userId, row.email]));
			emailRowList = emailRowList.filter(emailRow => this.matchForwardRule({
				ruleEmail,
				userEmail: userEmailById[emailRow.userId]
			}));
		}

		for (const emailRow of emailRowList) {

			//转发到TG
			if (tgBotStatus === settingConst.tgBotStatus.OPEN && tgChatId) {
				await telegramService.sendEmailToBot(c, emailRow);
			}

			//转发到 Webhook
			if (webhookStatus === settingConst.webhookStatus.OPEN && webhookUrl) {
				await webhookService.sendEmail(c, emailRow, webhookUrl, webhookRetry, webhookSecret);
			}

		}

		//转发到其他邮箱。发件人用站内实际发件人，信头收件人保留原收件人，信封送到已验证地址。
		if (forwardStatus === settingConst.forwardStatus.OPEN && forwardEmail && emailRowList.length > 0) {

			const addresses = forwardEmail.split(',').map(address => address.trim()).filter(Boolean);
			const params = {
				...sendParams,
				attachments: await this.toCloudflareAttachments(sendParams.attachments || []),
				receiveEmail: emailRowList.map(row => ({ address: row.toEmail, name: row.toName || '' })).filter(item => item.address)
			};

			await Promise.all(addresses.map(async address => {

				try {
					const result = await forwardMime.send(c.env.forward, params, address);
					if (result?.error) {
						console.error(`转发邮箱 ${address} 失败：`, result.error);
					}
				} catch (e) {
					console.error(`转发邮箱 ${address} 失败：`, e);
				}

			}));

		}

	},

	// 替换正文 CID 图片。
	imgReplace(content: string, cidAttList: AttachmentDto[], r2domain: string): string {

		if (!content) {
			return ''
		}

		const images = imageTags(content);

		const useAtts = []

		for (const img of images) {

			const src = img.attrs.get('src');
			if (src && src.startsWith('cid:') && cidAttList) {

				const cid = src.replace(/^cid:/, '');
				const attCidIndex = cidAttList.findIndex(cidAtt => cidAtt.contentId?.replace(/^<|>$/g, '') === cid);

				if (attCidIndex > -1) {
					const cidAtt = cidAttList[attCidIndex];
					img.attrs.set('src', '{{domain}}' + cidAtt.key);
					useAtts.push(cidAtt)
				}

			}

			r2domain = domainUtils.toOssDomain(r2domain)

			if (src && src.startsWith(r2domain + '/')) {
				img.attrs.set('src', src.replace(r2domain + '/', '{{domain}}'));
			}

		}

		useAtts.forEach(att => {
			att.type = attConst.type.EMBED
		})

		return renderTags(content, images);
	},

	// 查询指定邮件。
	selectById(c: ServiceContext, emailId: number): Promise<Email | undefined> {
		return orm(c).select().from(email).where(
			and(eq(email.emailId, emailId),
				eq(email.isDel, isDel.NORMAL)))
			.get();
	},

	// 增量拉取收件箱。
	async latest(c: ServiceContext, params: EmailLatestDto, userId: number): Promise<InferRow<typeof emailListRow>[]> {

		let { emailId, accountId, allReceive } = params;

		if (allReceive === undefined) {
			let accountRow = await accountService.selectById(c, accountId);
			if (!accountRow) {
				throw new BizError(t('noUserAccount'));
			}
			allReceive = accountRow.allReceive ? accountConst.allReceive.OPEN : accountConst.allReceive.CLOSE;
		}

		const list = await orm(c).select(emailListRow).from(email)
			.innerJoin(
				account,
				eq(account.accountId, email.accountId)
			)
			.where(
				and(
					gt(email.emailId, emailId),
					eq(email.folderId, 0),
					eq(email.userId, userId),
					eq(email.isDel, isDel.NORMAL),
					eq(account.isDel, isDel.NORMAL),
					allReceive === accountConst.allReceive.OPEN ? undefined : eq(email.accountId, accountId),
					eq(email.type, emailConst.type.RECEIVE)
				))
			.orderBy(desc(email.emailId))
			.limit(50);

		await this.fillMissingSummaries(c, list);
		return list;
	},

	// 按邮件 ID 彻底删除。
	async physicsDelete(c: ServiceContext, params: EmailIdsDto): Promise<void> {
		const emailIds = params.emailIds;
		await attService.removeByEmailIds(c, emailIds);
		await starService.removeByEmailIds(c, emailIds);
		await orm(c).delete(email).where(inArray(email.emailId, emailIds)).run();
	},

	// 清理用户邮件。
	async physicsDeleteUserIds(c: ServiceContext, userIds: number[]): Promise<void> {
		await attService.removeByUserIds(c, userIds);
		await orm(c).delete(email).where(inArray(email.userId, userIds)).run();
	},

	// 同步投递状态。
	updateEmailStatus(c: ServiceContext, params: EmailStatusDto): Promise<Email | undefined> {
		const { status, resendEmailId, message } = params;
		return orm(c).update(email).set({
			status: status,
			message: message
		}).where(eq(email.resendEmailId, resendEmailId)).returning().get();
	},

	// 用户管理页的正常邮件数包含回收站邮件，与分析页的统计口径一致。
	userEmailCountQuery(db: ReturnType<typeof orm>, userIds: number[], type: number, del: number = isDel.NORMAL): RunnableQuery<UserCountRow[], 'sqlite'> {
		return db
			.select({
				userId: email.userId,
				count: count(email.emailId)
			})
			.from(email)
			.where(and(
				inArray(email.userId, userIds),
				eq(email.type, type),
				del === isDel.NORMAL ? inArray(email.isDel, [isDel.NORMAL, emailConst.TRASH]) : eq(email.isDel, del)
			))
			.groupBy(email.userId);
	},

	// 查询管理端邮件列表。
	async allList(c: ServiceContext, params: AllEmailListDto): Promise<EmailListVo<AdminEmailRow>> {

		const { emailId, size, userEmail, timeSort, text, searchType } = params;
		const filters = this.allEmailListFilters(params);
		const db = orm(c);
		const listWhere = and(...filters);
		const query = db.select(allEmailListRow)
			.from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(listWhere)
			.orderBy(timeSort === timeSortConst.ASC ? asc(email.emailId) : desc(email.emailId))
			.limit(size);

		if (emailId) {
			const list = await query.all();
			await this.fillMissingSummaries(c, list);
			return { list };
		}

		const totalQuery = db.select({ total: count() }).from(email);
		if (userEmail || (text?.trim() && searchType === 'user')) {
			totalQuery.leftJoin(user, eq(email.userId, user.userId));
		}
		totalQuery.where(listWhere);
		const latestEmailQuery = db.select(latestEmailRow).from(email)
			.where(eq(email.type, emailConst.type.RECEIVE))
			.orderBy(desc(email.emailId)).limit(1);

		const [list, [totalRow], [latestEmail]] = await db.batch([query, totalQuery, latestEmailQuery]);
		await this.fillMissingSummaries(c, list);
		return {
			list,
			total: totalRow.total,
			latestEmail: latestEmail ?? { emailId: 0, accountId: 0, userId: 0 }
		};
	},

	// 增量拉取管理端邮件。
	async allEmailLatest(c: ServiceContext, params: AllEmailLatestDto): Promise<AdminEmailRow[]> {

		const { emailId } = params;

		let list = await orm(c).select(allEmailListRow).from(email)
			.leftJoin(user, eq(email.userId, user.userId))
			.where(
				and(
					gt(email.emailId, emailId),
					eq(email.type, emailConst.type.RECEIVE)
				))
			.orderBy(desc(email.emailId))
			.limit(50);

		await this.fillMissingSummaries(c, list);
		return list;
	},

	// 管理员恢复账号数据时只恢复逻辑删除的邮件，用户移入回收站的邮件仍由用户处理。
	async restoreByUserId(c: ServiceContext, userId: number): Promise<void> {
		await orm(c).update(email).set({ isDel: isDel.NORMAL })
			.where(and(eq(email.userId, userId), eq(email.isDel, isDel.DELETE))).run();
	},

	// 清理过期回收站邮件。
	async cleanTrash(c: ServiceContext, days: number, syncDelete: number): Promise<void> {
		if (!Number.isSafeInteger(days) || days <= 0) return;
		const batchSize = 95;
		const cutoff = dayjs().subtract(days, 'day').format('YYYY-MM-DD HH:mm:ss');
		// 在同一条 UPDATE 内选取过期邮件，已恢复或重新移入的邮件不会被旧批次误删。
		const expired = orm(c).select({ emailId: email.emailId }).from(email)
			.where(and(eq(email.isDel, emailConst.TRASH), lt(email.trashTime, cutoff)))
			.limit(batchSize);
		const filter = inArray(email.emailId, expired);
		while (true) {
			const count = await this.deleteFromTrash(c, filter, syncDelete);
			if (count < batchSize) break;
		}
	},

	// 执行自动清理规则。
	async autoClean(c: ServiceContext): Promise<void> {
		const { trashCleanDays, syncDelete, autoCleanDays, autoCleanExclude } = await settingService.query(c);
		await this.cleanTrash(c, trashCleanDays, syncDelete);
		const days = Number(autoCleanDays);

		if (!days || days <= 0) {
			return;
		}

		const cutoff = dayjs().subtract(days, 'day').format('YYYY-MM-DD HH:mm:ss');
		const excludeEmails = String(autoCleanExclude || '')
			.split(/[,，]/)
			.map(item => item.trim())
			.filter(Boolean);

		let excludeUserIds: number[] = [];
		if (excludeEmails.length) {
			const rows = await orm(c)
				.select({ userId: user.userId })
				.from(user)
				.where(sql`${user.email} COLLATE NOCASE IN (${sql.join(excludeEmails.map(email => sql`${email}`), sql`, `)})`)
				.all();
			excludeUserIds = rows.map(row => row.userId);
		}

		const batchSize = 95;

		while (true) {
			// 所有邮件按创建时间计算保留期，移入回收站不重新计时。
			const conditions = [lt(email.createTime, cutoff)];
			if (excludeUserIds.length) {
				conditions.push(notInArray(email.userId, excludeUserIds));
			}

			const rows = await orm(c)
				.select({ emailId: email.emailId })
				.from(email)
				.where(and(...conditions))
				.limit(batchSize)
				.all();

			if (!rows.length) {
				break;
			}

			const emailIds = rows.map(row => row.emailId);
			await this.physicsDelete(c, { emailIds });

			if (rows.length < batchSize) {
				break;
			}
		}
	},

	// 按筛选条件批量删除。
	async batchDelete(c: ServiceContext, params: EmailBatchDeleteDto): Promise<void> {
		let { sendName, sendEmail, toEmail, subject, startTime, endTime, type  } = params

		let right = type === 'left' || type === 'include'
		let left = type === 'include'

		const conditions = []

		if (sendName) {
			conditions.push(like(email.name,`${left ? '%' : ''}${sendName}${right ? '%' : ''}`))
		}

		if (subject) {
			conditions.push(like(email.subject,`${left ? '%' : ''}${subject}${right ? '%' : ''}`))
		}

		if (sendEmail) {
			conditions.push(like(email.sendEmail,`${left ? '%' : ''}${sendEmail}${right ? '%' : ''}`))
		}

		if (toEmail) {
			conditions.push(like(email.toEmail,`${left ? '%' : ''}${toEmail}${right ? '%' : ''}`))
		}

		if (startTime && endTime) {
			conditions.push(gte(email.createTime,`${startTime}`))
			conditions.push(lte(email.createTime,`${endTime}`))
		}

		if (conditions.length === 0) {
			return;
		}

		const emailIdsRow = await orm(c).select({emailId: email.emailId}).from(email).where(conditions.length > 1 ? and(...conditions) : conditions[0]).all();

		const emailIds = emailIdsRow.map(row => row.emailId);

		if (emailIds.length === 0){
			return;
		}

		await attService.removeByEmailIds(c, emailIds);

		await orm(c).delete(email).where(conditions.length > 1 ? and(...conditions) : conditions[0]).run();
	},

	// 清理指定账号邮件。
	async physicsDeleteByAccountId(c: ServiceContext, accountId: number): Promise<void> {
		await attService.removeByAccountId(c, accountId);
		await orm(c).delete(email).where(eq(email.accountId, accountId)).run();
	},

	// 设置邮件已读状态。
	async read(c: ServiceContext, params: EmailReadDto, userId: number): Promise<void> {
		const { emailIds } = params;
		const unread = params.unread === emailConst.unread.UNREAD ? emailConst.unread.UNREAD : emailConst.unread.READ;
		await orm(c).update(email).set({ unread }).where(and(
			eq(email.userId, userId), eq(email.type, emailConst.type.RECEIVE), inArray(email.emailId, emailIds)
		));
	},

	// 把当前用户和预期的原状态一起写入更新条件，避免重复请求覆盖已完成的操作。
	userMailFilter(userId: number, emailIds: EmailIdsDto['emailIds'], state: number): SQL {
		const filter = and(eq(email.userId, userId), eq(email.isDel, state), inArray(email.emailId, emailIds));
		if (!filter) {
			throw new BizError(t('mailNotFound'));
		}
		return filter;
	},

	// NULL 表示尚未处理，空字符串表示已处理但没有可显示的内容。
	async fillMissingSummaries(c: ServiceContext, list: InferRow<typeof emailListRow>[]): Promise<void> {
		const missing = list.filter(item => item.summary === null);
		if (!missing.length) return;

		const db = orm(c);
		const ids = [...new Set(missing.map(item => item.emailId))];
		const summaries = new Map<number, string>();
		const updates: BatchItem<'sqlite'>[] = [];
		// 限制单次正文读取量。并发请求已回填的行直接复用摘要。
		const batchSize = 10;
		for (let i = 0; i < ids.length; i += batchSize) {
			const rows = await db.select({
				emailId: email.emailId,
				summary: email.summary,
				text: sql<string>`CASE WHEN ${email.summary} IS NULL THEN ${email.text} END`,
				content: sql<string>`CASE WHEN ${email.summary} IS NULL THEN ${email.content} END`
			}).from(email).where(inArray(email.emailId, ids.slice(i, i + batchSize)));

			for (const row of rows) {
				const summary = row.summary ?? this.toListText(row);
				summaries.set(row.emailId, summary);
				if (row.summary === null) {
					updates.push(db.update(email).set({ summary })
						.where(and(eq(email.emailId, row.emailId), isNull(email.summary))));
				}
			}
		}
		for (const item of missing) item.summary = summaries.get(item.emailId) ?? '';
		if (!updates.length) return;

		// 当前列表直接使用生成的摘要，后台一次性回写。失败的记录在下次读取时重试。
		let ctx;
		try {
			ctx = c.executionCtx;
		} catch {
			// 非 Worker 环境下 Hono 可能没有执行上下文。
		}
		if (!ctx?.waitUntil) {
			await db.batch([updates[0], ...updates.slice(1)]);
			return;
		}
		ctx.waitUntil(db.batch([updates[0], ...updates.slice(1)]).catch(error => {
			console.error('Failed to save email summaries', error.message);
		}));
	}
};

export default emailService;
