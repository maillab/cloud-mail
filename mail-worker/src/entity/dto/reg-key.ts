import { z } from 'zod';
import { id, ids } from './common';

// 注册码。
export const regKeyAddDto = z.object({
	code: z.string().min(1),
	roleId: id,
	count: id,
	expireTime: z.string().min(1)
});

export const regKeyListDto = z.object({
	code: z.string().optional()
});

export const regKeyHistoryDto = z.object({
	regKeyId: id
});

export const regKeyDeleteDto = z.object({
	regKeyIds: ids
});

export type RegKeyAddDto = z.infer<typeof regKeyAddDto>;
export type RegKeyListDto = z.infer<typeof regKeyListDto>;
export type RegKeyHistoryDto = z.infer<typeof regKeyHistoryDto>;
export type RegKeyDeleteDto = z.infer<typeof regKeyDeleteDto>;
