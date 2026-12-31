import type { AppEnv } from './context';
import { errorDetails } from '../error/error-details';
import { Hono } from 'hono';
const app = new Hono<AppEnv>();

import result from '../model/result';
import { cors } from 'hono/cors';

app.use('*', cors());

app.onError((err, c) => {
	if (err.name === 'BizError') {
		console.log({
			message: err.message,
			method: c.req.method,
			path: c.req.routePath
		});
	} else {
		const details = errorDetails(err);
		console.error({
			...details,
			method: c.req.method,
			path: c.req.routePath
		});

		// Drizzle 外层消息包含 SQL 和参数，前端只显示脱敏后的第一层原因。
		if (details.name === 'DrizzleQueryError' || /^Failed query:/i.test(details.message)) {
			const cause = details.cause?.trim();
			const message = cause && !/^Failed query:/i.test(cause)
				? cause
				: 'Database operation failed. Please try again later.';
			return c.json(result.fail(message, 'code' in err && typeof err.code === 'number' ? err.code : undefined));
		}
	}

	if (err.message === `Cannot read properties of undefined (reading 'get')`) {
		return c.json(result.fail('KV数据库未绑定<br/>KV database not bound',502));
	}

	if (err.message === `Cannot read properties of undefined (reading 'put')`) {
		return c.json(result.fail('KV数据库未绑定<br/>KV database not bound',502));
	}

	if (err.message === `Cannot read properties of undefined (reading 'prepare')`) {
		return c.json(result.fail('D1数据库未绑定<br/>D1 database not bound',502));
	}

	if (err.message?.includes('D1_ERROR: no such column')) {
		return c.json(result.fail('请按照文档更新数据库<br/>Please update the database as documented',502));
	}

	return c.json(result.fail(err.message, 'code' in err && typeof err.code === 'number' ? err.code : undefined));
});

export default app;


