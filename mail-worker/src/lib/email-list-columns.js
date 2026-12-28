import email from '../entity/email';

// 列表和增量补拉只取邮件头和已保存的摘要，正文和附件由详情接口加载。
export const emailListColumns = {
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
