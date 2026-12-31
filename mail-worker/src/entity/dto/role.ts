import type { Role, RoleInto } from '../role';

// 角色表单以数组提交域名、邮箱规则与权限。
export interface RoleAddDto extends Omit<RoleInto, 'banEmail' | 'availDomain'> {
	banEmail: string[];
	availDomain: string[];
	permIds: number[];
}

export interface RoleSetDto extends RoleAddDto {
	roleId: number;
}

export type RoleIdDto = Pick<Role, 'roleId'>;
