import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const pushSubscription = sqliteTable('push_subscription', {
	pushId: integer('push_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	endpoint: text('endpoint').notNull().unique(),
	p256dh: text('p256dh').notNull(),
	auth: text('auth').notNull(),
	expirationTime: integer('expiration_time'),
	origin: text('origin').notNull(),
	userAgent: text('user_agent').default('').notNull(),
	createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`).notNull(),
	lastSuccessAt: text('last_success_at')
});

export default pushSubscription;
