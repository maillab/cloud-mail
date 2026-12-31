import { defineStore } from "pinia";
import { loginUserInfo } from "@/request/my";
import type { UserInfo } from "@/types/user";
export const useUserStore = defineStore("user", {
  state: () => ({ user: null as UserInfo | null, refreshList: 0 }),
  getters: {
    canSendEmail: (state) => {
      const keys = state.user?.permKeys ?? [];
      return (
        state.user?.role?.sendType !== "ban" &&
        (keys.includes("*") || keys.includes("email:send"))
      );
    },
  },
  actions: {
    refreshUserList() {
      loginUserInfo().then(() => this.refreshList++);
    },
    refreshUserInfo() {
      loginUserInfo().then((user) => {
        this.user = user;
      });
    },
  },
});
