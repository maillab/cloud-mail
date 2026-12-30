import { describe, it, expect } from 'vitest'
import {
    TranslateProvider,
    TRANSLATE_LANGUAGES,
    TRANSLATE_PROVIDERS,
    mapUiLangToTargetLang,
    resolveDefaultTargetLang,
    isTranslateConfigured,
    getProviderLabelKey,
    resolveTranslatedContent,
} from '../src/utils/translation.js'

describe('frontend translation helpers', () => {
    it('maps interface language to a target language', () => {
        expect(mapUiLangToTargetLang('zh')).toBe('zh-CN')
        expect(mapUiLangToTargetLang('zh-TW')).toBe('zh-CN')
        expect(mapUiLangToTargetLang('en')).toBe('en')
        expect(mapUiLangToTargetLang('')).toBe('en')
    })

    it('resolves configured default language or falls back to interface language', () => {
        expect(resolveDefaultTargetLang('ja', 'en')).toBe('ja')
        expect(resolveDefaultTargetLang('', 'zh')).toBe('zh-CN')
        expect(resolveDefaultTargetLang('unsupported', 'en')).toBe('en')
    })

    it('detects whether translation is configured', () => {
        expect(isTranslateConfigured({ translateEnabled: true })).toBe(true)
        expect(isTranslateConfigured({ translateEnabled: false })).toBe(false)
        expect(isTranslateConfigured({ translateProvider: TranslateProvider.GOOGLE })).toBe(true)
        expect(isTranslateConfigured({ translateProvider: TranslateProvider.NONE })).toBe(false)
        expect(isTranslateConfigured(null)).toBe(false)
    })

    it('resolves displayed content for original and translated states', () => {
        const email = { subject: 'Hello', content: '<p>Hello</p>', text: 'Hello' }
        const translation = { subject: '你好', content: '<p>你好</p>', text: '你好' }
        expect(resolveTranslatedContent(email, translation, false)).toEqual({
            subject: 'Hello',
            content: '<p>Hello</p>',
            text: 'Hello',
        })
        expect(resolveTranslatedContent(email, translation, true)).toEqual({
            subject: '你好',
            content: '<p>你好</p>',
            text: '你好',
        })
        expect(resolveTranslatedContent(email, null, true)).toEqual({
            subject: 'Hello',
            content: '<p>Hello</p>',
            text: 'Hello',
        })
    })

    it('keeps provider and language options consistent', () => {
        expect(TRANSLATE_LANGUAGES.every(item => item.value && item.labelKey)).toBe(true)
        expect(new Set(TRANSLATE_LANGUAGES.map(item => item.value)).size).toBe(TRANSLATE_LANGUAGES.length)
        expect(TRANSLATE_PROVIDERS.length).toBe(5)
        expect(getProviderLabelKey(TranslateProvider.DEEPLX)).toBe('translationProviderDeeplx')
        expect(getProviderLabelKey('unknown')).toBe('translationProviderNone')
    })
})
