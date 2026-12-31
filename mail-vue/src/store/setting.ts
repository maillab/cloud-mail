import { defineStore } from "pinia";
import type { SettingState } from "@/types/setting";
export const useSettingStore = defineStore("setting", {
  state: (): SettingState => ({
    domainList: [],
    settings: { r2Domain: "", loginOpacity: 1, background: "" },
    lang: "",
  }),
  persist: { pick: ["lang"] },
});
