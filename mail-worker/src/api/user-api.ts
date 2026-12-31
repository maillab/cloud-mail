import type { UserAddDto, UserSetPasswordDto, UserStatusDto, UserTypeDto, UserIdDto } from '../entity/dto/user';
import app from '../hono/hono';
import userService from '../service/user-service';
import result from '../model/result';
import accountService from '../service/account-service';

// 用户管理接口。

// 删除记录。
app.delete('/user/delete', async (c) => {
	await userService.physicsDelete(c, { userIds: c.req.query('userIds') });
	return c.json(result.ok());
});

// 重置用户密码。
app.put('/user/setPwd', async (c) => {
	await userService.setPwd(c, await c.req.json<UserSetPasswordDto>());
	return c.json(result.ok());
});

// 切换账号状态。
app.put('/user/setStatus', async (c) => {
	await userService.setStatus(c, await c.req.json<UserStatusDto>());
	return c.json(result.ok());
});

// 更改用户角色。
app.put('/user/setType', async (c) => {
	await userService.setType(c, await c.req.json<UserTypeDto>());
	return c.json(result.ok());
});

// 查询列表。
app.get('/user/list', async (c) => {
	const data = await userService.list(c, c.req.query());
	return c.json(result.ok(data));
});

// 新增记录。
app.post('/user/add', async (c) => {
	await userService.add(c, await c.req.json<UserAddDto>());
	return c.json(result.ok());
});

// 重置发件配额。
app.put('/user/resetSendCount', async (c) => {
	await userService.resetSendCount(c, await c.req.json<UserIdDto>());
	return c.json(result.ok());
});

// 恢复记录。
app.put('/user/restore', async (c) => {
	await userService.restore(c, await c.req.json<UserTypeDto>());
	return c.json(result.ok());
});

// 列出附属邮箱。
app.get('/user/allAccount', async (c) => {
	const data = await accountService.allAccount(c, { ...c.req.query(), userId: c.req.query('userId') });
	return c.json(result.ok(data));
});

// 彻底删除邮箱。
app.delete('/user/deleteAccount', async (c) => {
	await accountService.physicsDelete(c, { accountId: Number(c.req.query('accountId')) });
	return c.json(result.ok());
});


