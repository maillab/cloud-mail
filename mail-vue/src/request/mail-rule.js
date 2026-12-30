import http from '@/axios/index.js'

export function mailRuleList() {
    return http.get('/mailRule/list')
}

export function mailRuleAdd(data) {
    return http.post('/mailRule/add', data)
}

export function mailRuleUpdate(data) {
    return http.put('/mailRule/update', data)
}

export function mailRuleDelete(ruleId) {
    return http.delete('/mailRule/delete', {params: {ruleId}})
}

export function mailRuleSort(ruleId, direction) {
    return http.put('/mailRule/sort', {ruleId, direction})
}
