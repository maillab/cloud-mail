import { zValidator } from '../hono/validator';
import { resendWebhookDto } from '../entity/dto/email';
import resendService from '../service/resend-service';
import app from '../hono/hono';

// 投递回调接口。

// 接收投递状态通知。
app.post('/webhooks', zValidator('json', resendWebhookDto), async (c) => {
	try {
		await resendService.webhooks(c, c.req.valid('json'));
		return c.text('success', 200)
	} catch (e) {
		return  c.text(e instanceof Error ? e.message : 'Webhook failed', 500)
	}
})
