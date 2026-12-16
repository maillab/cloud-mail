import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ctx, fakeKv } from './helpers/harness.js';
import { signSvixPayload } from '../src/utils/svix-verify.js';

const processed = [];
vi.mock('../src/service/resend-service.js', () => ({
	default: { webhooks: async (c, body) => { processed.push(body); } }
}));

const { default: app } = await import('../src/hono/hono.js');
await import('../src/api/resend-api.js');

// A Svix-format secret: whsec_ + base64 key material.
const SECRET = 'whsec_' + btoa('resend-webhook-test-key-material-0001');
const OTHER = 'whsec_' + btoa('an-attacker-guessing-another-secret-');
const event = JSON.stringify({ type: 'email.bounced', data: { email_id: 'abc-123', bounce: { reason: 'x' } } });

let env;
beforeEach(() => {
	processed.length = 0;
	env = { kv: fakeKv(), resend_webhook_secret: SECRET };
});

async function send({ body = event, secret = SECRET, id = 'msg_1', ts = Math.floor(Date.now() / 1000), headers = {}, signed = true } = {}) {
	const h = { 'content-type': 'application/json', ...headers };
	if (signed) {
		h['svix-id'] = id;
		h['svix-timestamp'] = String(ts);
		h['svix-signature'] = 'v1,' + await signSvixPayload(secret, id, ts, body);
	}
	return app.request('/webhooks', { method: 'POST', headers: h, body }, env, ctx);
}

describe('POST /webhooks (Resend delivery events)', () => {
	it('rejects an unsigned request and does not touch any email status', async () => {
		const res = await send({ signed: false });
		expect(res.status).toBe(401);
		expect(processed).toHaveLength(0);
	});

	it('rejects a request signed with the wrong secret', async () => {
		const res = await send({ secret: OTHER });
		expect(res.status).toBe(401);
		expect(processed).toHaveLength(0);
	});

	it('rejects a body altered after signing', async () => {
		const good = await send({ id: 'msg_2' });
		expect(good.status).toBe(200);
		processed.length = 0;
		const ts = Math.floor(Date.now() / 1000);
		const sig = 'v1,' + await signSvixPayload(SECRET, 'msg_3', ts, event);
		const tampered = event.replace('email.bounced', 'email.delivered');
		const res = await app.request('/webhooks', {
			method: 'POST',
			headers: { 'svix-id': 'msg_3', 'svix-timestamp': String(ts), 'svix-signature': sig },
			body: tampered
		}, env, ctx);
		expect(res.status).toBe(401);
		expect(processed).toHaveLength(0);
	});

	it('rejects a stale signed request (replay outside the tolerance window)', async () => {
		const res = await send({ ts: Math.floor(Date.now() / 1000) - 3600 });
		expect(res.status).toBe(401);
		expect(processed).toHaveLength(0);
	});

	it('fails closed when no webhook secret is configured', async () => {
		env.resend_webhook_secret = undefined;
		const res = await send();
		expect(res.status).toBe(503);
		expect(processed).toHaveLength(0);
	});

	it('accepts a correctly signed event exactly once even if redelivered', async () => {
		expect((await send({ id: 'msg_9' })).status).toBe(200);
		expect((await send({ id: 'msg_9' })).status).toBe(200);
		expect(processed).toHaveLength(1);
		expect(processed[0].data.email_id).toBe('abc-123');
	});

	it('never echoes internal error text to the caller', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const resendService = (await import('../src/service/resend-service.js')).default;
		const original = resendService.webhooks;
		resendService.webhooks = async () => { throw new Error('SQLITE_ERROR: no such table secret_table'); };
		const res = await send({ id: 'msg_10' });
		resendService.webhooks = original;
		expect(res.status).toBe(500);
		expect(await res.text()).not.toContain('SQLITE');
	});
});
