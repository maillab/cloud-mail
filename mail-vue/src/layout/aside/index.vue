<template>
  <el-scrollbar class="scroll">
    <div>
      <div class="title" :class="{ 'title-display': titleUsesDisplayFont }">
        <img class="logo" :src="logoUrl" alt="" />
        <div>{{settingStore.settings.title}}</div>
      </div>
      <button class="compose-bar" type="button" @click="openCompose">
        <Icon icon="hugeicons:quill-write-01" width="22" height="22" />
        <span>{{ $t('compose') }}</span>
      </button>
      <el-menu :collapse="false" text-color="#fff" active-text-color="#fff" style="margin-top: 6px">
        <el-menu-item @click="router.push({name: 'email'})" index="email"
                      :class="route.meta.name === 'email' ? 'choose-item' : ''">
          <Icon icon="hugeicons:mailbox-01" width="20" height="20" />
          <span class="menu-name" style="margin-left: 16px">{{$t('inbox')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'send'})" index="send"
                      :class="route.meta.name === 'send' ? 'choose-item' : ''">
          <Icon icon="cil:send" width="20" height="20" />
          <span class="menu-name" style="margin-left: 16px">{{$t('sent')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'draft'})" index="draft"
                      :class="route.meta.name === 'draft' ? 'choose-item' : ''">
          <Icon icon="ep:document" width="19" height="19" />
          <span class="menu-name" style="margin-left: 17px">{{$t('drafts')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'star'})" index="star"
                      :class="route.meta.name === 'star' ? 'choose-item' : ''">
          <Icon icon="solar:star-line-duotone" width="20" height="20" />
          <span class="menu-name" style="margin-left: 16px">{{$t('starred')}}</span>
        </el-menu-item>
        <button class="el-menu-item more-toggle" type="button"
                :aria-expanded="moreOpen" aria-controls="more-menu" @click="moreOpen = !moreOpen">
          <Icon :icon="moreOpen ? 'akar-icons:triangle-down-fill' : 'akar-icons:triangle-right-fill'"
                width="16" height="16" aria-hidden="true" />
          <span class="menu-name">{{ $t(moreOpen ? 'collapse' : 'more') }}</span>
        </button>
        <div id="more-menu" v-show="moreOpen">
          <el-menu-item @click="router.push({name: 'trash'})" index="trash"
                        :class="route.meta.name === 'trash' ? 'choose-item' : ''">
            <Icon style="margin-left: 2px" icon="uiw:delete" width="17" height="17" />
            <span class="menu-name" style="margin-left: 17px">{{$t('trash')}}</span>
          </el-menu-item>
          <el-menu-item @click="router.push({name: 'setting'})" index="setting"
                        :class="route.meta.name === 'setting' ? 'choose-item' : ''">
            <Icon icon="fluent:settings-48-regular" width="20" height="20" />
            <span class="menu-name" style="margin-left: 16px">{{$t('settings')}}</span>
          </el-menu-item>
        </div>
        <div class="folder-row folder-heading">
          <button class="el-menu-item more-toggle" type="button" :aria-expanded="foldersOpen"
                  aria-controls="folder-menu" @click="foldersOpen = !foldersOpen">
            <Icon :icon="foldersOpen ? 'akar-icons:triangle-down-fill' : 'akar-icons:triangle-right-fill'"
                  width="16" height="16" aria-hidden="true" />
            <span class="menu-name">{{ $t('folders') }}</span>
          </button>
          <button class="folder-action" type="button" :aria-label="$t('newFolder')" :title="$t('newFolder')"
                  :disabled="busy" @click="uiStore.openFolderEditor()">
            <Icon icon="ion:add-outline" width="21" height="21" />
          </button>
        </div>
        <div id="folder-menu" v-show="foldersOpen">
          <div v-for="(item, index) in emailStore.folders" :key="item.folderId" class="folder-row">
            <el-menu-item :index="'folder-' + item.folderId" :class="{'choose-item': currentId === item.folderId}"
                          @click="router.push(folderRoute(item.name))">
              <Icon icon="ion:folder-outline" width="19" height="19" />
              <span class="menu-name folder-name">{{ item.name }}</span>
            </el-menu-item>
            <el-dropdown trigger="click" placement="bottom-end" @command="folderCommand(item, $event)">
              <button type="button" class="folder-action" :disabled="busy" :aria-label="$t('folderActions', {name: item.name})">
                <Icon icon="ion:ellipsis-horizontal" width="18" height="18" />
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
        </div>
        <div class="manage-title" v-perm="['all-email:query','user:query','role:query','setting:query','analysis:query','reg-key:query']">
          <div>{{$t('manage')}}</div>
        </div>
        <el-menu-item @click="router.push({name: 'analysis'})" index="analysis" v-perm="'analysis:query'"
                      :class="route.meta.name === 'analysis' ? 'choose-item' : ''">
          <Icon icon="fluent:data-pie-20-regular" width="24" height="24" />
          <span class="menu-name" style="margin-left: 13px">{{$t('analytics')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'user'})" index="setting" v-perm="'user:query'"
                      :class="route.meta.name === 'user' ? 'choose-item' : ''">
          <Icon icon="si:user-alt-2-line" width="20" height="20" />
          <span class="menu-name" style="margin-left: 16px">{{$t('allUsers')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'all-email'})" index="all-email" v-perm="'all-email:query'"
                      :class="route.meta.name === 'all-email' ? 'choose-item' : ''">
          <Icon icon="fluent:mail-list-28-regular" width="22" height="22" />
          <span class="menu-name" style="margin-left: 15px">{{$t('allMail')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'role'})" index="setting" v-perm="'role:query'"
                      :class="route.meta.name === 'role' ? 'choose-item' : ''">
          <Icon icon="fluent:lock-closed-16-regular" width="22" height="22" />
          <span class="menu-name" style="margin-left: 15px">{{$t('permissions')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'reg-key'})" index="reg-key" v-perm="'reg-key:query'"
                      :class="route.meta.name === 'reg-key' ? 'choose-item' : ''">
          <Icon icon="fluent:fingerprint-20-filled" width="22" height="22" />
          <span class="menu-name" style="margin-left: 15px">{{$t('inviteCode')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'inbox-shares'})" index="inbox-shares" v-perm="'*'"
                      :class="route.meta.name === 'inbox-shares' ? 'choose-item' : ''">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
            <path d="M10 14l4-4M8 11l-3 3a4 4 0 0 0 5.7 5.7l3-3M16 13l3-3a4 4 0 0 0-5.7-5.7l-3 3"/>
          </svg>
          <span class="menu-name" style="margin-left: 15px">{{$t('inboxShares')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'sys-setting'})" index="sys-setting" v-perm="'setting:query'"
                      :class="route.meta.name === 'sys-setting' ? 'choose-item' : ''">
          <Icon icon="eos-icons:system-ok-outlined" width="18" height="18" style="margin-left: 2px" />
          <span class="menu-name" style="margin-left: 17px">{{$t('SystemSettings')}}</span>
        </el-menu-item>
      </el-menu>
    </div>
  </el-scrollbar>
  <el-dialog v-model="editor.open" append-to-body :title="$t(editor.id ? 'editFolder' : 'newFolder')"
             width="min(380px, 90vw)" :close-on-click-modal="!busy" :close-on-press-escape="!busy"
             :show-close="!busy" @opened="nameInput?.focus()">
    <el-input ref="nameInput" v-model="editor.name" :placeholder="$t('folderName')" :aria-label="$t('folderName')"
              :readonly="busy" @keyup.enter="saveFolder" />
    <template #footer>
      <el-button type="primary" style="width: 100%" :loading="busy" @click="saveFolder">
        {{ $t(editor.id ? 'save' : 'add') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import type { FolderRow } from '@/types/folder'
import router from "@/router/index";
import {computed, onMounted, ref, watch} from "vue";
import {useI18n} from 'vue-i18n'
import {useEmailStore} from '@/store/email'
import {folderRoute, useCurrentFolder} from '@/composables/useCurrentFolder'
import {useMailActions} from '@/composables/useMailActions'
import {folderAdd, folderUpdate, folderSort, folderDelete} from '@/request/folder'
import { useRoute } from "vue-router";
import {Icon} from "@iconify/vue";
import {useSettingStore} from "@/store/setting";
import {useUiStore} from "@/store/ui";

const settingStore = useSettingStore();
const uiStore = useUiStore();
const route = useRoute();
const moreOpen = computed({
  get: () => uiStore.moreOpen ?? ['trash', 'setting'].includes(String(route.name)),
  set: value => { uiStore.moreOpen = value }
})
const {t} = useI18n()
const emailStore = useEmailStore()
const foldersOpen = computed({
  get: () => uiStore.foldersOpen ?? (route.name === 'folder'),
  set: value => { uiStore.foldersOpen = value }
})
const busy = ref(false)
const editor = computed(() => uiStore.folderEditor)
const {moveMessages} = useMailActions()
const nameInput = ref<HTMLInputElement | null>(null)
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
      if (currentFolder.value?.folderId === id) {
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

const logoUrl = `${import.meta.env.BASE_URL}mail.png`
const titleUsesDisplayFont = computed(() => !/\p{Script=Han}/u.test(settingStore.settings.title || ''))

function openCompose() {
  uiStore.writerRef?.open()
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

.title {
  margin: 10px 6px;
  height: 45px;
  border-radius: 6px;
  display: flex;
  position: relative;
  font-size: 18px;
  font-weight: 600;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  color: #ffffff;
  transition: all 0.3s ease;
  max-width: 240px;
  padding: 0 10px;
  > div {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    max-width: calc(240px - 20px - 32px - 5px);
  }

  .logo {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    object-fit: contain;
  }

  .user-right-icon {
    align-self: center;
    position: absolute;
    font-size: 12px;
    right: 8px;
    color: #ffffff;
  }

}

.title.title-display {
  font-family: "BAHAMASB", Inter, "Helvetica Neue", Helvetica, sans-serif;
  font-size: 22px;
  font-weight: normal;
}

.compose-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: calc(100% - 24px);
  height: 42px;
  margin-right: 12px;
  margin-left: 12px;
  margin-bottom: 15px;
  border: 0;
  border-radius: 8px;
  background: #1890ff;
  color: #ffffff;
  font-family: inherit;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;

  &:hover {
    background: #1064c0;
  }

  @media (max-width: 767px) {
    display: none;
  }
}

.manage-title {
  margin-top: 25px;
  padding-left: 20px;
  color: #fff;
}

.el-menu-item {
  margin: 3px 12px !important;
  border-radius: 6px;
  height: 36px;
  padding: 10px !important;
}

#folder-menu .el-menu-item {
  padding-left: 11px !important;
}

#more-menu {
  display: grid;
  row-gap: 3px;

  .el-menu-item {
    margin-block: 0 !important;
  }
}

.more-toggle,
.folder-heading > .folder-action {
  --menu-label-color: #a7a4b5;
}

.more-toggle {
  width: calc(100% - 24px);
  border: 0;
  font-family: inherit;
  gap: 17px;
  color: var(--secondary-text-color);
  padding-left: 13px !important;

  .menu-name {
    color: var(--menu-label-color);
    transition: inherit;
  }

  &:focus-visible {
    outline: 2px solid currentColor;
  }
}

.folder-row {
  position: relative;

  .el-menu-item {
    padding-right: 40px !important;
  }

  > .el-dropdown, > .folder-action {
    position: absolute;
    right: 18px;
    top: 4px;
  }
}

.folder-heading > .folder-action {
  color: var(--menu-label-color);
  transition: color var(--el-transition-duration);
}

.folder-row .el-menu-item > .iconify {
  flex-shrink: 0;
}

.folder-name {
  margin-left: 17px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.delete-folder {
  color: var(--el-color-danger);
}

.folder-action {
  display: grid;
  place-items: center;
  color: #fff;
  background: transparent;
  border: 0;
  border-radius: 5px;
  width: 28px;
  height: 28px;
  padding: 0;
  cursor: pointer;

  &:hover, &[aria-expanded="true"] {
    background: rgba(255, 255, 255, 0.14);
  }
}

@media (max-width: 1024px) {
  .folder-heading .more-toggle[aria-expanded="false"] + .folder-action {
    display: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .folder-row:not(.folder-heading):not(:hover):not(:focus-within) .folder-action:not([aria-expanded="true"]) {
    opacity: 0;
  }
}

@media (min-width: 1025px) and (hover: hover) and (pointer: fine) {
  .folder-heading:not(:hover):not(:focus-within) > .folder-action {
    opacity: 0;
  }
}

.choose-item {
  font-weight: 400;
  background: var(--aside-menu-active-background) !important;
  backdrop-filter: blur(4px);
}

@media (hover: hover) {
  .el-menu-item:hover {
    background: rgba(255, 255, 255, 0.08) !important;
  }

  .more-toggle:hover,
  .more-toggle:hover .menu-name,
  .folder-heading:hover .more-toggle,
  .folder-heading:hover .menu-name,
  .folder-heading:hover > .folder-action {
    color: var(--el-menu-text-color);
  }
}

.menu-name {
  user-select: none;
}


:deep(.el-scrollbar__wrap--hidden-default ) {
  background: var(--aside-backgound) !important;
}

:deep(.el-menu-item) {
  background: var(--aside-backgound);
}

:deep(.el-menu) {
  background: var(--aside-backgound);
}

.el-menu {
  border-right: 0;
  width: 260px;
}

:deep(.el-divider__text) {
  background: var(--aside-backgound);
  color: #FFFFFF;
}

.scroll {

}
</style>
