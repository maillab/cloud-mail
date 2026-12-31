import type { RegKeyListDto, RegKeyAddDto, RegKeyDeleteDto, RegKeyHistoryDto } from '@entity/dto/reg-key'
import type { RegKeyVo } from '@entity/vo/reg-key'
import type { RegHistory } from '@/types/user'
import http from '@/axios/index'

export function regKeyList(params: RegKeyListDto) {
    return http.get<RegKeyVo[]>('/regKey/list', {params:{...params}})
}

export function regKeyAdd(form: RegKeyAddDto) {
    return http.post('/regKey/add',form)
}

export function regKeyDelete(regKeyIds: RegKeyDeleteDto['regKeyIds']) {
    return http.delete('/regKey/delete?regKeyIds='+ regKeyIds)
}

export function regKeyClearNotUse() {
    return http.delete('/regKey/clearNotUse')
}

export function regKeyHistory(regKeyId: RegKeyHistoryDto['regKeyId']) {
    return http.get<RegHistory[]>('/regKey/history', {params:{regKeyId}})
}
