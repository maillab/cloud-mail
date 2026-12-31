import type { Account } from '../account';
import type { QueryNumber, PageDto } from './common';

// 邮箱账号查询与维护。
export interface AccountAddDto extends Pick<Account, 'email'> {
	token?: string;
}

export interface AccountListDto {
	accountId?: QueryNumber;
	size?: QueryNumber;
	lastSort?: QueryNumber;
}

export interface UserAccountsDto extends PageDto {
	userId: QueryNumber;
}

export type AccountIdDto = Pick<Account, 'accountId'>;
export type AccountNameDto = Pick<Account, 'accountId' | 'name'>;
