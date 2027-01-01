<template>
  <div class="theme-options" role="radiogroup" :aria-label="t('themeStyle')">
    <label
      v-for="option in themeOptions"
      :key="option.label"
      class="theme-card"
      :class="{ 'is-selected': uiStore.dark === option.dark }"
    >
      <span class="theme-preview" :class="{ 'preview-dark': option.dark }" aria-hidden="true">
        <span class="preview-header"><i/><i/></span>
        <span class="preview-sidebar"><i/><i/><i/></span>
        <span class="preview-main"><i/><i/><i/></span>
        <span class="preview-reader"><i/><i/><i/></span>
      </span>
      <span class="theme-caption">
        <span>{{ t(option.label) }}</span>
        <input
          type="radio"
          :name="groupName"
          :value="option.dark"
          :checked="uiStore.dark === option.dark"
          @change="changeDark(option.dark)"
        >
      </span>
    </label>
  </div>
</template>

<script setup lang="ts">
import {useId} from 'vue'
import {useI18n} from 'vue-i18n'
import {useUiStore} from '@/store/ui'

const {t} = useI18n()
const uiStore = useUiStore()
const groupName = useId()
const themeOptions = [
  {label: 'lightTheme', dark: false},
  {label: 'darkTheme', dark: true},
]

function changeDark(nextIsDark: boolean) {
  if (nextIsDark === uiStore.dark) return

  const root = document.documentElement
  root.classList.toggle('dark', nextIsDark)
  document.getElementById('theme-color-meta')?.setAttribute(
    'content',
    nextIsDark ? '#171b22' : '#f7f8fa'
  )
  uiStore.dark = nextIsDark
}
</script>

<style scoped lang="scss">
.theme-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 180px));
  gap: 16px;
  width: 100%;
  max-width: 376px;
}

.theme-card {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--mail-border);
  border-radius: 8px;
  cursor: pointer;

  &:hover,
  &.is-selected {
    border-color: var(--el-color-primary);
  }

  &.is-selected {
    box-shadow: 0 0 0 1px var(--el-color-primary);
  }

  &:has(input:focus-visible) {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 3px;
  }
}

.theme-preview {
  display: grid;
  grid-template-columns: 24% 32% minmax(0,1fr);
  grid-template-rows: 18px minmax(0,1fr);
  aspect-ratio: 1.6;
  overflow: hidden;
  border: 1px solid #e4e8ef;
  border-radius: 4px;
  background: #ffffff;
  i { display: block; height: 4px; border-radius: 1px; background: #dce3ee; }
  .preview-header { grid-column: 1/-1; display: flex; align-items: center; gap: 10px; padding: 5px 7px; background: #f7f8fa; border-bottom: 1px solid #e4e8ef; }
  .preview-header i:first-child { width: 20%; background: #2563eb; }
  .preview-header i:last-child { width: 45%; height: 7px; background: #e4e8ef; }
  .preview-sidebar { display: grid; align-content: start; gap: 7px; padding: 10px 5px; background: #f7f8fa; }
  .preview-sidebar i:first-child { background: #c9dafa; }
  .preview-main { display: grid; align-content: start; gap: 9px; padding: 10px 5px; border-right: 1px solid #e4e8ef; }
  .preview-main i:first-child { background: #c9dafa; }
  .preview-reader { display: grid; align-content: start; gap: 8px; padding: 10px 7px; }
  .preview-reader i:first-child { width: 60%; }
  .preview-reader i:last-child { width: 80%; }
  &.preview-dark {
    background: #202630;
    border-color: #363e4b;
    i { background: #445067; }
    .preview-header { background: #171b22; border-color: #363e4b; }
    .preview-header i:first-child { background: #9bbcff; }
    .preview-header i:last-child { background: #363e4b; }
    .preview-sidebar { background: #171b22; }
    .preview-main { border-color: #363e4b; }
    .preview-sidebar i:first-child, .preview-main i:first-child { background: #496798; }
  }
}

.theme-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 32px;
  padding-top: 4px;
  font-size: 14px;
  color: var(--el-text-color-primary);

  input {
    flex-shrink: 0;
    margin: 0;
    accent-color: var(--el-color-primary);
    cursor: pointer;
  }
}
</style>
