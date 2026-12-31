import { zValidator } from '../hono/validator';
import { accountListDto, accountIdDto, accountAddDto, accountNameDto } from '../entity/dto/account';
import app from '../hono/hono';
import accountService from '../service/account-service';
import result from '../model/result';
import userContext from '../security/user-context';

// 邮箱账号接口。

// 查询列表。
app.get('/account/list', zValidator('query', accountListDto), async (c) => {
	const list = await accountService.list(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok(list));
});

// 删除记录。
app.delete('/account/delete', zValidator('query', accountIdDto), async (c) => {
	await accountService.delete(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 新增记录。
app.post('/account/add', zValidator('json', accountAddDto), async (c) => {
	const account = await accountService.add(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok(account));
});

// 修改显示名称。
app.put('/account/setName', zValidator('json', accountNameDto), async (c) => {
	await accountService.setName(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 切换全部收件。
app.put('/account/setAllReceive', zValidator('json', accountIdDto), async (c) => {
	await accountService.setAllReceive(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 置顶邮箱。
app.put('/account/setAsTop', zValidator('json', accountIdDto), async (c) => {
	await accountService.setAsTop(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});
