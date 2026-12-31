import type { Account } from '@entity/account'
import type { AccountIdDto, UserAccountsDto } from '@entity/dto/account'
import type { UserAddDto, UserDeleteDto, UserIdDto, UserRestoreDto, UserSetPasswordDto, UserStatusDto, UserTypeDto } from '@entity/dto/user'
import type { UserVo } from '@entity/vo/user'
import type { PageVo } from '@entity/vo/common'
import type { UserQuery } from '@/types/user'
import http from '@/axios/index'

export function userList(params: UserQuery) {
    return http.get<PageVo<UserVo>>('/user/list', {params: {...params}})
}

export function userSetPwd(params: UserSetPasswordDto) {
    return http.put('/user/setPwd', params)
}

export function userSetStatus(params: UserStatusDto) {
    return http.put('/user/setStatus', params)
}

export function userSetType(params: UserTypeDto) {
    return http.put('/user/setType', params)
}

export function userDelete(userIds: UserDeleteDto['userIds']) {
    return http.delete('/user/delete', {params:{userIds: userIds + ''}})
}

export function userAdd(form: UserAddDto) {
    return http.post('/user/add', form)
}

export function userRestSendCount(userId: UserIdDto['userId']) {
    return http.put('/user/resetSendCount', {userId})
}

export function userRestore(userId: number, type: UserRestoreDto['type']) {
    return http.put('/user/restore', {userId, type} satisfies UserRestoreDto)
}

export function userAllAccount(userId: number, num: number, size: number) {
    return http.get<PageVo<Account>>('/user/allAccount', {params:{userId, num, size} satisfies UserAccountsDto})
}

export function userDeleteAccount(accountId: AccountIdDto['accountId']) {
    return http.delete('/user/deleteAccount', {params:{accountId}})
}
