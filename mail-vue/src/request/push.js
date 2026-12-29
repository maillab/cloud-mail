import http from '@/axios/index.js';

export function getPushConfig() {
    return http.get('/push/config')
}

export function getPushStatus(endpoint) {
    return http.post('/push/status', {endpoint})
}

export function subscribePush(data) {
    return http.post('/push/subscribe', data)
}

export function unsubscribePush(endpoint) {
    return http.post('/push/unsubscribe', {endpoint}, {noMsg: true})
}

export function testPush(endpoint) {
    return http.post('/push/test', {endpoint})
}

export function resetVapid() {
    return http.post('/push/vapid/reset')
}
