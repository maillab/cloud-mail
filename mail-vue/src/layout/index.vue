<template>
  <div class="layout" :inert="composerOpen">
    <aside v-if="!isMobile && uiStore.asideShow" id="mail-navigation" class="aside">
      <Aside />
    </aside>
    <el-drawer v-if="isMobile" v-model="uiStore.asideShow" :direction="isPhone ? 'btt' : 'ltr'"
               :size="isPhone ? 'min(68dvh, 560px)' : 'min(320px, 90vw)'"
               :class="{'phone-sheet': isPhone}"
               :title="$t(isPhone ? 'moreNavigation' : 'mailNavigation')" append-to-body>
      <div id="mail-navigation" class="drawer-navigation" @click="closeDrawerOnLink">
        <Aside mobile :overflow-only="isPhone" :primary-names="primaryItems.map(item => item.name)"/>
      </div>
    </el-drawer>
    <div class="main-container" :class="{'phone-reader': phoneReader}">
      <header v-if="!phoneReader" class="app-header">
        <Header />
      </header>
      <main class="workspace">
        <Main />
      </main>
      <nav v-if="isPhone && !phoneReader" class="mobile-nav" :aria-label="$t('mailNavigation')">
        <RouterLink v-for="item in primaryItems" :key="item.name" class="mobile-tab"
                    :to="{name: item.name}" :aria-current="route.name === item.name ? 'page' : null">
          <Icon :icon="item.icon" width="22" height="22" aria-hidden="true"/>
          <span>{{ $t(item.label) }}</span>
        </RouterLink>
        <button class="mobile-tab" :class="{'is-current': !primaryItems.some(item => item.name === route.name)}"
                type="button" aria-haspopup="dialog" :aria-expanded="uiStore.asideShow" @click="uiStore.asideShow = true">
          <Icon icon="lucide:ellipsis" width="23" height="23" aria-hidden="true"/>
          <span>{{ $t('moreNavigation') }}</span>
        </button>
        <button v-if="canSend" class="mobile-compose" type="button" :aria-label="$t('compose')"
                :title="$t('compose')" @click="writerRef.open()">
          <Icon icon="lucide:square-pen" width="22" height="22" aria-hidden="true"/>
        </button>
      </nav>
    </div>
  </div>
  <writer ref="writerRef" @visibility-change="composerOpen = $event" />
</template>

<script setup>
import Aside from '@/layout/aside/index.vue'
import Header from '@/layout/header/index.vue'
import Main from '@/layout/main/index.vue'
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { Icon } from '@iconify/vue'
import { hasPerm } from '@/perm/perm.js'
import {useUiStore} from "@/store/ui.js";
import writer from '@/layout/write/index.vue'

const uiStore = useUiStore();
const route = useRoute()
const writerRef = ref({})
const composerOpen = ref(false)
const compact = window.matchMedia('(max-width: 1024px)')
const phone = window.matchMedia('(max-width: 767px)')
const isMobile = ref(compact.matches)
const isPhone = ref(phone.matches)
const phoneReader = computed(() => isPhone.value && route.name === 'content')
const canSend = computed(() => hasPerm('email:send'))
const primaryItems = computed(() => [
  {name: 'email', label: 'inbox', icon: 'lucide:inbox'},
  {name: 'star', label: 'starred', icon: 'lucide:star'},
  ...(canSend.value ? [{name: 'draft', label: 'drafts', icon: 'lucide:file-text'}] : []),
])
const handleResize = () => {
  isMobile.value = compact.matches
  isPhone.value = phone.matches
  uiStore.asideShow = !isMobile.value
}

function closeDrawerOnLink(event) {
  if (event.target.closest('a') && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    uiStore.asideShow = false
  }
}

onMounted(() => {
  uiStore.writerRef = writerRef
  compact.addEventListener('change', handleResize)
  phone.addEventListener('change', handleResize)
})

onBeforeUnmount(() => {
  compact.removeEventListener('change', handleResize)
  phone.removeEventListener('change', handleResize)
})
</script>

<style lang="scss" scoped>
.layout {
  position: fixed;
  inset: 0;
  display: flex;
  height: 100vh;
  height: 100dvh;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  background: var(--ag-bg);
  overflow: hidden;
}

.aside { flex: 0 0 var(--ag-sidebar-width); min-width: 0; }
.drawer-navigation { height: 100%; }

.main-container {
  display: grid;
  grid-template-rows: var(--ag-toolbar-height) minmax(0, 1fr);
  flex: 1;
  min-width: 0;
}

.app-header {
  position: relative;
  z-index: 12;
  min-width: 0;
}

.workspace {
  position: relative;
  min-width: 0;
  min-height: 0;
  margin: 0 8px 8px;
  overflow: hidden;
  border: 1px solid var(--ag-border);
  border-radius: var(--ag-radius-card);
  background: var(--ag-surface);
}

@media (max-width: 767px) {
  .layout { padding-bottom: 0; }
  .main-container { grid-template-rows: auto minmax(0, 1fr) auto; }
  .main-container.phone-reader { grid-template-rows: minmax(0, 1fr); }
  .workspace { margin: 0; border: 0; border-top: 1px solid var(--ag-border); border-radius: 0; }
  .phone-reader .workspace { border-top: 0; }
  .mobile-nav {
    display: flex;
    align-items: center;
    justify-content: space-evenly;
    gap: 2px;
    z-index: 11;
    padding: 4px 8px calc(4px + env(safe-area-inset-bottom));
    border-top: 1px solid var(--ag-border);
    background: var(--ag-surface);
  }
  .mobile-tab {
    display: grid;
    align-content: center;
    justify-items: center;
    flex: 1;
    gap: 4px;
    min-width: 0;
    min-height: 52px;
    color: var(--ag-text-muted);
    font-size: 11px;
    font-weight: 580;
    line-height: 1.2;
    text-align: center;
    text-decoration: none;
    cursor: pointer;
  }
  .mobile-tab span { overflow-wrap: anywhere; }
  .mobile-tab:is([aria-current="page"], .is-current) { color: var(--ag-accent-text); font-weight: 680; }
  .mobile-tab:active { background: var(--ag-accent-soft); border-radius: 8px; }
  .mobile-compose {
    display: grid;
    place-items: center;
    flex: 0 0 46px;
    height: 46px;
    margin-inline: 6px 5px;
    border-radius: 50%;
    background: var(--ag-accent-fill);
    color: #fff;
    cursor: pointer;
  }
  .mobile-compose:active { background: var(--ag-accent-hover); }
}
</style>

<style>
.phone-sheet.el-drawer {
  border-radius: 20px 20px 0 0;
  padding-bottom: env(safe-area-inset-bottom);
}
.phone-sheet .el-drawer__header {
  min-height: 56px;
  margin-bottom: 0;
  padding: 7px 14px 7px 20px;
  border-bottom: 1px solid var(--ag-border);
  color: var(--ag-text);
}
.phone-sheet .el-drawer__title { font-size: 18px; font-weight: 650; }
.phone-sheet .el-drawer__close-btn {
  display: grid;
  place-items: center;
  align-self: center;
  width: 44px;
  height: 44px;
}
.phone-sheet .el-drawer__body { padding: 0; }
</style>
