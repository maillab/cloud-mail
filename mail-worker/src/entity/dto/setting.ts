import { z } from 'zod';
import { createUpdateSchema } from 'drizzle-zod';
import { settingConst } from '../../const/entity-const';
import { setting } from '../setting';
import { integer } from './common';

// 设置支持局部更新。筛选规则在进入 Service 之前转为表中使用的逗号列表。
const filters = z.union([z.string(), z.array(z.string()).transform(items => items.join(','))]);

export const settingDto = createUpdateSchema(setting).extend({
	loginOpacity: z.number().nullable().optional(),
	resendTokens: z.record(z.string(), z.string()).optional(),
	emailPrefixFilter: filters.optional(),
	aiCodeFilter: filters.optional(),
	autoRefresh: integer.transform(value =>
		value === settingConst.autoRefresh.CLOSE ? settingConst.autoRefresh.CLOSE : settingConst.autoRefresh.OPEN
	).optional(),
	loginVerifyCount: integer.transform(value => Math.max(1, value)).optional()
}).refine(value => Object.keys(value).length > 0);

export const backgroundDto = z.object({
	background: z.string().nullable()
});

export const blacklistDto = z.object({
	blackSubject: filters,
	blackContent: filters,
	blackFrom: filters
});

export type SettingDto = z.infer<typeof settingDto>;
export type BackgroundDto = z.infer<typeof backgroundDto>;
export type BlacklistDto = z.infer<typeof blacklistDto>;
