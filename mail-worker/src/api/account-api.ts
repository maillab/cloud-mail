import type { AccountAddDto, AccountIdDto, AccountNameDto } from '../entity/dto/account';
import app from '../hono/hono';
import accountService from '../service/account-service';
import result from '../model/result';
import userContext from '../security/user-context';

// 邮箱账号接口。

// 查询列表。
app.get('/account/list', async (c) => {
	const list = await accountService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

// 删除记录。
app.delete('/account/delete', async (c) => {
	await accountService.delete(c, { accountId: Number(c.req.query('accountId')) }, userContext.getUserId(c));
	return c.json(result.ok());
});

// 新增记录。
app.post('/account/add', async (c) => {
	const account = await accountService.add(c, await c.req.json<AccountAddDto>(), userContext.getUserId(c));
	return c.json(result.ok(account));
});

// 修改显示名称。
app.put('/account/setName', async (c) => {
	await accountService.setName(c, await c.req.json<AccountNameDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});

// 切换全部收件。
app.put('/account/setAllReceive', async (c) => {
	await accountService.setAllReceive(c, await c.req.json<AccountIdDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});

// 置顶邮箱。
app.put('/account/setAsTop', async (c) => {
	await accountService.setAsTop(c, await c.req.json<AccountIdDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});
