import {emailDetail} from '@/request/email.js'
import {folderList} from '@/request/folder.js'
import { defineStore } from 'pinia'
import { proxyEmailImages, sanitizeEmailHtml } from '@/utils/email-html.js'

const DETAIL_LIMIT = 50
const detailKey = (id, admin) => admin ? 'admin:' + id : 'mail:' + id

export const useEmailStore = defineStore('email', {
    state: () => ({
        // 正文和进行中的请求只保留在内存中。
        details: new Map(),
        detailRequests: new Map(),
        mailChange: null,
        folders: [],
        foldersLoaded: false,
        folderScrolls: {},
        mailboxSearches: {},
        starScroll: null,
        trashScroll: null,
        emailScroll: null,
        contentData: {
            email: null,
            delType: null,
            showStar: true,
            showReply: true,
            showUnread: false
        },
        sendScroll: null,
        searchParams: {
            text: '',
            type: 'subject',
            startDate: '',
            endDate: '',
        },
    }),
    persist: {
        pick: ['contentData'],
        omit: ['contentData.email.content', 'contentData.email.text', 'contentData.email.attList'],
    },
    actions: {
        mailboxSearch(key) {
            const searches = this.mailboxSearches
            const empty = {text: '', type: 'subject', startDate: '', endDate: ''}
            return {
                get searchParams() { return searches[key] ?? empty },
                setSearchParams(params) { searches[key] = params }
            }
        },
        async loadFolders() {
            const folders = await folderList()
            this.folders = folders
            this.foldersLoaded = true
        },
        setSearchParams(params) {
            this.searchParams = {
                ...this.searchParams,
                ...params,
            }
        },
        async loadDetail(emailId, admin = false) {
            const key = detailKey(emailId, admin)
            const cached = this.details.get(key)
            if (cached) {
                // 最近打开的邮件移到末尾，优先淘汰最久未访问的正文。
                this.details.delete(key)
                this.details.set(key, cached)
                return cached
            }
            const pending = this.detailRequests.get(key)
            if (pending) return pending.request

            const controller = new AbortController()
            const request = emailDetail(emailId, admin, controller.signal).then(detail => {
                // 切换账号或删除邮件后，丢弃尚未完成的旧请求。
                if (controller.signal.aborted) return null
                if (detail.content) {
                    detail.content = proxyEmailImages(sanitizeEmailHtml(detail.content), detail.emailId)
                }
                this.details.set(key, detail)
                if (this.details.size > DETAIL_LIMIT) this.details.delete(this.details.keys().next().value)
                return this.details.get(key)
            }).catch(error => {
                if (controller.signal.aborted) return null
                throw error
            }).finally(() => {
                if (this.detailRequests.get(key)?.request === request) this.detailRequests.delete(key)
            })
            this.detailRequests.set(key, {request, controller})
            return request
        },
        clearDetails() {
            this.details.clear()
            for (const {controller} of this.detailRequests.values()) controller.abort()
            this.detailRequests.clear()
        },
        removeDetails(ids) {
            for (const id of ids) {
                for (const key of [detailKey(id, false), detailKey(id, true)]) {
                    this.details.delete(key)
                    this.detailRequests.get(key)?.controller.abort()
                    this.detailRequests.delete(key)
                }
            }
        },
        updateCachedEmail(emailId, changes) {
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
