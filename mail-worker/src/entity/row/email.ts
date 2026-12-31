import type { SelectResult } from 'drizzle-orm/query-builders/select.types';
import email from '../email';
import user from '../user';

// 列表和增量补拉只取邮件头和已保存的摘要，正文和附件由详情接口加载。
export const emailListRow = {
	emailId: email.emailId,
	folderId: email.folderId,
	sendEmail: email.sendEmail,
	senderEmail: email.senderEmail,
	name: email.name,
	subject: email.subject,
	summary: email.summary,
	code: email.code,
	recipient: email.recipient,
	cc: email.cc,
	toEmail: email.toEmail,
	type: email.type,
	status: email.status,
	message: email.message,
	unread: email.unread,
	createTime: email.createTime,
	isDel: email.isDel,
};

// 管理端额外关联用户邮箱，左连接可能没有对应用户。
export const allEmailListRow = {
	...emailListRow,
	userEmail: user.email
};

export type AdminEmailRow = SelectResult<typeof allEmailListRow, 'partial', { email: 'not-null'; user: 'nullable' }>;

export const latestEmailRow = {
	emailId: email.emailId,
	accountId: email.accountId,
	userId: email.userId
};
