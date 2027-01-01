import type { Setting } from '../setting';

// 缓存、运行时设置和公开配置各自使用不同的字段范围。
export interface CachedSettingVo extends Omit<Setting, 'resendTokens'> {
	resendTokens: Record<string, string>;
	version: number;
	admin?: string;
}

export interface RuntimeSettingVo extends Omit<CachedSettingVo, 'emailPrefixFilter'> {
	emailPrefixFilter: string[];
	projectLink: boolean;
	domainList: string[];
}

export interface SettingVo extends Omit<RuntimeSettingVo, 's3AccessKey' | 's3SecretKey' | 'tgBotToken'> {
	s3AccessKey: string | null;
	s3SecretKey: string | null;
	tgBotToken: string | null;
	hasR2: boolean;
	hasCfEmail: boolean;
	regVerifyOpen: boolean;
	addVerifyOpen: boolean;
	loginVerifyOpen: boolean;
	storageType: 'S3' | 'R2' | 'KV';
}

export type WebsiteConfigVo = Pick<SettingVo,
	| 'register' | 'title' | 'manyEmail' | 'addEmail' | 'autoRefresh' | 'trashCleanDays'
	| 'addEmailVerify' | 'registerVerify' | 'loginVerify' | 'send' | 'r2Domain' | 'siteKey'
	| 'background' | 'loginOpacity' | 'domainList' | 'regKey' | 'regVerifyOpen' | 'addVerifyOpen'
	| 'loginVerifyOpen' | 'noticeTitle' | 'noticeContent' | 'noticeType' | 'noticeDuration'
	| 'noticePosition' | 'noticeWidth' | 'noticeOffset' | 'notice' | 'loginDomain'
	| 'linuxdoClientId' | 'linuxdoSwitch' | 'githubClientId' | 'githubSwitch'
	| 'googleClientId' | 'googleSwitch' | 'minEmailPrefix' | 'projectLink'
>;
