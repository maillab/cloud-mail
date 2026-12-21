import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { translateMail } from '@/request/translation.js'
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

    async function translate(refresh = false, language = target.value) {
        if (!enabled.value || !email.value.emailId) return
        controller?.abort()
        controller = new AbortController()
        const { signal } = controller
        target.value = language
        error.value = ''
        data.value = null
        mode.value = 'original'
        busy.value = true
        try {
            const result = await translateMail(store.contentData.delType === 'physics',
                Number(email.value.emailId), language, refresh, signal)
            if (signal.aborted) return
            data.value = result
            if (!result.skipped) mode.value = config.value.mode
        } catch (err) {
            if (!signal.aborted) error.value = typeof err?.code === 'number' ? err.message : t('tr.failed')
        } finally {
            if (!signal.aborted) busy.value = false
        }
    }

    function toggle() {
        if (active.value) mode.value = 'original'
        else if (data.value && !data.value.skipped) mode.value = config.value.mode
        else translate(Boolean(data.value?.skipped))
    }

    watch([() => email.value.emailId, () => store.contentData.delType, enabled, config], () => {
        controller?.abort()
        data.value = null
        error.value = ''
        busy.value = false
        mode.value = 'original'
        target.value = config.value?.target || 'zh-CN'
        if (enabled.value && config.value.auto && email.value.emailId) translate()
    }, { immediate: true })
    onUnmounted(() => controller?.abort())
    return { enabled, target, mode, data, active, busy, error, translate, toggle }
}
