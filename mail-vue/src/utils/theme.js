import {watch} from 'vue'

export function syncTheme(uiStore) {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const root = document.documentElement

    function applyTheme() {
        const mode = uiStore.themeMode
        const dark = mode === 'dark' || (mode === 'system' && media.matches)
        root.dataset.theme = dark ? 'dark' : 'light'
        root.classList.toggle('dark', dark)
        uiStore.dark = dark
        const background = getComputedStyle(root).getPropertyValue('--ag-bg').trim()
        if (background) document.getElementById('theme-color-meta')?.setAttribute('content', background)
    }

    const stop = watch(() => uiStore.themeMode, applyTheme, {immediate: true, flush: 'sync'})
    media.addEventListener('change', applyTheme)
    return () => {
        stop()
        media.removeEventListener('change', applyTheme)
    }
}
