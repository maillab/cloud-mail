import http from '@/axios/index.js'

export const MAIL_TIMEOUT_MS = 50000

export function translateMail(all, emailId, target, refresh, signal) {
    const url = all ? '/allEmail/translate' : '/email/translate'
    return http.post(url, { emailId, target, refresh }, { signal, timeout: MAIL_TIMEOUT_MS, noMsg: true })
}

export function testTranslation() {
    return http.post('/setting/testTranslation', {}, { timeout: 25000 })
}

export function clearTranslationCache() {
    return http.delete('/setting/translationCache')
}
