import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Worker event context', async t => {
	const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
	t.after(() => vite.close());
	const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
	const { db, env, kv, userId, runWithContext, executionCtx } = await load('hono/context');
	const { default: app } = await load('hono/hono');
	const { default: settings } = await load('service/setting-service');
	const { default: constant } = await load('const/constant');
	const { t: translate } = await load('i18n/i18n');

	await t.test('overlapping requests isolate users, bindings, language and cached settings', async () => {
		const entered = Promise.withResolvers();
		const resume = Promise.withResolvers();
		const instances = new Set();
		app.get('/context/:id', async c => {
			const id = Number(c.req.param('id'));
			c.set('user', { userId: id });
			const database = db();
			instances.add(database);
			const config = await settings.query();
			if (id === 1) {
				entered.resolve();
				await resume.promise;
			}
			return c.json({
				id: userId(), domain: env().domain, title: (await settings.query()).title,
				sameSettings: config === await settings.query(), sameDb: database === db(),
				binding: kv().name, message: translate('authExpired')
			});
		});
		function send(id, lang) {
			const domain = ['domain' + id];
			const bindings = {
				db: {}, domain,
				kv: { name: 'kv' + id, get: async () => ({
					version: constant.SETTING_VERSION, emailPrefixFilter: '', title: 'title' + id
				}) }
			};
			return app.request('/context/' + id, { headers: { 'accept-language': lang } }, bindings).then(r => r.json());
		}
		const one = send(1, 'zh-CN');
		await entered.promise;
		const two = await send(2, 'en-US');
		resume.resolve();
		const first = await one;
		assert.equal(instances.size, 2);
		assert.notEqual(first.message, two.message);
		for (const [id, response] of [[1, first], [2, two]]) {
			assert.equal(response.id, id);
			assert.equal(response.binding, 'kv' + id);
			assert.deepEqual(response.domain, ['domain' + id]);
			assert.equal(response.title, 'title' + id);
			assert.ok(response.sameSettings && response.sameDb);
		}
		assert.throws(env, /context is not available/);
	});

	await t.test('non-HTTP events never inherit an authenticated user and restore the outer scope on error', async () => {
		const outer = { env: { db: {} }, http: { get: () => ({ userId: 7 }) } };
		await runWithContext(outer, async () => {
			const database = db();
			const ctx = { waitUntil() {} };
			await assert.rejects(runWithContext({ env: outer.env, executionCtx: ctx }, async () => {
				await Promise.resolve();
				assert.notEqual(db(), database);
				assert.equal(executionCtx(), ctx);
				userId();
			}), { code: 401 });
			assert.equal(userId(), 7);
			assert.equal(db(), database);
		});
		assert.throws(db, /context is not available/);
	});

	await t.test('incoming email uses the recipient and registers notification work on the event', async t => {
		const { email } = await load('email/email');
		const { default: accounts } = await load('service/account-service');
		const { default: users } = await load('service/user-service');
		const { default: mail } = await load('service/email-service');
		const tasks = [];
		const hubs = [];
		const recipient = 'inbox@example.org';
		const bindings = {
			admin: recipient,
			ws: { getByName: name => ({ notify: async payload => hubs.push([name, payload.userId]) }) }
		};
		t.mock.method(settings, 'query', async () => ({ receive: 0, aiCode: 1 }));
		t.mock.method(accounts, 'selectByEmailIncludeDel', async address => {
			assert.equal(address, recipient);
			return { accountId: 42, userId: 9 };
		});
		t.mock.method(users, 'selectByIdIncludeDel', async id => ({ userId: id, email: recipient }));
		t.mock.method(mail, 'receive', async params => {
			assert.equal(env(), bindings);
			assert.throws(userId, { code: 401 });
			assert.equal(params.accountId, 42);
			assert.equal(params.userId, 9);
			return { ...params, emailId: 12 };
		});
		await email({
			from: 'sender@example.org', to: recipient,
			raw: new Response('From: sender@example.org\r\nSubject: test\r\n\r\nhello').body,
			setReject: assert.fail
		}, bindings, { waitUntil: task => tasks.push(task) });
		await Promise.all(tasks);
		assert.equal(tasks.length, 1);
		assert.deepEqual(hubs, [['9', 9], ['all-email', 9]]);
	});
});
