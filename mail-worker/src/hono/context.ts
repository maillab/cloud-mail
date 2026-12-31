import type { Context } from 'hono';
import type { AuthInfoVo } from '../entity/vo/login';
import type { RuntimeSettingVo } from '../entity/vo/setting';

// 收信和定时任务只提供环境绑定，HTTP 请求还携带用户与请求级缓存。
export interface AppEnv {
	Bindings: { admin?: string };
	Variables: {
		user: NonNullable<AuthInfoVo['authInfo']>['user'];
		setting: RuntimeSettingVo;
	};
}

export type ServiceContext = Pick<Context, 'env'> & Partial<Pick<Context<AppEnv>, 'get' | 'set' | 'req' | 'executionCtx'>>;
