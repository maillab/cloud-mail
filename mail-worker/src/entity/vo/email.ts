import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import type { Att } from '../att';
import type { Email } from '../email';
import type { emailListRow, latestEmailRow } from '../row/email';

// 邮件列表项在查询结果上补充星标状态。
export interface EmailListItemVo extends InferRow<typeof emailListRow> {
	starId: number | null;
	isStar: number;
}

export interface EmailListVo<T = EmailListItemVo> {
	list: T[];
	total?: number;
	latestEmail?: InferRow<typeof latestEmailRow>;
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
