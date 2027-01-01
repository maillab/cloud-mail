import { userId } from '../hono/context';
import { zValidator } from '../hono/validator';
import { loginDto, registerDto } from '../entity/dto/login';
import type { LoginVo } from '../entity/vo/login';
import app from '../hono/hono';
import loginService from '../service/login-service';
import result from '../model/result';

// 登录和注册接口。

// 登录。
app.post('/login', zValidator('json', loginDto), async (c) => {
	const token = await loginService.login(c.req.valid('json'));
	return c.json(result.ok<LoginVo>({ token }));
});

// 注册新用户。
app.post('/register', zValidator('json', registerDto), async (c) => {
	const jwt = await loginService.register(c.req.valid('json'));
	return c.json(result.ok(jwt));
});

// 退出当前会话。
app.delete('/logout', async (c) => {
	await loginService.logout(userId());
	return c.json(result.ok());
});

