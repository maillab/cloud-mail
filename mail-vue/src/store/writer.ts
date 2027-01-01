import { defineStore } from 'pinia'

type WriterIntent = 'new' | 'reply' | 'forward' | 'draft'

type WriterState = {
    sendRecipientRecord: string[]
    open: boolean
    minimized: boolean
    expanded: boolean
    intent: WriterIntent | null
    intentPayload: any
}

export const useWriterStore = defineStore('writer', {
    state: (): WriterState => ({
        sendRecipientRecord: [] as string[],
        // Window state stays in memory so minimizing never unmounts a draft.
        open: false,
        minimized: false,
        expanded: false,
        // 打开时要执行的动作，'new' | 'reply' | 'forward' | 'draft'
        intent: null,
        intentPayload: null
    }),
    actions: {
        startNew() {
            if (this.open) {
                this.minimized = false
                return
            }
            this.restoreWindow()
            this.intent = 'new'
            this.intentPayload = null
            this.open = true
        },
        startReply(email: any) {
            this.restoreWindow()
            this.intent = 'reply'
            this.intentPayload = email
            this.open = true
        },
        startForward(email: any) {
            this.restoreWindow()
            this.intent = 'forward'
            this.intentPayload = email
            this.open = true
        },
        startDraft(draft: any) {
            this.restoreWindow()
            this.intent = 'draft'
            this.intentPayload = draft
            this.open = true
        },
        closeCompose() {
            this.open = false
            this.restoreWindow()
            this.intent = null
            this.intentPayload = null
        },
        clearIntent() {
            this.intent = null
            this.intentPayload = null
        },
        restoreWindow() {
            this.minimized = false
            this.expanded = false
        },
        toggleMinimized() {
            this.minimized = !this.minimized
        },
        toggleExpanded() {
            this.minimized = false
            this.expanded = !this.expanded
        }
    },
    persist: {
        pick: ['sendRecipientRecord'],
    },
})
