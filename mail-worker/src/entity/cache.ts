import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const cache = sqliteTable('cache', {
	key: text('key').primaryKey().notNull(),
	value: text('value').notNull(),
	expireTime: integer('expire_time')
});

export default cache;

export type Cache = typeof cache.$inferSelect;
export type CacheInto = typeof cache.$inferInsert;
