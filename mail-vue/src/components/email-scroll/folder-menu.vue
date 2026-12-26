<template>
  <el-dropdown class="folder-menu" :trigger="canHover ? 'hover' : 'click'" placement="bottom-start"
               :show-arrow="false" :show-timeout="80" :hide-timeout="220"
               :popper-options="{modifiers: [{name: 'offset', options: {offset: [0, 2]}}]}"
               max-height="min(360px, 65vh)" @command="handleCommand">
    <slot>
      <button type="button" class="move-button" :disabled="moving" :aria-label="$t('moveToFolder')">
        <Icon icon="carbon:folder-move-to" width="20" height="20" />
      </button>
    </slot>
    <template #dropdown>
      <el-dropdown-menu @wheel.stop>
        <el-dropdown-item v-for="folder in folders" :key="folder.folderId" :command="folder.folderId"
                          :disabled="folder.folderId === currentId">
          <Icon icon="ion:folder-outline" width="19" height="19" />
          <span class="folder-label">{{ folder.name }}</span>
        </el-dropdown-item>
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

<script setup>
import {Icon} from '@iconify/vue'
import {useMediaQuery} from '@vueuse/core'
import {useUiStore} from '@/store/ui.js'

const props = defineProps({folders: Array, currentId: Number, moving: Boolean, emailIds: Array})
const emit = defineEmits(['move', 'create'])
const uiStore = useUiStore()
const canHover = useMediaQuery('(hover: hover)')

function handleCommand(command) {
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
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.move-button:hover:not(:disabled) {
  color: var(--el-color-primary);
}

.folder-label {
  margin-left: 8px;
  max-width: min(240px, 55vw);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
