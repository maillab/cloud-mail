import { z } from 'zod';
import { userPasswordDto } from './user';

// 登录、注册及第三方授权。
const email = z.string().min(1);
const code = z.string().nullable().transform(value => value ?? undefined).optional();
export const loginDto = userPasswordDto.extend({
	email,
	token: code
});

export const registerDto = loginDto.extend({
	code
});

export const oauthLoginDto = z.object({
	code: z.string().min(1),
	redirectUri: z.string().min(1)
});

export const oauthBindDto = z.object({
	email,
	oauthUserId: z.string().min(1),
	code
});

export type LoginDto = z.infer<typeof loginDto>;
export type RegisterDto = z.infer<typeof registerDto>;
export type OAuthLoginDto = z.infer<typeof oauthLoginDto>;
export type OAuthBindDto = z.infer<typeof oauthBindDto>;
