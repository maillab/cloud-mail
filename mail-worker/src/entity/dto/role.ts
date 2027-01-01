import { z } from 'zod';
import { cursor, flag, id, integer } from './common';

// 表单只接受可编辑字段，角色归属由后端决定。
export const roleIdDto = z.object({
	roleId: id
});
const roleFields = z.object({
	name: z.string().min(1),
	description: z.string().nullish(),
	banEmail: z.array(z.string()),
	banEmailType: flag.optional(),
	availDomain: z.array(z.string()),
	permIds: z.array(id),
	sort: integer.nullish(),
	sendCount: cursor.nullish(),
	sendType: z.string().nullish(),
	accountCount: cursor.nullish(),
	folderCount: cursor.optional()
});

export const roleAddDto = roleFields.extend({
	key: z.string().default(''),
	isDefault: flag.optional()
});

export const roleSetDto = roleFields.extend({
	roleId: id,
	isDefault: flag.optional()
});

export type RoleIdDto = z.infer<typeof roleIdDto>;
export type RoleAddDto = z.infer<typeof roleAddDto>;
export type RoleSetDto = z.infer<typeof roleSetDto>;
