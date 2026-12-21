import http from '@/axios/index.js'

export function translateMail(all, emailId, target, refresh, signal) {
    const url = all ? '/allEmail/translate' : '/email/translate'
    return http.post(url, { emailId, target, refresh }, { signal, timeout: 180000, noMsg: true })
}

export function testTranslation() {
    return http.post('/setting/testTranslation', {}, { timeout: 90000 })
}

export function clearTranslationCache() {
    return http.delete('/setting/translationCache')
}
