import app from '../hono/hono';
import telegramService from '../service/telegram-service';

app.get('/telegram/getEmail/:token', async (c) => {
	const { html, cacheable } = await telegramService.getEmailContent(c, c.req.param());
	c.header('Content-Security-Policy', "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
	c.header('X-Content-Type-Options', 'nosniff');
	c.header('Referrer-Policy', 'no-referrer');
	if (cacheable) {
		c.header('Cache-Control', 'public, max-age=604800, immutable');
	} else {
		c.header('Cache-Control', 'no-store');
	}
	return c.html(html);
});

