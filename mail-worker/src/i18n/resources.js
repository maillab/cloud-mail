import i18next from 'i18next';
import zh from './zh.js';
import zhTW from './zh-TW.js';
import en from './en.js';

i18next.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: {
        en: {translation: en},
        zh: {translation: zh},
        'zh-TW': {translation: zhTW},
    },
});

export default i18next;
