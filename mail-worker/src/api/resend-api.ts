import type { ResendWebhookDto } from '../entity/dto/email';
import resendService from '../service/resend-service';
import app from '../hono/hono';

// 投递回调接口。

// 接收投递状态通知。
app.post('/webhooks',async (c) => {
	try {
		await resendService.webhooks(c, await c.req.json<ResendWebhookDto>());
		return c.text('success', 200)
	} catch (e) {
		return  c.text(e.message, 500)
	}
})
