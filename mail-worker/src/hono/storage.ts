import { AsyncLocalStorage } from 'node:async_hooks';
import type { Context } from 'hono';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { MailHub } from '../websocket/hub';
import type { AuthInfoVo } from '../entity/vo/login';
import type { RuntimeSettingVo } from '../entity/vo/setting';

export interface WorkerEnv {
	db: D1Database;
	kv: KVNamespace;
	ws?: DurableObjectNamespace<MailHub>;
	assets: Fetcher;
	admin?: string;
	password?: string;
	jwt_secret: string;
	domain: string[] | string;
	orm_log?: boolean;
	project_link?: boolean | string;
	analysis_cache?: boolean | string;
	r2?: R2Bucket;
	ai?: Ai;
	ai_model?: string;
	email?: SendEmail;
	forward: SendEmail;
}

export interface AppEnv {
	Bindings: WorkerEnv;
	Variables: {
		user: NonNullable<AuthInfoVo['authInfo']>['user'];
	};
}

interface EventContext {
	env: WorkerEnv;
	http?: Context<AppEnv>;
	executionCtx?: Pick<ExecutionContext, 'waitUntil'>;
}

// 每个事件独立创建，不能在 Worker 全局缓存用户、数据库实例或配置。
interface EventState extends EventContext {
	database?: DrizzleD1Database;
	setting?: RuntimeSettingVo;
}

const storage = new AsyncLocalStorage<EventState>();

export function runWithContext<T>(event: EventContext, handler: () => T): T {
	return storage.run({ ...event }, handler);
}

export function current(): EventState {
	const state = storage.getStore();
	if (!state) throw new Error('Worker event context is not available');
	return state;
}

export function request() {
	return storage.getStore()?.http?.req;
}
