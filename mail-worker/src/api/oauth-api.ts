import type { OAuthLoginDto, OAuthBindDto } from '../entity/dto/login';
import app from '../hono/hono';
import result from "../model/result";
import oauthService from "../service/oauth-service";

// 第三方授权接口。

// linuxDo 登录。
app.post('/oauth/linuxDo/login', async (c) => {
	const loginInfo = await oauthService.linuxDoLogin(c, await c.req.json<OAuthLoginDto>());
	return c.json(result.ok(loginInfo))
});

// github 登录。
app.post('/oauth/github/login', async (c) => {
	const loginInfo = await oauthService.githubLogin(c, await c.req.json<OAuthLoginDto>());
	return c.json(result.ok(loginInfo))
});

// google 登录。
app.post('/oauth/google/login', async (c) => {
	const loginInfo = await oauthService.googleLogin(c, await c.req.json<OAuthLoginDto>());
	return c.json(result.ok(loginInfo))
});

// 绑定第三方账号。
app.put('/oauth/bindUser', async (c) => {
	const loginInfo = await oauthService.bindUser(c, await c.req.json<OAuthBindDto>());
	return c.json(result.ok(loginInfo))
})
