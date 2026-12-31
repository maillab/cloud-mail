import type { OAuthBindDto, OAuthLoginDto } from '@entity/dto/login'
import type { OAuthLoginVo } from '@entity/vo/login'
import http from '@/axios/index';

export function oauthLinuxDoLogin(code: string, redirectUri: string) {
    return http.post<OAuthLoginVo>('/oauth/linuxDo/login',{code, redirectUri} satisfies OAuthLoginDto)
}

export function oauthGithubLogin(code: string, redirectUri: string) {
    return http.post<OAuthLoginVo>('/oauth/github/login',{code, redirectUri} satisfies OAuthLoginDto)
}

export function oauthGoogleLogin(code: string, redirectUri: string) {
    return http.post<OAuthLoginVo>('/oauth/google/login',{code, redirectUri} satisfies OAuthLoginDto)
}

export function oauthBindUser(form: OAuthBindDto) {
    return http.put<OAuthLoginVo>('/oauth/bindUser', form)
}
