export const CUSTOM_THEME_ID = 'custom'
export const DEFAULT_THEME_ID = 'blue'

export const themePresets = [
    {id: 'blue', label: 'themeBlue', light: '#1890ff', dark: '#409eff'},
    {id: 'green', label: 'themeGreen', light: '#0e9f6e', dark: '#10b981'},
    {id: 'violet', label: 'themeViolet', light: '#6d4aff', dark: '#8b7bff'},
    {id: 'orange', label: 'themeOrange', light: '#e8820c', dark: '#f59e0b'},
    {id: 'rose', label: 'themeRose', light: '#e11d48', dark: '#fb7185'},
    {id: 'graphite', label: 'themeGraphite', light: '#5b6472', dark: '#94a3b8'},
]

const presetMap = Object.fromEntries(themePresets.map(preset => [preset.id, preset]))

const FALLBACK_DARK = '#409eff'
const FALLBACK_LIGHT = '#1890ff'

export function resolveThemeColor(themeId, customColor, isDark) {
    if (themeId === CUSTOM_THEME_ID) {
        if (customColor) return customColor
        return isDark ? FALLBACK_DARK : FALLBACK_LIGHT
    }
    const preset = presetMap[themeId] || presetMap[DEFAULT_THEME_ID]
    return isDark ? preset.dark : preset.light
}

function hexToRgb(hex) {
    let value = String(hex || '').replace('#', '').trim()
    if (value.length === 3) {
        value = value.split('').map(c => c + c).join('')
    }
    const num = Number.parseInt(value, 16)
    if (!Number.isFinite(num) || value.length !== 6) {
        return hexToRgb(FALLBACK_LIGHT)
    }
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function rgbToHex(rgb) {
    return '#' + rgb.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('')
}

function mix(base, target, weight) {
    const baseRgb = hexToRgb(base)
    const targetRgb = hexToRgb(target)
    return rgbToHex(baseRgb.map((channel, index) => channel * (1 - weight) + targetRgb[index] * weight))
}

function updateThemeColorMeta(isDark) {
    const meta = document.getElementById('theme-color-meta')
    if (!meta) return
    const isMobile = !window.matchMedia('(pointer: fine) and (hover: hover)').matches
    meta.setAttribute('content', isDark ? (isMobile ? '#141414' : '#000000') : (isMobile ? '#FFFFFF' : '#F1F1F1'))
}

export function applyTheme(state) {
    const isDark = state.mode === 'dark' || (state.mode === 'system' && state.systemDark)
    const root = document.documentElement
    root.classList.toggle('dark', isDark)

    const color = resolveThemeColor(
        isDark ? state.darkTheme : state.lightTheme,
        isDark ? state.customDarkColor : state.customLightColor,
        isDark
    )
    const mixBase = isDark ? '#141414' : '#FFFFFF'
    const strongBase = isDark ? '#FFFFFF' : '#000000'

    root.style.setProperty('--el-color-primary', color)
    root.style.setProperty('--el-color-primary-light-3', mix(mixBase, color, 0.3))
    root.style.setProperty('--el-color-primary-light-5', mix(mixBase, color, 0.5))
    root.style.setProperty('--el-color-primary-light-7', mix(mixBase, color, 0.7))
    root.style.setProperty('--el-color-primary-light-8', mix(mixBase, color, 0.8))
    root.style.setProperty('--el-color-primary-light-9', mix(mixBase, color, 0.9))
    root.style.setProperty('--el-color-primary-dark-2', mix(strongBase, color, 0.2))

    updateThemeColorMeta(isDark)
    return isDark
}
