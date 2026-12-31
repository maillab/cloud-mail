import type { Att } from '../att';
import type { Email } from '../email';
import type { emailListColumns } from '../../lib/email-list-columns';

// 与列表查询保持同一字段范围，不包含正文。
export type EmailHeaderVo = Pick<Email, keyof typeof emailListColumns>;

export interface EmailListItemVo extends EmailHeaderVo {
	starId: number | null;
	isStar: number;
}

export interface AllEmailItemVo extends EmailHeaderVo {
	userEmail: string | null;
}

export interface EmailListVo<T = EmailListItemVo> {
	list: T[];
	total?: number;
	latestEmail?: Pick<Email, 'emailId' | 'accountId' | 'userId'>;
}

export interface EmailDetailVo extends Email {
	attList: Att[];
}

export interface EmailPartialSendVo {
	emails: EmailDetailVo[];
	failedRecipients: string[];
	error: string;
}

export interface CloudflareSendVo {
	data: { id: string };
}

export type DeliveryVo = { emails: EmailDetailVo[] } | { error: { message: string } };
