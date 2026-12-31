import http from "@/axios/index";
import type { SearchParams } from "@/types/api";
export function starAdd(emailId: number) {
  return http.post("/star/add", { emailId });
}
export function starCancel(emailId: number) {
  return http.delete("/star/cancel", { params: { emailId } });
}
export function starList(
  emailId: number,
  size: number,
  searchParams: SearchParams = {},
) {
  const { type: searchType, text, startDate, endDate } = searchParams;
  return http.get("/star/list", {
    params: { emailId, size, searchType, text, startDate, endDate },
  });
}
