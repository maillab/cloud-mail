import {createApp} from 'vue';
import App from './App.vue';
import router from './router';
import { init } from '@/init/init.js';
import { createPinia } from 'pinia';
import piniaPersistedState from 'pinia-plugin-persistedstate';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'nprogress/nprogress.css';
import './style.css';
import './apple-glass.css';
import './assets/mail-icons.js';
import perm from "@/perm/perm.js";
import {useUiStore} from "@/store/ui.js";
import {syncTheme} from "@/utils/theme.js";
const pinia = createPinia().use(piniaPersistedState)
import i18n from "@/i18n/index.js";
const app = createApp(App).use(pinia)
app.onUnmount(syncTheme(useUiStore(pinia)))
await init()
app.use(router).use(i18n).directive('perm',perm)
app.config.devtools = true;

app.mount('#app');
