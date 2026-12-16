import app from '../hono/hono';
import { dbInit } from '../init/init';

// Database migrations are an operator action, not a public URL.
//
// The old `GET /init/<jwt_secret>` put the token-signing secret in the request
// path, where it lands in access logs, proxies and browser history. It is gone.
// `POST /init` now requires a dedicated, long `init_secret` Worker secret in the
// `x-init-token` header. With no init_secret configured the endpoint is disabled.
app.get('/init/:secret', (c) => {
	return c.text('This endpoint was removed. Use POST /init with the x-init-token header.', 410);
});

app.post('/init', (c) => {
	return dbInit.init(c);
});
