import { zValidator } from '../hono/validator';
import { telegramDto } from '../entity/dto/email';
import app from '../hono/hono';
import telegramService from '../service/telegram-service';

// Telegram 邮件预览接口。

// 通过临时链接读取邮件。
app.get('/telegram/getEmail/:token', zValidator('param', telegramDto), async (c) => {
	const nonce = crypto.randomUUID();
	const content = await telegramService.getEmailContent(c, c.req.valid('param'), nonce);
	c.header('Cache-Control', 'public, max-age=3600, immutable');
	c.header('Content-Security-Policy', `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`);
	return c.html(content)
});

