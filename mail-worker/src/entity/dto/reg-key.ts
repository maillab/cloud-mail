import type { RegKey, RegKeyInto } from '../reg-key';

// 注册码创建、筛选与批量删除。
export type RegKeyAddDto = Pick<RegKeyInto, 'code' | 'roleId' | 'count' | 'expireTime'>;
export type RegKeyListDto = Partial<Pick<RegKey, 'code'>>;
export type RegKeyHistoryDto = Pick<RegKey, 'regKeyId'>;
export interface RegKeyDeleteDto {
	regKeyIds: string;
}
