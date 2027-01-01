import type { RegKey } from '../reg-key';

// 注册码及关联角色。
export interface RegKeyVo extends RegKey {
	roleName: string;
}
