import role from '../role';

// 角色选择器与发件配额查询。
export const roleOptionRow = {
	name: role.name,
	roleId: role.roleId,
	isDefault: role.isDefault
};

export const roleSendRow = {
	roleId: role.roleId,
	sendType: role.sendType,
	sendCount: role.sendCount
};
