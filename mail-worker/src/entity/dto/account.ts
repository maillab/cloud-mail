import { z } from 'zod';
import { cursor, id, integer, pageDto, pageSize } from './common';

// 邮箱列表游标和账号维护。
export const accountListDto = z.object({
	accountId: cursor.default(0),
	size: pageSize(30),
	lastSort: integer.default(9999999999)
});

export const userAccountsDto = pageDto.extend({
	userId: id,
	size: pageSize(30)
});

export const accountAddDto = z.object({
	email: z.string().min(1),
	token: z.string().nullable().transform(value => value ?? undefined).optional()
});

export const accountIdDto = z.object({
	accountId: id
});

export const accountNameDto = accountIdDto.extend({
	name: z.string()
});

export type AccountListDto = z.infer<typeof accountListDto>;
export type UserAccountsDto = z.infer<typeof userAccountsDto>;
export type AccountAddDto = z.infer<typeof accountAddDto>;
export type AccountIdDto = z.infer<typeof accountIdDto>;
export type AccountNameDto = z.infer<typeof accountNameDto>;
