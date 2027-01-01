import type { FolderRow } from '@/types/folder'
import type { EmailRow, MailForm } from '@/types/email'
import type { NoticeSettings } from '@/types/setting'
import { defineStore } from 'pinia'

interface Writer {
    open(): void
    openDraft(draft: MailForm): void
    openReply(email: EmailRow): void
    openForward(email: EmailRow): void
}


export const useUiStore = defineStore('ui', {
    state: () => ({
        asideShow: window.innerWidth > 1024,
        asideCollapse: false,
        // null 表示用户尚未选择，按当前页面决定是否展开。
        moreOpen: null as boolean | null,
        foldersOpen: null as boolean | null,
        folderEditor: { open: false, id: null as number | null, name: '', emailIds: [] as number[] },
        accountShow: false,
        accountPanel: false,
        backgroundLoading: true,
        changeNotice: 0,
        writerRef: null as Writer | null,
        changePreview: 0,
        previewData: {} as Partial<NoticeSettings>,
        key: 0,
        dark: false,
        asideCount: {
            email: 0,
            send: 0,
            sysEmail: 0
        }
    }),
    actions: {
        openFolderEditor(folder?: FolderRow | null, emailIds: number[] = []) {
            this.folderEditor = { open: true, id: folder?.folderId ?? null, name: folder?.name ?? '', emailIds }
        },
        showNotice() {
            this.changeNotice ++
        },
        previewNotice(data: NoticeSettings) {
            this.previewData = data
            this.changePreview ++
        },
        toggleAccountPanel() {
            this.accountPanel = !this.accountPanel
        },
        closeAccountPanel() {
            this.accountPanel = false
        }
    },
    persist: {
        pick: ['accountShow', 'dark', 'asideCollapse', 'moreOpen', 'foldersOpen'],
    },
})
