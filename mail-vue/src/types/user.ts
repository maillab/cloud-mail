import type { AccountRow, UserRow } from "./api";

export type Language = "zh" | "en";

export interface UserInfo extends UserRow {
  account: AccountRow;
  permKeys: string[];
  role?: { sendType?: string; sendCount?: number | string } | null;
}

export interface WebsiteConfig {
  r2Domain: string;
  loginOpacity: number;
  domainList?: string[];
  title?: string;
  background?: string;
}

export interface SettingState {
  domainList: string[];
  settings: WebsiteConfig;
  lang: Language | "";
}
