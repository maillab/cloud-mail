import type { Perm } from '../perm';
import type { Role } from '../role';

// 角色权限与可选角色。
export interface RoleVo extends Omit<Role, 'banEmail' | 'availDomain'> {
	banEmail: string[];
	availDomain: string[];
	permIds: number[];
}

export interface PermVo extends Perm {
	children: Perm[];
}

export type RoleOptionVo = Pick<Role, 'name' | 'roleId' | 'isDefault'>;
export type RoleSendVo = Pick<Role, 'roleId' | 'sendType' | 'sendCount'>;
