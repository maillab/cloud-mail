import { useUserStore } from "@/store/user";
import { useSettingStore } from "@/store/setting";
import { useAccountStore } from "@/store/account";
import { useEmailStore } from "@/store/email";
import { loginUserInfo } from "@/request/my";
import { permsToRouter } from "@/perm/perm";
import router from "@/router";
import { websiteConfig } from "@/request/setting";
import i18n from "@/i18n/index";

export async function init() {
  document.title = "\u200B";

  const settingStore = useSettingStore();

  const token = localStorage.getItem("token");
  if (!settingStore.lang) {
    let lang = navigator.language.split("-")[0];
    lang = lang === "zh" ? "zh" : "en";
    settingStore.lang = lang as "zh" | "en";
  }

  i18n.global.locale.value = settingStore.lang;

  const [setting] = await Promise.all([
    websiteConfig(),
    token ? initUser().catch((error) => console.error(error)) : null,
  ]);
  settingStore.settings = setting;
  settingStore.domainList = setting.domainList ?? [];
  document.title = setting.title ?? "";
}

export async function initUser() {
  const emailStore = useEmailStore();
  const accountStore = useAccountStore();
  emailStore.folders = [];
  emailStore.foldersLoaded = false;
  const [user] = await Promise.all([
    loginUserInfo(),
    emailStore.loadFolders().catch((error) => console.error(error)),
  ]);
  accountStore.currentAccountId = user.account.accountId;
  accountStore.currentAccount = user.account;
  useUserStore().user = user;
  for (const route of permsToRouter(user.permKeys)) {
    router.addRoute("layout", route);
  }
}
