import type { Account } from '../account';

// 新增账号后返回下一次操作是否需要验证。
export interface AccountVo extends Account {
	addVerifyOpen: boolean;
}
