import type { Setting } from '../setting';

// 后台设置允许按字段更新，过滤规则可由表单数组提交。
export interface SettingDto extends Partial<Omit<Setting, 'resendTokens' | 'emailPrefixFilter' | 'aiCodeFilter'>> {
	resendTokens?: Record<string, string>;
	emailPrefixFilter?: string | string[];
	aiCodeFilter?: string | string[];
}

export type BackgroundDto = Pick<Setting, 'background'>;
export type BlacklistDto = Pick<Setting, 'blackSubject' | 'blackContent' | 'blackFrom'>;
