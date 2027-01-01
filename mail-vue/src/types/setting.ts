import type { input } from "zod";
import type { settingDto } from "@entity/dto/setting";
import type { SettingVo } from "@entity/vo/setting";

export type Language = "zh" | "zh-TW" | "en";
export type NoticeSettings = Pick<SettingVo, Extract<keyof SettingVo, `notice${string}`>>;

// 筛选项在服务端校验时才会从数组转换为字符串。
export type SettingUpdate = input<typeof settingDto>;

export interface SettingState {
  domainList: SettingVo["domainList"];
  settings: Partial<SettingVo>;
  lang: Language;
}
