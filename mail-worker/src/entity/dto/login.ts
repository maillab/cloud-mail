import type { OAuth } from '../oauth';
import type { User } from '../user';

// 登录和注册使用的凭据与验证信息。
export interface LoginDto extends Pick<User, 'email' | 'password'> {
	token?: string;
}

export interface RegisterDto extends LoginDto {
	code?: string;
}

export interface OAuthLoginDto {
	code: string;
	redirectUri: string;
}

export interface OAuthBindDto extends Pick<OAuth, 'oauthUserId'>, Pick<User, 'email'> {
	code?: string;
}
