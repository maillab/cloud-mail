import { DrizzleQueryError } from 'drizzle-orm/errors';
import { HTTPException } from 'hono/http-exception';
import { httpContext, type AppEnv } from './context';
import { t } from '../i18n/i18n';
import { Hono } from 'hono';
const app = new Hono<AppEnv>();

import result from '../model/result';
import { cors } from 'hono/cors';

app.use('*', httpContext);
app.use('*', cors());

app.onError((err, c) => {
	if (err instanceof HTTPException && err.status === 400) {
		if (c.req.path === '/webhooks') {
			return c.text('Invalid request', 400);
		}
		return c.json(result.fail(err.message, 400));
	}
	if (err.name === 'BizError') {
		console.log({
			message: err.message,
			method: c.req.method,
			path: c.req.routePath
		});
	} else {
		console.error({ method: c.req.method, path: c.req.routePath }, err);

		// Drizzle 外层消息包含 SQL 和参数，前端只显示脱敏后的第一层原因。
		if (err instanceof DrizzleQueryError || err.name === 'DrizzleQueryError' || /^Failed query:/i.test(err.message)) {
			const cause = databaseCauseMessage(err.cause)?.trim();
			if (cause?.includes('D1_ERROR: no such column')) {
				return c.json(result.fail(t('missingDatabaseColumn'), 502));
			}
			const message = cause && !/^Failed query:/i.test(cause)
				? cause
				: t('databaseOperationFailed');
			return c.json(result.fail(message, 'code' in err && typeof err.code === 'number' ? err.code : undefined));
		}
	}

	if (err.message === `Cannot read properties of undefined (reading 'get')` ||
		err.message === `Cannot read properties of undefined (reading 'put')`) {
		return c.json(result.fail(t('kvNotBound'), 502));
	}

	if (err.message === `Cannot read properties of undefined (reading 'prepare')`) {
		return c.json(result.fail(t('d1NotBound'), 502));
	}

	if (err.message?.includes('D1_ERROR: no such column')) {
		return c.json(result.fail(t('missingDatabaseColumn'), 502));
	}

	return c.json(result.fail(err.message, 'code' in err && typeof err.code === 'number' ? err.code : undefined));
});

export default app;

// 限制返回给客户端的数据库错误信息，避免暴露 SQL 参数和邮件内容。
function databaseCauseMessage(error: unknown) {
	const message = typeof error === 'string' ? error : error instanceof Error ? error.message : undefined;
	if (typeof message !== 'string') {
		return undefined;
	}
	return message.split(/[\r\n]/, 1)[0]
		.replace(/\b(?:params?|authorization|cookie|password|token|secret|api[_-]?key|subject|body|content|验证码)\s*[:=].*/i, '[redacted]')
		.replace(/https?:\/\/\S+|\S+@\S+|Bearer\s+\S+|[\w-]{32,}/gi, '[redacted]')
		.replace(/'(?:''|[^'])*'/g, "'?'")
		.slice(0, 1024);
}
