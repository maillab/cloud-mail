import { defineStore } from 'pinia'
import { applyTheme, CUSTOM_THEME_ID, DEFAULT_THEME_ID } from '@/utils/theme.js'

const systemQuery = window.matchMedia('(prefers-color-scheme: dark)')
let systemListenerBound = false

export const useUiStore = defineStore('ui', {
    state: () => ({
        asideShow: window.innerWidth > 1024,
        // null 表示用户尚未选择，按当前页面决定是否展开
        moreOpen: null,
        foldersOpen: null,
        folderEditor: { open: false, id: null, name: '', emailIds: [] },
        accountShow: false,
        backgroundLoading: true,
        changeNotice: 0,
        writerRef: null,
        changePreview: 0,
        previewData: {},
        key: 0,
        mode: 'system',
        systemDark: systemQuery.matches,
        lightTheme: DEFAULT_THEME_ID,
        darkTheme: DEFAULT_THEME_ID,
        customLightColor: '#1890ff',
        customDarkColor: '#409eff',
        asideCount: {
            email: 0,
            send: 0,
            sysEmail: 0
        }
    }),
    getters: {
        dark: (state) => state.mode === 'dark' || (state.mode === 'system' && state.systemDark)
    },
    actions: {
        openFolderEditor(folder, emailIds = []) {
            this.folderEditor = { open: true, id: folder?.folderId ?? null, name: folder?.name ?? '', emailIds }
        },
        showNotice() {
            this.changeNotice ++
        },
        previewNotice(data) {
            this.previewData = data
            this.changePreview ++
        },
        initTheme() {
            if (!systemListenerBound) {
                systemListenerBound = true
                systemQuery.addEventListener('change', event => {
                    this.systemDark = event.matches
                    this.refreshTheme()
                })
            }
            this.refreshTheme()
        },
        refreshTheme() {
            applyTheme(this)
        },
        setMode(mode) {
            this.mode = mode
            this.refreshTheme()
        },
        setTheme(themeMode, themeId) {
            if (themeMode === 'dark') {
                this.darkTheme = themeId
            } else {
                this.lightTheme = themeId
            }
            this.refreshTheme()
        },
        setCustomColor(themeMode, color) {
            if (themeMode === 'dark') {
                this.customDarkColor = color
                this.darkTheme = CUSTOM_THEME_ID
            } else {
                this.customLightColor = color
                this.lightTheme = CUSTOM_THEME_ID
            }
            this.refreshTheme()
        }
    },
    persist: {
        pick: [
            'accountShow',
            'moreOpen',
            'foldersOpen',
            'mode',
            'lightTheme',
            'darkTheme',
            'customLightColor',
            'customDarkColor'
        ],
    },
})