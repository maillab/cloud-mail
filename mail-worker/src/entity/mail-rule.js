import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const mailRule = sqliteTable('mail_rule', {
	ruleId: integer('rule_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	name: text('name').default('').notNull(),
	enabled: integer('enabled').default(1).notNull(),
	sort: integer('sort').default(0).notNull(),
	matchMode: text('match_mode').default('all').notNull(),
	conditionsJson: text('conditions_json').default('[]').notNull(),
	actionsJson: text('actions_json').default('[]').notNull(),
	notify: integer('notify').default(1).notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default mailRule;
