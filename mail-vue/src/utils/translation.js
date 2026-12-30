export const TranslateProvider = {
    NONE: 'none',
    CLOUDFLARE_AI: 'cloudflare-ai',
    GOOGLE: 'google',
    MICROSOFT: 'microsoft',
    DEEPLX: 'deeplx',
}

export const TRANSLATE_PROVIDERS = [
    { value: TranslateProvider.NONE, labelKey: 'translationProviderNone' },
    { value: TranslateProvider.CLOUDFLARE_AI, labelKey: 'translationProviderCloudflareAi' },
    { value: TranslateProvider.GOOGLE, labelKey: 'translationProviderGoogle' },
    { value: TranslateProvider.MICROSOFT, labelKey: 'translationProviderMicrosoft' },
    { value: TranslateProvider.DEEPLX, labelKey: 'translationProviderDeeplx' },
]

export const TRANSLATE_LANGUAGES = [
    { value: 'zh-CN', labelKey: 'translateLangZhCN' },
    { value: 'zh-TW', labelKey: 'translateLangZhTW' },
    { value: 'en', labelKey: 'translateLangEn' },
    { value: 'ja', labelKey: 'translateLangJa' },
    { value: 'ko', labelKey: 'translateLangKo' },
    { value: 'fr', labelKey: 'translateLangFr' },
    { value: 'de', labelKey: 'translateLangDe' },
    { value: 'es', labelKey: 'translateLangEs' },
    { value: 'ru', labelKey: 'translateLangRu' },
    { value: 'pt', labelKey: 'translateLangPt' },
    { value: 'it', labelKey: 'translateLangIt' },
    { value: 'ar', labelKey: 'translateLangAr' },
    { value: 'nl', labelKey: 'translateLangNl' },
    { value: 'pl', labelKey: 'translateLangPl' },
    { value: 'tr', labelKey: 'translateLangTr' },
    { value: 'uk', labelKey: 'translateLangUk' },
    { value: 'vi', labelKey: 'translateLangVi' },
    { value: 'th', labelKey: 'translateLangTh' },
    { value: 'id', labelKey: 'translateLangId' },
]

export function mapUiLangToTargetLang(lang) {
    return String(lang || '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
}

export function resolveDefaultTargetLang(configured, uiLang) {
    const code = String(configured || '').trim()
    if (TRANSLATE_LANGUAGES.some(item => item.value === code)) {
        return code
    }
    return mapUiLangToTargetLang(uiLang)
}

export function isTranslateConfigured(settings) {
    if (!settings) return false
    if (typeof settings.translateEnabled === 'boolean') {
        return settings.translateEnabled
    }
    return Boolean(settings.translateProvider && settings.translateProvider !== TranslateProvider.NONE)
}

export function getProviderLabelKey(provider) {
    const matched = TRANSLATE_PROVIDERS.find(item => item.value === provider)
    return matched ? matched.labelKey : 'translationProviderNone'
}

export function resolveTranslatedContent(email, translation, showTranslated) {
    const source = email || {}
    if (!translation || !showTranslated) {
        return {
            subject: source.subject || '',
            content: source.content || '',
            text: source.text || '',
        }
    }
    return {
        subject: translation.subject || source.subject || '',
        content: translation.content || source.content || '',
        text: translation.text || source.text || '',
    }
}
