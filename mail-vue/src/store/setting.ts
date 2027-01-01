import { defineStore } from "pinia";
import type { SettingState } from "@/types/setting";
import { detectLocale } from "../i18n/locale";
export const useSettingStore = defineStore("setting", {
  state: (): SettingState => ({
    domainList: [],
    settings: { r2Domain: "", loginOpacity: 1, background: "" },
    lang: detectLocale(navigator.language),
  }),
});
