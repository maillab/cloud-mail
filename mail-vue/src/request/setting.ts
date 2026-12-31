import type { BackgroundDto, BlacklistDto } from '@entity/dto/setting'
import type { SettingVo, WebsiteConfigVo } from '@entity/vo/setting'
import type { SettingUpdate } from '@/types/setting'
import http from '@/axios/index';

export function settingSet(setting: SettingUpdate) {
    return http.put('/setting/set', setting)
}

export function settingQuery() {
    return http.get<SettingVo>('/setting/query')
}

export function websiteConfig() {
    return http.get<WebsiteConfigVo>('/setting/websiteConfig')
}

export function setBackground(background: string) {
    return http.put<BackgroundDto['background']>('/setting/setBackground',{background} satisfies BackgroundDto)
}

export function deleteBackground() {
    return http.delete('/setting/deleteBackground')
}

export function setBlackList(params: BlacklistDto) {
    return http.put<SettingVo>('/setting/setBlacklist', params)
}