import type { AllEmailListDto, AllEmailLatestDto, EmailBatchDeleteDto, EmailIdsDto } from '@entity/dto/email'
import type { AdminEmailRow } from '@entity/row/email'
import type { EmailListVo } from '@entity/vo/email'
import http from '@/axios/index';

export function allEmailList(params: AllEmailListDto) {
    return http.get<EmailListVo<AdminEmailRow>>('/allEmail/list', {params: {...params}})
}

export function allEmailDelete(emailIds: EmailIdsDto['emailIds']) {
    return http.delete('/allEmail/delete?emailIds=' + emailIds)
}

export function allEmailBatchDelete(params: EmailBatchDeleteDto) {
    return http.delete('/allEmail/batchDelete', {params: params} )
}

export function allEmailLatest(emailId: AllEmailLatestDto['emailId']) {
    return http.get<AdminEmailRow[]>('/allEmail/latest', {params: {emailId}, noMsg: true, timeout: 35 * 1000})
}
