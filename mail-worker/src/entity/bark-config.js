import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const barkConfig = sqliteTable('bark_config', {
	userId: integer('user_id').primaryKey(),
	pushUrls: text('push_urls').default('').notNull(),
	enabled: integer('enabled').default(0).notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default barkConfig;
