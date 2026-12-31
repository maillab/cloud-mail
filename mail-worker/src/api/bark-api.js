import app from '../hono/hono';
import result from '../model/result';
import barkService from '../service/bark-service';
import userContext from '../security/user-context';

app.get('/my/bark', async (c) => {
	const data = await barkService.getSettings(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/my/bark', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const data = await barkService.setSettings(c, userContext.getUserId(c), body);
	return c.json(result.ok(data));
});

app.post('/my/bark/test', async (c) => {
	const data = await barkService.sendTest(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});
