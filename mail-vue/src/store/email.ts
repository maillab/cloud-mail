import type { EmailDetailVo } from '@entity/vo/email'
import type { EmailRow, LatestEmail, ReadFlag, SearchParams } from '@/types/email'
import type { FolderRow } from '@/types/folder'
import {emailMessage} from '@/request/email'
import {folderList} from '@/request/folder'
import { defineStore } from 'pinia'
import { proxyEmailImages } from '@/utils/email-html'

export type RemovalAction = 'move' | 'restore' | 'trashDelete' | 'physics'
type MailChange =
    | { action: RemovalAction; ids: number[] }
    | { action: 'read'; ids: number[]; unread: ReadFlag }
    | { action: 'moveToFolder'; ids: number[]; folderId: number }

export interface MailScroll {
    emailList: EmailRow[]
    firstLoad: boolean
    loading: boolean
    latestEmail?: LatestEmail | null
    refreshList(): void
    addItem(email: EmailRow): void
    deleteEmail(ids: number[]): void
}

interface DetailRequest {
    request: Promise<EmailDetailVo | null>
    controller: AbortController
    prefetch: boolean
}

const DETAIL_LIMIT = 50
const detailKey = (id: number, admin: boolean) => admin ? 'admin:' + id : 'mail:' + id

export const useEmailStore = defineStore('email', {
    state: () => ({
        currentDetail: null as {key: string; userId: number; email: EmailDetailVo} | null,
        details: new Map<string, EmailDetailVo>(),
        detailRequests: new Map<string, DetailRequest>(),
        mailChange: null as MailChange | null,
        pendingRemovals: new Map<number, RemovalAction>(),
        pendingReads: new Map<number, ReadFlag>(),
        pendingMoves: new Map<number, number>(),
        folders: [] as FolderRow[],
        foldersLoaded: false,
        folderScrolls: {} as Record<number, MailScroll | null>,
        mailboxSearches: {} as Record<string, Required<SearchParams>>,
        starScroll: null as MailScroll | null,
        trashScroll: null as MailScroll | null,
        emailScroll: null as MailScroll | null,
        contentData: {
            email: null as EmailRow | null,
            delType: null as 'logic' | 'physics' | 'trash' | null,
            showStar: true,
            showReply: true,
            showUnread: false
        },
        sendScroll: null as MailScroll | null,
        searchParams: {
            text: '',
            type: 'subject',
            startDate: '',
            endDate: '',
        },
    }),
    persist: {
        pick: ['contentData', 'currentDetail'],
        omit: ['contentData.email.content', 'contentData.email.text', 'contentData.email.attList'],
    },
    actions: {
        mailboxSearch(key: string) {
            const searches = this.mailboxSearches
            const empty = {text: '', type: 'subject', startDate: '', endDate: ''}
            return {
                get searchParams() { return searches[key] ?? empty },
                setSearchParams(params: Required<SearchParams>) { searches[key] = params }
            }
        },
        async loadFolders() {
            const folders = await folderList()
            this.folders = folders
            this.foldersLoaded = true
        },
        setSearchParams(params: SearchParams) {
            this.searchParams = {
                ...this.searchParams,
                ...params,
            }
        },
        // Persist only the open message. Restore it into the memory cache on reload.
        openDetail(emailId: number | undefined, admin: boolean, userId?: number) {
            if (!emailId || !userId) return
            const key = detailKey(emailId, admin)
            const saved = this.currentDetail
            let detail = this.details.get(key)
            if (!detail && saved?.userId === userId && saved.key === key) {
                detail = saved.email
                this.details.set(key, detail)
            }
            this.currentDetail = detail ? {key, userId, email: detail} : null
            return detail
        },
        cachedDetail(emailId: number, admin = false) {
            return this.details.get(detailKey(emailId, admin))
        },
        async loadDetail(emailId: number, admin = false, prefetch = false): Promise<EmailDetailVo | null> {
            const key = detailKey(emailId, admin)
            const cached = this.details.get(key)
            if (cached) {
                // 最近打开的邮件移到末尾，优先淘汰最久未访问的正文。
                this.details.delete(key)
                this.details.set(key, cached)
                return cached
            }
            const pending = this.detailRequests.get(key)
            if (pending) {
                // Retry a failed silent prefetch normally if the user has since clicked.
                if (pending.prefetch && !prefetch) {
                    return pending.request.catch(() => this.loadDetail(emailId, admin))
                }
                return pending.request
            }

            const controller = new AbortController()
            const request = emailMessage(emailId, admin, controller.signal, prefetch).then(detail => {
                // 切换账号或删除邮件后，丢弃尚未完成的旧请求。
                if (controller.signal.aborted) return null
                if (detail.content) {
                    // 缓存的 HTML 尚未清理，展示或引用到编辑器时再清理。
                    detail.content = proxyEmailImages(detail.content, detail.emailId)
                }
                this.details.set(key, detail)
                if (this.details.size > DETAIL_LIMIT) {
                    const oldest = this.details.keys().next()
                    if (!oldest.done) this.details.delete(oldest.value)
                }
                return this.details.get(key) ?? null
            }).catch(error => {
                if (controller.signal.aborted) return null
                throw error
            }).finally(() => {
                if (this.detailRequests.get(key)?.request === request) this.detailRequests.delete(key)
            })
            this.detailRequests.set(key, {request, controller, prefetch})
            return request
        },
        clearDetails() {
            this.currentDetail = null
            this.details.clear()
            for (const {controller} of this.detailRequests.values()) controller.abort()
            this.detailRequests.clear()
        },
        removeDetails(ids: number[]) {
            for (const id of ids) {
                for (const key of [detailKey(id, false), detailKey(id, true)]) {
                    if (this.currentDetail?.key === key) this.currentDetail = null
                    this.details.delete(key)
                    this.detailRequests.get(key)?.controller.abort()
                    this.detailRequests.delete(key)
                }
            }
        },
        updateCachedEmail(emailId: number, changes: Partial<EmailRow>) {
            for (const admin of [false, true]) {
                const detail = this.details.get(detailKey(emailId, admin))
                if (detail) Object.assign(detail, changes)
            }
            if (this.contentData.email?.emailId === emailId) Object.assign(this.contentData.email, changes)
            const scrolls = [this.emailScroll, this.starScroll, this.sendScroll, this.trashScroll, ...Object.values(this.folderScrolls)]
            for (const scroll of scrolls) {
                const list = scroll?.emailList
                if (!list?.length) continue
                const item = list.find(e => e.emailId === emailId)
                if (item) Object.assign(item, changes)
            }
        },
    },
})
