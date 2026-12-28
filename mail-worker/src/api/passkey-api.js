import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import passkeyService from '../service/passkey-service';

app.get('/passkey/list', async (c) => {
	const data = await passkeyService.list(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/passkey/register/options', async (c) => {
	const data = await passkeyService.generateRegisterOptions(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/passkey/register/verify', async (c) => {
	const data = await passkeyService.verifyRegister(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok(data));
});

app.put('/passkey/rename', async (c) => {
	const data = await passkeyService.rename(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok(data));
});

app.delete('/passkey/delete', async (c) => {
	await passkeyService.delete(c, userContext.getUserId(c), c.req.query('passkeyId'));
	return c.json(result.ok());
});

app.post('/passkey/login/options', async (c) => {
	let body = {};
	try {
		body = await c.req.json();
	} catch {
		body = {};
	}
	const data = await passkeyService.generateLoginOptions(c, body);
	return c.json(result.ok(data));
});

app.post('/passkey/login/verify', async (c) => {
	const token = await passkeyService.verifyLogin(c, await c.req.json());
	return c.json(result.ok({ token }));
});
