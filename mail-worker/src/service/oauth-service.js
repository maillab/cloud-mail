import BizError from "../error/biz-error";
import orm from "../entity/orm";
import {oauth} from "../entity/oauth";
import { and, eq, inArray } from 'drizzle-orm';
import userService from "./user-service";
import loginService from "./login-service";
import cryptoUtils from "../utils/crypto-utils";
import settingService from "./setting-service";
import domainUtils from "../utils/domain-uitls";
import jwtUtils from "../utils/jwt-utils";
import {t} from '../i18n/i18n';

// OAuth 首次注册时下发的「绑定票据」有效期。
// 票据只用于证明「这个人确实刚完成过一次该第三方平台的授权」，
// 15 分钟足够走完填邮箱的流程，过期就重新授权。
const OAUTH_BIND_TICKET_TTL = 60 * 15;

const oauthService = {

	async bindUser(c, params) {

		const { email, code, bindTicket, token } = params;

		// 这个接口在未登录状态下调用(前端首登建号)，所以不能靠会话鉴权。
		// 之前的实现直接信任前端自报的 oauthUserId —— 任何人只要编一个
		// 未绑定的第三方 id 就能凭空建号，还能绕过注册开关和验证码，并抢占
		// 别人的第三方身份。现在改为只认回调签发的短期票据：
		// 票据里带着 oauthUserId、有签名、15 分钟过期，前端伪造不出来。
		const ticket = await jwtUtils.verifyToken(c, bindTicket);

		if (!ticket || ticket.scope !== 'oauth-bind' || !ticket.oauthUserId || !ticket.platform) {
			throw new BizError('第三方登录信息无效，请重新授权登录')
		}

		const oauthUserId = String(ticket.oauthUserId);
		const platform = String(ticket.platform);

		const oauthRow = await this.getById(c, oauthUserId, platform);

		if (!oauthRow) {
			throw new BizError('第三方登录信息无效')
		}

		let userRow = await userService.selectByIdIncludeDel(c, oauthRow.userId);

		if (userRow) {
			throw new BizError('用户已绑定有邮箱')
		}

		// token 一并透传：OAuth 建号同样是「注册」，必须遵守后台的人机验证设置
		await loginService.register(c, { email, password: cryptoUtils.genRandomPwd(), code, token }, true);

		userRow = await userService.selectByEmail(c, email);

		if (!userRow) {
			throw new BizError(t('notExistUser'))
		}

		await orm(c).update(oauth).set({ userId: userRow.userId }).where(
			and(eq(oauth.oauthUserId, oauthUserId), eq(oauth.platform, platform))
		).run();
		const jwtToken = await loginService.login(c, { email, password: null }, true);

		return { userInfo: oauthRow, token: jwtToken}
	},

	async linuxDoLogin(c, params) {

		const { code, redirectUri } = params;

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'linuxdoSwitch');
		this.assertAllowedRedirectUri(c, setting, redirectUri);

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

		const token = await tokenRes.json()

		const userRes = await fetch('https://connect.linux.do/api/user', {
			headers: {
				Authorization: 'Bearer ' + token.access_token
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText)
		}

		const userInfo = await userRes.json();

		userInfo.oauthUserId = String(userInfo.id);
		userInfo.active = userInfo.active ? 0 : 1;
		userInfo.silenced = userInfo.silenced ? 0 : 1;
		userInfo.trustLevel = userInfo.trust_level;
		userInfo.avatar = userInfo.avatar_url;
		userInfo.platform = 'linuxdo';

		return await this.saveAndLogin(c, userInfo)
	},

	async githubLogin(c, params) {

		const { code, redirectUri } = params;

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'githubSwitch');
		this.assertAllowedRedirectUri(c, setting, redirectUri);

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

		const token = await tokenRes.json();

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

		const userInfo = await userRes.json();

		userInfo.oauthUserId = String(userInfo.id);
		userInfo.username = userInfo.login;
		userInfo.avatar = userInfo.avatar_url;
		userInfo.platform = 'github';

		return await this.saveAndLogin(c, userInfo);
	},

	async googleLogin(c, params) {

		const { code, redirectUri } = params;

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'googleSwitch');
		this.assertAllowedRedirectUri(c, setting, redirectUri);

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

		const token = await tokenRes.json();

		const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
			headers: {
				Authorization: 'Bearer ' + token.access_token
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText);
		}

		const userInfo = await userRes.json();

		userInfo.oauthUserId = String(userInfo.sub);
		userInfo.username = userInfo.email;
		userInfo.name = userInfo.name;
		userInfo.avatar = userInfo.picture;
		userInfo.platform = 'google';

		return await this.saveAndLogin(c, userInfo);
	},

	async saveAndLogin(c, userInfo) {

		const oauthRow = await this.saveUser(c, userInfo);
		const userRow = await userService.selectByIdIncludeDel(c, oauthRow.userId);

		if (!userRow) {
			// 第三方身份还没绑定邮箱:不下发登录态，改发一张绑定票据。
			// 前端拿它去调 bindUser，服务端只认票据里的 oauthUserId + platform。
			const bindTicket = await jwtUtils.generateToken(c, {
				oauthUserId: String(oauthRow.oauthUserId),
				platform: String(oauthRow.platform),
				scope: 'oauth-bind'
			}, OAUTH_BIND_TICKET_TTL);

			return { userInfo: oauthRow, token: null, bindTicket };
		}

		const JwtToken = await loginService.login(c, { email: userRow.email, password: null }, true);
		return { userInfo: oauthRow, token: JwtToken };
	},

	async saveUser(c, userInfo) {
		const data = {
			oauthUserId: String(userInfo.oauthUserId),
			username: userInfo.username ?? null,
			name: userInfo.name ?? null,
			avatar: userInfo.avatar ?? null,
			active: userInfo.active ?? null,
			trustLevel: userInfo.trustLevel ?? null,
			silenced: userInfo.silenced ?? null,
			platform: String(userInfo.platform)
		};

		const userInfoRow = await this.getById(c, data.oauthUserId, data.platform);

		if (!userInfoRow) {
			return await orm(c).insert(oauth).values(data).returning().get();
		} else {
			return await orm(c).update(oauth).set(data).where(
				and(eq(oauth.oauthUserId, data.oauthUserId), eq(oauth.platform, data.platform))
			).returning().get();
		}

	},

	assertEnabled(setting, switchKey) {
		if (setting[switchKey] !== 0) {
			throw new BizError(t('oauthDisabled'));
		}
	},

	assertAllowedRedirectUri(c, setting, redirectUri) {
		if (typeof redirectUri !== 'string' || !redirectUri) {
			throw new BizError('Invalid OAuth redirectUri');
		}
		let parsed;
		try {
			parsed = new URL(redirectUri);
		} catch (e) {
			throw new BizError('Invalid OAuth redirectUri');
		}
		const allowedOrigins = new Set([new URL(c.req.url).origin]);
		const customOrigin = domainUtils.toOssDomain(setting?.customDomain);
		if (customOrigin) {
			try {
				allowedOrigins.add(new URL(customOrigin).origin);
			} catch (e) {}
		}
		if (!allowedOrigins.has(parsed.origin) || parsed.pathname !== '/login') {
			throw new BizError('Invalid OAuth redirectUri');
		}
	},

	async getById(c, oauthUserId, platform) {
		return await orm(c).select().from(oauth).where(
			and(eq(oauth.oauthUserId, oauthUserId), eq(oauth.platform, platform))
		).get();
	},

	async deleteByUserId(c, userId) {
		await this.deleteByUserIds(c, [userId]);
	},

	async deleteByUserIds(c, userIds) {
		await orm(c).delete(oauth).where(inArray(oauth.userId, userIds)).run();
	},

	//定时任务凌晨清除未绑定邮箱的oauth用户
	async clearNoBindOathUser(c) {
		await orm(c).delete(oauth).where(eq(oauth.userId, 0)).run();
	},

}

export default  oauthService
