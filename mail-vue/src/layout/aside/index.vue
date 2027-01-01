<template>
  <div class="aside-inner" :class="{ 'is-collapsed': collapsed }">
    <el-scrollbar class="scroll">
      <div class="aside-body">
        <div class="brand">
          <img class="logo" :src="logoUrl" alt=""/>
          <span class="brand-name" :class="{ 'title-display': titleUsesDisplayFont }">
            {{ settingStore.settings.title }}
          </span>
        </div>

        <el-tooltip :disabled="!collapsed" :content="$t('compose')" placement="right">
          <button type="button" class="compose-btn" @click="openWrite">
            <Icon icon="hugeicons:quill-write-01" width="20" height="20"/>
            <span class="compose-text">{{ $t('compose') }}</span>
          </button>
        </el-tooltip>

        <nav class="nav">
          <el-tooltip v-for="item in navItems" :key="item.name"
                      :disabled="!collapsed" :content="$t(item.label)" placement="right">
            <button type="button" class="nav-item"
                    :class="{ active: route.meta.name === item.name }"
                    @click="router.push({name: item.name})">
              <Icon class="nav-icon" :icon="item.icon" width="20" height="20"/>
              <span class="nav-label">{{ $t(item.label) }}</span>
            </button>
          </el-tooltip>
        </nav>

        <!-- 文件夹 -->
        <div v-if="!collapsed" class="folder-section">
          <div class="folder-head">
            <button type="button" class="folder-title" @click="foldersOpen = !foldersOpen">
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
            <div v-if="!emailStore.folders.length" class="folder-empty">
              {{ $t('newFolder') }}
            </div>
          </div>
        </div>
      </div>
    </el-scrollbar>

    <div class="aside-footer">
      <el-tooltip :disabled="!collapsed" :content="currentEmail" placement="right">
        <button type="button" class="account-trigger" @click="uiStore.toggleAccountPanel()">
          <span class="account-avatar">{{ accountInitial }}</span>
          <span class="account-meta">
            <span class="account-mail">{{ currentEmail }}</span>
            <span class="account-label">{{ $t('account') }}</span>
          </span>
          <Icon class="account-caret" icon="fluent:chevron-up-16-regular" width="16" height="16"/>
        </button>
      </el-tooltip>
    </div>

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

<script setup>
import router from "@/router/index.js";
import { useRoute } from "vue-router";
import {Icon} from "@iconify/vue";
import {computed, onMounted, ref, watch} from "vue";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting.js";
import {useUiStore} from "@/store/ui.js";
import {useAccountStore} from "@/store/account.js";
import {useUserStore} from "@/store/user.js";
import {useWriterStore} from "@/store/writer.js";
import {useEmailStore} from "@/store/email.js";
import {folderRoute, useCurrentFolder} from "@/composables/useCurrentFolder.js";
import {useMailActions} from "@/composables/useMailActions.js";
import {folderAdd, folderUpdate, folderSort, folderDelete} from "@/request/folder.js";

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

const logoUrl = `${import.meta.env.BASE_URL}mail.png`
// 中文标题用系统字体，纯西文标题用上游带的展示字体
const titleUsesDisplayFont = computed(() => !/\p{Script=Han}/u.test(settingStore.settings.title || ''))

const NAV_ITEMS = [
  {name: 'email', icon: 'hugeicons:mailbox-01', label: 'inbox'},
  {name: 'send', icon: 'cil:send', label: 'sent'},
  {name: 'draft', icon: 'ep:document', label: 'drafts'},
  {name: 'star', icon: 'solar:star-line-duotone', label: 'starred'},
  {name: 'trash', icon: 'uiw:delete', label: 'trash'},
  {name: 'setting', icon: 'fluent:settings-48-regular', label: 'settings'}
]

const navItems = computed(() => NAV_ITEMS)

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
const nameInput = ref(null)
const currentFolder = useCurrentFolder()
const currentId = computed(() => currentFolder.value?.folderId)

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
        currentFolder.value.name = name
        await router.replace({...folderRoute(name), query: route.query, hash: route.hash})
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

async function folderCommand(item, command) {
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
  writerStore.startNew()
}

</script>

<style lang="scss" scoped>
@font-face {
  font-family: "BAHAMASB";
  src: url("/fonts/BAHAMASB.woff") format("woff");
  font-weight: normal;
  font-style: normal;
  font-display: swap;
}

.aside-inner {
  width: 224px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--mail-canvas);
  overflow: hidden;

  &.is-collapsed {
    width: 64px;
  }

  .scroll {
    flex: 1;
    min-height: 0;
  }
}

.aside-body {
  padding: 12px 8px 16px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 10px 16px;
  color: var(--el-text-color-primary);

  .logo {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    object-fit: contain;
  }

  .brand-name {
    font-size: 15px;
    font-weight: 500;
    letter-spacing: 0.01em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.title-display {
  font-family: "BAHAMASB", Inter, "Helvetica Neue", Helvetica, sans-serif;
  font-size: 20px;
  font-weight: normal;
}

.compose-btn {
  width: 100%;
  height: 42px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 18px;
  margin-bottom: 14px;
  border-radius: 999px;
  background: var(--el-color-primary);
  color: #ffffff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.08), 0 1px 3px rgba(16, 24, 40, 0.06);
  transition: background 0.15s ease, box-shadow 0.15s ease;
}

.compose-btn:hover {
  background: var(--el-color-primary-dark-2);
  box-shadow: 0 2px 6px rgba(16, 24, 40, 0.16);
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-top: 6px;
  border-top: 1px solid var(--mail-hairline);
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  color: var(--el-text-color-regular);
  font-size: 13.5px;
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
  background: var(--el-color-primary-light-8);
  color: var(--el-color-primary);
  font-weight: 500;

  .nav-icon {
    color: var(--el-color-primary);
  }
}

/* 文件夹 */
.folder-section {
  margin-top: 12px;
  padding-top: 10px;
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
  width: 26px;
  height: 26px;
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
    height: 34px;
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
  padding: 6px 14px;
  font-size: 12px;
  color: var(--secondary-text-color);
}

.delete-folder {
  color: var(--el-color-danger);
}

/* 收起为图标栏 */
.is-collapsed {
  .aside-body {
    padding: 12px 6px 16px;
  }

  .brand {
    justify-content: center;
    padding: 4px 0 16px;

    .brand-name {
      display: none;
    }
  }

  .compose-btn {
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
  padding: 8px;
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
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--el-color-primary-light-8);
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
  border-radius: 999px;
  padding-left: 22px;
  padding-right: 22px;
}
</style>
