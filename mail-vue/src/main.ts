import { useAccountStore } from "@/store/account";
import { useEmailStore } from "@/store/email";
import { createApp, watch } from "vue";
import App from "./App.vue";
import router from "./router";
import "./style.css";
import { init } from "@/init/init";
import { createPinia } from "pinia";
import piniaPersistedState from "pinia-plugin-persistedstate";
import "element-plus/theme-chalk/dark/css-vars.css";
import "nprogress/nprogress.css";
import perm from "@/perm/perm";
const pinia = createPinia().use(piniaPersistedState);
import i18n from "@/i18n/index";
const app = createApp(App).use(pinia);
await init();
watch(
  () => useAccountStore().currentAccountId,
  () => useEmailStore().clearDetails(),
  { flush: "sync" },
);
app.use(router).use(i18n).directive("perm", perm);
if (import.meta.env.DEV) (app.config as { devtools?: boolean }).devtools = true;

app.mount("#app");
