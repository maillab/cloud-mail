import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ctx, TEST_SECRET } from './helpers/harness.js';

const migrate = vi.fn(async () => {});
const { dbInit } = await import('../src/init/init.js');
dbInit.migrate = migrate;

const { default: app } = await import('../src/hono/hono.js');
await import('../src/api/init-api.js');

const INIT_SECRET = 'init-secret-that-is-comfortably-longer-than-32-chars';
let env;
beforeEach(() => {
	migrate.mockClear();
	env = { jwt_secret: TEST_SECRET, init_secret: INIT_SECRET };
});

const post = (headers = {}, e = env) => app.request('/init', { method: 'POST', headers }, e, ctx);

describe('database initialisation endpoint', () => {
	it('no longer accepts the JWT signing secret in the URL path', async () => {
		const res = await app.request(`/init/${TEST_SECRET}`, {}, env, ctx);
		expect(res.status).toBe(410);
		expect(migrate).not.toHaveBeenCalled();
	});

	it('does not accept the JWT signing secret as the init token', async () => {
		const res = await post({ 'x-init-token': TEST_SECRET });
		expect(res.status).toBe(401);
		expect(migrate).not.toHaveBeenCalled();
	});

	it('rejects a missing or wrong token', async () => {
		expect((await post()).status).toBe(401);
		expect((await post({ 'x-init-token': INIT_SECRET + 'x' })).status).toBe(401);
		expect(migrate).not.toHaveBeenCalled();
	});

	it('is disabled when no init secret is configured', async () => {
		const res = await post({ 'x-init-token': 'anything' }, { jwt_secret: TEST_SECRET });
		expect(res.status).toBe(404);
		expect(migrate).not.toHaveBeenCalled();
	});

	it('is disabled when the configured init secret is too short to be safe', async () => {
		const res = await post({ 'x-init-token': 'short' }, { jwt_secret: TEST_SECRET, init_secret: 'short' });
		expect(res.status).toBe(404);
		expect(migrate).not.toHaveBeenCalled();
	});

	it('runs the (non-destructive, ledgered) migration for the correct token', async () => {
		const res = await post({ 'x-init-token': INIT_SECRET });
		expect(res.status).toBe(200);
		expect(await res.text()).toBe('success');
		expect(migrate).toHaveBeenCalledTimes(1);
	});
});
