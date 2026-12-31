import { z } from 'zod';
import { emailConst, timeSortConst } from '../../const/entity-const';
import type { CloudflareAttachmentVo } from '../vo/att';
import type { Role } from '../role';
import type { Email } from '../email';
import type { AttachmentDto } from './att';
import { cursor, flag, id, ids, pageSize } from './common';

// 列表首屏和增量查询允许游标为 0，详情必须提供有效邮件 ID。
export const emailIdDto = z.object({
	emailId: id
});

export const allEmailLatestDto = z.object({
	emailId: cursor
});

export const emailLatestDto = allEmailLatestDto.extend({
	accountId: id,
	allReceive: flag.optional()
});

export const mailSearchDto = z.object({
	text: z.string().optional(),
	searchType: z.string().optional(),
	startDate: z.string().optional(),
	endDate: z.string().optional()
});

export const starListDto = mailSearchDto.extend({
	emailId: cursor.default(0),
	size: pageSize(50, 10)
});

export const emailListDto = starListDto.extend({
	accountId: cursor.default(0),
	allReceive: flag.optional(),
	type: flag.default(emailConst.type.RECEIVE),
	timeSort: flag.default(timeSortConst.DESC),
	folder: z.string().optional(),
	folderId: cursor.default(0),
	createTime: z.string().optional()
}).refine(data => data.folder === 'trash' || data.folderId > 0 || data.accountId > 0, { path: ['accountId'] });

export const allEmailListDto = starListDto.extend({
	name: z.string().optional(),
	subject: z.string().optional(),
	accountEmail: z.string().optional(),
	userEmail: z.string().optional(),
	type: z.enum(['all', 'receive', 'send', 'delete', 'noone']).default('receive'),
	timeSort: flag.default(timeSortConst.DESC)
});

export const emailBatchDeleteDto = z.object({
	sendName: z.string().optional(),
	sendEmail: z.string().optional(),
	toEmail: z.string().optional(),
	subject: z.string().optional(),
	startTime: z.string().optional(),
	endTime: z.string().optional(),
	type: z.enum(['eq', 'left', 'include']).optional()
});

export const emailIdsDto = z.object({
	emailIds: ids
});

export const emailReadDto = emailIdsDto.extend({
	unread: flag.optional()
});

const copies = z.union([z.string().transform(address => [address]), z.array(z.string())]).optional();
const attachment = z.object({
	filename: z.string(),
	content: z.string(),
	size: cursor.optional(),
	contentType: z.string().optional(),
	type: z.string().optional(),
	mimeType: z.string().optional()
});

export const emailSendDto = z.object({
	accountId: id,
	name: z.string().optional(),
	subject: z.string().default(''),
	text: z.string().default(''),
	content: z.string().default(''),
	emailId: cursor.optional(),
	sendType: z.string().default(''),
	manyType: z.enum(['together', 'divide']).optional(),
	receiveEmail: z.array(z.string().min(1)).min(1),
	ccEmail: copies,
	bccEmail: copies,
	attachments: z.array(attachment).optional()
});

export const telegramDto = z.object({
	token: z.string().min(1)
});

export const resendWebhookDto = z.object({
	type: z.string().min(1),
	data: z.object({
		email_id: z.string().min(1),
		bounce: z.unknown().optional(),
		failed: z.object({
			reason: z.string()
		}).optional()
	})
});

export type EmailAccessDto = { userId: number; admin?: false } | { admin: true; userId?: never };
export type EmailStatusDto = Pick<Email, 'status'> & { resendEmailId: string } & Partial<Pick<Email, 'message'>>;

// 发送渠道和本地落库共用整理后的收件人与附件。
export interface DeliveryDto extends Pick<EmailSendDto, 'receiveEmail' | 'subject' | 'text' | 'sendType'> {
	name: string;
	accountEmail: string;
	html: string;
	messageId: string | null;
	ccEmail: string[];
	bccEmail: string[];
	attachments: AttachmentDto[];
}

export interface SentEmailDto extends Omit<DeliveryDto, 'accountEmail'> {
	userId: number;
	accountId: number;
	sendEmail: string;
	providerId?: string;
	recipientNames?: Map<string, string>;
	useCloudflareEmail: boolean;
	roleRow: Pick<Role, 'sendType' | 'sendCount'>;
	r2Domain: string;
	imageDataList: AttachmentDto[];
}

export interface DeliveryContextDto {
	separate: boolean;
	resendToken: string;
	sendParams: DeliveryDto;
	saveParams: Omit<SentEmailDto, 'receiveEmail'>;
}

export interface CloudflareEmailDto {
	from: { email: string; name: string };
	to: string[];
	cc?: string[];
	bcc?: string[];
	subject: string;
	text?: string;
	html?: string;
	attachments?: CloudflareAttachmentVo[];
	headers?: Record<string, string>;
}

export type EmailIdDto = z.infer<typeof emailIdDto>;
export type AllEmailLatestDto = z.infer<typeof allEmailLatestDto>;
export type EmailLatestDto = z.infer<typeof emailLatestDto>;
export type MailSearchDto = z.infer<typeof mailSearchDto>;
export type StarListDto = z.infer<typeof starListDto>;
export type EmailListDto = z.infer<typeof emailListDto>;
export type AllEmailListDto = z.infer<typeof allEmailListDto>;
export type EmailBatchDeleteDto = z.infer<typeof emailBatchDeleteDto>;
export type EmailIdsDto = z.infer<typeof emailIdsDto>;
export type EmailReadDto = z.infer<typeof emailReadDto>;
export type EmailSendDto = z.infer<typeof emailSendDto>;
export type TelegramDto = z.infer<typeof telegramDto>;
export type ResendWebhookDto = z.infer<typeof resendWebhookDto>;
