import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export default sqliteTable('cache', {
	key: text('key').primaryKey().notNull(),
	value: text('value').notNull(),
	expireTime: integer('expire_time')
});
