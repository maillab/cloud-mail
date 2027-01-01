<template>
  <el-dropdown class="folder-menu" :trigger="canHover ? 'hover' : 'click'" placement="bottom-start"
               :show-arrow="false" :show-timeout="80" :hide-timeout="220"
               :popper-options="{modifiers: [{name: 'offset', options: {offset: [0, 2]}}]}"
               @command="handleCommand">
    <slot>
      <button type="button" class="move-button" :disabled="moving" :aria-label="$t('moveToFolder')">
        <Icon icon="carbon:folder-move-to" width="20" height="20" />
      </button>
    </slot>
    <template #dropdown>
      <el-dropdown-menu class="move-menu" @wheel.stop>
        <li v-if="folders.length" class="folder-list" role="none">
          <ul role="group" :aria-label="$t('folders')">
            <el-dropdown-item v-for="folder in folders" :key="folder.folderId" :command="folder.folderId"
                              :disabled="folder.folderId === currentId">
              <Icon icon="ion:folder-outline" width="19" height="19" />
              <span class="folder-label">{{ folder.name }}</span>
            </el-dropdown-item>
          </ul>
        </li>
        <el-dropdown-item v-if="currentId" :command="0" :divided="folders.length > 0">
          <Icon icon="carbon:reset-alt" width="19" height="19" />
          <span class="folder-label">{{ $t('removeFromFolder') }}</span>
        </el-dropdown-item>
        <el-dropdown-item command="create" :divided="!currentId && folders.length > 0">
          <Icon icon="ion:add-outline" width="19" height="19" />
          <span class="folder-label">{{ $t('createFolder') }}</span>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import type { FolderRow } from '@/types/folder'
import {Icon} from '@iconify/vue'
import {useMediaQuery} from '@vueuse/core'
import {useUiStore} from '@/store/ui'

const props = defineProps<{folders: FolderRow[]; currentId?: number | null; moving?: boolean; emailIds: number[]}>()
const emit = defineEmits(['move', 'create'])
const uiStore = useUiStore()
const canHover = useMediaQuery('(hover: hover)')

function handleCommand(command: number | 'create') {
  if (command !== 'create') return emit('move', command)
  emit('create')
  uiStore.openFolderEditor(null, props.emailIds)
}
</script>

<style scoped>
.folder-menu,
.move-button {
  color: inherit;
}
.move-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.move-button:hover:not(:disabled) {
  color: var(--mail-accent);
  background: var(--mail-hover);
}

.move-menu {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-width: 180px;
  max-height: min(360px, 65vh);
}

.move-menu > .folder-list {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.folder-list > ul {
  margin: 0;
  padding: 0;
}

.move-menu > :not(.folder-list) {
  flex: none;
}

.folder-label {
  margin-left: 8px;
  max-width: min(240px, 55vw);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
