import http from "@/axios/index";
import type { EmailDetail, EmailListParams, SearchParams } from "@/types/api";

export function emailMessage(
  emailId: number,
  admin = false,
  signal?: AbortSignal,
  noMsg = false,
) {
  return http.get<EmailDetail>(admin ? "/allEmail/message" : "/email/message", {
    params: { emailId },
    signal,
    noMsg,
  });
}

export function emailList(
  params: EmailListParams,
  searchParams: SearchParams = {},
) {
  const { type: searchType, text, startDate, endDate } = searchParams;
  return http.get("/email/list", {
    params: { ...params, searchType, text, startDate, endDate },
  });
}

export function emailDelete(emailIds: number[]) {
  return http.delete("/email/delete?emailIds=" + emailIds);
}

export function trashDelete(emailIds: number[]) {
  return http.delete("/email/trashDelete?emailIds=" + emailIds);
}

export function emailRestore(emailIds: number[]) {
  return http.put("/email/restore", { emailIds });
}

export function emailLatest(
  emailId: number,
  accountId?: number,
  allReceive?: number,
) {
  return http.get("/email/latest", {
    params: { emailId, accountId, allReceive },
    noMsg: true,
    timeout: 35 * 1000,
  });
}

export function emailMove(emailIds: number[], folderId: number) {
  return http.put("/email/move", { emailIds, folderId });
}

export function emailRead(emailIds: number[], unread: number) {
  return http.put("/email/read", { emailIds, unread });
}

export function emailSend(form: FormData, progress: (event: unknown) => void) {
  return http.post("/email/send", form, {
    onUploadProgress: progress,
    noMsg: true,
  });
}
