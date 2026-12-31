import { zValidator } from '../hono/validator';
import { userPasswordDto } from '../entity/dto/user';
import app from '../hono/hono';
import userService from '../service/user-service';
import result from '../model/result';
import userContext from '../security/user-context';

// 个人资料接口。

// 获取当前用户资料。
app.get('/my/loginUserInfo', async (c) => {
	const user = await userService.loginUserInfo(c, userContext.getUserId(c));
	return c.json(result.ok(user));
});

// 修改个人密码。
app.put('/my/resetPassword', zValidator('json', userPasswordDto), async (c) => {
	await userService.resetPassword(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 删除记录。
app.delete('/my/delete', async (c) => {
	await userService.delete(c, userContext.getUserId(c));
	return c.json(result.ok());
});


