import type { Role } from '../entity/role';
import type { BatchItem } from 'drizzle-orm/batch';
import type { OAuth } from '../entity/oauth';
import type { User, UserInto } from '../entity/user';
import type {
	UserAddDto,
	UserPasswordDto,
	UserSetPasswordDto,
	UserStatusDto,
	UserTypeDto,
	UserIdDto,
	UserDeleteDto,
	UserListDto
} from '../entity/dto/user';
import type { PageVo } from '../entity/vo/common';
import type { UserInfoVo, UserVo } from '../entity/vo/user';
import type { ServiceContext } from '../hono/context';
import cache from '../infra/cache';
import BizError from '../error/biz-error';
import accountService from './account-service';
import orm from '../entity/orm';
import user from '../entity/user';
import account from '../entity/account';
import role from '../entity/role';
import folder from '../entity/folder';
import { and, asc, count, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { emailConst, isDel, roleConst, settingConst, userConst } from '../const/entity-const';
import KvConst from '../const/kv-const';
import cryptoUtils from '../utils/crypto-utils';
import emailService from './email-service';
import dayjs from 'dayjs';
import permService from './perm-service';
import roleService from './role-service';
import emailUtils from '../utils/email-utils';
import saltHashUtils from '../utils/crypto-utils';
import constant from '../const/constant';
import { t } from '../i18n/i18n'
import reqUtils from '../utils/req-utils';
import {oauth} from "../entity/oauth";
import oauthService from "./oauth-service";
import settingService from './setting-service';
import starService from './star-service';
import userContext from '../security/user-context';

// 用户资料与账号管理。

const userService = {

	// 查询当前用户、主邮箱和角色。
	async loginUserInfo(c: ServiceContext, userId: number): Promise<UserInfoVo> {
		const db = orm(c);
		// D1 batch 按列名返回结果，关联查询中的同名字段需要不同的别名。
		const profile = db.select({
			userId: sql<User['userId']>`${user.userId}`.as('profile_id'),
			email: sql<User['email']>`${user.email}`.as('profile_email'),
			sendCount: sql<User['sendCount']>`${user.sendCount}`.as('profile_send_count'),
			type: user.type,
			account,
			role: {
				...getTableColumns(role),
				name: sql<Role['name']>`${role.name}`.as('role_name'),
				createTime: sql<Role['createTime']>`${role.createTime}`.as('role_create_time'),
				sort: sql<Role['sort']>`${role.sort}`.as('role_sort'),
				userId: sql<Role['userId']>`${role.userId}`.as('role_user_id')
			}
		}).from(user)
			.leftJoin(account, sql`${account.email} COLLATE NOCASE = ${user.email}`)
			.leftJoin(role, eq(role.roleId, user.type))
			.where(and(eq(user.userId, userId), eq(user.isDel, isDel.NORMAL)))
			.limit(1);

		const [[info], perms] = await db.batch([profile, permService.userPermKeysQuery(db, userId)]);
		if (!info?.account) {
			throw new BizError(t('authExpired'), 401);
		}

		const isAdmin = info.email === c.env.admin;
		return {
			...info,
			name: info.account.name,
			permKeys: isAdmin ? ['*'] : perms.map((perm: { permKey: string }) => perm.permKey),
			role: isAdmin ? constant.ADMIN_ROLE : info.role,
			type: isAdmin ? 0 : info.type
		};
	},

	// 修改登录密码并清理其他会话。
	async resetPassword(c: ServiceContext, params: UserPasswordDto, userId: number): Promise<void> {

		const { password } = params;

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		await orm(c).update(user).set({ password: hash, salt: salt }).where(eq(user.userId, userId)).run();

		// 个人设置改密：会话列表只留当前 uuid，其它设备下线。管理员改别人密码不走这里。
		if (userContext.getUserId(c) !== userId) {
			return;
		}

		const sessionToken = await userContext.getToken(c);
		const authInfo = await cache(c).get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo) {
			return;
		}
		authInfo.tokens = sessionToken ? [sessionToken] : [];
		await cache(c).put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
	},

	// 按登录邮箱查找用户。
	selectByEmail(c: ServiceContext, email: string): Promise<User | undefined> {
		return orm(c).select().from(user).where(
			and(
				sql`${user.email} COLLATE NOCASE = ${email}`,
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	// 用户、可选的 OAuth 绑定和主邮箱在同一个 D1 批次中提交。
	async createUserAccount(c: ServiceContext, params: UserInto, binding: OAuth | null = null): Promise<number> {
		const db = orm(c);
		const ip = reqUtils.getIp(c);
		const userId = sql`last_insert_rowid()`;
		const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
			db.insert(user).values({
				...params, ...reqUtils.getUserAgent(c),
				createIp: ip, activeIp: ip, activeTime: sql`CURRENT_TIMESTAMP`
			}).returning({ userId: user.userId })
		];

		// UPDATE 保留刚插入的用户 ID，并防止并发请求覆盖已有绑定。
		if (binding) {
			statements.push(db.update(oauth).set({ userId }).where(and(
				eq(oauth.oauthId, binding.oauthId),
				eq(oauth.oauthUserId, binding.oauthUserId),
				eq(oauth.userId, 0)
			)));
		}

		// OAuth 更新零行时，利用 account.user_id 的非空约束让 D1 回滚整个批次。
		statements.push(db.insert(account).values({
			email: params.email,
			name: emailUtils.getName(params.email),
			userId: binding ? sql`CASE WHEN changes() = 1 THEN ${userId} END` : userId
		}));

		try {
			const [[created]] = await db.batch(statements);
			return created.userId;
		} catch (error) {
			if (binding && error.message?.includes('NOT NULL constraint failed: account.user_id')) {
				throw new BizError(t('authExpired'));
			}
			throw error;
		}
	},

	// 按邮箱查找用户，包含已删除项。
	selectByEmailIncludeDel(c: ServiceContext, email: string): Promise<User | undefined> {
		return orm(c).select().from(user).where(sql`${user.email} COLLATE NOCASE = ${email}`).get();
	},

	// 按 ID 查询用户，包含已删除项。
	selectByIdIncludeDel(c: ServiceContext, userId: number): Promise<User | undefined> {
		return orm(c).select().from(user).where(eq(user.userId, userId)).get();
	},

	// 按 ID 查询可用用户。
	selectById(c: ServiceContext, userId: number): Promise<User | undefined> {
		return orm(c).select().from(user).where(
			and(
				eq(user.userId, userId),
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	// 停用并删除个人账号。
	async delete(c: ServiceContext, userId: number): Promise<void> {
		const { syncDelete } = await settingService.query(c);
		if (syncDelete === settingConst.syncDelete.OPEN) {
			await this.physicsDelete(c, { userIds: String(userId) });
			await cache(c).delete(KvConst.AUTH_INFO + userId)
			return;
		}
		await orm(c).update(user).set({ isDel: isDel.DELETE }).where(eq(user.userId, userId)).run();
		await cache(c).delete(KvConst.AUTH_INFO + userId)
	},

	// 批量彻底删除用户。
	async physicsDelete(c: ServiceContext, params: UserDeleteDto): Promise<void> {
		const userIds = params.userIds.split(',').map(Number);
		await starService.removeByUserIds(c, userIds);
		await emailService.physicsDeleteUserIds(c, userIds);
		const db = orm(c);
		await db.delete(folder).where(inArray(folder.userId, userIds)).run();
		await oauthService.deleteByUserIds(c, userIds);

		// 最后一起删除邮箱账号和用户，避免用户删除失败时邮箱地址已被释放。
		await db.batch([
			db.delete(account).where(inArray(account.userId, userIds)),
			db.delete(user).where(inArray(user.userId, userIds))
		]);
	},

	// 分页查询用户和使用统计。
	async list(c: ServiceContext, params: UserListDto): Promise<PageVo<UserVo>> {

		let { num, size, email, timeSort, status } = params;

		size = Number(size);
		num = Number(num);
		timeSort = Number(timeSort);
		status = Number(status);
		params.isDel = Number(params.isDel);

		if (isNaN(size)) {
			size = 50;
		}

		if (isNaN(num)) {
			num = 1;
		}

		if (size > 50) {
			size = 50;
		}

		num = (num - 1) * size;

		const conditions = [];

		if (status > -1) {
			conditions.push(eq(user.status, status));
			conditions.push(eq(user.isDel, isDel.NORMAL));
		}


		if (email) {
			conditions.push(sql`${user.email} COLLATE NOCASE LIKE ${email + '%'}`);
		}


		if (params.isDel) {
			conditions.push(eq(user.isDel, params.isDel));
		}


		const db = orm(c);
		const { password, salt, ...profileColumns } = getTableColumns(user);
		const query = db.select({
			...profileColumns,
			username: oauth.username,
			trustLevel: oauth.trustLevel,
			avatar: oauth.avatar,
			name: oauth.name,
			platform: oauth.platform
		}).from(user).leftJoin(oauth, eq(oauth.userId, user.userId))
			.where(and(...conditions));


		if (timeSort) {
			query.orderBy(asc(user.userId));
		} else {
			query.orderBy(desc(user.userId));
		}

		const [rows, [{ total }]] = await db.batch([
			query.limit(size).offset(num),
			db.select({ total: count() }).from(user).where(and(...conditions))
		]);
		if (!rows.length) return { list: [], total };

		const userIds = rows.map(user => user.userId);

		const types = [...new Set(rows.map(user => user.type))];

		const [emailCounts, delEmailCounts, sendCounts, delSendCounts, accountCounts, delAccountCounts, roleList] = await db.batch([
			emailService.userEmailCountQuery(db, userIds, emailConst.type.RECEIVE),
			emailService.userEmailCountQuery(db, userIds, emailConst.type.RECEIVE, isDel.DELETE),
			emailService.userEmailCountQuery(db, userIds, emailConst.type.SEND),
			emailService.userEmailCountQuery(db, userIds, emailConst.type.SEND, isDel.DELETE),
			accountService.userAccountCountQuery(db, userIds),
			accountService.userAccountCountQuery(db, userIds, isDel.DELETE),
			roleService.rolesWithPermissionQuery(db, types, 'email:send')
		]);

		const receiveMap = Object.fromEntries(emailCounts.map(item => [item.userId, item.count]));
		const sendMap = Object.fromEntries(sendCounts.map(item => [item.userId, item.count]));
		const accountMap = Object.fromEntries(accountCounts.map(item => [item.userId, item.count]));

		const delReceiveMap = Object.fromEntries(delEmailCounts.map(item => [item.userId, item.count]));
		const delSendMap = Object.fromEntries(delSendCounts.map(item => [item.userId, item.count]));
		const delAccountMap = Object.fromEntries(delAccountCounts.map(item => [item.userId, item.count]));

		const list = rows.map((user): UserVo => {
			const { userId } = user;
			const roleIndex = roleList.findIndex(roleRow => user.type === roleRow.roleId);
			const sendAction: UserVo['sendAction'] = { hasPerm: false };

			if (roleIndex > -1) {
				sendAction.sendType = roleList[roleIndex].sendType;
				sendAction.sendCount = roleList[roleIndex].sendCount;
				sendAction.hasPerm = true;
			}

			if (user.email === c.env.admin) {
				sendAction.sendType = constant.ADMIN_ROLE.sendType;
				sendAction.sendCount = constant.ADMIN_ROLE.sendCount;
				sendAction.hasPerm = true;
				user.type = 0
			}

			return {
				...user, sendAction,
				receiveEmailCount: receiveMap[userId] || 0,
				sendEmailCount: sendMap[userId] || 0,
				accountCount: accountMap[userId] || 0,
				delReceiveEmailCount: delReceiveMap[userId] || 0,
				delSendEmailCount: delSendMap[userId] || 0,
				delAccountCount: delAccountMap[userId] || 0
			};
		});

		return { list, total };
	},

	// 记录最近登录环境。
	async updateUserInfo(c: ServiceContext, userId: number): Promise<void> {
		const activeIp = reqUtils.getIp(c);

		const {os, browser, device} = reqUtils.getUserAgent(c);

		const params = {
			os,
			browser,
			device,
			activeIp,
			activeTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
		};

		await orm(c)
			.update(user)
			.set(params)
			.where(eq(user.userId, userId))
			.run();
	},

	// 管理员重置密码。
	async setPwd(c: ServiceContext, params: UserSetPasswordDto): Promise<void> {

		const { password, userId } = params;
		await this.resetPassword(c, { password }, userId);
		await cache(c).delete(KvConst.AUTH_INFO + userId);
	},

	// 设置用户状态。
	async setStatus(c: ServiceContext, params: UserStatusDto): Promise<void> {

		const { status, userId } = params;

		await orm(c)
			.update(user)
			.set({ status })
			.where(eq(user.userId, userId))
			.run();

		if (status === userConst.status.BAN) {
			await cache(c).delete(KvConst.AUTH_INFO + userId);
		}
	},

	// 修改用户角色。
	async setType(c: ServiceContext, params: UserTypeDto): Promise<void> {

		const { type, userId } = params;

		const roleRow = await roleService.selectById(c, type);

		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.userId, userId))
			.run();

	},

	// 增加已发送邮件数量。
	async incrUserSendCount(c: ServiceContext, quantity: number, userId: number): Promise<void> {
		await orm(c).update(user).set({
			sendCount: sql<User['sendCount']>`${user.sendCount}
	  +
	  ${quantity}`
		}).where(eq(user.userId, userId)).run();
	},

	// 批量替换角色。
	async updateAllUserType(c: ServiceContext, type: number, curType: number): Promise<void> {
		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.type, curType))
			.run();
	},

	// 初始化管理员和主邮箱。
	async initAdmin(c: ServiceContext): Promise<string | undefined> {
		const email = c.env.admin;
		const password = c.env.password;

		if (!email || !password) {
			return;
		}

		const exist = await userService.selectByEmailIncludeDel(c, email);
		if (exist) return email;

		const role = await roleService.selectDefaultRole(c);
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		const ip = c.req ? reqUtils.getIp(c) : 'Unknown';
		const { os, browser, device } = c.req ? reqUtils.getUserAgent(c) : { os: '', browser: '', device: 'Desktop' };

		// 并发初始化时，只有实际创建管理员的请求会同时创建邮箱。
		await orm(c).batch([
			orm(c).insert(user).values({
				email,
				type: role?.roleId || 1,
				password: hash,
				salt,
				activeTime: dayjs().format('YYYY-MM-DD HH:mm:ss'),
				createIp: ip,
				activeIp: ip,
				os,
				browser,
				device
			}).onConflictDoNothing(),
			orm(c).insert(account).select(sql`
				SELECT NULL, ${email}, ${emailUtils.getName(email)}, ${account.status.default}, NULL,
					${account.createTime.default}, last_insert_rowid(), ${account.allReceive.default},
					${account.sort.default}, ${account.isDel.default}
				WHERE changes() = 1`)
		]);
		return email;
	},

	// 管理员创建用户。
	async add(c: ServiceContext, params: UserAddDto): Promise<void> {

		let { email, type, password } = params;

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		const accountRow = await accountService.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		let role;
		if (type === undefined) {
			role = await roleService.selectDefaultRole(c);
			type = role?.roleId;
		} else {
			role = await roleService.selectById(c, type);
		}

		if (!role) {
			throw new BizError(t('roleNotExist'));
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		await userService.createUserAccount(c, { email, password: hash, salt, type });
	},

	// 重置每日发件计数。
	async resetDaySendCount(c: ServiceContext): Promise<void> {
		// 仅 UTC 0 点执行，便于配合每小时 cron
		if (new Date().getUTCHours() !== 0) {
			return;
		}
		const roleList = await roleService.selectByIdsAndSendType(c, 'email:send', roleConst.sendType.DAY);
		const roleIds = roleList.map(action => action.roleId);
		await orm(c).update(user).set({ sendCount: '0' }).where(inArray(user.type, roleIds)).run();
	},

	// 重置指定用户发件计数。
	async resetSendCount(c: ServiceContext, params: UserIdDto): Promise<void> {
		await orm(c).update(user).set({ sendCount: '0' }).where(eq(user.userId, params.userId)).run();
	},

	// 恢复用户和邮箱。
	async restore(c: ServiceContext, params: UserTypeDto): Promise<void> {
		const { userId, type } = params
		await orm(c)
			.update(user)
			.set({ isDel: isDel.NORMAL })
			.where(eq(user.userId, userId))
			.run();
		const userRow = await this.selectById(c, userId);
		await accountService.restoreByEmail(c, userRow.email);

		if (type) {
			await emailService.restoreByUserId(c, userId);
			await accountService.restoreByUserId(c, userId);
		}

	},

	// 查询使用指定注册码的用户。
	listByRegKeyId(c: ServiceContext, regKeyId: number): Promise<Pick<User, 'email' | 'createTime'>[]> {
		return orm(c)
			.select({email: user.email,createTime: user.createTime})
			.from(user)
			.where(eq(user.regKeyId, regKeyId))
			.orderBy(desc(user.userId))
			.all();
	}
};

export default userService;
