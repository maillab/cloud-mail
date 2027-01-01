import { defineStore } from 'pinia'

export const useWriterStore = defineStore('writer', {
    state: () => ({
        sendRecipientRecord: [] as string[]
    }),
    persist: {
        pick: ['sendRecipientRecord'],
    },
})
