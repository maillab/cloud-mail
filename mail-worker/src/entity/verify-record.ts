import { sqliteTable, text, integer} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const email = sqliteTable('verify_record', {
	vrId: integer('vr_id').primaryKey({ autoIncrement: true }),
	ip: integer('ip').notNull().default(sql`''`),
	count: integer('count').notNull().default(1),
	type: integer('type').notNull().default(0),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
});
export default email

export type VerifyRecord = typeof email.$inferSelect;
export type VerifyRecordInto = typeof email.$inferInsert;
