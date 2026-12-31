import http from "@/axios/index";
import type { EmailIdDto, StarListDto } from "@entity/dto/email";
import type { EmailListVo } from "@entity/vo/email";
import type { SearchParams } from "@/types/email";
export function starAdd(emailId: EmailIdDto["emailId"]) {
  return http.post("/star/add", { emailId });
}
export function starCancel(emailId: EmailIdDto["emailId"]) {
  return http.delete("/star/cancel", { params: { emailId } });
}
export function starList(
  emailId: StarListDto["emailId"],
  size: StarListDto["size"],
  searchParams: SearchParams = {},
) {
  const { type: searchType, text, startDate, endDate } = searchParams;
  return http.get<EmailListVo>("/star/list", {
    params: { emailId, size, searchType, text, startDate, endDate } satisfies StarListDto,
  });
}
