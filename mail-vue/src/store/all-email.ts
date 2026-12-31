import type { MailStatus, SearchParams } from '@/types/email'
import { defineStore } from 'pinia'

export const useAllEmailStore = defineStore('all-email', {
    state: () => ({
        searchParams: {
            text: '',
            type: 'subject',
            startDate: '',
            endDate: '',
            status: 'all' as MailStatus,
        },
    }),
    actions: {
        setSearchParams(params: SearchParams & { status?: MailStatus }) {
            this.searchParams = {
                ...this.searchParams,
                ...params,
            }
        },
    },
})
