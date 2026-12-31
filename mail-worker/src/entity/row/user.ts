import { getTableColumns } from 'drizzle-orm';
import user from '../user';
import { oauth } from '../oauth';

// 邮箱和邮件按用户分组后的计数。
export interface UserCountRow {
	userId: number;
	count: number;
}

// 用户列表查询不读取密码和盐值。
const { password, salt, ...profileColumns } = getTableColumns(user);

export const userListRow = {
	...profileColumns,
	username: oauth.username,
	trustLevel: oauth.trustLevel,
	avatar: oauth.avatar,
	name: oauth.name,
	platform: oauth.platform
};

export const regKeyUserRow = {
	email: user.email,
	createTime: user.createTime
};
