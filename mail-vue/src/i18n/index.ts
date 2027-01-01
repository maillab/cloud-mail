import { createI18n } from 'vue-i18n';
import en from './en'
import zh from './zh'
import zhTW from './zh-TW'
const i18n = createI18n({
    legacy: false,
    messages: {
        zh,
        'zh-TW': zhTW,
        en
    },
});

export default i18n;
