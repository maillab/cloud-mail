import { createI18n } from 'vue-i18n';
import en from './en.js'
import vi from './vi'
import zh from './zh.js'
const i18n = createI18n({
    legacy: false,
    messages: {
        zh,
        en,
        vi
    },
});

export default i18n;
