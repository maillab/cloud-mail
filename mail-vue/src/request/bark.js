import http from '@/axios/index.js';

export function getBarkSettings() {
    return http.get('/my/bark')
}

export function saveBarkSettings(data) {
    return http.put('/my/bark', data)
}

export function testBark() {
    return http.post('/my/bark/test')
}
