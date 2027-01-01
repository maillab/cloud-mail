<template>
  <el-container class="layout" :class="{ 'nav-collapsed': asideCollapsed }">
    <el-header class="app-header" :inert="uiStore.accountPanel || (isMobile && uiStore.asideShow)"><Header /></el-header>
    <el-aside ref="asideRef" class="aside" :class="asideClass" :inert="uiStore.accountPanel || (isMobile && !uiStore.asideShow)" :aria-hidden="isMobile && !uiStore.asideShow ? true : undefined" :role="isMobile ? 'dialog' : undefined" :aria-modal="isMobile && uiStore.asideShow ? true : undefined" :aria-label="settingStore.lang === 'zh' ? '邮箱导航' : 'Mailbox navigation'">
      <Aside :collapsed="asideCollapsed" />
    </el-aside>
    <button type="button" :aria-label="settingStore.lang === 'zh' ? '关闭导航' : 'Close navigation'"
        :class="(uiStore.asideShow && isMobile)? 'overlay-show':'overlay-hide'"
        @click="uiStore.asideShow = false"
    ></button>
    <el-container class="main-container" :inert="uiStore.accountPanel || (isMobile && uiStore.asideShow)">
      <el-main>
        <Main />

        <!-- 写信：铺满内容区，不用另开路由 -->
        <div v-if="writerStore.open" class="compose-layer" :class="{ 'is-minimized': writerStore.minimized, 'is-expanded': writerStore.expanded }" role="region" :aria-label="$t('compose')">
          <writer />
        </div>
      </el-main>
    </el-container>

    <!-- 左下角展开的多邮箱面板 -->
    <div v-if="uiStore.accountPanel" class="account-layer" @click.self="uiStore.closeAccountPanel()">
      <div ref="accountPanelRef" class="account-panel" role="dialog" aria-modal="true" :aria-label="settingStore.lang === 'zh' ? '切换邮箱' : 'Switch account'">
        <account panel />
      </div>
    </div>
  </el-container>
</template>

<script setup lang="ts">
import Aside from '@/layout/aside/index.vue'
import Header from '@/layout/header/index.vue'
import Main from '@/layout/main/index.vue'
import account from '@/layout/account/index.vue'
import writer from '@/layout/write/index.vue'
import { computed, watch, ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import {useMediaQuery} from '@vueuse/core'
import {useUiStore} from "@/store/ui";
import {useSettingStore} from '@/store/setting';
import {useWriterStore} from "@/store/writer";

const uiStore = useUiStore();
const settingStore = useSettingStore();
const writerStore = useWriterStore();
const isMobile = useMediaQuery('(max-width: 1024px)')
const accountPanelRef = ref<HTMLElement | null>(null)
const asideRef = ref<{ $el?: HTMLElement } | null>(null)
let drawerPreviousFocus: HTMLElement | null = null
let previousFocus: HTMLElement | null = null
watch(() => uiStore.accountPanel, async open => {
  if (open) {
    previousFocus = document.activeElement as HTMLElement | null
    await nextTick()
    accountPanelRef.value?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
  } else {
    await nextTick()
    if (previousFocus?.isConnected) previousFocus.focus()
  }
})
watch(() => isMobile.value && uiStore.asideShow, async open => {
  if (open) {
    drawerPreviousFocus = document.activeElement as HTMLElement | null
    await nextTick()
    asideRef.value?.$el?.querySelector<HTMLElement>('.close-nav')?.focus()
  } else {
    await nextTick()
    if (!writerStore.open && drawerPreviousFocus?.isConnected) drawerPreviousFocus.focus()
  }
})
function onOverlayKeydown(event: KeyboardEvent) {
  if (Array.from(document.querySelectorAll('.el-overlay-dialog')).some(el => el.getClientRects().length)) return
  const panel: HTMLElement | null = uiStore.accountPanel ? accountPanelRef.value : isMobile.value && uiStore.asideShow ? asideRef.value?.$el ?? null : null
  if (!panel) return
  if (event.key === 'Escape') {
    if (uiStore.accountPanel) uiStore.closeAccountPanel()
    else uiStore.asideShow = false
    event.preventDefault()
    return
  }
  if (event.key !== 'Tab') return
  const nodes = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"], input:not([disabled])')).filter(el => el.getClientRects().length)
  const first = nodes[0], last = nodes.at(-1)
  if (!panel.contains(document.activeElement) || (!event.shiftKey && document.activeElement === last)) { event.preventDefault(); first?.focus() }
  else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
}
onMounted(() => document.addEventListener('keydown', onOverlayKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onOverlayKeydown))

watch(isMobile, mobile => {
  uiStore.asideShow = !mobile
  if (!mobile) {
    uiStore.closeAccountPanel()
  }
}, {immediate: true})

// 窄屏走抽屉，宽屏走「收起成图标栏」
const asideCollapsed = computed(() => !isMobile.value && uiStore.asideCollapse)

const asideClass = computed(() => {
  if (isMobile.value) {
    return uiStore.asideShow ? 'aside-show' : 'el-aside-hide'
  }
  return asideCollapsed.value ? 'aside-show aside-rail' : 'aside-show'
})

</script>

<style lang="scss" scoped>
.layout {
  --mail-header-height: 64px; --mail-nav-width: 232px;
  display: grid; grid-template-columns: var(--mail-nav-width) minmax(0, 1fr);
  grid-template-rows: var(--mail-header-height) minmax(0, 1fr);
  height: 100dvh; width: 100%; position: fixed; inset: 0;
  overflow: hidden; background: var(--mail-canvas);
}
.layout.nav-collapsed { --mail-nav-width: 72px; }
.app-header { grid-column: 1 / -1; height: var(--mail-header-height); padding: 0 24px 0 16px; border-bottom: 1px solid var(--mail-border); background: var(--mail-surface); z-index: 50; }
.el-aside { grid-column: 1; grid-row: 2; width: auto; min-height: 0; transition: transform 180ms ease; }
.aside-show { transform: translateX(0); z-index: 40; }
.el-aside-hide { position: fixed; top: var(--mail-header-height); bottom: 0; left: 0; z-index: 101; transform: translateX(-100%); }
.main-container {
  --account-panel-width: 280px; --mail-checkbox-width: 36px; --mail-star-width: 30px;
  --mail-sender-width: 180px; --mail-subject-padding: 8px;
  grid-column: 2; grid-row: 2; min-width: 0; min-height: 0; height: 100%; padding: 16px 20px 20px 0;
}
.el-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 0; position: relative; overflow: hidden; }
.compose-layer { position: fixed; right: 32px; bottom: 0; width: min(640px, calc(100vw - 280px)); height: min(700px, calc(100dvh - 88px)); z-index: 80; background: var(--mail-surface); border: 1px solid var(--mail-hairline-strong); border-radius: 12px 12px 0 0; overflow: hidden; box-shadow: 0 12px 56px rgb(17 24 39 / 20%); }
.compose-layer.is-expanded { inset: 80px 32px 24px calc(var(--mail-nav-width) + 16px); width: auto; height: auto; border-radius: 12px; }
.compose-layer.is-minimized { inset: auto 32px 0 auto; width: 340px; height: 48px; border-radius: 10px 10px 0 0; }
.overlay-show { position: fixed; inset: 0; width: 100%; height: 100%; background: rgb(16 24 40 / 30%); z-index: 100; }
.overlay-hide { display: none; }
.account-layer { position: fixed; inset: 0; z-index: 300; background: rgb(16 24 40 / 12%); }
.account-panel { position: absolute; left: 12px; top: 128px; width: min(380px, calc(100vw - 24px)); padding: 12px; background: var(--mail-surface); border: 1px solid var(--mail-border); border-radius: 12px; box-shadow: var(--mail-shadow); overflow: hidden; animation: panel-in 160ms ease-out; }
@keyframes panel-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
@media(max-width: 1024px) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .app-header { padding: 0 12px; }
  .main-container { grid-column: 1; padding: 12px; }
  .aside-show { position: fixed; inset: 0 auto 0 0; height: 100%; z-index: 101; box-shadow: var(--mail-shadow); }
  .compose-layer { width: min(640px, calc(100vw - 32px)); right: 16px; }
  .compose-layer.is-expanded { inset: 80px 16px 16px; }
}
@media(max-width: 767px) {
  .layout { --mail-header-height: 60px; }
  .app-header { padding: 0 8px; }
  .main-container { padding: 0; }
  .compose-layer, .compose-layer.is-expanded { inset: 0; width: 100%; height: 100dvh; border: 0; border-radius: 0; z-index: 120; }
  .compose-layer.is-minimized { inset: auto 8px 8px; width: auto; height: 48px; border: 1px solid var(--mail-border); border-radius: 8px; }
  .account-panel { top: auto; bottom: max(16px, env(safe-area-inset-bottom)); }
}
</style>
