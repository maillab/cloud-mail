import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { translateMail, MAIL_TIMEOUT_MS } from '@/request/translation.js'
import { useSettingStore } from '@/store/setting.js'
import { useEmailStore } from '@/store/email.js'

export function useTranslation(email) {
    const settings = useSettingStore()
    const store = useEmailStore()
    const { t } = useI18n()
    const config = computed(() => settings.settings.translation)
    const enabled = computed(() => Boolean(settings.settings.hasAi && config.value?.enabled))
    const target = ref('')
    const mode = ref('original')
    const data = shallowRef(null)
    const busy = ref(false)
    const error = ref('')
    const active = computed(() => mode.value !== 'original' && !data.value?.skipped ? data.value : null)
    let controller
    let deadline

    function cancel() {
        clearTimeout(deadline)
        controller?.abort()
        controller = null
        busy.value = false
    }

    async function translate(refresh = false, language = target.value) {
        if (!enabled.value || !email.value.emailId) return
        cancel()
        controller = new AbortController()
        const { signal } = controller
        target.value = language
        error.value = ''
        data.value = null
        mode.value = 'original'
        busy.value = true
        // Recover even if the transport never settles its promise.
        deadline = setTimeout(() => {
            if (signal.aborted) return
            cancel()
            error.value = t('tr.timeout')
        }, MAIL_TIMEOUT_MS)
        try {
            const result = await translateMail(store.contentData.delType === 'physics',
                Number(email.value.emailId), language, refresh, signal)
            if (signal.aborted) return
            data.value = result
            if (!result.skipped) mode.value = config.value.mode
        } catch (err) {
            if (signal.aborted) return
            const timedOut = ['ECONNABORTED', 'ETIMEDOUT', 504].includes(err?.code) || err?.response?.status === 504
            if (timedOut) error.value = t('tr.timeout')
            else error.value = typeof err?.code === 'number' && err.message ? err.message : t('tr.failed')
        } finally {
            if (!signal.aborted) {
                clearTimeout(deadline)
                controller = null
                busy.value = false
            }
        }
    }

    function toggle() {
        if (busy.value) cancel()
        else if (active.value) mode.value = 'original'
        else if (data.value && !data.value.skipped) mode.value = config.value.mode
        else translate(Boolean(data.value?.skipped))
    }

    watch([() => email.value.emailId, () => store.contentData.delType, enabled, config], () => {
        cancel()
        data.value = null
        error.value = ''
        mode.value = 'original'
        target.value = config.value?.target || 'zh-CN'
        if (enabled.value && config.value.auto && email.value.emailId) translate()
    }, { immediate: true })
    onUnmounted(cancel)
    return { cancel, enabled, target, mode, data, active, busy, error, translate, toggle }
}
