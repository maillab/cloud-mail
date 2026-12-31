import { settingConst } from '../const/entity-const';
import type { OAuthTokenVo, OAuthProfileVo, OAuthLoginVo } from '../entity/vo/login';
import type { OAuth, OAuthInto } from '../entity/oauth';
import type { Setting } from '../entity/setting';
import type { OAuthLoginDto, OAuthBindDto } from '../entity/dto/login';
import type { RuntimeSettingVo } from '../entity/vo/setting';
import type { ServiceContext } from '../hono/context';
import BizError from "../error/biz-error";
import orm from "../entity/orm";
import {oauth} from "../entity/oauth";
import { eq, inArray } from 'drizzle-orm';
import userService from "./user-service";
import loginService from "./login-service";
import cryptoUtils from "../utils/crypto-utils";
import settingService from "./setting-service";
import {t} from '../i18n/i18n';

// 第三方账号授权。

const oauthService = {

	// 绑定新用户并登录。
	async bindUser(c: ServiceContext, params: OAuthBindDto): Promise<OAuthLoginVo> {

		const { email, oauthUserId, code } = params;

		if (!oauthUserId) {
			throw new BizError(t('authExpired'));
		}
		const oauthRow = await this.getById(c, oauthUserId);

		if (!oauthRow) {
			throw new BizError(t('authExpired'));
		}
		if (oauthRow.userId !== 0) {
			throw new BizError('用户已绑定有邮箱');
		}

		const registration = await loginService.register(c, { email, password: cryptoUtils.genRandomPwd(), code }, oauthRow);
		if (!('userId' in registration)) {
			throw new BizError(t('authExpired'));
		}
		const { userId } = registration;

		const jwtToken = await loginService.login(c, { email, password: null }, true);

		return { userInfo: { ...oauthRow, userId }, token: jwtToken };
	},

	// 使用 Linux DO 登录。
	async linuxDoLogin(c: ServiceContext, params: OAuthLoginDto): Promise<OAuthLoginVo> {

		const { code, redirectUri } = params;

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'linuxdoSwitch');

		const reqParams = new URLSearchParams()
		reqParams.append('client_id', setting.linuxdoClientId)
		reqParams.append('client_secret', setting.linuxdoClientSecret)
		reqParams.append('code', code)
		reqParams.append('redirect_uri', redirectUri)
		reqParams.append('grant_type', 'authorization_code')

		const tokenRes = await fetch("https://connect.linux.do/oauth2/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: reqParams.toString()
		})

		if (!tokenRes.ok) {
			throw new BizError(tokenRes.statusText)
		}

		const token = await tokenRes.json<OAuthTokenVo>()

		const userRes = await fetch('https://connect.linux.do/api/user', {
			headers: {
				Authorization: 'Bearer ' + token.access_token
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText)
		}

		const userInfo = await userRes.json<OAuthProfileVo>();

		userInfo.oauthUserId = String(userInfo.id);
		userInfo.active = userInfo.active ? 0 : 1;
		userInfo.silenced = userInfo.silenced ? 0 : 1;
		userInfo.trustLevel = userInfo.trust_level;
		userInfo.avatar = userInfo.avatar_url;
		userInfo.platform = 'linuxdo';

		return await this.saveAndLogin(c, userInfo)
	},

	// 使用 GitHub 登录。
	async githubLogin(c: ServiceContext, params: OAuthLoginDto): Promise<OAuthLoginVo> {

		const { code, redirectUri } = params;

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'githubSwitch');

		const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Accept": "application/json"
			},
			body: JSON.stringify({
				client_id: setting.githubClientId,
				client_secret: setting.githubClientSecret,
				code: code,
				redirect_uri: redirectUri
			})
		});

		if (!tokenRes.ok) {
			throw new BizError(tokenRes.statusText);
		}

		const token = await tokenRes.json<OAuthTokenVo>();

		if (token.error) {
			throw new BizError(token.error_description || token.error);
		}

		const userRes = await fetch('https://api.github.com/user', {
			headers: {
				Authorization: 'Bearer ' + token.access_token,
				'User-Agent': 'cloud-mail'
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText);
		}

		const userInfo = await userRes.json<OAuthProfileVo>();

		userInfo.oauthUserId = String(userInfo.id);
		userInfo.username = userInfo.login;
		userInfo.avatar = userInfo.avatar_url;
		userInfo.platform = 'github';

		return await this.saveAndLogin(c, userInfo);
	},

	// 使用 Google 登录。
	async googleLogin(c: ServiceContext, params: OAuthLoginDto): Promise<OAuthLoginVo> {

		const { code, redirectUri } = params;

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'googleSwitch');

		const reqParams = new URLSearchParams()
		reqParams.append('client_id', setting.googleClientId)
		reqParams.append('client_secret', setting.googleClientSecret)
		reqParams.append('code', code)
		reqParams.append('redirect_uri', redirectUri)
		reqParams.append('grant_type', 'authorization_code')

		const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: reqParams.toString()
		});

		if (!tokenRes.ok) {
			throw new BizError(tokenRes.statusText);
		}

		const token = await tokenRes.json<OAuthTokenVo>();

		const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
			headers: {
				Authorization: 'Bearer ' + token.access_token
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText);
		}

		const userInfo = await userRes.json<OAuthProfileVo>();

		userInfo.oauthUserId = String(userInfo.sub);
		userInfo.username = userInfo.email;
		userInfo.name = userInfo.name;
		userInfo.avatar = userInfo.picture;
		userInfo.platform = 'google';

		return await this.saveAndLogin(c, userInfo);
	},

	// 保存授权资料并检查绑定状态。
	async saveAndLogin(c: ServiceContext, userInfo: OAuthInto): Promise<OAuthLoginVo> {

		const oauthRow = await this.saveUser(c, userInfo);
		const userRow = await userService.selectByIdIncludeDel(c, oauthRow.userId);

		if (!userRow) {
			return { userInfo: oauthRow, token: null };
		}

		const JwtToken = await loginService.login(c, { email: userRow.email, password: null }, true);
		return { userInfo: oauthRow, token: JwtToken };
	},

	// 新增或更新授权资料。
	async saveUser(c: ServiceContext, userInfo: OAuthInto): Promise<OAuth> {

		if (!userInfo.oauthUserId) {
			throw new BizError(t('authExpired'));
		}
		const userInfoRow = await this.getById(c, userInfo.oauthUserId);

		if (!userInfoRow) {
			return await orm(c).insert(oauth).values(userInfo).returning().get();
		} else {
			return await orm(c).update(oauth).set(userInfo).where(eq(oauth.oauthUserId, userInfo.oauthUserId)).returning().get();
		}

	},

	// 检查授权渠道开关。
	assertEnabled(setting: RuntimeSettingVo, switchKey: keyof Setting): void {
		if (setting[switchKey] !== settingConst.oauthSwitch.OPEN) {
			throw new BizError(t('oauthDisabled'));
		}
	},

	// 查询授权账号。
	async getById(c: ServiceContext, oauthUserId: string): Promise<OAuth | undefined> {
		return await orm(c).select().from(oauth).where(eq(oauth.oauthUserId, oauthUserId)).get();
	},

	// 按用户移除绑定。
	async deleteByUserId(c: ServiceContext, userId: number): Promise<void> {
		await this.deleteByUserIds(c, [userId]);
	},

	// 批量移除绑定。
	async deleteByUserIds(c: ServiceContext, userIds: number[]): Promise<void> {
		await orm(c).delete(oauth).where(inArray(oauth.userId, userIds)).run();
	},

	//定时任务凌晨清除未绑定邮箱的oauth用户
	async clearNoBindOathUser(c: ServiceContext): Promise<void> {
		await orm(c).delete(oauth).where(eq(oauth.userId, 0)).run();
	},

}

export default  oauthService
