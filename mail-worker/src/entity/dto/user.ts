import type { User } from '../user';
import type { QueryNumber, PageDto } from './common';

// 用户管理与密码变更。
export type UserAddDto = Pick<User, 'email' | 'password' | 'type'>;
export type UserPasswordDto = Pick<User, 'password'>;
export type UserSetPasswordDto = Pick<User, 'userId' | 'password'>;
export type UserStatusDto = Pick<User, 'userId' | 'status'>;
export type UserTypeDto = Pick<User, 'userId' | 'type'>;
export type UserIdDto = Pick<User, 'userId'>;

export interface UserDeleteDto {
	userIds: string;
}

export interface UserListDto extends PageDto {
	email?: string;
	timeSort?: QueryNumber;
	status?: QueryNumber;
	isDel?: QueryNumber;
}
