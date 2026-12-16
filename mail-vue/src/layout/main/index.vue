<template>
  <div :class="accountShow && hasPerm('account:query') ? 'main-box-show' : 'main-box-hide'"
       :style="accountRail?.activeColors">
    <div :class="accountShow && hasPerm('account:query') ? 'block-show' : 'block-hide'" @click="uiStore.accountShow = false"></div>
    <account ref="accountRail" :class="accountShow && hasPerm('account:query') ? 'show' : 'hide'" />
    <router-view class="main-view" v-slot="{ Component, route }">
      <Transition name="page-fade" mode="out-in">
        <keep-alive :include="['email','all-email','send','sys-setting','star','analysis','draft']">
          <component :is="Component" :key="route.name"/>
        </keep-alive>
      </Transition>
    </router-view>
  </div>
</template>

<script setup>
import account from '@/layout/account/index.vue'
import {useUiStore} from "@/store/ui.js";
import {useSettingStore} from "@/store/setting.js";
import {computed, onBeforeUnmount, onMounted, ref} from "vue";
import { useRoute } from 'vue-router'
import { hasPerm } from "@/perm/perm.js"

const settingStore = useSettingStore()
const uiStore = useUiStore();
const accountRail = ref(null)
const route = useRoute()
let innerWidth = window.innerWidth

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === 0
})

onMounted(() => {
  window.addEventListener('resize', handleResize)
  handleResize()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

const handleResize = () => {
  if (innerWidth !== window.innerWidth) {
    innerWidth = window.innerWidth;
    if (['content','email','send'].includes(route.meta.name)) {
      uiStore.accountShow = window.innerWidth > 767;
    }
  }
}
</script>

<style lang="scss" scoped>
@property --mailbox-from {
  syntax: '<color>';
  inherits: true;
  initial-value: #946bff;
}

@property --mailbox-base {
  syntax: '<color>';
  inherits: true;
  initial-value: #7341cf;
}

@property --mailbox-to {
  syntax: '<color>';
  inherits: true;
  initial-value: #b638bb;
}

.main-box-show, .main-box-hide {
  --mailbox-ink: color-mix(in srgb, var(--mailbox-base) 78%, #141633);
  --mailbox-soft: color-mix(in srgb, var(--mailbox-from) 16%, #ffffffbd);
  --mailbox-edge: color-mix(in srgb, var(--mailbox-base) 21%, transparent);
  --mailbox-start: var(--mailbox-from);
  --mailbox-end: var(--mailbox-to);

  .dark & {
    --mailbox-ink: color-mix(in srgb, var(--mailbox-from) 44%, white);
    --mailbox-soft: color-mix(in srgb, var(--mailbox-from) 25%, #172542db);
    --mailbox-edge: color-mix(in srgb, var(--mailbox-from) 28%, transparent);
    --mailbox-start: color-mix(in srgb, var(--mailbox-from) 58%, white);
    --mailbox-end: color-mix(in srgb, var(--mailbox-to) 70%, white);
  }

  @media (prefers-reduced-motion: no-preference) {
    transition: --mailbox-from .18s, --mailbox-base .18s, --mailbox-to .18s;
  }
}

.block-show {
  position: fixed;
  @media (max-width: 767px) {
    top: calc(var(--header-height) + 2 * var(--workspace-gap));
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(3px);
    z-index: 95;
    transition: opacity 200ms;
  }
}

.block-hide {
  display: none;
  pointer-events: none;
}

.show {
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  @media (max-width: 767px) {
    position: fixed;
    top: calc(var(--header-height) + 2 * var(--workspace-gap));
    bottom: var(--workspace-gap);
    left: var(--workspace-gap);
    height: auto;
    z-index: 100;
    width: min(308px, 86vw);
    box-shadow: var(--shadow-lg);
  }
}

.hide {
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.15s ease;
  position: fixed;
  transform: translateX(calc(-100% - var(--workspace-gap)));
  opacity: 0;
  pointer-events: none;
  @media (max-width: 1024px) {
    width: min(308px, 86vw);
    z-index: 100;
  }
}

.main-box-show {
  display: grid;
  grid-template-columns: 308px minmax(0, 1fr);
  gap: var(--workspace-gap);
  flex: 1;
  min-height: 0;
  overflow: hidden;
  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.main-box-hide {
  display: grid;
  grid-template-columns: 1fr;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.main-view {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
</style>
