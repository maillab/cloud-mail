import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('API validation and conversion', async t => {
	const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
	t.after(() => vite.close());
	const load = async path => (await vite.ssrLoadModule('/src/' + path + '.ts')).default;
	const app = await load('hono/hono');
	app.use('*', async (c, next) => {
		c.set('user', { userId: 7 });
		await next();
	});
	for (const name of ['email', 'all-email', 'my', 'user', 'setting', 'folder', 'telegram', 'resend', 'role', 'login']) {
		await load('api/' + name + '-api');
	}
	const email = await load('service/email-service');
	const users = await load('service/user-service');
	const settings = await load('service/setting-service');
	const folders = await load('service/folder-service');
	const telegram = await load('service/telegram-service');
	const json = (method, data) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
	const call = async (url, init) => (await app.request(url, init)).json();

	await t.test('personal routes pass the authenticated ID separately from input', async t => {
		t.mock.method(users, 'loginUserInfo', async id => ({ userId: id }));
		t.mock.method(users, 'resetPassword', async () => {});
		assert.deepEqual((await call('/my/loginUserInfo?userId=91')).data, { userId: 7 });
		const response = await call('/my/resetPassword', json('PUT', { password: 'test-only', userId: 91 }));
		assert.equal(response.code, 200);
		assert.deepEqual(users.resetPassword.mock.calls[0].arguments, [{ password: 'test-only' }, 7]);
	});

	await t.test('query conversion keeps access mode server-controlled', async () => {
		t.mock.method(email, 'message', async (id, access) => ({ id, access }));
		assert.deepEqual((await call('/email/message?emailId=42&admin=true&userId=91')).data, { id: 42, access: { userId: 7 } });
		assert.deepEqual((await call('/allEmail/message?emailId=42')).data, { id: 42, access: { admin: true } });
		for (const value of ['', '0', '-2', 'true', '1e3', '0x1', '1.2', '9007199254740992', '1&emailId=2']) {
			assert.equal((await call('/email/message?emailId=' + value)).code, 400);
		}
		assert.equal(email.message.mock.callCount(), 2);
	});

	await t.test('cursor, page limits and folder defaults', async () => {
		t.mock.method(email, 'list', async (params) => params);
		const { data } = await call('/email/list?folderId=2&size=100&emailId=0');
		assert.equal(email.list.mock.calls[0].arguments[1], 7);
		assert.equal(data.size, 50);
		assert.equal(data.folderId, 2);
		assert.equal(data.emailId, 0);
		assert.equal((await call('/email/list?folder=trash')).code, 200);
		assert.equal((await call('/email/list')).code, 400);
		t.mock.method(users, 'list', async (params) => params);
		assert.deepEqual((await call('/user/list?status=-1')).data, { num: 1, size: 50, status: -1, timeSort: 0 });
	});

	await t.test('ID lists and JSON numbers reach services as numbers', async () => {
		t.mock.method(users, 'physicsDelete', async () => {});
		await call('/user/delete?userIds=5,6', { method: 'DELETE' });
		assert.deepEqual(users.physicsDelete.mock.calls[0].arguments[0], { userIds: [5, 6] });
		assert.equal((await call('/user/delete?userIds=5,,6', { method: 'DELETE' })).code, 400);
		assert.equal(users.physicsDelete.mock.callCount(), 1);
		t.mock.method(folders, 'move', async (params) => params);
		assert.deepEqual((await call('/email/move', json('PUT', { emailIds: ['2', 3], folderId: '0' }))).data, { emailIds: [2, 3], folderId: 0 });
		assert.equal(folders.move.mock.calls[0].arguments[1], 7);
		for (const folderId of [null, false, '', [], -1]) {
			assert.equal((await call('/email/move', json('PUT', { emailIds: [2], folderId }))).code, 400);
		}
	});

	await t.test('partial settings preserve decimal opacity and convert filter lists', async () => {
		t.mock.method(settings, 'set', async () => {});
		const response = await call('/setting/set', json('PUT', { loginOpacity: 0.88, emailPrefixFilter: ['a','b'], hasR2: true }));
		assert.equal(response.code, 200);
		assert.deepEqual(settings.set.mock.calls[0].arguments[0], { loginOpacity: 0.88, emailPrefixFilter: 'a,b' });
		assert.equal((await call('/setting/set', json('PUT', { hasR2: true }))).code, 400);
	});

	await t.test('malformed requests are rejected without returning submitted secrets', async () => {
		const bad = await call('/login', json('POST', { email: 1, password: 'sensitive-value' }));
		assert.equal(bad.code, 400);
		assert.doesNotMatch(JSON.stringify(bad), /sensitive-value/);
		assert.equal((await call('/login', { ...json('POST', {}), body: '{' })).code, 400);
		assert.equal((await app.request('/webhooks', json('POST', {}))).status, 400);
	});

	await t.test('path parameters and public routes', async () => {
		t.mock.method(telegram, 'getEmailContent', async (params) => params.token);
		assert.equal(await (await app.request('/telegram/getEmail/test-token')).text(), 'test-token');
		const publicApi = await load('api/public-api');
		const proxy = await load('service/proxy-service');
		t.mock.method(proxy, 'fetchImage', async (params) => Response.json(params));
		assert.equal((await publicApi.request('/proxy?emailId=0&url=x')).status, 403);
		assert.equal((await (await publicApi.request('/proxy?emailId=22&url=x')).json()).emailId, 22);
		assert.equal((await publicApi.request('/realtime')).status, 426);
	});
});
