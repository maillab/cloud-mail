import { defineStore } from 'pinia'

export const useSettingStore = defineStore('setting', {
    state: () => ({
        domainList: [],
        settings: {
            r2Domain: '',
            loginOpacity: 1.00,
        },
        lang: '',
        userTranslateEnabled: true,
    }),
    actions: {

    },
    persist: {
        pick: ['lang', 'userTranslateEnabled'],
    },
})
