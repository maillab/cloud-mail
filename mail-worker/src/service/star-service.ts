import type { StarListDto, EmailIdDto } from '../entity/dto/email';
import type { EmailListVo } from '../entity/vo/email';
import type { ServiceContext } from '../hono/context';
import orm from '../entity/orm';
import { star } from '../entity/star';
import emailService from './email-service';
import BizError from '../error/biz-error';
import { and, desc, eq, lt, sql, inArray } from 'drizzle-orm';
import email from '../entity/email';
import { emailListColumns } from '../lib/email-list-columns';
import { emailConst, isDel } from '../const/entity-const';
import { t } from '../i18n/i18n'

// 星标邮件。

const starService = {

	// 为邮件加星。
	async add(c: ServiceContext, params: EmailIdDto, userId: number): Promise<void> {
		const { emailId } = params;
		// 回收站允许编辑星标，恢复邮件后沿用该星标。
		const owned = await orm(c).select({ emailId: email.emailId }).from(email)
			.where(and(
				eq(email.emailId, emailId),
				eq(email.userId, userId),
				inArray(email.isDel, [isDel.NORMAL, emailConst.TRASH])
			)).get();
		if (!owned) {
			throw new BizError(t('starNotExistEmail'));
		}
		const exist = await orm(c).select().from(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.get()

		if (exist) {
			return
		}

		await orm(c).insert(star).values({ userId, emailId }).run();
	},

	// 移除星标。
	async cancel(c: ServiceContext, params: EmailIdDto, userId: number): Promise<void> {
		const { emailId } = params;
		await orm(c).delete(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.run();
	},

	// 列出星标邮件。
	async list(c: ServiceContext, params: StarListDto, userId: number): Promise<EmailListVo> {
		let { emailId, size } = params;
		emailId = Number(emailId) || 0;
		size = Number(size);

		const list = await orm(c).select({
			isStar: sql<number>`1`.as('isStar'),
			starId: star.starId,
			...emailListColumns
		}).from(star)
			.leftJoin(email, eq(email.emailId, star.emailId))
			.where(
				and(
					eq(star.userId, userId),
					eq(email.isDel, isDel.NORMAL),
					...emailService.mailSearchFilters(params, userId),
					emailId ? lt(star.emailId, emailId) : undefined))
			.orderBy(desc(star.emailId))
			.limit(size)
			.all();

		await emailService.fillMissingSummaries(c, list);
		return { list };
	},
	// 清理指定邮件的星标。
	async removeByEmailIds(c: ServiceContext, emailIds: number[]): Promise<void> {
		await orm(c).delete(star).where(inArray(star.emailId, emailIds)).run();
	},

	// 按用户清理星标。
	async removeByUserIds(c: ServiceContext, userIds: number[]): Promise<void> {
		await orm(c).delete(star).where(inArray(star.userId, userIds)).run();
	}
};

export default starService;
