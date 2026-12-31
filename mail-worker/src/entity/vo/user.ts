import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import type { Account } from '../account';
import type { userListRow } from '../row/user';
import type { Role } from '../role';
import type { User } from '../user';

// 用户资料与管理列表的关联信息。
export interface UserInfoVo extends Pick<User, 'userId' | 'email' | 'sendCount' | 'type'> {
	name: Account['name'];
	account: Account;
	permKeys: string[];
	role: Role | null | Pick<Role, 'name' | 'sendCount' | 'sendType' | 'accountCount' | 'folderCount'>;
}

export interface UserVo extends InferRow<typeof userListRow> {
	receiveEmailCount: number;
	sendEmailCount: number;
	accountCount: number;
	delReceiveEmailCount: number;
	delSendEmailCount: number;
	delAccountCount: number;
	sendAction: Partial<Pick<Role, 'sendType' | 'sendCount'>> & { hasPerm: boolean };
}
