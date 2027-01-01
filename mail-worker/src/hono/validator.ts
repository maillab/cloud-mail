import { zValidator as validate } from '@hono/zod-validator';
import type { z } from 'zod';
import result from '../model/result';
import { t } from '../i18n/i18n';

// 沿用前端的业务错误格式，避免把原始输入或敏感字段返回给客户端。
export function zValidator<T extends 'query' | 'json' | 'param', S extends z.ZodType>(target: T, schema: S) {
	return validate(target, schema, (parsed, c) => {
		if (!parsed.success) {
			const field = parsed.error.issues[0]?.path[0];
			const message = t('invalidParams') + (field ? ' (' + String(field) + ')' : '');
			if (c.req.path === '/webhooks') {
				return c.text(message, 400);
			}
			return c.json(result.fail(message, 400));
		}
	});
}
