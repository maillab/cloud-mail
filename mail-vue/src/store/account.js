import { defineStore } from 'pinia'

export const useAccountStore = defineStore('account', {
    state: () => ({
        currentAccountId: 0,
        currentAccount: {},
        changeUserAccountName: ''
    }),
    persist: {
        pick: ['currentAccountId', 'currentAccount'],
    },
})