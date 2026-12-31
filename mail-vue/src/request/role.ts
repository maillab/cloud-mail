import type { input } from 'zod'
import type { roleAddDto, RoleSetDto, RoleIdDto } from '@entity/dto/role'
import type { PermVo, RoleVo } from '@entity/vo/role'
import type { RoleOption } from '@/types/role'
import http from '@/axios/index';

export function roleAdd(params: input<typeof roleAddDto>) {
    return http.post('/role/add',params)
}

export function rolePermTree() {
    return http.get<PermVo[]>('/role/tree')
}

export function roleRoleList() {
    return http.get<RoleVo[]>('/role/list')
}

export function roleSet(params: RoleSetDto) {
    return http.put('/role/set',params)
}

export function roleDelete(roleId: RoleIdDto['roleId']) {
    return http.delete('/role/delete',{params:{roleId}})
}

export function roleSetDef(roleId: RoleIdDto['roleId']) {
    return http.put('/role/setDefault',{roleId})
}

export function roleSelectUse() {
    return http.get<RoleOption[]>('/role/selectUse')
}
