import type { RegKeyAddDto } from '../entity/dto/reg-key';
import app from '../hono/hono';
import result from '../model/result';
import regKeyService from '../service/reg-key-service';
import userContext from '../security/user-context';

// 注册码接口。

// 新增记录。
app.post('/regKey/add', async (c) => {
	await regKeyService.add(c, await c.req.json<RegKeyAddDto>(), await userContext.getUserId(c));
	return c.json(result.ok());
})

// 查询列表。
app.get('/regKey/list', async (c) => {
	const list = await regKeyService.list(c, c.req.query());
	 return c.json(result.ok(list));
})

// 删除记录。
app.delete('/regKey/delete', async (c) => {
	await regKeyService.delete(c, { regKeyIds: c.req.query('regKeyIds') });
	return c.json(result.ok());
})

// 清理失效注册码。
app.delete('/regKey/clearNotUse', async (c) => {
	await regKeyService.clearNotUse(c);
	return c.json(result.ok());
})

// 查看注册历史。
app.get('/regKey/history', async (c) => {
	const list = await regKeyService.history(c, { regKeyId: Number(c.req.query('regKeyId')) });
	return c.json(result.ok(list));
})
