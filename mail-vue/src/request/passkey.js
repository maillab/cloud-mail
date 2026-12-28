import http from '@/axios/index.js';

export function getPasskeyList() {
    return http.get('/passkey/list')
}

export function getPasskeyRegisterOptions() {
    return http.post('/passkey/register/options')
}

export function verifyPasskeyRegister(data) {
    return http.post('/passkey/register/verify', data)
}

export function renamePasskey(passkeyId, name) {
    return http.put('/passkey/rename', { passkeyId, name })
}

export function deletePasskey(passkeyId) {
    return http.delete(`/passkey/delete?passkeyId=${encodeURIComponent(passkeyId)}`)
}

export function getPasskeyLoginOptions(email) {
    return http.post('/passkey/login/options', email ? { email } : {})
}

export function verifyPasskeyLogin(data) {
    return http.post('/passkey/login/verify', data)
}
