import resendService from '../service/resend-service';
import app from '../hono/hono';
import { verifySvixSignature } from '../utils/svix-verify';

// Delivery events change the recorded status of sent mail, so every request must
// be signed by Resend. The signing secret is a Worker secret (`resend_webhook_secret`,
// the `whsec_...` value from the Resend dashboard). With no secret configured the
// endpoint refuses everything rather than trusting unauthenticated callers.
app.post('/webhooks', async (c) => {
	const secret = c.env.resend_webhook_secret;
	if (!secret) {
		console.error('resend webhook rejected: resend_webhook_secret is not configured');
		return c.text('webhook not configured', 503);
	}

	const body = await c.req.text();
	const id = c.req.header('svix-id');

	const valid = await verifySvixSignature({
		secret,
		id,
		timestamp: c.req.header('svix-timestamp'),
		signatureHeader: c.req.header('svix-signature'),
		body
	});
	if (!valid) {
		return c.text('invalid signature', 401);
	}

	// A signed delivery can still be replayed inside the tolerance window.
	const replayKey = `webhook:resend:${id}`;
	if (await c.env.kv.get(replayKey)) {
		return c.text('success', 200);
	}

	try {
		await resendService.webhooks(c, JSON.parse(body));
		await c.env.kv.put(replayKey, '1', { expirationTtl: 600 });
		return c.text('success', 200);
	} catch (e) {
		console.error('resend webhook processing failed', e);
		return c.text('error', 500);
	}
});
