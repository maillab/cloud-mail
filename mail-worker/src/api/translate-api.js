import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import translateService from '../service/translate-service';

app.post('/email/translate', async (c) => {
	const data = await translateService.translate(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});
