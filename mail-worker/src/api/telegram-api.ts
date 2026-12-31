import app from '../hono/hono';
import telegramService from '../service/telegram-service';

app.get('/telegram/getEmail/:token', async (c) => {
	const nonce = crypto.randomUUID();
	const content = await telegramService.getEmailContent(c, c.req.param(), nonce);
	c.header('Cache-Control', 'public, max-age=3600, immutable');
	c.header('Content-Security-Policy', `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`);
	return c.html(content)
});

