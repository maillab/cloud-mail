import type { RunnableQuery } from 'drizzle-orm/runnable-query';
import type { UserCountRow } from '../entity/row/user';
import type { PageVo } from '../entity/vo/common';
import type { Account, AccountInto } from '../entity/account';
import type { AccountAddDto, AccountListDto, UserAccountsDto, AccountIdDto, AccountNameDto } from '../entity/dto/account';
import type { AccountVo } from '../entity/vo/account';
import type { ServiceContext } from '../hono/context';
import BizError from '../error/biz-error';
import verifyUtils from '../utils/verify-utils';
import emailUtils from '../utils/email-utils';
import userService from './user-service';
import emailService from './email-service';
import orm from '../entity/orm';
import account from '../entity/account';
import { and, asc, eq, gt, inArray, count, sql, ne, or, lt, desc } from 'drizzle-orm';
import {accountConst, isDel, settingConst} from '../const/entity-const';
import settingService from './setting-service';
import turnstileService from './turnstile-service';
import roleService from './role-service';
import { t } from '../i18n/i18n';
import verifyRecordService from './verify-record-service';

// 邮箱账号。

const accountService = {

	// 新增并返回验证状态。
	async add(c: ServiceContext, params: AccountAddDto, userId: number): Promise<AccountVo> {

		const { addEmailVerify , addEmail, manyEmail, addVerifyCount, minEmailPrefix, emailPrefixFilter } = await settingService.query(c);

		let { email, token } = params;


		if (!(addEmail === settingConst.addEmail.OPEN && manyEmail === settingConst.manyEmail.OPEN)) {
			throw new BizError(t('addAccountDisabled'));
		}


		if (!email) {
			throw new BizError(t('emptyEmail'));
		}

		if (!verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notExistDomain'));
		}

		if (emailUtils.getName(email).length < minEmailPrefix) {
			throw new BizError(t('minEmailPrefix', { msg: minEmailPrefix } ));
		}

		if (emailPrefixFilter.some(content => emailUtils.getName(email).includes(content))) {
			throw new BizError(t('banEmailPrefix'));
		}

		let accountRow = await this.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelAccount'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		if (email.includes('+')) {
			const baseEmail = emailUtils.getBaseEmail(email);
			const baseAccount = await this.selectByEmailIncludeDel(c, baseEmail);
			if (!baseAccount || baseAccount.userId !== userId) {
				throw new BizError(t('notOwner'));
			}
		}

		const userRow = await userService.selectById(c, userId);

		if (!userRow) {
			throw new BizError(t('notExist'));
		}

		const roleRow = await roleService.selectById(c, userRow.type);

		if (userRow.email !== c.env.admin) {

			if (!roleRow) {
				throw new BizError(t('roleNotExist'));
			}

			if (roleRow.accountCount && roleRow.accountCount > 0) {
				const userAccountCount = await accountService.countUserAccount(c, userId)

				if (userAccountCount >= roleRow.accountCount) {
					throw new BizError(t('accountLimit'), 403);
				}

			}

			if(!roleService.hasAvailDomainPerm(roleRow.availDomain, email)) {
				throw new BizError(t('noDomainPermAdd'),403)
			}

		}

		let addVerifyOpen = false

		if (addEmailVerify === settingConst.addEmailVerify.OPEN) {
			addVerifyOpen = true
			await turnstileService.verify(c, token);
		}

		if (addEmailVerify === settingConst.addEmailVerify.COUNT) {
			addVerifyOpen = await verifyRecordService.isOpenAddVerify(c, addVerifyCount);
			if (addVerifyOpen) {
				await turnstileService.verify(c,token)
			}
		}


		accountRow = await orm(c).insert(account).values({ email: email, userId: userId, name: emailUtils.getName(email) }).returning().get();

		if (addEmailVerify === settingConst.addEmailVerify.COUNT && !addVerifyOpen) {
			const row = await verifyRecordService.increaseAddCount(c);
			addVerifyOpen = row.count >= addVerifyCount
		}

		return { ...accountRow, addVerifyOpen };
	},

	// 按地址查询账号，包含已删除项。
	selectByEmailIncludeDel(c: ServiceContext, email: string): Promise<Account | undefined> {
		return orm(c).select().from(account).where(sql`${account.email} COLLATE NOCASE = ${email}`).get();
	},

	// 按游标列出邮箱。
	list(c: ServiceContext, params: AccountListDto, userId: number): Promise<Account[]> {

		const { accountId, size, lastSort } = params;
		return orm(c).select().from(account).where(
			and(
				eq(account.userId, userId),
				eq(account.isDel, isDel.NORMAL),
					or(
						lt(account.sort, lastSort),
						and(
							eq(account.sort, lastSort),
							gt(account.accountId, accountId)
						)
					))
				)
			.orderBy(desc(account.sort), asc(account.accountId))
			.limit(size)
			.all();
	},

	// 删除当前用户的邮箱。
	async delete(c: ServiceContext, params: AccountIdDto, userId: number): Promise<void> {

		let { accountId } = params;

		const user = await userService.selectById(c, userId);
		const accountRow = await this.selectById(c, accountId);

		if (!accountRow || !user) {
			throw new BizError(t('noUserAccount'));
		}
		if (accountRow.email === user.email) {
			throw new BizError(t('delMyAccount'));
		}

		if (accountRow.userId !== user.userId) {
			throw new BizError(t('noUserAccount'));
		}

		const { syncDelete } = await settingService.query(c);
		if (syncDelete === settingConst.syncDelete.OPEN) {
			await this.physicsDelete(c, { accountId });
			return;
		}

		await orm(c).update(account).set({ isDel: isDel.DELETE }).where(
			and(eq(account.userId, userId),
				eq(account.accountId, accountId)))
			.run();
	},

	// 查询可用账号。
	selectById(c: ServiceContext, accountId: number): Promise<Account | undefined> {
		return orm(c).select().from(account).where(
			and(eq(account.accountId, accountId),
				eq(account.isDel, isDel.NORMAL)))
			.get();
	},

	// 写入单个账号。
	async insert(c: ServiceContext, params: AccountInto): Promise<void> {
		await orm(c).insert(account).values({ ...params }).returning();
	},

	// 批量写入账号。
	async insertList(c: ServiceContext, list: AccountInto[]): Promise<void> {
		await orm(c).insert(account).values(list).run();
	},

	// 构建各用户的邮箱数量查询。
	userAccountCountQuery(db: ReturnType<typeof orm>, userIds: number[], del: number = isDel.NORMAL): RunnableQuery<UserCountRow[], 'sqlite'> {
		return db
			.select({
				userId: account.userId,
				count: count(account.accountId)
			})
			.from(account)
			.where(and(
				inArray(account.userId, userIds),
				eq(account.isDel, del)
			))
			.groupBy(account.userId);
	},

	// 统计用户可用邮箱。
	async countUserAccount(c: ServiceContext, userId: number): Promise<number> {
		const [{ num }] = await orm(c).select({num: count()}).from(account).where(and(eq(account.userId, userId),eq(account.isDel, isDel.NORMAL))).all();
		return num;
	},

	// 按地址恢复邮箱。
	async restoreByEmail(c: ServiceContext, email: string): Promise<void> {
		await orm(c).update(account).set({isDel: isDel.NORMAL}).where(sql`${account.email} COLLATE NOCASE = ${email}`).run();
	},

	// 恢复用户邮箱。
	async restoreByUserId(c: ServiceContext, userId: number): Promise<void> {
		await orm(c).update(account).set({isDel: isDel.NORMAL}).where(eq(account.userId, userId)).run();
	},

	// 更改显示名称。
	async setName(c: ServiceContext, params: AccountNameDto, userId: number): Promise<void> {
		const { name, accountId } = params
		if (name.length > 30) {
			throw new BizError(t('usernameLengthLimit'));
		}
		await orm(c).update(account).set({name}).where(and(eq(account.userId, userId),eq(account.accountId, accountId))).run();
	},

	// 分页查询用户的附属邮箱。
	async allAccount(c: ServiceContext, params: UserAccountsDto): Promise<PageVo<Account>> {

		const { userId, num, size } = params;
		const offset = (num - 1) * size;

		const userRow = await userService.selectByIdIncludeDel(c, userId);
		if (!userRow) {
			throw new BizError(t('notExist'));
		}

		const list = await orm(c).select().from(account).where(and(eq(account.userId, userId),ne(account.email,userRow.email))).limit(size).offset(offset);
		const [{ total }] = await orm(c).select({ total: count() }).from(account).where(eq(account.userId, userId)).all();

		return { list, total }
	},

	// 彻底删除邮箱及关联数据。
	async physicsDelete(c: ServiceContext, params: AccountIdDto): Promise<void> {
		const { accountId } = params
		await emailService.physicsDeleteByAccountId(c, accountId)
		await orm(c).delete(account).where(eq(account.accountId, accountId)).run();
	},

	// 切换收取全部邮件。
	async setAllReceive(c: ServiceContext, params: AccountIdDto, userId: number): Promise<void> {
		const { accountId } = params;
		const accountRow = await this.selectById(c, accountId);
		if (!accountRow || accountRow.userId !== userId) {
			return;
		}
		await orm(c).update(account).set({ allReceive: accountConst.allReceive.CLOSE }).where(eq(account.userId, userId)).run();
		await orm(c).update(account).set({ allReceive: accountRow.allReceive ? 0 : 1 }).where(eq(account.accountId, accountId)).run();
	},

	// 置顶邮箱。
	async setAsTop(c: ServiceContext, params: AccountIdDto, userId: number): Promise<void> {
		const { accountId } = params;
		const userRow = await userService.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('notExist'));
		}
		const mainAccountRow = await accountService.selectByEmailIncludeDel(c, userRow.email);
		if (!mainAccountRow) {
			throw new BizError(t('noUserAccount'));
		}
		let mainSort = mainAccountRow.sort === 0 ? 2 : mainAccountRow.sort + 1;
		await orm(c).update(account).set({ sort: mainSort }).where(eq(account.accountId, mainAccountRow.accountId)).run();
		await orm(c).update(account).set({ sort: mainSort - 1 }).where(and(eq(account.accountId, accountId),eq(account.userId,userId))).run();
	}
};

export default accountService;
