import {folderList} from '@/request/folder.js'
import { defineStore } from 'pinia'
import { proxyEmailImages, sanitizeEmailHtml } from '@/utils/email-html.js'

export const useEmailStore = defineStore('email', {
    state: () => ({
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
        detailMap: {},
        searchParams: {
            text: '',
            type: 'subject',
            startDate: '',
            endDate: '',
        },
    }),
    persist: {
        pick: ['contentData'],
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
        fetchList(request) {
            return request(0).then(data => {
                request(1).then(fullData => {
                    const list = Array.isArray(fullData) ? fullData : fullData?.list
                    this.applyFullList(list)
                }).catch(e => {
                    console.error(e)
                })
                return data
            })
        },
        applyFullList(list) {
            if (!list?.length) return
            const currentId = this.contentData.email?.emailId
            for (const item of list) {
                if (!item?.emailId) continue
                if (item.content) {
                    item.content = sanitizeEmailHtml(item.content)
                    item.content = proxyEmailImages(item.content, item.emailId)
                }
                if (!item.attList) item.attList = []
                // 正文返回前可能已切换已读状态或星标，保留当前邮件的本地操作。
                if (currentId === item.emailId) {
                    item.unread = this.contentData.email.unread ?? item.unread
                    item.isStar = this.contentData.email.isStar ?? item.isStar
                }
                this.detailMap[item.emailId] = item
                if (currentId && item.emailId === currentId) {
                    this.contentData.email = item
                }
            }
        },
        toContentEmail(email) {
            const id = email?.emailId
            if (id && this.detailMap[id]) {
                if (email.unread != null) this.detailMap[id].unread = email.unread
                if (email.isStar != null) this.detailMap[id].isStar = email.isStar
                return this.detailMap[id]
            }
            return {
                ...email,
                emailId: id || 0,
                content: '',
                text: '',
                attList: [],
                recipient: email?.recipient || '[]',
            }
        },
        // 同一封邮件的摘要、详情和各列表分别缓存，切换星标或标为已读时一并更新。
        updateCachedEmail(emailId, changes) {
            const detail = this.detailMap[emailId]
            if (detail) Object.assign(detail, changes)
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
