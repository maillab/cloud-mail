<template>
  <div class="aside-inner" :class="{ 'is-collapsed': collapsed }">
    <el-scrollbar class="scroll">
      <div class="aside-body">
        <div class="nav-mobile-heading"><span>{{ settingStore.settings.title || 'Cloud Mail' }}</span><button type="button" class="close-nav" :aria-label="settingStore.lang === 'zh' ? '关闭导航' : 'Close navigation'" @click="uiStore.asideShow = false">×</button></div>
    <div class="account-switch">
      <el-tooltip :disabled="!collapsed" :content="currentEmail" placement="right">
        <button type="button" class="account-trigger" :aria-expanded="uiStore.accountPanel" aria-haspopup="dialog" :aria-label="currentEmail" @click="uiStore.toggleAccountPanel()">
          <span class="account-avatar">{{ accountInitial }}</span>
          <span class="account-meta">
            <span class="account-mail">{{ currentEmail }}</span>
            <span class="account-label">{{ $t('account') }}</span>
          </span>
          <Icon class="account-caret" icon="fluent:chevron-down-16-regular" width="16" height="16"/>
        </button>
      </el-tooltip>
    </div>


        <el-tooltip :disabled="!collapsed" :content="$t('compose')" placement="right">
          <button type="button" class="compose-btn" :aria-label="$t('compose')" @click="openWrite">
            <Icon icon="hugeicons:quill-write-01" width="20" height="20"/>
            <span class="compose-text">{{ $t('compose') }}</span>
          </button>
        </el-tooltip>

        <nav class="nav" :aria-label="settingStore.lang === 'zh' ? '邮箱导航' : 'Mailbox navigation'">
          <el-tooltip v-for="item in navItems" :key="item.name"
                      :disabled="!collapsed" :content="$t(item.label)" placement="right">
            <button type="button" class="nav-item"
                    :class="{ active: activeNav === item.name }" :aria-current="activeNav === item.name ? 'page' : undefined" :aria-label="$t(item.label)"
                    @click="router.push({name: item.name})">
              <Icon class="nav-icon" :icon="item.icon" width="20" height="20"/>
              <span class="nav-label">{{ $t(item.label) }}</span>
            </button>
          </el-tooltip>
        </nav>

        <!-- 文件夹 -->
        <div v-if="!collapsed" class="folder-section">
          <div class="folder-head">
            <button type="button" class="folder-title" :aria-expanded="foldersOpen" @click="foldersOpen = !foldersOpen">
              <Icon class="folder-caret" :class="{ closed: !foldersOpen }"
                    icon="fluent:chevron-down-16-regular" width="14" height="14"/>
              <span>{{ $t('folders') }}</span>
            </button>
            <button type="button" class="folder-action" :aria-label="$t('newFolder')" :title="$t('newFolder')"
                    :disabled="busy" @click="uiStore.openFolderEditor()">
              <Icon icon="ion:add-outline" width="18" height="18"/>
            </button>
          </div>
          <div v-show="foldersOpen" class="folder-list">
            <div v-for="(item, index) in emailStore.folders" :key="item.folderId" class="folder-row">
              <button type="button" class="nav-item folder-item"
                      :class="{ active: currentId === item.folderId }"
                      @click="router.push(folderRoute(item.name))">
                <Icon class="nav-icon" icon="ion:folder-outline" width="18" height="18"/>
                <span class="nav-label folder-name">{{ item.name }}</span>
              </button>
              <el-dropdown trigger="click" placement="bottom-end" @command="folderCommand(item, $event)">
                <button type="button" class="folder-action folder-more" :disabled="busy"
                        :aria-label="$t('folderActions', {name: item.name})">
                  <Icon icon="ion:ellipsis-horizontal" width="16" height="16"/>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="edit">{{ $t('editFolder') }}</el-dropdown-item>
                    <el-dropdown-item command="up" :disabled="index === 0">{{ $t('moveUp') }}</el-dropdown-item>
                    <el-dropdown-item command="down" :disabled="index === emailStore.folders.length - 1">{{ $t('moveDown') }}</el-dropdown-item>
                    <el-dropdown-item command="delete" divided>
                      <span class="delete-folder">{{ $t('deleteFolder') }}</span>
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
            <button v-if="!emailStore.folders.length" type="button" class="folder-empty" @click="uiStore.openFolderEditor()">
              <Icon icon="ion:add-outline" width="16" height="16"/>
              <span>{{ $t('newFolder') }}</span>
            </button>
          </div>
        </div>
      </div>
    </el-scrollbar>

    <el-dialog v-model="editor.open" append-to-body :title="$t(editor.id ? 'editFolder' : 'newFolder')"
               width="min(380px, 90vw)" :close-on-click-modal="!busy" :close-on-press-escape="!busy"
               :show-close="!busy" @opened="nameInput?.focus()">
      <div class="folder-dialog-body">
        <label class="folder-dialog-label">{{ $t('folderName') }}</label>
        <el-input ref="nameInput" v-model="editor.name" :placeholder="$t('folderName')" :aria-label="$t('folderName')"
                  :readonly="busy" size="large" @keyup.enter="saveFolder"/>
      </div>
      <template #footer>
        <el-button text :disabled="busy" @click="editor.open = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" class="folder-submit" :loading="busy" @click="saveFolder">
          {{ $t(editor.id ? 'save' : 'add') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import type { FolderRow } from '@/types/folder'
import router from "@/router/index";
import { useRoute } from "vue-router";
import {Icon} from "@iconify/vue";
import {computed, onMounted, ref, watch} from "vue";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting";
import {useUiStore} from "@/store/ui";
import {useAccountStore} from "@/store/account";
import {useUserStore} from "@/store/user";
import {useWriterStore} from "@/store/writer";
import {useEmailStore} from "@/store/email";
import {folderRoute, useCurrentFolder} from "@/composables/useCurrentFolder";
import {useMailActions} from "@/composables/useMailActions";
import {folderAdd, folderUpdate, folderSort, folderDelete} from "@/request/folder";

defineProps({
  collapsed: {
    type: Boolean,
    default: false
  }
})

const {t} = useI18n();
const settingStore = useSettingStore();
const uiStore = useUiStore();
const accountStore = useAccountStore();
const userStore = useUserStore();
const writerStore = useWriterStore();
const emailStore = useEmailStore();
const route = useRoute();
const NAV_ITEMS = [
  {name: 'email', icon: 'hugeicons:mailbox-01', label: 'inbox'},
  {name: 'send', icon: 'cil:send', label: 'sent'},
  {name: 'draft', icon: 'ep:document', label: 'drafts'},
  {name: 'star', icon: 'solar:star-line-duotone', label: 'starred'},
  {name: 'trash', icon: 'uiw:delete', label: 'trash'},
  {name: 'setting', icon: 'fluent:settings-48-regular', label: 'settings'}
]

const navItems = computed(() => NAV_ITEMS)
const activeNav = computed(() => {
  if (route.name !== 'content') return route.meta.name
  return {inbox: 'email', sent: 'send', starred: 'star', trash: 'trash', 'all-mail': 'all-email'}[String(route.params.mailbox)]
})

const currentEmail = computed(() => {
  return accountStore.currentAccount?.email || userStore.user?.email || ''
})

const accountInitial = computed(() => {
  return (currentEmail.value[0] || '?').toUpperCase()
})

const foldersOpen = computed({
  get: () => uiStore.foldersOpen ?? (route.name === 'folder' || emailStore.folders.length > 0),
  set: value => { uiStore.foldersOpen = value }
})

const busy = ref(false)
const editor = computed(() => uiStore.folderEditor)
const {moveMessages} = useMailActions()
const nameInput = ref<HTMLInputElement | null>(null)
const currentFolder = useCurrentFolder()
const currentId = computed(() => currentFolder.value?.folderId || (route.name === 'content' && route.params.mailbox === 'folder' ? emailStore.contentData.email?.folderId : undefined))

watch([() => emailStore.foldersLoaded, () => route.params.folderName], ([loaded, name]) => {
  if (loaded && name && !currentFolder.value) router.replace({name: 'email'})
}, {immediate: true})

onMounted(async () => {
  // 初始化时读取失败，进入侧边栏后重试一次。
  if (emailStore.foldersLoaded) return
  busy.value = true
  try {
    await emailStore.loadFolders()
  } catch (error) {
    console.error(error)
  } finally {
    busy.value = false
  }
})

async function saveFolder() {
  if (busy.value) return
  const {id, emailIds} = editor.value
  const name = editor.value.name.trim()
  if (!name) {
    ElMessage.error(t('folderNameRequired'))
    nameInput.value?.focus()
    return
  }
  busy.value = true
  try {
    let createdId
    if (id) {
      await folderUpdate(id, name)
      if (currentId.value === id) {
        const folder = emailStore.folders.find(item => item.folderId === id)
        if (folder) folder.name = name
        if (route.name === 'folder') await router.replace({...folderRoute(name), query: route.query, hash: route.hash})
      }
    } else {
      createdId = await folderAdd(name)
    }
    editor.value.open = false
    foldersOpen.value = true
    try {
      if (createdId && emailIds.length) await moveMessages(createdId, emailIds, name)
    } finally {
      await emailStore.loadFolders()
    }
  } finally {
    busy.value = false
  }
}

async function folderCommand(item: FolderRow, command: 'edit' | 'up' | 'down' | 'delete') {
  if (busy.value) return
  if (command === 'edit') return uiStore.openFolderEditor(item)
  if (command === 'delete') {
    const confirmed = await ElMessageBox.confirm(t('deleteFolderConfirm', {name: item.name}), {
      confirmButtonText: t('delete'), cancelButtonText: t('cancel'), type: 'warning'
    }).catch(() => false)
    if (!confirmed) return
  }
  busy.value = true
  try {
    if (command === 'delete') {
      await folderDelete(item.folderId)
      const scroll = emailStore.folderScrolls[item.folderId]
      const {text, startDate, endDate} = emailStore.mailboxSearch('folder:' + item.folderId).searchParams
      // 搜索结果为空或列表尚未加载完成时，不能判断文件夹为空。
      if (text || startDate || endDate || !scroll || scroll.firstLoad || scroll.loading || scroll.emailList.length) {
        emailStore.emailScroll?.refreshList()
        emailStore.sendScroll?.refreshList()
      }
      if (currentId.value === item.folderId) {
        await router.replace({name: 'email'})
      }
    } else {
      await folderSort(item.folderId, command)
    }
    await emailStore.loadFolders()
  } finally {
    busy.value = false
  }
}

function openWrite() {
  if (window.matchMedia('(max-width: 1024px)').matches) uiStore.asideShow = false
  writerStore.startNew()
}

</script>

<style lang="scss" scoped>


.aside-inner {
  width: 232px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--mail-canvas);
  overflow: hidden;

  &.is-collapsed {
    width: 72px;
  }

  .scroll {
    flex: 1;
    min-height: 0;
  }
}

.aside-body {
  padding: 12px 12px 20px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 72px; padding: 0 12px;
  color: var(--el-text-color-primary);

  .logo {
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    object-fit: contain;
  }

  .brand-name {
    font-size: 20px;
    font-weight: 600;
    letter-spacing: 0.01em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}



.compose-btn {
  width: 100%;
  min-width: 0;
  height: 40px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 24px;
  margin-bottom: 16px;
  border-radius: 8px;
  background: var(--mail-accent);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: none;
  transition: background 0.15s ease, box-shadow 0.15s ease;
}

.compose-btn:hover {
  filter: brightness(.95);
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-top: 0;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 38px;
  padding: 0 12px;
  border-radius: 8px;
  color: var(--el-text-color-regular);
  font-size: 14px;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease, color 0.12s ease;

  .nav-icon {
    flex-shrink: 0;
    color: var(--mail-icon);
    transition: color 0.12s ease;
  }

  .nav-label {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.nav-item:hover {
  background: var(--mail-nav-hover);
}

.nav-item.active {
  background: var(--mail-accent-soft);
  color: var(--mail-ink);
  font-weight: 600;

  .nav-icon {
    color: var(--el-color-primary);
  }
}

/* 文件夹 */
.folder-section {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--mail-hairline);
}

.folder-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 4px 14px;
}

.folder-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--secondary-text-color);
  cursor: pointer;
}

.folder-caret {
  transition: transform 0.15s ease;

  &.closed {
    transform: rotate(-90deg);
  }
}

.folder-action {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  color: var(--secondary-text-color);
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;

  &:hover {
    background: var(--mail-nav-hover);
    color: var(--el-text-color-primary);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.folder-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.folder-row {
  display: flex;
  align-items: center;
  gap: 2px;

  .folder-item {
    flex: 1;
    min-width: 0;
    height: 38px;
  }

  .folder-more {
    opacity: 0;
    flex-shrink: 0;
  }

  &:hover .folder-more,
  &:focus-within .folder-more {
    opacity: 1;
  }
}

@media (hover: none) {
  .folder-row .folder-more {
    opacity: 1;
  }
}

.folder-name {
  min-width: 0;
}

.folder-empty {
  display: flex; align-items: center; gap: 8px;
  width: calc(100% - 8px); margin: 2px 4px 0; padding: 8px 10px;
  border-radius: 8px; font-size: 12.5px; text-align: left; cursor: pointer;
  color: var(--secondary-text-color);
  transition: background 0.12s ease, color 0.12s ease;
}
.folder-empty:hover {
  background: var(--mail-nav-hover);
  color: var(--el-text-color-primary);
}

.delete-folder {
  color: var(--el-color-danger);
}

/* 收起为图标栏 */
.is-collapsed {
  .aside-body {
    padding: 12px 10px 20px;
  }

  .brand {
    justify-content: center;
    padding: 0;

    .brand-name {
      display: none;
    }
  }

  .compose-btn {
    width: 100%; min-width: 0;
    justify-content: center;
    padding: 0;

    .compose-text {
      display: none;
    }
  }

  .nav-item {
    justify-content: center;
    gap: 0;
    padding: 0;

    .nav-label {
      display: none;
    }
  }

  .account-trigger {
    justify-content: center;
    padding: 6px 0;
  }

  .account-meta,
  .account-caret {
    display: none;
  }
}

/* 左下角：多邮箱入口 */
.aside-footer {
  flex-shrink: 0;
  padding: 16px 12px max(16px, env(safe-area-inset-bottom));
  border-top: 1px solid var(--mail-hairline);
}

.account-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.account-trigger:hover {
  background: var(--mail-nav-hover);
}

.account-avatar {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--mail-accent-soft);
  color: var(--el-color-primary);
  font-size: 12px;
  font-weight: 600;
  user-select: none;
}

.account-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  line-height: 1.35;
}

.account-mail {
  font-size: 12.5px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.account-label {
  font-size: 11px;
  color: var(--secondary-text-color);
}

.account-caret {
  flex-shrink: 0;
  color: var(--secondary-text-color);
}

.folder-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.folder-dialog-label {
  font-size: 12.5px;
  color: var(--secondary-text-color);
}

.folder-submit {
  border-radius: 8px;
  padding-left: 22px;
  padding-right: 22px;
}
.close-nav { display: none; margin-left: auto; width: 36px; height: 36px; border-radius: 50%; cursor: pointer; color: var(--mail-muted); font-size: 26px; }
@media(max-width: 1024px) { .close-nav { display: grid; place-items: center; } }

.nav-mobile-heading { display: none; }
.account-switch { padding: 0 0 12px; margin-bottom: 12px; border-bottom: 1px solid var(--mail-border); }
.account-avatar { width: 30px; height: 30px; border-radius: 8px; font-size: 12px; }
.account-trigger { gap: 8px; padding: 8px 6px; border-radius: 8px; }
.account-mail { font-size: 12px; font-weight: 550; }
.account-label { font-size: 11px; }
.nav-item { width: 100%; font-size: 13px; }
.is-collapsed .account-switch { padding-bottom: 12px; }
.is-collapsed .account-trigger { padding: 6px 0; }
:global(html.dark .compose-btn) { color: #152b4b; }
@media(max-width: 1024px) {
  .aside-inner { width: 264px; }
  .nav-mobile-heading { display: flex; align-items: center; gap: 12px; height: 44px; font-weight: 600; padding: 0 6px; margin-bottom: 10px; }
}
</style>
