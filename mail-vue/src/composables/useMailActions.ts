import type {EmailRow, ReadFlag} from '@/types/email'
import type {RemovalAction} from '@/store/email'
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {ElMessage, ElMessageBox} from 'element-plus'
import {emailMove, emailRestore} from '@/request/email'
import {useEmailStore} from '@/store/email'

const successMessages = {
    move: 'movedToTrash',
    restore: 'restoreSuccessMsg',
    trashDelete: 'delSuccessMsg',
    physics: 'delSuccessMsg',
}

// 列表和详情页共用邮件操作流程，每个组件实例单独防止重复提交。
export function useMailActions() {
    const store = useEmailStore()
    const {t} = useI18n()
    const pending = ref<RemovalAction | 'moveToFolder' | null>(null)
    const moving = computed(() => pending.value === 'moveToFolder')

    // 传入 confirmKey 时先确认。取消或重复点击返回 false，详情页据此决定是否返回列表。
    async function changeMail(action: RemovalAction, ids: number[], request: (ids: number[]) => Promise<unknown>, confirmKey?: string, onStart?: () => void) {
        if (pending.value || !ids.length) return false
        let started = false
        pending.value = action
        try {
            if (confirmKey) {
                const confirmed = await ElMessageBox.confirm(t(confirmKey), {
                    confirmButtonText: t('confirm'),
                    cancelButtonText: t('cancel'),
                    type: 'warning'
                }).catch(() => false)
                if (!confirmed) return false
            }
            if (ids.some(id => store.pendingRemovals.has(id) || store.pendingMoves.has(id))) return false
            for (const id of ids) store.pendingRemovals.set(id, action)
            started = true
            pending.value = null
            onStart?.()
            try {
                await request(ids)
            } catch {
                return false
            }
            store.removeDetails(ids)
            store.mailChange = {action, ids}
            ElMessage({message: t(successMessages[action]), type: 'success', plain: true})
            return true
        } finally {
            if (started) {
                for (const id of ids) store.pendingRemovals.delete(id)
            } else {
                pending.value = null
            }
        }
    }

    // 单封和批量恢复共用同一接口，列表根据恢复事件重新查询邮件归属。
    function restoreMail(ids: number[], onStart?: () => void) {
        return changeMail('restore', ids, emailRestore, undefined, onStart)
    }

    function readState(item: EmailRow) {
        return store.pendingReads.get(item.emailId) ?? item.unread
    }

    function currentFolder(item: EmailRow) {
        return store.pendingMoves.get(item.emailId) ?? item.folderId
    }

    async function setReadState(ids: number[], unread: ReadFlag, request: (ids: number[], unread: ReadFlag) => Promise<unknown>) {
        if (!ids.length || ids.some(id => store.pendingReads.has(id))) return false
        for (const id of ids) store.pendingReads.set(id, unread)
        try {
            await request(ids, unread)
            for (const id of ids) store.updateCachedEmail(id, {unread})
            store.mailChange = {action: 'read', ids, unread}
            return true
        } catch {
            return false
        } finally {
            for (const id of ids) store.pendingReads.delete(id)
        }
    }

    async function moveMessages(folderId: number, ids: number[], folderName?: string, onStart?: () => void) {
        if (pending.value || !ids.length) return false
        if (ids.some(id => store.pendingMoves.has(id) || store.pendingRemovals.has(id))) return false
        pending.value = 'moveToFolder'
        for (const id of ids) store.pendingMoves.set(id, folderId)
        try {
            const name = folderName ?? store.folders.find(folder => folder.folderId === folderId)?.name
            onStart?.()
            const moved = await emailMove(ids, folderId).catch(() => [])
            if (!moved.length) return false
            for (const id of moved) store.updateCachedEmail(id, {folderId})
            store.mailChange = {action: 'moveToFolder', ids: moved, folderId}
            const message = name ? t('movedToFolder', {name}) : t('movedMail')
            ElMessage({message, type: 'success', plain: true})
            return true
        } finally {
            for (const id of ids) store.pendingMoves.delete(id)
            pending.value = null
        }
    }

    return {changeMail, restoreMail, moveMessages, moving, readState, currentFolder, setReadState}
}
