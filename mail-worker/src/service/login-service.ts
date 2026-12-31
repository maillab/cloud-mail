import { db, env } from '../hono/context';
import type { OAuth } from '../entity/oauth';
import type { User } from '../entity/user';
import type { LoginDto, RegisterDto } from '../entity/dto/login';
import type { RegisterVo, AuthInfoVo } from '../entity/vo/login';
import permService from './perm-service';
import cache, { cacheQuery } from '../infra/cache';
import BizError from '../error/biz-error';
import userService from './user-service';
import emailUtils from '../utils/email-utils';
import { isDel, settingConst, userConst } from '../const/entity-const';
import jwtUtils from '../utils/jwt-utils';
import { v4 as uuidv4 } from 'uuid';
import KvConst from '../const/kv-const';
import constant from '../const/constant';
import verifyUtils from '../utils/verify-utils';
import accountService from './account-service';
import settingService from './setting-service';
import saltHashUtils from '../utils/crypto-utils';
import cryptoUtils from '../utils/crypto-utils';
import turnstileService from './turnstile-service';
import roleService from './role-service';
import regKeyService from './reg-key-service';
import dayjs from 'dayjs';
import { toUtc } from '../utils/date-uitil';
import { t } from '../i18n/i18n.js';
import verifyRecordService from './verify-record-service';

// 登录、注册与会话。

const loginService = {

	// 查询会话和可选的权限列表。
	async getAuthInfo(userId: number, requirePerms: boolean): Promise<AuthInfoVo> {
		const key = KvConst.AUTH_INFO + userId;
		if (!requirePerms) {
			return { authInfo: await cache().get(key, { type: 'json' }) };
		}

		const [[row], perms] = await db().batch([
			cacheQuery(key),
			permService.userPermKeysQuery(userId)
		]);
		return {
			authInfo: row ? JSON.parse(row.value) : null,
			permKeys: perms.map((perm: { permKey: string }) => perm.permKey)
		};
	},

	// 创建用户并按需绑定第三方账号。
	async register(params: RegisterDto, oauthRow: OAuth | null = null): Promise<RegisterVo | Pick<User, 'userId'>> {

		const { email, password, token, code = '' } = params;

		let { regKey, register, registerVerify, regVerifyCount, minEmailPrefix, emailPrefixFilter } = await settingService.query()

		if (oauthRow) {
			registerVerify = settingConst.registerVerify.CLOSE;
			register = settingConst.register.OPEN;
		}

		if (register === settingConst.register.CLOSE) {
			throw new BizError(t('regDisabled'));
		}

		if (!verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		if (emailUtils.getName(email).length < minEmailPrefix) {
			throw new BizError(t('minEmailPrefix', { msg: minEmailPrefix } ));
		}

		if (emailPrefixFilter.some(content => emailUtils.getName(email).includes(content)))  {
			throw new BizError(t('banEmailPrefix'));
		}

		if (emailUtils.getName(email).length > 64) {
			throw new BizError(t('emailLengthLimit'));
		}

		if (password.length > 30) {
			throw new BizError(t('pwdLengthLimit'));
		}

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		if (!env().domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		let type = null;
		let regKeyId = 0

		if (regKey === settingConst.regKey.OPEN) {
			const result = await this.handleOpenRegKey(regKey, code)
			type = result?.type
			regKeyId = result.regKeyId
		}

		if (regKey === settingConst.regKey.OPTIONAL) {
			const result = await this.handleOpenOptional(regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId ?? 0
		}

		const accountRow = await accountService.selectByEmailIncludeDel(email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		let selectedRole = type || await this.useDefaultRole(email);
		if (type) {
			const role = await roleService.selectById(type);
			if (!role) {
				throw new BizError(t('roleNotExist'));
			}
			if (!roleService.hasAvailDomainPerm(role.availDomain, email)) {
				throw new BizError(t('noDomainPermRegKey'), 403);
			}
		}

		let regVerifyOpen = false

		if (registerVerify === settingConst.registerVerify.OPEN) {
			regVerifyOpen = true
			await turnstileService.verify(token)
		}

		if (registerVerify === settingConst.registerVerify.COUNT) {
			regVerifyOpen = await verifyRecordService.isOpenRegVerify(regVerifyCount);
			if (regVerifyOpen) {
				await turnstileService.verify(token)
			}
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		let consumedCode = null
		const usingRegKey = regKey !== settingConst.regKey.CLOSE && type

		if (usingRegKey && !await regKeyService.consumeCount(code)) {
			if (regKey === settingConst.regKey.OPEN) {
				throw new BizError(t('noRegKeyCount'))
			}
			type = null
			regKeyId = 0
			selectedRole = await this.useDefaultRole(email)
		}

		if (usingRegKey && type) {
			consumedCode = code
		}

		let userId

		try {
			userId = await userService.createUserAccount({ email, regKeyId, password: hash, salt, type: selectedRole }, oauthRow);
		} catch (error) {
			if (consumedCode) {
				await regKeyService.restoreCount(consumedCode)
			}
			throw error
		}

		if (oauthRow) return { userId };

		if (registerVerify === settingConst.registerVerify.COUNT && !regVerifyOpen) {
			const row = await verifyRecordService.increaseRegCount();
			return {regVerifyOpen: row.count >= regVerifyCount}
		}

		return {regVerifyOpen}

	},

	// 注册验证预留入口。
	async registerVerify(): Promise<void> {

	},

	// 处理必填注册码。
	async handleOpenRegKey(regKey: number, code: string): Promise<Pick<User, 'type' | 'regKeyId'>> {

		if (!code) {
			throw new BizError(t('emptyRegKey'));
		}

		const regKeyRow = await regKeyService.selectByCode(code);

		if (!regKeyRow) {
			throw new BizError(t('notExistRegKey'));
		}

		if (regKeyRow.count <= 0) {
			throw new BizError(t('noRegKeyCount'));
		}

		if (!toUtc(regKeyRow.expireTime).isAfter(toUtc())) {
			throw new BizError(t('regKeyExpire'));
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	// 查询默认角色。
	async useDefaultRole(email: string): Promise<number> {
		const defaultRole = await roleService.selectDefaultRole();
		if (!defaultRole) {
			throw new BizError(t('roleNotExist'));
		}
		if (!roleService.hasAvailDomainPerm(defaultRole.availDomain, email)) {
			throw new BizError(t('noDomainPermReg'), 403)
		}
		return defaultRole.roleId
	},

	// 处理可选注册码。
	async handleOpenOptional(regKey: number, code: string): Promise<Pick<User, 'type' | 'regKeyId'> | null> {

		if (!code) {
			return null
		}

		const regKeyRow = await regKeyService.selectByCode(code);

		if (!regKeyRow) {
			return null
		}

		if (regKeyRow.count <= 0 || !toUtc(regKeyRow.expireTime).isAfter(toUtc())) {
			return null
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	// 验证身份并创建会话。
	async login(params: LoginDto | { email: string; password: null; token?: never }, noVerifyPwd = false): Promise<string> {

		const { email, password, token } = params;

		if ((!email || !password) && !noVerifyPwd) {
			throw new BizError(t('emailAndPwdEmpty'));
		}

		if (!noVerifyPwd) {
			const { loginVerify, loginVerifyCount = 1 } = await settingService.query();
			if (loginVerify === settingConst.loginVerify.OPEN ||
				(loginVerify === settingConst.loginVerify.COUNT && !await verifyRecordService.consumeLoginAttempt(loginVerifyCount))) {
				await turnstileService.verify(token);
			}
		}

		const userRow = await userService.selectByEmailIncludeDel(email);

		if (!userRow) {
			throw new BizError(t('notExistUser'));
		}

		if(userRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if(userRow.status === userConst.status.BAN) {
			throw new BizError(t('isBanUser'));
		}

		if (!noVerifyPwd && (password == null || !await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password))) {
			throw new BizError(t('IncorrectPwd'));
		}

		const uuid = uuidv4();
		const jwt = await jwtUtils.generateToken({ userId: userRow.userId, token: uuid, gen: constant.AUTH_GEN });

		let authInfo = await cache().get(KvConst.AUTH_INFO + userRow.userId, { type: 'json' });

		if (authInfo && (authInfo.user.email === userRow.email)) {

			if (authInfo.tokens.length > 10) {
				authInfo.tokens.shift();
			}

			authInfo.tokens.push(uuid);

		} else {

			const { password: hash, salt, ...profile } = userRow;
			authInfo = {
				tokens: [],
				user: profile,
				refreshTime: dayjs().toISOString()
			};

			authInfo.tokens.push(uuid);

		}

		await userService.updateUserInfo(userRow.userId);

		await cache().put(KvConst.AUTH_INFO + userRow.userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
		return jwt;
	},

	// 移除当前会话。
	async logout(userId: number): Promise<void> {
		const token = await jwtUtils.getToken();
		const authInfo = await cache().get(KvConst.AUTH_INFO + userId, { type: 'json' });
		if (!authInfo) return;
		const index = authInfo.tokens.findIndex((item: string) => item === token);
		if (index < 0) return;
		authInfo.tokens.splice(index, 1);
		await cache().put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
	}

};

export default loginService;
