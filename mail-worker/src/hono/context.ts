import { drizzle } from 'drizzle-orm/d1';
import type { MiddlewareHandler } from 'hono';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { current, runWithContext, type AppEnv } from './storage';

export { current, request, runWithContext, type AppEnv, type WorkerEnv } from './storage';

export const httpContext: MiddlewareHandler<AppEnv> = (c, next) =>
	runWithContext({ env: c.env, http: c }, next);

export function env() {
	return current().env;
}

export function kv() {
	return env().kv;
}

export function db() {
	const state = current();
	return state.database ??= drizzle(state.env.db, { logger: state.env.orm_log });
}

// 只读取鉴权中间件写入的身份。收信、定时任务及匿名接口没有登录用户。
export function userId(): number {
	const user = current().http?.get('user');
	if (!user?.userId) throw new BizError(t('authExpired'), 401);
	return user.userId;
}

export function executionCtx() {
	const state = current();
	if (state.executionCtx) return state.executionCtx;
	// Hono 在本地 app.request() 未传 ExecutionContext 时会抛错。
	try {
		return state.http?.executionCtx;
	} catch {
		return undefined;
	}
}

// 本地调用没有 waitUntil 时，由调用方等待任务完成。
export function waitUntil(task: Promise<unknown>, onError?: (error: Error) => void) {
	const ctx = executionCtx();
	if (!ctx) return task;
	ctx.waitUntil(onError ? task.catch(onError) : task);
}
