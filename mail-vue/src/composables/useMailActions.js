import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {ElMessage, ElMessageBox} from 'element-plus'
import {emailMove, emailRestore} from '@/request/email.js'
import {useEmailStore} from '@/store/email.js'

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
    const pending = ref(null)
    const moving = computed(() => pending.value === 'moveToFolder')

    // 传入 confirmKey 时先确认。取消或重复点击返回 false，详情页据此决定是否返回列表。
    async function changeMail(action, ids, request, confirmKey) {
        if (pending.value || !ids.length) return false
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
            await request(ids)
            // 请求成功后再通知缓存的列表，避免操作失败时邮件提前从界面消失。
            store.removeDetails(ids)
            store.mailChange = {action, ids}
            ElMessage({message: t(successMessages[action]), type: 'success', plain: true})
            return true
        } finally {
            pending.value = null
        }
    }

    // 单封和批量恢复共用同一接口，列表根据恢复事件重新查询邮件归属。
    function restoreMail(ids) {
        return changeMail('restore', ids, emailRestore)
    }

    async function moveMessages(folderId, ids, folderName) {
        if (pending.value || !ids.length) return false
        pending.value = 'moveToFolder'
        try {
            const name = folderName ?? store.folders.find(folder => folder.folderId === folderId)?.name
            const moved = await emailMove(ids, folderId)
            if (!moved.length) return false
            for (const id of moved) store.updateCachedEmail(id, {folderId})
            store.mailChange = {action: 'moveToFolder', ids: moved, folderId}
            const message = name ? t('movedToFolder', {name}) : t('movedMail')
            ElMessage({message, type: 'success', plain: true})
            return true
        } finally {
            pending.value = null
        }
    }

    return {changeMail, restoreMail, moveMessages, moving}
}
