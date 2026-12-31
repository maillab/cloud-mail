import app from '../hono/hono';
import result from '../model/result';
import webPushService from '../service/web-push-service';
import userContext from '../security/user-context';

app.get('/push/config', async (c) => {
	const data = await webPushService.getConfig(c);
	return c.json(result.ok(data));
});

app.post('/push/subscribe', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const data = await webPushService.subscribe(c, userContext.getUserId(c), body);
	return c.json(result.ok(data));
});

app.post('/push/unsubscribe', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const data = await webPushService.unsubscribe(c, userContext.getUserId(c), body?.endpoint);
	return c.json(result.ok(data));
});

app.post('/push/status', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const data = await webPushService.getStatus(c, userContext.getUserId(c), body?.endpoint);
	return c.json(result.ok(data));
});

app.post('/push/test', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const data = await webPushService.sendTest(c, userContext.getUserId(c), body?.endpoint);
	return c.json(result.ok(data));
});

app.post('/push/vapid/reset', async (c) => {
	const data = await webPushService.resetVapidKeys(c);
	return c.json(result.ok(data));
});
