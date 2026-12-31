import { zValidator } from '../hono/validator';
import { oauthLoginDto, oauthBindDto } from '../entity/dto/login';
import app from '../hono/hono';
import result from "../model/result";
import oauthService from "../service/oauth-service";

// 第三方授权接口。

// linuxDo 登录。
app.post('/oauth/linuxDo/login', zValidator('json', oauthLoginDto), async (c) => {
	const loginInfo = await oauthService.linuxDoLogin(c, c.req.valid('json'));
	return c.json(result.ok(loginInfo))
});

// github 登录。
app.post('/oauth/github/login', zValidator('json', oauthLoginDto), async (c) => {
	const loginInfo = await oauthService.githubLogin(c, c.req.valid('json'));
	return c.json(result.ok(loginInfo))
});

// google 登录。
app.post('/oauth/google/login', zValidator('json', oauthLoginDto), async (c) => {
	const loginInfo = await oauthService.googleLogin(c, c.req.valid('json'));
	return c.json(result.ok(loginInfo))
});

// 绑定第三方账号。
app.put('/oauth/bindUser', zValidator('json', oauthBindDto), async (c) => {
	const loginInfo = await oauthService.bindUser(c, c.req.valid('json'));
	return c.json(result.ok(loginInfo))
})
