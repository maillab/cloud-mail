// Node 24 only. Resolve the project's TypeScript imports without Wrangler or any network access.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

registerHooks({
	resolve(name, ctx, next) {
		if (name.startsWith('dayjs/plugin/') && !name.endsWith('.js')) return next(name + '.js', ctx);
		if (name === 'cloudflare:workers') return next('data:text/javascript,export class DurableObject {}', ctx);
		if (name.startsWith('.') && ctx.parentURL?.includes('/src/')) {
			const file = new URL(name.replace(/\.js$/, '') + '.ts', ctx.parentURL);
			if (existsSync(file)) return next(file.href, ctx);
		}
		return next(name, ctx);
	}
});
globalThis.fetch = async () => { throw Error('Network disabled'); };

const { default: worker } = await import('../src/index.ts');
const { dbInit } = await import('../src/init/init.ts');
const { runWithContext } = await import('../src/hono/context.ts');
const { default: jwt } = await import('../src/utils/jwt-utils.ts');
const { default: constants } = await import('../src/const/constant.ts');

function d1(sqlite) {
	function prepare(sql, args = []) {
		return {
			bind: (...params) => prepare(sql, params),
			run: () => sqlite.prepare(sql).run(...args),
			all: () => ({ results: sqlite.prepare(sql).all(...args) }),
			raw: () => {
				const statement = sqlite.prepare(sql);
				statement.setReturnArrays(true);
				return statement.all(...args);
			},
			first(column) {
				const row = sqlite.prepare(sql).get(...args);
				return (column ? row?.[column] : row) ?? null;
			}
		};
	}
	return {
		prepare,
		batch(queries) {
			sqlite.exec('BEGIN');
			try {
				const results = queries.map(q => q.all());
				sqlite.exec('COMMIT');
				return results;
			} catch (error) {
				sqlite.exec('ROLLBACK');
				throw error;
			}
		}
	};
}

export async function fixture() {
	const sql = new DatabaseSync(':memory:');
	const admin = 'admin@example.test';
	const settings = { version: constants.SETTING_VERSION, admin, emailPrefixFilter: '', noRecipient: 1 };
	const env = {
		db: d1(sql), admin, domain: ['example.test'], jwt_secret: crypto.randomUUID(),
		kv: { get: async () => ({ ...settings }) }
	};
	const context = callback => runWithContext({ env }, callback);
	await context(() => dbInit.init());
	await context(() => dbInit.inboxShares());
	const auth = [];
	for (const [id, email] of [[1, admin], [2, 'user@example.test']]) {
		sql.prepare("INSERT INTO user(user_id,email,password,salt) VALUES(?,?,'','')").run(id, email);
		const token = crypto.randomUUID();
		auth[id] = await context(() => jwt.generateToken({ userId: id, token, gen: constants.AUTH_GEN }));
		const info = { tokens: [token], user: { userId: id, email }, refreshTime: new Date().toISOString() };
		sql.prepare('INSERT INTO cache(key,value) VALUES(?,?)').run('auth-uid:' + id, JSON.stringify(info));
	}
	const request = req => worker.fetch(req, env, {});
	const manage = async (path, body, user = 1) => {
		const response = await request(new Request('https://example.test/api/inbox-shares/' + path, {
			method: body ? 'POST' : path.startsWith('revoke') ? 'DELETE' : 'GET',
			headers: { authorization: auth[user] || '', 'content-type': 'application/json' },
			body: JSON.stringify(body)
		}));
		return response.json();
	};
	const read = token => request(new Request('https://example.test/api/shared-inbox', {
		headers: { authorization: 'Bearer ' + token }
	}));
	return { sql, env, read, manage, auth, request, context, worker };
}
