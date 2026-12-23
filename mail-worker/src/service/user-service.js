import BizError from '../error/biz-error';
import accountService from './account-service';
import orm from '../entity/orm';
import user from '../entity/user';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { emailConst, isDel, roleConst, settingConst, userConst } from '../const/entity-const';
import domainUtils from '../utils/domain-uitls';
import kvConst from '../const/kv-const';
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
import userContext from '../security/user-context';
import securityLog from '../utils/security-log';
import starService from './star-service';

import verifyUtils from '../utils/verify-utils';

function escapeLike(val) {
	return String(val).replace(/[\\%_]/g, '\\$&');
}

const userService = {

	async loginUserInfo(c, userId) {

		const userRow = await userService.selectById(c, userId);

		if (!userRow) {
			throw new BizError(t('authExpired'), 401);
		}

		const [account, roleRow, permKeys] = await Promise.all([
			accountService.selectByEmailIncludeDel(c, userRow.email),
			roleService.selectById(c, userRow.type),
			userRow.email === c.env.admin ? Promise.resolve(['*']) : permService.userPermKeys(c, userId)
		]);

		const user = {};
		user.userId = userRow.userId;
		user.sendCount = userRow.sendCount;
		user.email = userRow.email;
		user.account = account;
		user.name = account.name;
		user.permKeys = permKeys;
		user.role = roleRow;
		user.type = userRow.type;

		if (c.env.admin === userRow.email) {
			user.role = constant.ADMIN_ROLE
			user.type = 0;
		}

		return user;
	},


	async resetPassword(c, params, userId, options = {}) {

		const { password } = params;

		if (typeof password !== 'string' || password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}
		if (password.length > 30) {
			throw new BizError(t('pwdLengthLimit'));
		}
		const { salt, hash } = await cryptoUtils.hashPassword(password);
		await orm(c).update(user).set({ password: hash, salt: salt }).where(eq(user.userId, userId)).run();

		// 用户自助改密时吊销其他设备的历史会话，仅保留当前会话
		if (options.revokeOthers) {
			const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
			if (authInfo && Array.isArray(authInfo.tokens)) {
				authInfo.tokens = options.keepToken && authInfo.tokens.includes(options.keepToken)
					? [options.keepToken]
					: [];
				await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
			}
		}
	},

	async assertCanManageUser(c, userId) {
		const operator = userContext.getUser(c);
		if (operator?.email === c.env.admin) {
			return;
		}
		const target = await this.selectByIdIncludeDel(c, userId);
		if (!target) {
			return;
		}
		if (target.email === c.env.admin) {
			throw new BizError(t('unauthorized'), 403);
		}
		await roleService.assertCanAssignRole(c, target.type);
	},

	selectByEmail(c, email) {
		return orm(c).select().from(user).where(
			and(
				sql`${user.email} COLLATE NOCASE = ${email}`,
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	async insert(c, params) {
		const { userId } = await orm(c).insert(user).values({ ...params }).returning().get();
		return userId;
	},

	selectByEmailIncludeDel(c, email) {
		return orm(c).select().from(user).where(sql`${user.email} COLLATE NOCASE = ${email}`).get();
	},

	selectByIdIncludeDel(c, userId) {
		return orm(c).select().from(user).where(eq(user.userId, userId)).get();
	},

	selectById(c, userId) {
		return orm(c).select().from(user).where(
			and(
				eq(user.userId, userId),
				eq(user.isDel, isDel.NORMAL)))
			.get();
	},

	async delete(c, userId) {
		const { syncDelete } = await settingService.query(c);
		if (syncDelete === settingConst.syncDelete.OPEN) {
			await this.physicsDelete(c, { userIds: String(userId) });
			await c.env.kv.delete(kvConst.AUTH_INFO + userId)
			return;
		}
		await orm(c).update(user).set({ isDel: isDel.DELETE }).where(eq(user.userId, userId)).run();
		await c.env.kv.delete(kvConst.AUTH_INFO + userId)
	},

	async physicsDelete(c, params) {
		let { userIds } = params;
		if (typeof userIds !== 'string' || !userIds.trim()) {
			return;
		}
		userIds = userIds.split(',').map(Number).filter(id => Number.isInteger(id) && id > 0);
		if (userIds.length === 0) {
			return;
		}

		// 非超管禁止删除超管或权限高于自己的用户
		const operator = userContext.getUser(c);
		if (operator?.email !== c.env.admin) {
			for (const id of userIds) {
				await this.assertCanManageUser(c, id);
			}
		}

		// in 查询受 D1 100 个绑定参数限制，按每批 90 个 id 分片执行
		const batchSize = 90;

		for (let i = 0; i < userIds.length; i += batchSize) {
			const ids = userIds.slice(i, i + batchSize);
			await starService.removeByUserIds(c, ids);
			await accountService.physicsDeleteByUserIds(c, ids);
			await oauthService.deleteByUserIds(c, ids);
			await orm(c).delete(user).where(inArray(user.userId, ids)).run();
			await Promise.all(ids.map(id => c.env.kv.delete(KvConst.AUTH_INFO + id)));
		}
	},

	async list(c, params) {

		let { num, size, email, timeSort, status } = params;

		size = Number(size);
		num = Number(num);
		timeSort = Number(timeSort);
		params.isDel = Number(params.isDel);

		if (isNaN(size)) {
			size = 50;
		}

		if (isNaN(num) || num < 1) {
			num = 1;
		}

		if (size > 50) {
			size = 50;
		}

		// 下限钳制：size 为负数时 SQLite 的 LIMIT -1 会退化为全表扫描
		if (size < 1) {
			size = 50;
		}

		num = (num - 1) * size;

		const conditions = [];

		if (status > -1) {
			conditions.push(eq(user.status, status));
			conditions.push(eq(user.isDel, isDel.NORMAL));
		}


		if (email) {
			conditions.push(sql`${user.email} COLLATE NOCASE LIKE ${escapeLike(email) + '%'} ESCAPE '\\'`);
		}


		if (params.isDel) {
			conditions.push(eq(user.isDel, params.isDel));
		}


		// 显式排除 password / salt 等敏感凭据字段，避免哈希泄露给管理端
		const query = orm(c).select({
			userId: user.userId,
			email: user.email,
			type: user.type,
			status: user.status,
			createTime: user.createTime,
			activeTime: user.activeTime,
			createIp: user.createIp,
			activeIp: user.activeIp,
			os: user.os,
			browser: user.browser,
			device: user.device,
			sort: user.sort,
			sendCount: user.sendCount,
			regKeyId: user.regKeyId,
			isDel: user.isDel,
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

		const list = await query.limit(size).offset(num);

		const { total } = await orm(c)
			.select({ total: count() })
			.from(user)
			.where(and(...conditions)).get();
		const userIds = list.map(user => user.userId);

		const types = [...new Set(list.map(user => user.type))];

		const [emailCounts, delEmailCounts, sendCounts, delSendCounts, accountCounts, delAccountCounts, roleList] = await Promise.all([
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.RECEIVE),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.RECEIVE, isDel.DELETE),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.SEND),
			emailService.selectUserEmailCountList(c, userIds, emailConst.type.SEND, isDel.DELETE),
			accountService.selectUserAccountCountList(c, userIds),
			accountService.selectUserAccountCountList(c, userIds, isDel.DELETE),
			roleService.selectByIdsHasPermKey(c, types,'email:send')
		]);

		const receiveMap = Object.fromEntries(emailCounts.map(item => [item.userId, item.count]));
		const sendMap = Object.fromEntries(sendCounts.map(item => [item.userId, item.count]));
		const accountMap = Object.fromEntries(accountCounts.map(item => [item.userId, item.count]));

		const delReceiveMap = Object.fromEntries(delEmailCounts.map(item => [item.userId, item.count]));
		const delSendMap = Object.fromEntries(delSendCounts.map(item => [item.userId, item.count]));
		const delAccountMap = Object.fromEntries(delAccountCounts.map(item => [item.userId, item.count]));

		for (const user of list) {

			const userId = user.userId;

			user.receiveEmailCount = receiveMap[userId] || 0;
			user.sendEmailCount = sendMap[userId] || 0;
			user.accountCount = accountMap[userId] || 0;

			user.delReceiveEmailCount = delReceiveMap[userId] || 0;
			user.delSendEmailCount = delSendMap[userId] || 0;
			user.delAccountCount = delAccountMap[userId] || 0;

			const roleIndex = roleList.findIndex(roleRow => user.type === roleRow.roleId);
			let sendAction = {};

			if (roleIndex > -1) {
				sendAction.sendType = roleList[roleIndex].sendType;
				sendAction.sendCount = roleList[roleIndex].sendCount;
				sendAction.hasPerm = true;
			} else {
				sendAction.hasPerm = false;
			}

			if (user.email === c.env.admin) {
				sendAction.sendType = constant.ADMIN_ROLE.sendType;
				sendAction.sendCount = constant.ADMIN_ROLE.sendCount;
				sendAction.hasPerm = true;
				user.type = 0
			}

			user.sendAction = sendAction;
		}

		return { list, total };
	},

	async updateUserInfo(c, userId, recordCreateIp = false) {



		const activeIp = reqUtils.getIp(c);

		const {os, browser, device} = reqUtils.getUserAgent(c);

		const params = {
			os,
			browser,
			device,
			activeIp,
			activeTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
		};

		if (recordCreateIp) {
			params.createIp = activeIp;
		}

		await orm(c)
			.update(user)
			.set(params)
			.where(eq(user.userId, userId))
			.run();
	},

	async setPwd(c, params) {

		const { password, userId } = params;
		await this.assertCanManageUser(c, userId);
		await this.resetPassword(c, { password }, userId);
		await c.env.kv.delete(KvConst.AUTH_INFO + userId);
	},

	async setStatus(c, params) {

		const { status, userId } = params;
		await this.assertCanManageUser(c, userId);

		await orm(c)
			.update(user)
			.set({ status })
			.where(eq(user.userId, userId))
			.run();

		if (status === userConst.status.BAN) {
			await c.env.kv.delete(KvConst.AUTH_INFO + userId);
		}
	},

	async setType(c, params) {

		const { type, userId } = params;

		const roleRow = await roleService.selectById(c, type);

		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		await this.assertCanManageUser(c, userId);
		await this.assertCanAssignRole(c, type);

		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.userId, userId))
			.run();

		await c.env.kv.delete(KvConst.AUTH_INFO + userId);

		securityLog.write('user_role_changed', {
			targetUserId: userId,
			roleId: type,
			operator: userContext.getUser(c)?.email
		});

	},

	async incrUserSendCount(c, quantity, userId) {
		await orm(c).update(user).set({
			sendCount: sql`${user.sendCount} + ${quantity}`
		}).where(eq(user.userId, userId)).run();
	},

	async incrUserSendCountIfAllowed(c, quantity, userId, maxCount) {
		return await orm(c).update(user).set({
			sendCount: sql`CAST(${user.sendCount} AS INTEGER) + ${quantity}`
		}).where(and(
			eq(user.userId, userId),
			sql`CAST(${user.sendCount} AS INTEGER) + ${quantity} <= ${maxCount}`
		)).run();
	},

	async decrUserSendCount(c, quantity, userId) {
		await orm(c).update(user).set({
			sendCount: sql`MAX(0, CAST(${user.sendCount} AS INTEGER) - ${quantity})`
		}).where(eq(user.userId, userId)).run();
	},

	async updateAllUserType(c, type, curType) {
		await orm(c)
			.update(user)
			.set({ type })
			.where(eq(user.type, curType))
			.run();
	},

	/**
	 * 提权防护：委托给 roleService 统一实现。
	 *
	 * 之所以收口到 role-service：/user/add、/user/setType、/role/set（往角色里灌权限）、
	 * /regKey/add（签一张指定角色的注册码）是同一类操作 —— 都会把角色或权限发出去。
	 * 四条路必须共用同一套口径，否则挡了这条、漏了那条，等于没挡。
	 */
	assertCanAssignRole(c, roleId) {
		return roleService.assertCanAssignRole(c, roleId);
	},

	async add(c, params) {

		let { email, type, password } = params;

		if (typeof email !== 'string' || !verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		if (!domainUtils.isAllowedEmailDomain(c, email)) {
			throw new BizError(t('notEmailDomain'));
		}

		// 与 /register 同一条规则：不允许通过建号接口创建 `+` 别名。
		// 别名只能走 /account/add —— 那里能校验基础地址的归属。
		if (emailUtils.getName(email).includes('+')) {
			throw new BizError(t('aliasNotAllowed'));
		}

		if (typeof password !== 'string' || password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		if (password.length > 30) {
			throw new BizError(t('pwdLengthLimit'));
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

		await this.assertCanAssignRole(c, type);

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		const userId = await userService.insert(c, { email, password: hash, salt, type });

		await userService.updateUserInfo(c, userId, true);

		await accountService.insert(c, { userId: userId, email, type, name: emailUtils.getName(email) });

		securityLog.write('user_created_by_admin', {
			email,
			userId,
			roleId: type,
			operator: userContext.getUser(c)?.email
		});
	},

	async resetDaySendCount(c) {
		// 仅 UTC 0 点执行，便于配合每小时 cron
		if (new Date().getUTCHours() !== 0) {
			return;
		}
		const roleList = await roleService.selectByIdsAndSendType(c, 'email:send', roleConst.sendType.DAY);
		const roleIds = roleList.map(action => action.roleId);
		await orm(c).update(user).set({ sendCount: 0 }).where(inArray(user.type, roleIds)).run();
	},

	async resetSendCount(c, params) {
		await this.assertCanManageUser(c, params.userId);
		await orm(c).update(user).set({ sendCount: 0 }).where(eq(user.userId, params.userId)).run();
	},

	async restore(c, params) {
		const { userId, type } = params;
		await this.assertCanManageUser(c, userId);
		await orm(c)
			.update(user)
			.set({ isDel: isDel.NORMAL })
			.where(eq(user.userId, userId))
			.run();
		const userRow = await this.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('notExistUser'));
		}
		await accountService.restoreByEmail(c, userRow.email);

		if (type) {
			await emailService.restoreByUserId(c, userId);
			await accountService.restoreByUserId(c, userId);
		}

	},

	listByRegKeyId(c, regKeyId) {
		return orm(c)
			.select({email: user.email,createTime: user.createTime})
			.from(user)
			.where(eq(user.regKeyId, regKeyId))
			.orderBy(desc(user.userId))
			.all();
	}
};

export default userService;
