import type { CloudflareAttachmentVo } from '../vo/att';
import type { Role } from '../role';
import type { Email } from '../email';
import type { AttachmentDto } from './att';
import type { QueryNumber } from './common';

// 邮件筛选、批量操作及发送表单。
export interface MailSearchDto {
	text?: string;
	searchType?: string;
	startDate?: string;
	endDate?: string;
}

export interface StarListDto extends MailSearchDto {
	emailId?: QueryNumber;
	size?: QueryNumber;
}

export interface EmailLatestDto {
	emailId: QueryNumber;
	accountId: QueryNumber;
	allReceive?: QueryNumber;
}

export interface EmailListDto extends StarListDto, Partial<Omit<EmailLatestDto, 'emailId'>> {
	type?: QueryNumber;
	timeSort?: QueryNumber;
	folder?: string;
	folderId?: QueryNumber;
	createTime?: string;
}

export interface AllEmailListDto extends StarListDto {
	name?: string;
	subject?: string;
	accountEmail?: string;
	userEmail?: string;
	type?: QueryNumber;
	timeSort?: QueryNumber;
}

export interface EmailBatchDeleteDto {
	sendName?: string;
	sendEmail?: string;
	toEmail?: string;
	subject?: string;
	startTime?: string;
	endTime?: string;
	type?: QueryNumber;
}

export type EmailIdDto = Pick<Email, 'emailId'>;

export interface EmailDeleteDto {
	emailIds: string;
}

export interface EmailIdsDto {
	emailIds: string | number[];
}

export interface EmailReadDto {
	emailIds: number[];
	unread?: Email['unread'];
}

export interface EmailAccessDto {
	userId?: number;
	admin?: boolean;
}

export interface EmailSendDto extends Pick<Email, 'accountId' | 'name' | 'subject' | 'text' | 'content'> {
	emailId?: number;
	sendType: string;
	manyType?: string;
	receiveEmail: string[];
	ccEmail?: string[];
	bccEmail?: string[];
	attachments?: AttachmentDto[];
}

export interface ResendWebhookDto {
	type: string;
	data: {
		email_id: string;
		bounce?: unknown;
		failed?: { reason: string };
	};
}

export type EmailStatusDto = Pick<Email, 'status' | 'resendEmailId'> & Partial<Pick<Email, 'message'>>;

export interface TelegramDto {
	token: string;
}

// 发送渠道和本地落库共用整理后的收件人与附件。
export interface DeliveryDto extends Pick<EmailSendDto, 'name' | 'receiveEmail' | 'subject' | 'text' | 'sendType'> {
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
