import type { LoginDto, RegisterDto } from '@entity/dto/login'
import type { LoginVo, RegisterVo } from '@entity/vo/login'
import http from '@/axios/index';

export function login(email: string, password: string, token: string) {
    return http.post<LoginVo>('/login', {email, password, token} satisfies LoginDto)
}

export function logout() {
    return http.delete('/logout')
}

export function register(form: RegisterDto) {
    return http.post<RegisterVo>('/register', form)
}
