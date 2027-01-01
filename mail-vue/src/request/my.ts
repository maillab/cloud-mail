import type { UserInfoVo } from '@entity/vo/user'
import type { UserPasswordDto } from '@entity/dto/user'
import http from '@/axios/index';

export function loginUserInfo() {
    return http.get<UserInfoVo>('/my/loginUserInfo')
}

export function resetPassword(password: string) {
    return http.put('/my/resetPassword', {password} satisfies UserPasswordDto)
}

export function userDelete() {
    return http.delete('/my/delete')
}

