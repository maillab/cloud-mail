import { zValidator } from '../hono/validator';
import { regKeyAddDto, regKeyListDto, regKeyDeleteDto, regKeyHistoryDto } from '../entity/dto/reg-key';
import app from '../hono/hono';
import result from '../model/result';
import regKeyService from '../service/reg-key-service';
import userContext from '../security/user-context';

// 注册码接口。

// 新增记录。
app.post('/regKey/add', zValidator('json', regKeyAddDto), async (c) => {
	await regKeyService.add(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
})

// 查询列表。
app.get('/regKey/list', zValidator('query', regKeyListDto), async (c) => {
	const list = await regKeyService.list(c, c.req.valid('query'));
	 return c.json(result.ok(list));
})

// 删除记录。
app.delete('/regKey/delete', zValidator('query', regKeyDeleteDto), async (c) => {
	await regKeyService.delete(c, c.req.valid('query'));
	return c.json(result.ok());
})

// 清理失效注册码。
app.delete('/regKey/clearNotUse', async (c) => {
	await regKeyService.clearNotUse(c);
	return c.json(result.ok());
})

// 查看注册历史。
app.get('/regKey/history', zValidator('query', regKeyHistoryDto), async (c) => {
	const list = await regKeyService.history(c, c.req.valid('query'));
	return c.json(result.ok(list));
})
