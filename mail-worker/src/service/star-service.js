import orm from '../entity/orm';
import { star } from '../entity/star';
import emailService from './email-service';
import BizError from '../error/biz-error';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import email from '../entity/email';
import { emailListColumns, emailBriefColumns } from '../lib/email-list-columns';
import { isDel } from '../const/entity-const';
import { t } from '../i18n/i18n';

const starService = {

	async add(c, params, userId) {
		const emailId = Number(params?.emailId);
		if (!Number.isInteger(emailId) || emailId <= 0) {
			throw new BizError(t('starNotExistEmail', null, c));
		}
		const emailRow = await orm(c).select({ userId: email.userId }).from(email)
			.where(and(eq(email.emailId, emailId), eq(email.isDel, isDel.NORMAL))).get();
		if (!emailRow || emailRow.userId !== userId) {
			throw new BizError(t('starNotExistEmail', null, c));
		}
		const exist = await orm(c).select().from(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.get();

		if (exist) {
			return;
		}

		await orm(c).insert(star).values({ userId, emailId }).run();
	},

	async cancel(c, params, userId) {
		const emailId = Number(params?.emailId);
		if (!Number.isInteger(emailId) || emailId <= 0) {
			return;
		}
		await orm(c).delete(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.run();
	},

	async list(c, params, userId) {
		let { emailId, size, full } = params;
		emailId = Number(emailId) || 0;
		size = Number(size);
		if (!Number.isFinite(size) || size < 1) {
			size = 20;
		} else if (size > 50) {
			size = 50;
		} else {
			size = Math.trunc(size);
		}
		full = Number(full) === 1;
		const columns = full ? emailListColumns : emailBriefColumns;

		const list = await orm(c).select({
			isStar: sql`1`.as('isStar'),
			starId: star.starId,
			...columns
		}).from(star)
			.leftJoin(email, eq(email.emailId, star.emailId))
			.where(
				and(
					eq(star.userId, userId),
					eq(email.isDel, isDel.NORMAL),
					emailId ? lt(star.emailId, emailId) : undefined))
			.orderBy(desc(star.emailId))
			.limit(size)
			.all();

		if (full) {
			await emailService.emailAddAtt(c, list);
		} else {
			emailService.applyListText(list);
		}

		return { list };
	}
};

export default starService;
