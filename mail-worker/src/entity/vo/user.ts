import type { Account } from '../account';
import type { OAuth } from '../oauth';
import type { Role } from '../role';
import type { User } from '../user';

// 用户资料与管理列表的关联信息。
export interface UserInfoVo extends Pick<User, 'userId' | 'email' | 'sendCount' | 'type'> {
	name: Account['name'];
	account: Account;
	permKeys: string[];
	role: Role | Pick<Role, 'name' | 'sendCount' | 'sendType' | 'accountCount' | 'folderCount'>;
}

export interface UserVo extends Omit<User, 'password' | 'salt'>, Pick<OAuth, 'username' | 'trustLevel' | 'avatar' | 'name' | 'platform'> {
	receiveEmailCount: number;
	sendEmailCount: number;
	accountCount: number;
	delReceiveEmailCount: number;
	delSendEmailCount: number;
	delAccountCount: number;
	sendAction: Partial<Pick<Role, 'sendType' | 'sendCount'>> & { hasPerm: boolean };
}
