<template>
  <div class="header">
    <div class="header-btn">
      <hanburger :label="settingStore.lang === 'zh' ? '切换导航' : 'Toggle navigation'" :expanded="uiStore.asideShow && (isNarrow || !uiStore.asideCollapse)" @toggle-click="changeAside" />
      <router-link to="/inbox" class="app-brand" :title="settingStore.settings.title || 'Cloud Mail'">
        <span class="brand-symbol"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="m4 7 8 6 8-6" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg></span>
        <span class="brand-name">{{ settingStore.settings.title || 'Cloud Mail' }}</span>
      </router-link>
    </div>
    <button type="button" class="writer-box" :aria-label="$t('compose')" @click="openSend">
      <div class="writer">
        <Icon icon="hugeicons:quill-write-01" width="22" height="22"/>
      </div>
    </button>
    <email-search
      v-if="showInboxSearch"
      :store="emailStore"
      :search-options="inboxSearchOptions"
      class="header-search"
      @search="returnToList('email')"
      @reset="returnToList('email')"
    />
    <email-search
      v-else-if="showSentSearch"
      :store="sendStore"
      :search-options="mixedSearchOptions"
      class="header-search"
      @search="returnToList('send')"
      @reset="returnToList('send')"
    />
    <email-search
      v-else-if="mailboxSearch"
      :key="mailboxSearch.key"
      :store="mailboxSearch.store"
      :search-options="mixedSearchOptions"
      class="header-search"
      @search="returnToList(mailboxSearch.route)"
      @reset="returnToList(mailboxSearch.route)"
    />
    <all-email-search
      v-else-if="showAllMailSearch"
      class="header-search"
      @search="returnToList('all-email')"
      @reset="returnToList('all-email')"
    />
    <email-search
      v-else
      :store="emailStore"
      :search-options="inboxSearchOptions"
      class="header-search"
      @search="router.push({name: 'email'})"
      @reset="router.push({name: 'email'})"
    />
    <div class="toolbar">
      <button type="button" class="icon-item settings-entry" :aria-label="$t('settings')" :title="$t('settings')" @click="router.push({name: 'setting'})"><Icon icon="fluent:settings-48-regular" width="20" height="20"/></button>
      <button type="button" v-if="uiStore.dark" class="sun-icon icon-item" :aria-label="$t('lightTheme')" :title="$t('lightTheme')" @click="openDark">
        <Icon icon="mingcute:sun-fill"/>
      </button>
      <button type="button" v-else class="dark-icon icon-item" :aria-label="$t('darkTheme')" :title="$t('darkTheme')" @click="openDark">
        <Icon icon="solar:moon-linear"/>
      </button>
      <button type="button" class="notice icon-item" :aria-label="$t('noticeInfo')" :title="$t('noticeInfo')" @click="openNotice">
        <Icon icon="streamline-plump:announcement-megaphone"/>
      </button>
      <el-dropdown v-if="manageItems.length" class="management-menu" trigger="click" placement="bottom-end"
                   popper-class="management-dropdown" :max-height="360" @visible-change="manageVisible = $event"
                   @command="router.push({name: $event})">
        <button type="button" class="icon-item manage-entry" :class="{active: manageActive || manageVisible}"
                :aria-label="$t('manage')" :title="$t('manage')" :aria-expanded="manageVisible" aria-haspopup="menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="14" y="4" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="4" y="14" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6"/><rect x="14" y="14" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6"/></svg>
          <span class="manage-label">{{ $t('manage') }}</span>
        </button>
        <template #dropdown>
          <el-dropdown-menu class="management-items" :aria-label="$t('manage')">
            <el-dropdown-item v-for="item in manageItems" :key="item.name" :command="item.name"
                              :class="{active: isManagementPage(item.name)}" :aria-current="isManagementPage(item.name) ? 'page' : undefined">
              <Icon :icon="item.icon" width="18" height="18"/><span>{{ $t(item.label) }}</span>
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-dropdown ref="userDropdownRef" trigger="click" :teleported="false" popper-class="detail-dropdown"
                   @visible-change="userCardVisible = $event">
        <button type="button" class="avatar" :aria-label="userStore.user?.email" :aria-expanded="userCardVisible" aria-haspopup="menu">
          <div class="avatar-text">
            <div>{{ formatName(userStore.user?.email) }}</div>
          </div>
          <Icon class="setting-icon" icon="mingcute:down-small-fill" width="24" height="24"/>
        </button>
        <template #dropdown>
          <div class="user-details">
            <div class="card-head">
              <div class="card-avatar">{{ formatName(userStore.user?.email) }}</div>
              <div class="card-id">
                <div class="card-name">{{ userStore.user?.name }}</div>
                <button type="button" class="card-email" :title="$t('copyEmail')" @click="copyEmail(userStore.user?.email)">
                  {{ userStore.user?.email }}
                </button>
              </div>
            </div>
            <div class="card-rows">
              <div class="card-row">
                <span class="row-label">{{ $t('quotaSend') }}</span>
                <span class="row-value">
                  <span v-if="sendCount" class="row-num">{{ sendCount }}</span>
                  <el-tag size="small" effect="plain">{{ sendType }}</el-tag>
                </span>
              </div>
              <div class="card-row">
                <span class="row-label">{{ $t('quotaAccount') }}</span>
                <span class="row-value">
                  <el-tag v-if="settingStore.settings.manyEmail === settingConst.manyEmail.CLOSE || settingStore.settings.addEmail === settingConst.addEmail.CLOSE" size="small" effect="plain">
                    {{ $t('disabled') }}
                  </el-tag>
                  <span v-else-if="accountCount && hasPerm('account:add')" class="row-num">
                    {{ $t('totalUserAccount', {msg: accountCount}) }}
                  </span>
                  <el-tag v-else-if="!accountCount && hasPerm('account:add')" size="small" effect="plain">
                    {{ $t('unlimited') }}
                  </el-tag>
                  <el-tag v-else-if="!hasPerm('account:add')" size="small" effect="plain">
                    {{ $t('unauthorized') }}
                  </el-tag>
                </span>
              </div>
              <div class="card-row">
                <span class="row-label">{{ $t('quotaRole') }}</span>
                <span class="row-value">
                  <el-tag size="small" effect="plain">{{ userStore.user?.role?.name }}</el-tag>
                </span>
              </div>
            </div>
            <button type="button" class="card-action" :disabled="logoutLoading" @click="clickLogout">
              <Icon icon="fluent:arrow-exit-20-regular" width="18" height="18"/>
              <span>{{ $t('logOut') }}</span>
            </button>
          </div>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<script setup lang="ts">
import { roleConst, settingConst } from '@entity-const'
import type { DropdownInstance } from 'element-plus'
import router from "@/router";
import {useMediaQuery} from '@vueuse/core';
import hanburger from '@/components/hamburger/index.vue'
import {logout} from "@/request/login";
import {Icon} from "@iconify/vue";
import {useUiStore} from "@/store/ui";
import {useUserStore} from "@/store/user";
import {useRoute, type RouteLocationRaw} from "vue-router";
import {computed, onBeforeUnmount, onMounted, ref} from "vue";
import {useSettingStore} from "@/store/setting";
import {hasPerm} from "@/perm/perm"
import {useI18n} from "vue-i18n";
import {useWriterStore} from "@/store/writer"
import emailSearch from '@/components/email-search/index.vue'
import allEmailSearch from '@/components/all-email-search/index.vue'
import {useEmailStore} from '@/store/email'
import {folderRoute, useCurrentFolder} from '@/composables/useCurrentFolder'
import {useSendStore} from '@/store/send'

const {t} = useI18n();
const route = useRoute();
const isNarrow = useMediaQuery('(max-width: 1024px)');
const settingStore = useSettingStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const writerStore = useWriterStore();
const emailStore = useEmailStore()
const sendStore = useSendStore()
const currentFolder = useCurrentFolder()
const logoutLoading = ref(false)
const userDropdownRef = ref<DropdownInstance | null>(null)
const userCardVisible = ref(false)
const manageVisible = ref(false)
const manageItems = computed(() => [
  {name: 'analysis', icon: 'fluent:data-pie-20-regular', label: 'analytics', perm: 'analysis:query'},
  {name: 'user', icon: 'si:user-alt-2-line', label: 'allUsers', perm: 'user:query'},
  {name: 'all-email', icon: 'fluent:mail-list-28-regular', label: 'allMail', perm: 'all-email:query'},
  {name: 'role', icon: 'fluent:lock-closed-16-regular', label: 'permissions', perm: 'role:query'},
  {name: 'reg-key', icon: 'fluent:fingerprint-20-filled', label: 'inviteCode', perm: 'reg-key:query'},
  {name: 'sys-setting', icon: 'eos-icons:system-ok-outlined', label: 'SystemSettings', perm: 'setting:query'}
].filter(item => userStore.user?.permKeys?.some(key => key === '*' || key === item.perm)))

const manageActive = computed(() => manageItems.value.some(item => isManagementPage(item.name)))

function isManagementPage(name: string) {
  return route.meta.name === name || (name === 'all-email' && isMailboxDetail('all-mail'))
}

const outsidePointerEvents = ['mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel']
let blockOutsideClick = false
const inboxSearchOptions = computed(() => [
  {label: t('subject'), type: 'subject'},
  {label: t('searchSummaryContent'), type: 'content'},
  {label: t('sender'), type: 'sender'},
  {label: t('searchSenderAddress'), type: 'senderAddress'},
])
const mixedSearchOptions = computed(() => [
  ...inboxSearchOptions.value,
  {label: t('searchRecipientAddress'), type: 'recipientAddress'},
])
const mailboxSearch = computed(() => {
  let key, target
  if (route.name === 'draft') {
    key = 'draft'
  } else if (route.name === 'star' || isMailboxDetail('starred')) {
    key = 'star'
  } else if (route.name === 'trash' || isMailboxDetail('trash')) {
    key = 'trash'
  } else {
    const folder = isMailboxDetail('folder')
      ? emailStore.folders.find(item => item.folderId === emailStore.contentData.email?.folderId)
      : currentFolder.value
    if (!folder) return null
    key = 'folder:' + folder.folderId
    target = folderRoute(folder.name)
  }
  return {key, route: target ?? {name: key}, store: emailStore.mailboxSearch(key)}
})
const showInboxSearch = computed(() =>
  route.meta.name === 'email' || isMailboxDetail('inbox')
)
const showSentSearch = computed(() =>
  route.meta.name === 'send' || isMailboxDetail('sent')
)
const showAllMailSearch = computed(() =>
  route.meta.name === 'all-email' || isMailboxDetail('all-mail')
)

function isMailboxDetail(mailbox: string) {
  return route.meta.name === 'content' && route.params.mailbox === mailbox
}

function returnToList(target: RouteLocationRaw) {
  if (route.meta.name !== 'content') return
  router.push(typeof target === 'string' ? {name: target} : target)
}

const accountCount = computed(() => {
  return userStore.user?.role?.accountCount
})

const sendType = computed(() => {

  if (!userStore.canSendEmail) {
    return t('unauthorized')
  }

  if (settingStore.settings.send === settingConst.send.CLOSE) {
    return t('disabled')
  }

  if (userStore.user?.role?.sendType === roleConst.sendType.INTERNAL) {
    return t('sendInternal')
  }

  if (!userStore.user?.role?.sendCount) {
    return t('unlimited')
  }

  if (userStore.user?.role?.sendType === roleConst.sendType.DAY) {
    return t('daily')
  }

  if (userStore.user?.role?.sendType === roleConst.sendType.COUNT) {
    return t('total')
  }
})

const sendCount = computed(() => {


  if (!userStore.canSendEmail) {
    return null
  }

  if (userStore.user?.role?.sendType === roleConst.sendType.INTERNAL) {
    return null
  }

  if (!userStore.user?.role?.sendCount) {
    return null
  }

  if (settingStore.settings.send === settingConst.send.CLOSE) {
    return null
  }

  return userStore.user?.sendCount + '/' + userStore.user?.role?.sendCount
})

async function copyEmail(email = '') {
  try {
    await navigator.clipboard.writeText(email);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true,
    })
  }
}

function openNotice() {
  uiStore.showNotice()
}

function openDark() {
  switchDark(!uiStore.dark, document.documentElement)
}

function switchDark(nextIsDark: boolean, root: HTMLElement) {
  root.classList.toggle('dark', nextIsDark)
  const metaTag = document.getElementById('theme-color-meta');
  metaTag?.setAttribute('content', nextIsDark ? '#171b22' : '#f7f8fa');
  uiStore.dark = nextIsDark
}

function openSend() {
  writerStore.startNew()
}

function changeAside() {
  // 窄屏是抽屉，宽屏是「收起成图标栏」
  if (window.innerWidth < 1025) {
    uiStore.asideShow = !uiStore.asideShow
  } else {
    uiStore.asideCollapse = !uiStore.asideCollapse
  }
}

function clickLogout() {
  logoutLoading.value = true
  logout().then(() => {
    localStorage.removeItem("token")
    router.replace('/login')
  }).finally(() => {
    logoutLoading.value = false
  })
}

function formatName(email: string | null | undefined = '') {
  return email?.[0]?.toUpperCase() || ''
}

function isInsideUserCard(target: EventTarget | null) {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null
  if (!(element instanceof Element)) return false
  if (userDropdownRef.value?.$el?.contains(element)) return true
  return !!element.closest('.detail-dropdown')
}

function handleUserCardPointerDown(event: PointerEvent) {
  blockOutsideClick = userCardVisible.value && !isInsideUserCard(event.target)
  if (!blockOutsideClick) return

  event.preventDefault()
  event.stopPropagation()
  userDropdownRef.value?.handleClose()
}

function handleUserCardPointerEvent(event: Event) {
  if (!blockOutsideClick) return
  event.preventDefault()
  event.stopPropagation()
  if (event.type === 'pointerup' || event.type === 'pointercancel') {
    setTimeout(() => {
      blockOutsideClick = false
    })
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleUserCardPointerDown, true)
  outsidePointerEvents.forEach(type => {
    document.addEventListener(type, handleUserCardPointerEvent, true)
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleUserCardPointerDown, true)
  outsidePointerEvents.forEach(type => {
    document.removeEventListener(type, handleUserCardPointerEvent, true)
  })
})

</script>
<style>
.detail-dropdown {
  color: var(--el-text-color-primary) !important;
}
.management-dropdown {
  max-width: calc(100vw - 24px);
  border-radius: 12px !important;
}
.management-dropdown .el-dropdown-menu { padding: 6px; min-width: 188px; }
.management-dropdown .el-dropdown-menu__item { gap: 10px; min-height: 38px; padding: 0 12px; border-radius: 7px; font-size: 13px; }
.management-dropdown .el-dropdown-menu__item.active { background: var(--mail-accent-soft); color: var(--mail-accent); }
.management-dropdown .el-dropdown-menu__item svg { flex-shrink: 0; color: var(--mail-icon); }
.management-dropdown .el-dropdown-menu__item.active svg { color: inherit; }
</style>
<style lang="scss" scoped>

:deep(.el-popper.is-pure) {
  border-radius: 16px;
}

.user-details {
  width: min(320px, calc(100vw - 40px));
  padding: 6px 0 0;
  font-size: 13px;
  display: flex;
  flex-direction: column;

  .card-head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 18px 20px;
  }

  .card-avatar {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 600;
    color: var(--mail-accent);
    background: var(--mail-accent-soft);
    user-select: none;
  }

  .card-id {
    min-width: 0;
    flex: 1;
  }

  .card-name {
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .card-email {
    margin-top: 2px;
    font-size: 12.5px;
    color: var(--secondary-text-color);
    cursor: pointer;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    &:hover {
      color: var(--el-color-primary);
    }
  }

  .card-rows {
    padding: 4px 16px 10px;
    border-top: 1px solid var(--mail-hairline);
  }

  .card-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 32px;
  }

  .row-label {
    color: var(--secondary-text-color);
    white-space: nowrap;
  }

  .row-value {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: var(--el-text-color-primary);
    text-align: right;
  }

  .row-num {
    font-variant-numeric: tabular-nums;
  }

  .card-action {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 11px 16px;
    border-top: 1px solid var(--mail-hairline);
    color: var(--el-text-color-regular);
    font-size: 13px;
    cursor: pointer;
    text-align: left;
    transition: background 0.12s ease, color 0.12s ease;

    &:hover {
      background: var(--mail-nav-hover);
      color: var(--el-text-color-primary);
    }

    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }
}


.header { position: relative; display: flex; align-items: center; height: 100%; gap: 16px; }
.header-btn { display: flex; align-items: center; gap: 8px; width: 200px; flex-shrink: 0; min-width: 0; }
.app-brand { display: flex; align-items: center; gap: 9px; min-width: 0; color: var(--mail-ink); text-decoration: none; }
.brand-symbol { display: grid; place-items: center; color: var(--mail-accent); flex-shrink: 0; }
.brand-name { font-weight: 650; font-size: 18px; letter-spacing: -.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.header-search { position: relative !important; top: auto !important; transform: none !important; flex: 1 1 0; width: auto !important; min-width: 0; max-width: 640px; margin: 0; }
.writer-box { display: none; cursor: pointer; flex-shrink: 0; }
.writer { width: 36px; height: 36px; border-radius: 8px; background: var(--mail-accent-soft); color: var(--mail-accent); display: grid; place-items: center; }
.toolbar { display: flex; align-items: center; gap: 4px; margin-left: auto; flex-shrink: 0; }
.icon-item { width: 36px; height: 36px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; color: var(--mail-icon); transition: background 150ms,color 150ms; }
.icon-item svg { width: 20px !important; height: 20px !important; }
.icon-item:hover { background: var(--mail-nav-hover); color: var(--mail-ink); }
.manage-entry { width: auto; gap: 7px; padding: 0 10px; font-size: 13px; }
.manage-entry.active { color: var(--mail-accent); background: var(--mail-accent-soft); }
.manage-label { white-space: nowrap; }
.avatar { display: flex; align-items: center; padding: 2px; margin-left: 8px; cursor: pointer; border-radius: 50%; }
.avatar-text { background: var(--mail-accent-soft); color: var(--mail-accent); width: 32px; height: 32px; font-size: 13px; font-weight: 600; display: grid; place-items: center; border-radius: 50%; }
.setting-icon { display: none; }
@media(max-width: 1024px) { .writer-box { display: flex; } .header { gap: 12px; } .header-btn { width: 188px; } }
@media(max-width: 767px) {
  .header { gap: 2px; } .header-btn { gap: 2px; width: auto; flex: 1; }
  .app-brand { gap: 6px; } .brand-name { max-width: 112px; font-size: 16px; } .brand-symbol { display: none; }
  .header-search { position: static !important; flex: 0 0 auto; margin: 0 2px; }
  .manage-label { display: none; } .manage-entry { padding: 0; }
  .toolbar { gap: 0; } .toolbar .notice, .settings-entry { display: none; }
  .icon-item { width: 34px; height: 36px; } .avatar { margin-left: 2px; } .writer { width: 34px; height: 36px; }
}
@media(max-width: 359px) { .brand-name { max-width: 88px; } }
</style>
