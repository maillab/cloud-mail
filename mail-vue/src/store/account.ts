import { defineStore } from "pinia";
import type { AccountRow } from "@/types/api";
export const useAccountStore = defineStore("account", {
  state: () => ({
    currentAccountId: 0,
    currentAccount: null as AccountRow | null,
  }),
});
