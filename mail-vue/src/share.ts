import { createApp } from 'vue'
import i18n from './i18n'
import SharedInbox from './views/inbox-share/reader.vue'

// Keep this entry independent of the signed-in app, analytics, session store and third-party scripts.
const lang = navigator.language.startsWith('zh') ? 'zh' : 'en'
document.documentElement.lang = lang
i18n.global.locale.value = lang
document.title = i18n.global.t('shareReadOnly')
createApp(SharedInbox).use(i18n).mount('#app')
