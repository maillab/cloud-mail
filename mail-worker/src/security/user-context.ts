import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import type { AppEnv, ServiceContext } from '../hono/context';
import JwtUtils from '../utils/jwt-utils';
import constant from '../const/constant';

const userContext = {
	getUserId(c: ServiceContext): number {
		return userContext.getUser(c).userId;
	},

	getUser(c: ServiceContext): AppEnv['Variables']['user'] {
		const user = c.get?.('user');
		if (!user) {
			throw new BizError(t('authExpired'), 401);
		}
		return user;
	},

	async getToken(c: ServiceContext) {
		const jwt = c.req?.header(constant.TOKEN_HEADER);
		const result = await JwtUtils.verifyToken(c,jwt);
		return result?.token;
	},
};
export default userContext;
