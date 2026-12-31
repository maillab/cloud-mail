import type { Account } from '@entity/account'
import { defineStore } from "pinia";
export const useAccountStore = defineStore("account", {
  state: () => ({
    currentAccountId: 0,
    currentAccount: null as Account | null,
  }),
});
