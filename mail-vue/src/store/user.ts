import { roleConst } from '@entity-const'
import { defineStore } from "pinia";
import { loginUserInfo } from "@/request/my";
import type { UserInfoVo } from "@entity/vo/user";
export const useUserStore = defineStore("user", {
  state: () => ({ user: null as UserInfoVo | null, refreshList: 0 }),
  getters: {
    canSendEmail: (state) => {
      const keys = state.user?.permKeys ?? [];
      return (
        state.user?.role?.sendType !== roleConst.sendType.BAN &&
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
