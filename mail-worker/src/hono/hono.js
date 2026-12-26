import { errorDetails } from '../error/error-details.js';
import { Hono } from 'hono';
const app = new Hono();

import result from '../model/result.js';
import { translatorFor } from '../i18n/i18n.js';
import { cors } from 'hono/cors';

app.use('*', cors());

app.onError((err, c) => {
	const translate = translatorFor(c);
	if (err.name === 'BizError') {
		console.log({
			message: err.message,
			method: c.req.method,
			path: c.req.routePath
		});
		if (err.translate) return c.json(result.fail(err.translate(translate), err.code));
	} else {
		console.error({
			...errorDetails(err),
			method: c.req.method,
			path: c.req.routePath
		});
	}

	if (err.message === `Cannot read properties of undefined (reading 'get')`) {
		return c.json(result.fail(translate('kvNotBound'),502));
	}

	if (err.message === `Cannot read properties of undefined (reading 'put')`) {
		return c.json(result.fail(translate('kvNotBound'),502));
	}

	if (err.message === `Cannot read properties of undefined (reading 'prepare')`) {
		return c.json(result.fail(translate('d1NotBound'),502));
	}

	if (err.message?.includes('D1_ERROR: no such column')) {
		return c.json(result.fail(translate('databaseUpdateRequired'),502));
	}

	return c.json(result.fail(err.message, err.code));
});

export default app;


