import { z } from 'zod';
import { timeSortConst, userConst } from '../../const/entity-const';
import { flag, id, ids, integer, pageDto } from './common';

// 管理员设置角色与恢复用户使用不同的 type 取值。
export const userIdDto = z.object({
	userId: id
});

export const userPasswordDto = z.object({
	password: z.string().min(1)
});

export const userAddDto = userPasswordDto.extend({
	email: z.string().min(1),
	type: id.optional()
});

export const userSetPasswordDto = userIdDto.extend(userPasswordDto.shape);

export const userStatusDto = userIdDto.extend({
	status: flag
});

export const userTypeDto = userIdDto.extend({
	type: id
});

export const userRestoreDto = userIdDto.extend({
	type: flag.default(userConst.restoreType.USER_ONLY)
});

export const userDeleteDto = z.object({
	userIds: ids
});

export const userListDto = pageDto.extend({
	email: z.string().optional(),
	timeSort: flag.default(timeSortConst.DESC),
	status: integer.pipe(z.int().min(-1).max(1)).default(-1),
	isDel: flag.optional()
});

export type UserIdDto = z.infer<typeof userIdDto>;
export type UserPasswordDto = z.infer<typeof userPasswordDto>;
export type UserAddDto = z.infer<typeof userAddDto>;
export type UserSetPasswordDto = z.infer<typeof userSetPasswordDto>;
export type UserStatusDto = z.infer<typeof userStatusDto>;
export type UserTypeDto = z.infer<typeof userTypeDto>;
export type UserRestoreDto = z.infer<typeof userRestoreDto>;
export type UserDeleteDto = z.infer<typeof userDeleteDto>;
export type UserListDto = z.infer<typeof userListDto>;
