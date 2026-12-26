import { defineStore } from 'pinia'
import { detectLocale } from '../i18n/locale.js'

export const useSettingStore = defineStore('setting', {
    state: () => ({
        domainList: [],
        settings: {
            r2Domain: '',
            loginOpacity: 1.00,
        },
        lang: detectLocale(navigator.language),
    }),
})
