import type { OAuthInto, OAuth } from '../oauth';
import type { User } from '../user';

// 登录、注册和会话查询结果。
export interface LoginVo {
	token: string;
}

export interface OAuthLoginVo {
	userInfo: OAuth;
	token: string | null;
}

export interface RegisterVo {
	regVerifyOpen: boolean;
}

export interface AuthInfoVo {
	authInfo: {
		tokens: string[];
		user: Omit<User, 'password' | 'salt'>;
		refreshTime: string;
	} | null;
	permKeys?: string[];
}

// 第三方授权服务返回的原始字段。
export interface OAuthTokenVo {
	access_token: string;
	error?: string;
	error_description?: string;
}

export interface OAuthProfileVo extends OAuthInto {
	id?: number;
	trust_level?: number;
	avatar_url?: string;
	login?: string;
	sub?: string;
	email?: string;
	picture?: string;
}
