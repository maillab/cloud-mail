import app from '../hono/hono';
import settingService from '../service/setting-service';
import cryptoUtils from '../utils/crypto-utils';

// Compatibility for existing deployment scripts. New deployments initialize on first use.
app.get('/init/:secret', async (c) => {
	if (!c.env.jwt_secret || !cryptoUtils.timingSafeEqualStr(c.req.param('secret'), String(c.env.jwt_secret))) {
		return c.text('❌ JWT secret mismatch', 403);
	}
	await settingService.initialize(c);
	return c.text('success');
});
