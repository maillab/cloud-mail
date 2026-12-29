import app from '../hono/hono';
import result from '../model/result';
import barkService from '../service/bark-service';

app.post('/bark/test', async (c) => {
	const data = await barkService.sendTest(c);
	return c.json(result.ok(data));
});
