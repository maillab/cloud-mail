<template>
  <div class="header" :class="{ 'account-show': accountPanelShow, 'long-title': currentFolder || route.meta.name === 'content' }">
    <div class="header-btn">
      <hanburger @click="changeAside"></hanburger>
      <span class="breadcrumb-item" :title="headerTitle">{{ headerTitle }}</span>
    </div>
    <div class="writer-box">
      <el-button
        class="writer"
        size="default"
        :aria-label="$t('compose')"
        @click="openSend"
      >
        <el-icon :size="23">
          <Icon icon="hugeicons:quill-write-01"/>
        </el-icon>
      </el-button>
    </div>
    <email-search
      v-if="showInboxSearch"
      :store="emailStore"
      :search-options="inboxSearchOptions"
      @search="returnToList('email')"
      @reset="returnToList('email')"
    />
    <email-search
      v-else-if="showSentSearch"
      :store="sendStore"
      :search-options="mixedSearchOptions"
      @search="returnToList('send')"
      @reset="returnToList('send')"
    />
    <email-search
      v-else-if="mailboxSearch"
      :key="mailboxSearch.key"
      :store="mailboxSearch.store"
      :search-options="mixedSearchOptions"
      @search="returnToList(mailboxSearch.route)"
      @reset="returnToList(mailboxSearch.route)"
    />
    <all-email-search
      v-else-if="showAllMailSearch"
      @search="returnToList('all-email')"
      @reset="returnToList('all-email')"
    />
    <div class="toolbar">
      <el-dropdown
        ref="userDropdownRef"
        trigger="click"
        :teleported="false"
        popper-class="detail-dropdown"
        @visible-change="userCardVisible = $event"
      >
        <div class="avatar">
          <div class="avatar-text">
            <div>{{ formatName(userStore.user?.email) }}</div>
          </div>
          <Icon class="setting-icon" icon="mingcute:down-small-fill" width="24" height="24"/>
        </div>
        <template #dropdown>
          <div class="user-details">
            <div class="details-avatar">
              {{ formatName(userStore.user?.email) }}
            </div>
            <div class="user-name">
              {{ userStore.user?.name }}
            </div>
            <div class="detail-email" @click="copyEmail(userStore.user?.email)">
              {{ userStore.user?.email }}
            </div>
            <div class="detail-user-type">
              <el-tag>{{ userStore.user?.role?.name }}</el-tag>
            </div>
            <div class="action-info">
              <div>
                <span style="margin-right: 10px">{{ $t('sendCount') }}</span>
                <span style="margin-right: 10px">{{ $t('accountCount') }}</span>
              </div>
              <div>
                <div>
                  <span v-if="sendCount" style="margin-right: 5px">{{ sendCount }}</span>
                  <el-tag>{{ sendType }}</el-tag>
                </div>
                <div>
                  <el-tag v-if="settingStore.settings.manyEmail === settingConst.manyEmail.CLOSE || settingStore.settings.addEmail === settingConst.addEmail.CLOSE">
                    {{ $t('disabled') }}
                  </el-tag>
                  <span v-else-if="accountCount && hasPerm('account:add')"
                        style="margin-right: 5px">{{ $t('totalUserAccount', {msg: accountCount}) }}</span>
                  <el-tag v-else-if="!accountCount && hasPerm('account:add')">{{ $t('unlimited') }}</el-tag>
                  <el-tag v-else-if="!hasPerm('account:add')">{{ $t('unauthorized') }}</el-tag>
                </div>
              </div>
            </div>
            <div class="logout">
              <el-button type="primary" :loading="logoutLoading" @click="clickLogout">{{ $t('logOut') }}</el-button>
            </div>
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
import {setExtend} from "@/utils/day"
import emailSearch from '@/components/email-search/index.vue'
import allEmailSearch from '@/components/all-email-search/index.vue'
import {useEmailStore} from '@/store/email'
import {folderRoute, useCurrentFolder} from '@/composables/useCurrentFolder'
import {useSendStore} from '@/store/send'

const {t} = useI18n();
const route = useRoute();
const settingStore = useSettingStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const emailStore = useEmailStore()
const sendStore = useSendStore()
const currentFolder = useCurrentFolder()
const headerTitle = computed(() => {
  if (route.meta.name === 'content') {
    const owner = isMailboxDetail('all-mail') ? emailStore.contentData.email?.userEmail : userStore.user?.email
    return owner || t('message')
  }
  return currentFolder.value?.name || t(String(route.meta.title))
})
const logoutLoading = ref(false)
const userDropdownRef = ref<DropdownInstance | null>(null)
const userCardVisible = ref(false)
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
const accountPanelShow = computed(() => uiStore.accountShow && settingStore.settings.manyEmail === settingConst.manyEmail.OPEN && hasPerm('account:query'))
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

function changeLang(lang: 'zh' | 'en') {
  setExtend(lang === 'en' ? 'en' : 'zh-cn')
  settingStore.lang = lang
}

function openSend() {
  uiStore.writerRef?.open()
}

function changeAside() {
  uiStore.asideShow = !uiStore.asideShow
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

function formatName(email = '') {
  return email[0]?.toUpperCase() || ''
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
</style>
<style lang="scss" scoped>

:deep(.el-popper.is-pure) {
  border-radius: 6px;
}

.user-details {
  width: 250px;
  font-size: 14px;
  display: grid;
  grid-template-columns: 1fr;
  justify-items: center;

  .user-name {
    font-weight: bold;
    margin-top: 10px;
    padding-left: 20px;
    padding-right: 20px;
    width: 250px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-align: center;
  }

  .detail-user-type {
    margin-top: 10px;
  }

  .action-info {
    width: 100%;
    display: grid;
    grid-template-columns: auto auto;
    margin-top: 10px;

    > div:first-child {
      display: grid;
      align-items: center;
      gap: 10px;
    }

    > div:last-child {
      display: grid;
      gap: 10px;
      text-align: center;

      > div {
        display: flex;
        align-items: center;
      }
    }
  }

  .detail-email {
    padding-left: 20px;
    padding-right: 20px;
    width: 250px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-align: center;
    color: var(--regular-text-color);
    cursor: pointer;
  }

  .logout {
    margin-top: 20px;
    width: 100%;
    padding-left: 10px;
    padding-right: 10px;
    padding-bottom: 10px;

    .el-button {
      border-radius: 6px;
      height: 28px;
      width: 100%;
    }
  }

  .details-avatar {
    margin-top: 20px;
    height: 40px;
    width: 40px;
    background: var(--el-bg-color);
    color: var(--el-text-color-primary);
    border: 1px solid var(--dark-border);
    font-size: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
  }
}


.header {
  text-align: right;
  font-size: 12px;
  display: grid;
  height: 100%;
  gap: 10px;
  grid-template-columns: auto 1fr;
  position: relative;
}

@media (min-width: 768px) {
  .header {
    --panel-offset: 0px;
    --subject-offset: var(--mail-checkbox-width);
    --search-left: max(160px, calc(var(--panel-offset) + var(--subject-offset)));
  }

  .header.account-show {
    --panel-offset: var(--account-panel-width);
  }

  .email-search,
  .all-email-search {
    position: absolute;
    left: var(--search-left);
    top: 50%;
    transform: translateY(-50%);
    z-index: 10;
    height: 36px;
    width: 450px;
    max-width: calc(100% - var(--search-left) - 80px);

    @media (max-width: 1080px) {
      width: 400px;
    }
  }

  .long-title {
    grid-template-columns: calc(var(--search-left) - 12px) 1fr;
  }
}

@media (min-width: 1367px) {
  .header {
    --subject-offset: calc(var(--mail-checkbox-width) + var(--mail-star-width) + var(--mail-sender-width) + var(--mail-subject-padding) - 3px);
  }
}

@media (max-width: 767px) {
  .header {
    display: flex;
    align-items: center;
  }

  .header-btn {
    flex: 1;
  }

  .toolbar {
    padding-left: 5px;
    flex-shrink: 0;
  }
}

.writer-box {
  display: none;

  @media (max-width: 767px) {
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-left: 0;
    flex-shrink: 0;

    .writer {
      width: 32px;
      height: 32px;
      padding: 0;
      border: none;
      background: transparent;
      box-shadow: none;
      --el-button-bg-color: transparent;
      --el-button-border-color: transparent;
      --el-button-hover-bg-color: transparent;
      --el-button-hover-border-color: transparent;
      --el-button-active-bg-color: transparent;
      --el-button-active-border-color: transparent;
      --el-button-outline-color: transparent;
    }
  }
}

.header-btn {
  display: inline-flex;
  align-items: center;
  height: 100%;
  min-width: 0;
}

.breadcrumb-item {
  min-width: 0;
  font-weight: bold;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.toolbar {
  display: flex;
  justify-content: end;
  align-items: center;
  gap: 15px;
  @media (max-width: 767px) {
    gap: 10px;
  }

  .icon-item {
    align-self: center;
    width: 30px;
    height: 30px;
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .icon-item:hover {
    background: var(--base-fill);
  }

  .avatar {
    display: flex;
    align-items: center;
    cursor: pointer;

    .avatar-text {
      box-sizing: border-box;
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      height: 32px;
      width: 32px;
      display: flex;
      justify-content: center;
      align-items: center;
      border-radius: 8px;
      border: 1px solid var(--dark-border);
    }

    .setting-icon {
      position: relative;
      top: 0;
      margin-right: 10px;
      bottom: 10px;
    }
  }

}

.el-tooltip__trigger:first-child:focus-visible {
  outline: unset;
}
</style>
