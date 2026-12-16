import http from '@/axios/index.js';

export function allEmailList(params) {
    return http.get('/allEmail/list', {params: {...params, pageOnly: params.emailId && !params.full ? 1 : undefined}})
}

export function allEmailDetail(emailId) {
    return http.get('/allEmail/detail', {params: {emailId}})
}

export function allEmailDelete(emailIds) {
    return http.delete('/allEmail/delete?emailIds=' + emailIds)
}

export function allEmailBatchDelete(params) {
    return http.delete('/allEmail/batchDelete', {params: params} )
}

export function allEmailLatest(emailId) {
    return http.get('/allEmail/latest', {params: {emailId, full: 0, catchUp: 1}, noMsg: true, timeout: 35 * 1000})
}
