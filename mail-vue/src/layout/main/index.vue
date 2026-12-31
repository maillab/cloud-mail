<template>
  <div :class="accountShow && hasPerm('account:query') ? 'main-box-show' : 'main-box-hide'">
    <div :class="accountShow && hasPerm('account:query') ? 'block-show' : 'block-hide'" @click="uiStore.accountShow = false"></div>
    <account  :class="accountShow && hasPerm('account:query') ? 'show' : 'hide'" />
    <router-view class="main-view" v-slot="{ Component,route }">
      <keep-alive :include="['email','all-email','send','sys-setting','star','trash','user','role','analysis','reg-key','draft']">
        <component v-if="route.name !== 'folder'" :is="Component" :key="route.name"/>
      </keep-alive>
      <keep-alive v-for="id in cachedFolderIds" :key="id">
        <component v-if="currentFolder?.folderId === id" :is="Component" :folder-id="id" />
      </keep-alive>
    </router-view>
  </div>
</template>
<script setup lang="ts">
import { settingConst } from '@entity-const'
import type { NoticeSettings } from '@/types/setting'
import account from '@/layout/account/index.vue'
import {useUiStore} from "@/store/ui";
import {useSettingStore} from "@/store/setting";
import {computed, onBeforeUnmount, onMounted, ref, watch} from "vue";
import {useEmailStore} from '@/store/email'
import {useCurrentFolder} from '@/composables/useCurrentFolder'
import { useRoute } from 'vue-router'
import { hasPerm } from "@/perm/perm"

const settingStore = useSettingStore()
const uiStore = useUiStore();
const route = useRoute()
const emailStore = useEmailStore()
const currentFolder = useCurrentFolder()
const cachedFolderIds = ref<number[]>([])
const folderCacheLimit = 8

// 每个文件夹独立缓存，删除或淘汰时只卸载对应的 KeepAlive。
watch([() => currentFolder.value?.folderId, () => emailStore.folders], ([id, folders]) => {
  const existing = new Set(folders.map(folder => folder.folderId))
  const recent = cachedFolderIds.value.filter(key => existing.has(key) && key !== id)
  if (id) recent.push(id)
  cachedFolderIds.value = recent.slice(-folderCacheLimit)
}, {immediate: true})
let  innerWidth =  window.innerWidth

let elNotification: ReturnType<typeof ElNotification> | null = null

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === settingConst.manyEmail.OPEN
})

watch(() => uiStore.changeNotice, () => {

  const settings = settingStore.settings

  let data = {
    notice: settings.notice,
    noticeWidth: settings.noticeWidth,
    noticeTitle: settings.noticeTitle,
    noticeContent: settings.noticeContent,
    noticeType: settings.noticeType,
    noticeDuration: settings.noticeDuration,
    noticePosition: settings.noticePosition,
    noticeOffset: settings.noticeOffset
  }

  showNotice(data)
})

watch(() => uiStore.changePreview, () => {
  showNotice(uiStore.previewData)
})

function showNotice(data: Partial<NoticeSettings>) {

  if (data.notice === settingConst.notice.CLOSE) {
    return;
  }

  if (elNotification) {
    elNotification.close()
  }

  const style = document.createElement('style');
  style.innerHTML = `
  .custom-notice.el-notification {
    --el-notification-width: min(${data.noticeWidth}px,calc(100% - 30px)) !important;
  }
  `;

  document.head.appendChild(style);

  const type = (['primary', 'success', 'warning', 'info', 'error'] as const).find(value => value === data.noticeType)
  const position = (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).find(value => value === data.noticePosition)
  elNotification = ElNotification({
    title: data.noticeTitle,
    message: `<div style="width: 100%;height: 100%;">${data.noticeContent}</div>`,
    type: type ?? '',
    duration: data.noticeDuration,
    position,
    offset: data.noticeOffset,
    dangerouslyUseHTMLString: true,
    customClass: 'custom-notice'
  })
}

onMounted(() => {
  window.addEventListener('resize', handleResize)
  handleResize()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

const handleResize = () => {
  if (['content','email','send'].includes(String(route.meta.name))) {
    if (innerWidth !==  window.innerWidth) {
      innerWidth = window.innerWidth;
      uiStore.accountShow = window.innerWidth >= 767;
    }
  }
}

</script>
<style lang="scss" scoped>

.block-show {
  position: fixed;
  @media (max-width: 767px) {
    position: absolute;
    right: 0;
    border: 0;
    height: 100%;
    width: 100%;
    background: #000000;
    opacity: 0.6;
    z-index: 10;
    transition: all 300ms;
  }
}

.block-hide {
  position: fixed;
  pointer-events: none;
  transition: all 300ms;
}

.show {
  transition: all 100ms;
  @media (max-width: 767px) {
    position: fixed;
    z-index: 100;
    width: 260px;
  }
}

.hide {
  transition: all 100ms;
  position: fixed;
  transform: translateX(-100%);
  opacity: 0;
  @media (max-width: 1024px) {
    width: 260px;
    z-index: 100;
  }
}


.main-box-show {
  display: grid;
  grid-template-columns: var(--account-panel-width) 1fr;
  height: calc(100% - 60px);
  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.main-box-hide {
  display: grid;
  grid-template-columns: 1fr;
  height: calc(100% - 60px);
}


.main-view {
  background: var(--el-bg-color);
}


.navigation {
  height: 30px;
  border-bottom: solid 1px var(--el-menu-border-color);
  display: inline-flex;
  justify-items: center;
  align-items: center;
  width: 100%;
  .tag {
    background: var(--el-bg-color);
    margin-left: 5px;
  }
}
</style>
