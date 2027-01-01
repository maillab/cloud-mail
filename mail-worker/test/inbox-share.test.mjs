import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './share-fixture.mjs';

const address = 'team@example.test';
const input = { addresses: [address], hours: 24 };
async function setup() {
	const f = await fixture();
	const result = await f.manage('create', input);
	assert.equal(result.code, 200, result.message);
	return { ...f, share: result.data[0] };
}

test('session and administrator checks apply to all management actions', async () => {
	const { manage } = await fixture();
	for (const [route, body] of [['list'], ['create', input], ['rotate', { id: 1, hours: 24 }], ['revoke?id=1']]) {
		assert.equal((await manage(route, body, 0)).code, 401);
		assert.equal((await manage(route, body, 2)).code, 403);
	}
});

test('reject invalid domains, primary addresses, plus aliases and invalid durations/counts', async () => {
	const { manage } = await fixture();
	for (const email of ['admin@example.test', 'user@example.test', 'a+b@example.test', 'team@example.org', 'bad']) {
		assert.notEqual((await manage('create', { ...input, addresses: [email] })).code, 200);
	}
	for (const params of [{ ...input, hours: 0 }, { count: 51, domain: 'example.test', hours: 1 }, { ...input, count: 2 }]) {
		assert.equal((await manage('create', params)).code, 400);
	}
});

test('batch creation is atomic and a duplicate cannot silently rotate an existing link', async () => {
	const { manage, share } = await setup();
	const conflict = await manage('create', { ...input, addresses: ['new@example.test', address.toUpperCase()] });
	assert.equal(conflict.code, 409);
	const { data } = await manage('list');
	assert.deepEqual(data, { items: [share], total: 1 });
});

test('generate 50 unique addresses without accounts, search and paginate', async () => {
	const { manage, sql } = await fixture();
	const { data } = await manage('create', { count: 50, domain: 'example.test', hours: 1 });
	assert.equal(new Set(data.map(r => r.address)).size, 50);
	assert.equal(sql.prepare('SELECT count(*) n FROM account').get().n, 0);
	const page = await manage('list?num=2&size=10&search=MAIL-');
	assert.equal(page.data.items.length, 10);
	assert.equal(page.data.total, 50);
	assert.equal((await manage('list?search=absent')).data.total, 0);
});

test('valid token only, no login fallback, no raw bearer persisted, no caching', async () => {
	const { sql, share, read, auth } = await setup();
	assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM inbox_share').get()).includes(share.token));
	for (const token of ['', 'bad', auth[1], share.token.replace('.', '.A'), share.token.slice(0, 33) + 'x'.repeat(43)]) {
		assert.equal((await read(token)).status, 404);
	}
	const response = await read(share.token);
	assert.match(response.headers.get('cache-control'), /no-store/);
	assert.deepEqual((await response.json()).messages, []);
});

test('real MIME delivery checks envelope recipients even with catch-all off', async () => {
	const { worker, env, read, share, manage } = await setup();
	async function deliver(to) {
		const raw = new Blob(['From: hello@example.org\r\nTo: other@example.test\r\nSubject: Welcome\r\n\r\nInvitation']).stream();
		let reason;
		await worker.email({ raw, from: 'hello@example.org', to, setReject: value => { reason = value; } }, env, {});
		return reason;
	}
	assert.equal(await deliver('other@example.test'), 'Recipient not found');
	assert.equal(await deliver(address.toUpperCase()), undefined);
	assert.equal((await (await read(share.token)).json()).messages[0].subject, 'Welcome');
	await manage('revoke?id=' + share.id);
	assert.equal(await deliver(address), 'Recipient not found');
});

test('only new incoming mail for the exact recipient, excluding trash, sent, bounced and deleted', async () => {
	const { sql, manage, read } = await fixture();
	const add = sql.prepare('INSERT INTO email(to_email,account_id,user_id,subject,type,status,is_del) VALUES (?,0,0,?,?,?,?)');
	add.run(address, 'old', 0, 7, 0);
	const { token } = (await manage('create', input)).data[0];
	add.run('other@example.test', 'other', 0, 0, 0);
	add.run(address, 'sent', 1, 0, 0);
	add.run(address, 'trash', 0, 0, 2);
	add.run(address, 'deleted', 0, 0, 1);
	add.run(address, 'rejected', 0, 3, 0);
	add.run(address.toUpperCase(), 'visible', 0, 7, 0);
	const inbox = await (await read(token)).json();
	assert.deepEqual(inbox.messages.map(m => m.subject), ['visible']);
});

test('render safe text and explicit web links only, omit remote images and private fields', async () => {
	const { sql, share, read } = await setup();
	const html = '<script>alert(1)</script><img src="https://tracker.test"><a href="javascript:void(0)">bad</a>' +
		'<a href="https://example.org/invite?a=1&amp;b=2">Join</a><p>Welcome</p>';
	sql.prepare("INSERT INTO email(to_email,account_id,user_id,content,bcc) VALUES (?,0,0,?,'private')").run(address, html);
	const message = (await (await read(share.token)).json()).messages[0];
	assert.deepEqual(message.links, ['https://example.org/invite?a=1&b=2']);
	assert.match(message.body, /Welcome/);
	assert.doesNotMatch(JSON.stringify(message), /tracker|alert|javascript|private|<img/);
});

test('rotate immediately invalidates the previous URL, revoke leaves mail intact', async () => {
	const { sql, share, manage, read } = await setup();
	sql.prepare('INSERT INTO email(to_email,account_id,user_id) VALUES (?,0,0)').run(address);
	const rotated = await manage('rotate', { id: share.id, hours: 1 });
	assert.equal(rotated.code, 200);
	assert.equal((await read(share.token)).status, 404);
	assert.equal((await (await read(rotated.data.token)).json()).messages.length, 1);
	await manage('revoke?id=' + share.id);
	assert.equal((await read(rotated.data.token)).status, 404);
	assert.equal(sql.prepare('SELECT count(*) n FROM email').get().n, 1);
});

test('expired links close delivery and renewal excludes older messages', async () => {
	const { sql, share, manage, read, context } = await setup();
	const { acceptsSharedMail } = await import('../src/service/inbox-share-service.ts');
	sql.exec('UPDATE inbox_share SET expires_at=0');
	sql.prepare('INSERT INTO email(to_email,account_id,user_id) VALUES (?,0,0)').run(address);
	assert.equal((await read(share.token)).status, 404);
	assert.equal(await context(() => acceptsSharedMail(address)), false);
	const renewed = await manage('rotate', { id: share.id, hours: 24 });
	assert.equal((await (await read(renewed.data.token)).json()).messages.length, 0);
});

test('a claimed address cannot be shared with the old link or rotated by the previous owner', async () => {
	const { sql, share, read, manage } = await setup();
	sql.prepare('INSERT INTO account(email,user_id) VALUES (?,2)').run(address);
	assert.equal((await manage('list')).data.items[0].token, '');
	assert.equal((await read(share.token)).status, 404);
	assert.equal((await manage('rotate', { id: share.id, hours: 1 })).code, 404);
	assert.equal((await manage('create', input)).code, 409);
});

test('admin secondary address is isolated by account and user, including after a transfer', async () => {
	const { sql, read, manage } = await fixture();
	sql.prepare('INSERT INTO account(account_id,email,user_id) VALUES (22,?,1)').run(address);
	const share = (await manage('create', input)).data[0];
	for (const owner of [0, 1, 2]) sql.prepare('INSERT INTO email(to_email,account_id,user_id) VALUES (?,22,?)').run(address, owner);
	assert.equal((await (await read(share.token)).json()).messages.length, 1);
	sql.exec('UPDATE account SET user_id=2');
	assert.equal((await read(share.token)).status, 404);
});

test('limits to the newest 20 messages and includes only the stored code for each message', async () => {
	const { sql, share, read } = await setup();
	const add = sql.prepare('INSERT INTO email(to_email,user_id,account_id,subject,code) VALUES (?,0,0,?,?)');
	for (let n = 1; n <= 24; n++) add.run(address, String(n), 'sample-' + n);
	const { messages } = await (await read(share.token)).json();
	assert.equal(messages.length, 20);
	assert.equal(messages[0].code, 'sample-24');
	assert.equal(messages.at(-1).subject, '5');
});

test('disabled admin cannot keep serving mail through a previously active link', async () => {
	const { share, sql, read } = await setup();
	sql.exec('UPDATE user SET status = 1 WHERE user_id = 1');
	assert.equal((await read(share.token)).status, 404);
});
