import type { AxiosProgressEvent } from "axios";
import type { input } from "zod";
import type { EmailIdDto, EmailIdsDto, emailListDto, emailLatestDto, EmailSendDto } from "@entity/dto/email";
import type { FolderMoveDto } from "@entity/dto/folder";
import type { EmailListVo, EmailDetailVo, EmailPartialSendVo } from "@entity/vo/email";
import type { MailHeader, ReadFlag, SearchParams } from "@/types/email";
import http from "@/axios/index";

export function emailMessage(
  emailId: number,
  admin = false,
  signal?: AbortSignal,
  noMsg = false,
) {
  return http.get<EmailDetailVo>(admin ? "/allEmail/message" : "/email/message", {
    params: { emailId } satisfies EmailIdDto,
    signal,
    noMsg,
  });
}

export function emailList(
  params: input<typeof emailListDto>,
  searchParams: SearchParams = {},
) {
  const { type: searchType, text, startDate, endDate } = searchParams;
  return http.get<EmailListVo>("/email/list", {
    params: { ...params, searchType, text, startDate, endDate },
  });
}

export function emailDelete(emailIds: EmailIdsDto["emailIds"]) {
  return http.delete("/email/delete?emailIds=" + emailIds);
}

export function trashDelete(emailIds: EmailIdsDto["emailIds"]) {
  return http.delete("/email/trashDelete?emailIds=" + emailIds);
}

export function emailRestore(emailIds: EmailIdsDto["emailIds"]) {
  return http.put("/email/restore", { emailIds });
}

export function emailLatest(
  emailId: number,
  accountId: number,
  allReceive?: number,
) {
  return http.get<MailHeader[]>("/email/latest", {
    params: { emailId, accountId, allReceive } satisfies input<typeof emailLatestDto>,
    noMsg: true,
    timeout: 35 * 1000,
  });
}

export function emailMove(emailIds: EmailIdsDto["emailIds"], folderId: number) {
  return http.put<FolderMoveDto["emailIds"]>("/email/move", { emailIds, folderId } satisfies FolderMoveDto);
}

export function emailRead(emailIds: EmailIdsDto["emailIds"], unread: ReadFlag) {
  return http.put("/email/read", { emailIds, unread });
}

export function emailSend(form: EmailSendDto, progress: (event: AxiosProgressEvent) => void) {
  return http.post<EmailDetailVo[] | EmailPartialSendVo>("/email/send", form, {
    onUploadProgress: progress,
    noMsg: true,
  });
}
