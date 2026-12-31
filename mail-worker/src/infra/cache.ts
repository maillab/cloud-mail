import type { ServiceContext } from '../hono/context';
import { and, eq, gt, isNull, lte, or } from 'drizzle-orm';
import orm from '../entity/orm';
import table from '../entity/cache';

const now = () => Math.floor(Date.now() / 1000);
const active = (key: string) => and(eq(table.key, key), or(isNull(table.expireTime), gt(table.expireTime, now())));

// WebSocket 和定时任务可能早于首次 HTTP 请求触发建表。
function missingTable(error: unknown) {
	return error instanceof Error && /no such table: cache\b/.test(error.message + ' ' + error.cause);
}

export function cacheQuery(db: ReturnType<typeof orm>, key: string) {
	return db.select({ value: table.value }).from(table).where(active(key));
}

export default function cache(c: ServiceContext) {
	const db = orm(c);

	return {
		async get(key: string, options?: { type: 'json' }) {
			try {
				const row = await cacheQuery(db, key).get();
				if (!row) return null;
				return options?.type === 'json' ? JSON.parse(row.value) : row.value;
			} catch (error) {
				if (missingTable(error)) return null;
				throw error;
			}
		},

		async put(key: string, value: string, { expirationTtl }: { expirationTtl?: number } = {}) {
			const expireTime = expirationTtl == null ? null : now() + expirationTtl;
			await db.insert(table).values({ key, value, expireTime })
				.onConflictDoUpdate({ target: table.key, set: { value, expireTime } }).run();
		},

		async delete(key: string) {
			await db.delete(table).where(eq(table.key, key)).run();
		},

		async clearExpired() {
			try {
				await db.delete(table).where(lte(table.expireTime, now())).run();
			} catch (error) {
				if (!missingTable(error)) {
					throw error;
				}
			}
		}
	};
}
