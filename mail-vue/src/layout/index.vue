<template>
  <div class="layout" :class="{ 'is-dark': uiStore.dark }" :style="workspaceThemeVars">
    <!-- Living Multi-Theme Aurora Backdrop (or Custom Wallpaper) behind entire workspace -->
    <AuroraBackdrop
      v-if="!settingStore.settings.background"
      :theme-id="uiStore.auroraTheme"
      :dark="uiStore.dark"
      calmer
      :paused="isSolidBackdrop || tabHidden"
    />
    <div v-else class="workspace-custom-bg" :style="customBgStyle" aria-hidden="true">
      <div class="workspace-custom-scrim"></div>
    </div>

    <header class="layout-header">
      <Header />
    </header>
    <div class="layout-body">
      <Main />
    </div>
  </div>
  <writer ref="writerRef" />
</template>

<script setup>
import Header from '@/layout/header/index.vue'
import Main from '@/layout/main/index.vue'
import AuroraBackdrop from '@/components/aurora-backdrop/index.vue'
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { useUiStore } from '@/store/ui.js'
import { useSettingStore } from '@/store/setting.js'
import { cvtR2Url } from '@/utils/convert.js'
import writer from '@/layout/write/index.vue'

const uiStore = useUiStore()
const settingStore = useSettingStore()
const writerRef = ref({})
const tabHidden = ref(typeof document !== 'undefined' && document.visibilityState === 'hidden')

function resolveOpacity(val) {
  if (val === null || val === undefined || val === '') return 0.88
  const n = Number(val)
  return Number.isFinite(n) ? Math.min(1, Math.max(0.3, n)) : 0.88
}

const isSolidBackdrop = computed(() => {
  return resolveOpacity(settingStore.settings.loginOpacity) >= 0.995
})

function onVisibilityChange() {
  tabHidden.value = document.visibilityState === 'hidden'
}

const customBgStyle = computed(() => {
  if (!settingStore.settings.background) return {}
  return {
    backgroundImage: `url(${cvtR2Url(settingStore.settings.background)})`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  }
})

const workspaceThemeVars = computed(() => {
  const alpha = resolveOpacity(settingStore.settings.loginOpacity)

  // Keep the reading pane legible at low opacity. Fade every surface
  // to solid in the last part of the slider's range.
  const finish = Math.max(0, (alpha - 0.88) / 0.12)
  const opacity = base => isSolidBackdrop.value ? 1 : base + (1 - base) * finish
  const dark = uiStore.dark
  const wallpaper = Boolean(settingStore.settings.background)

  return {
    '--ws-blur': isSolidBackdrop.value ? '0px' : Math.round(20 + (1 - alpha) * 32) + 'px',
    '--pane-alpha': opacity(0.55 + alpha * (dark ? 0.41 : 0.37)),
    '--rail-alpha': opacity(wallpaper ? 0.58 + alpha * 0.21 : 0.38 * alpha + (dark ? 0.24 : 0.05)),
    '--header-alpha': opacity(wallpaper ? 0.6 + alpha * 0.22 : 0.48 * alpha + (dark ? 0.21 : 0.12)),
    '--surface-primary': 'rgb(var(--glass-pane-rgb) / var(--pane-alpha))',
    '--surface-elevated': 'rgb(var(--glass-pane-rgb) / calc(var(--pane-alpha) + .05))',
    '--surface-subtle': 'rgb(var(--glass-rail-rgb) / var(--rail-alpha))',
  }
})

onMounted(() => {
  uiStore.writerRef = writerRef
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style lang="scss" scoped>
.layout {
  height: 100%;
  position: fixed;
  width: 100%;
  inset: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: var(--workspace-gap);
  gap: var(--workspace-gap);
  background: transparent;
}

.workspace-custom-bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.workspace-custom-scrim {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at center, rgba(15, 23, 42, 0.06), rgba(15, 23, 42, 0.28));

  .layout.is-dark & {
    background: radial-gradient(circle at center, rgba(10, 15, 28, 0.28), rgba(10, 15, 28, 0.56));
  }
}

.layout-header {
  position: relative;
  flex-shrink: 0;
  background: transparent;
  z-index: 60;
}

.layout-body {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: transparent;
}
</style>
