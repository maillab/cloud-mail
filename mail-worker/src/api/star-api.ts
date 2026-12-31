import type { EmailIdDto } from '../entity/dto/email';
import app from '../hono/hono';
import starService from '../service/star-service';
import userContext from '../security/user-context';
import result from '../model/result';

// 星标接口。

// 新增记录。
app.post('/star/add', async (c) => {
	await starService.add(c, await c.req.json<EmailIdDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});

// 查询列表。
app.get('/star/list', async (c) => {
	const data = await starService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

// 取消星标。
app.delete('/star/cancel', async (c) => {
	await starService.cancel(c, { emailId: Number(c.req.query('emailId')) }, userContext.getUserId(c));
	return c.json(result.ok());
});
