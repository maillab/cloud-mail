import {onDeactivated, onUnmounted} from 'vue'
import {ElMessage} from 'element-plus'
import {useEmailStore} from '@/store/email'

export function useMailDetail() {
    const store = useEmailStore()
    let version = 0
    let message: ReturnType<typeof ElMessage> | null = null
    let loadingTimer: ReturnType<typeof setTimeout> | undefined
    let observer: ResizeObserver | null = null

    function alignMessage() {
        const main = document.querySelector('.layout > .main-container')
        const tip = document.querySelector<HTMLElement>('.el-message.message-detail:not(.el-message-fade-leave-active)')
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
        clearTimeout(loadingTimer)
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
    return async function readDetail(id: number, admin = false) {
        const current = ++version
        closeMessage()
        if (!store.cachedDetail(id, admin)) {
            loadingTimer = setTimeout(() => {
                if (current !== version) return
                message = ElMessage({
                    message: 'Loading...',
                    plain: true,
                    duration: 0,
                    customClass: 'message-detail'
                })
                alignMessage()
            }, 500)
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
