<template>
  <div class="main-box" :class="{ 'mail-workspace': isMailWorkspace, 'has-message': isDetail, 'split-workspace': splitView }">
    <div class="mail-shell" v-show="isMailWorkspace">
      <header class="workspace-heading">
        <div><h1>{{ mailboxTitle }}</h1><p>{{ accountEmail }}</p></div>
      </header>
      <div class="mail-panes">
        <section class="list-pane" :aria-label="mailboxTitle" v-show="!isDetail || splitView">
          <keep-alive>
            <component v-if="listName !== 'folder' && mailComponents[listName]" :is="mailComponents[listName]" :key="listName" />
          </keep-alive>
          <keep-alive v-for="id in cachedFolderIds" :key="id">
            <component v-if="listName === 'folder' && selectedFolder?.folderId === id" :is="mailComponents.folder" :folder-id="id" />
          </keep-alive>
        </section>
        <section class="reading-pane" :aria-label="settingStore.lang === 'zh' ? '邮件阅读面板' : 'Reading pane'" v-if="isDetail || splitView">
          <router-view v-if="isDetail" />
          <div v-else class="reading-placeholder">
            <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="7" y="11" width="34" height="26" rx="4"/><path d="m8 14 16 12 16-12" /></svg>
            <h2>{{ settingStore.lang === 'zh' ? '选择一封邮件' : 'Select a message' }}</h2>
            <p>{{ settingStore.lang === 'zh' ? '在此阅读和回复，邮件列表始终保留在侧。' : 'Read and reply here while keeping your mailbox in view.' }}</p>
          </div>
        </section>
      </div>
    </div>
    <div class="page-shell" v-show="!isMailWorkspace">
    <router-view class="main-view" v-slot="{ Component, route: pageRoute }">
      <keep-alive :include="['sys-setting','user','role','analysis','reg-key']">
        <component v-if="!isMailWorkspace" :is="Component" :key="pageRoute.name" />
      </keep-alive>
    </router-view>
    </div>
  </div>
</template>
<script setup lang="ts">
import { settingConst } from '@entity-const'
import type { NoticeSettings } from '@/types/setting'
import type { Component } from 'vue'
import {useUiStore} from "@/store/ui";
import {useSettingStore} from "@/store/setting";
import {computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, watch} from "vue";
import {useEmailStore} from '@/store/email'
import {useCurrentFolder} from '@/composables/useCurrentFolder'
import {useRoute} from 'vue-router'
import {useMediaQuery} from '@vueuse/core'
import {useAccountStore} from '@/store/account'
import {useUserStore} from '@/store/user'
import {useI18n} from 'vue-i18n'

const settingStore = useSettingStore()
const uiStore = useUiStore();
const emailStore = useEmailStore()
const currentFolder = useCurrentFolder()
const route = useRoute()
const {t} = useI18n()
const accountStore = useAccountStore()
const userStore = useUserStore()
const wideScreen = useMediaQuery('(min-width: 1200px)')
const mailComponents: Record<string, Component> = {
  email: defineAsyncComponent(() => import('@/views/email/index.vue')),
  send: defineAsyncComponent(() => import('@/views/send/index.vue')),
  draft: defineAsyncComponent(() => import('@/views/draft/index.vue')),
  star: defineAsyncComponent(() => import('@/views/star/index.vue')),
  trash: defineAsyncComponent(() => import('@/views/trash/index.vue')),
  folder: defineAsyncComponent(() => import('@/views/folder/index.vue')),
  'all-email': defineAsyncComponent(() => import('@/views/all-email/index.vue'))
}
const isDetail = computed(() => route.name === 'content')
const listName = computed(() => isDetail.value
  ? ({inbox: 'email', sent: 'send', starred: 'star', trash: 'trash', folder: 'folder', 'all-mail': 'all-email'} as Record<string, string>)[String(route.params.mailbox)] || 'email'
  : String(route.name))
const isMailWorkspace = computed(() => !!mailComponents[listName.value])
const selectedFolder = computed(() => currentFolder.value || (isDetail.value && listName.value === 'folder'
  ? emailStore.folders.find(folder => folder.folderId === emailStore.contentData.email?.folderId) : undefined))
const splitView = computed(() => wideScreen.value && isMailWorkspace.value && listName.value !== 'draft')
provide('compactMailList', splitView)
const mailboxKeys: Record<string, string> = {email: 'inbox', send: 'sent', star: 'starred', trash: 'trash', draft: 'drafts', 'all-email': 'allMail'}
const mailboxTitle = computed(() => listName.value === 'folder' ? selectedFolder.value?.name || t('folders')
  : t(mailboxKeys[listName.value] || 'inbox'))
const accountEmail = computed(() => accountStore.currentAccount?.email || userStore.user?.email)
const cachedFolderIds = ref<number[]>([])
const folderCacheLimit = 8

// 每个文件夹独立缓存，删除或淘汰时只卸载对应的 KeepAlive。
watch([() => selectedFolder.value?.folderId, () => emailStore.folders], ([id, folders]) => {
  const existing = new Set(folders.map(folder => folder.folderId))
  const recent = cachedFolderIds.value.filter(key => existing.has(key) && key !== id)
  if (id) recent.push(id)
  cachedFolderIds.value = recent.slice(-folderCacheLimit)
}, {immediate: true})

let elNotification: ReturnType<typeof ElNotification> | null = null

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

// 多邮箱已移到左下角浮层，这里只负责窄屏时收起浮层
const handleResize = () => {
  if (window.innerWidth < 1025) {
    uiStore.closeAccountPanel()
  }
}

</script>
<style lang="scss" scoped>
.main-box { flex: 1; min-height: 0; min-width: 0; overflow: hidden; border: 1px solid var(--mail-border); border-radius: 12px; background: var(--mail-surface); }
.page-shell { height: 100%; min-height: 0; }
.main-view { background: var(--mail-surface); height: 100%; min-height: 0; }
.mail-shell { height: 100%; min-height: 0; display: grid; grid-template-rows: 76px minmax(0,1fr); }
.workspace-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 24px; border-bottom: 1px solid var(--mail-border); }
.workspace-heading h1 { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.45; letter-spacing: -.02em; }
.workspace-heading p { font-size: 12px; color: var(--mail-muted); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 55vw; }
.workspace-caption { color: var(--mail-muted); font-size: 12px; }
.mail-panes, .list-pane, .reading-pane { min-width: 0; min-height: 0; height: 100%; overflow: hidden; }
.mail-panes { display: flex; }
.list-pane { flex: 1; }
.reading-pane { flex: 1; background: var(--mail-surface); }
.split-workspace .list-pane { flex: 0 0 340px; border-right: 1px solid var(--mail-border); }
.reading-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; padding: 32px; color: var(--mail-muted); text-align: center; background: var(--mail-canvas); }
.reading-placeholder svg { width: 48px; height: 48px; margin-bottom: 20px; color: var(--mail-icon); }
.reading-placeholder h2 { font-size: 17px; color: var(--mail-ink); font-weight: 500; margin-bottom: 8px; }
.reading-placeholder p { font-size: 13px; max-width: 300px; }
@media(min-width: 1440px) { .split-workspace .list-pane { flex-basis: 380px; } }
@media(min-width: 1800px) { .split-workspace .list-pane { flex-basis: 420px; } }
@media(max-width: 767px) {
  .main-box { border: 0; border-radius: 0; }
  .mail-shell { grid-template-rows: 66px minmax(0,1fr); }
  .workspace-heading { padding: 10px 16px; }
  .workspace-heading h1 { font-size: 18px; }
  .workspace-caption { display: none; }
  .has-message .mail-shell { grid-template-rows: minmax(0,1fr); }
  .has-message .workspace-heading { display: none; }
}
</style>
