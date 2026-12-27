import {onDeactivated, onUnmounted} from 'vue'
import {ElMessage} from 'element-plus'
import {useEmailStore} from '@/store/email.js'

export function useMailDetail() {
    const store = useEmailStore()
    let version = 0
    let message
    let observer

    function alignMessage() {
        const main = document.querySelector('.layout > .main-container')
        const tip = document.querySelector('.el-message.message-detail:not(.el-message-fade-leave-active)')
        if (!main || !tip) return
        const update = () => {
            const {left, width} = main.getBoundingClientRect()
            tip.style.left = (left + width / 2) + 'px'
        }
        update()
        observer = new ResizeObserver(update)
        observer.observe(main)
    }

    function closeMessage() {
        observer?.disconnect()
        observer = null
        message?.close()
        message = null
    }

    function reset() {
        version++
        closeMessage()
    }

    onDeactivated(reset)
    onUnmounted(reset)

    // Only the most recent click in the active list can open a message.
    return async function readDetail(id, admin = false) {
        const current = ++version
        if (!store.cachedDetail(id, admin) && !message) {
            message = ElMessage({
                message: 'Loading...',
                plain: true,
                duration: 0,
                customClass: 'message-detail'
            })
            alignMessage()
        }
        try {
            const detail = await store.loadDetail(id, admin)
            return current === version ? detail : null
        } catch (error) {
            if (current === version) console.error(error)
            return null
        } finally {
            if (current === version) closeMessage()
        }
    }
}
