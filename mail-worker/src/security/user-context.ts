import type { Context } from 'hono';
import type { AppEnv, ServiceContext } from '../hono/context';
import JwtUtils from '../utils/jwt-utils';
import constant from '../const/constant';

const userContext = {
	getUserId(c: ServiceContext): number {
		return c.get('user').userId;
	},

	getUser(c: Context<AppEnv>): AppEnv['Variables']['user'] {
		return c.get('user');
	},

	async getToken(c) {
		const jwt = c.req.header(constant.TOKEN_HEADER);
		const result = await JwtUtils.verifyToken(c,jwt);
		return result?.token;
	},
};
export default userContext;
