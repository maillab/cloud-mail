import {useAccountStore} from '@/store/account.js'
import {useEmailStore} from '@/store/email.js'
import {createApp, watch} from 'vue';
import App from './App.vue';
import router from './router';
import './style.css';
import { init } from '@/init/init.js';
import { createPinia } from 'pinia';
import piniaPersistedState from 'pinia-plugin-persistedstate';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'nprogress/nprogress.css';
import perm from "@/perm/perm.js";
import i18n from "@/i18n/index.js";
const pinia = createPinia().use(piniaPersistedState)

const legacyUi = localStorage.getItem('ui')
if (legacyUi) {
  try {
    const uiState = JSON.parse(legacyUi)
    if (uiState.mode === undefined && 'dark' in uiState) {
      uiState.mode = uiState.dark ? 'dark' : 'light'
      delete uiState.dark
      localStorage.setItem('ui', JSON.stringify(uiState))
    }
  } catch (e) {
    localStorage.removeItem('ui')
  }
}
const app = createApp(App).use(pinia)
await init()
watch(() => useAccountStore().currentAccountId, () => useEmailStore().clearDetails(), {flush: 'sync'})
app.use(router).use(i18n).directive('perm',perm)
app.config.devtools = true;

app.mount('#app');
