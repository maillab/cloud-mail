import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";
import type { Account } from "@entity/account";
import type { Email } from "@entity/email";
import type { emailListRow, AdminEmailRow } from "@entity/row/email";
import type { EmailSendDto, MailSearchDto, AllEmailListDto, EmailReadDto } from "@entity/dto/email";
import type { EmailDetailVo, EmailListItemVo, EmailListVo } from "@entity/vo/email";

// 与 Worker 的查询列保持一致，列表只使用接口实际返回的字段。
export type MailHeader = SelectResultFields<typeof emailListRow>;

export type SearchParams = Omit<MailSearchDto, "searchType"> & {
  type?: MailSearchDto["searchType"];
};
export type ReadFlag = NonNullable<EmailReadDto["unread"]>;
export type MailStatus = AllEmailListDto["type"];

export interface Recipient {
  name?: string;
  address: string;
}

// reqAccountId 和 allReceive 用于识别切换账号前发出的增量请求。
export type LatestEmail = NonNullable<EmailListVo["latestEmail"]> & {
  reqAccountId?: Account["accountId"];
  allReceive?: Account["allReceive"];
};

// 普通邮件、管理端和本地草稿共用列表组件，展示状态只存在于前端。
export interface EmailRow extends
  Pick<Email, "emailId" | "createTime" | "sendEmail">,
  Partial<Omit<EmailListItemVo, "emailId" | "createTime" | "sendEmail">>,
  Partial<Pick<EmailDetailVo, "accountId" | "content" | "text" | "attList">>,
  Partial<Pick<AdminEmailRow, "userEmail">> {
  checked?: boolean;
  rightChecked?: boolean;
  draftId?: number;
  receiveEmail?: MailForm["receiveEmail"];
  formatCreateTime?: string;
  nameHtml?: string;
  subjectHtml?: string;
  listHtml?: string;
  userEmailHtml?: string;
  accountEmailHtml?: string;
  statusIcon?: { icon: string; color: string; content: string };
}

export interface EmailPage extends EmailListVo<EmailRow> {
  latestEmail?: LatestEmail;
}

type Upload = NonNullable<EmailSendDto["attachments"]>[number];
export interface MailForm extends Required<EmailSendDto> {
  sendEmail: Account["email"];
  attachments: Required<Pick<Upload, "content" | "filename" | "size" | "contentType">>[];
  draftId: number | null;
}

export interface Draft extends Omit<MailForm, "draftId" | "attachments"> {
  draftId: number;
  createTime: string;
}
