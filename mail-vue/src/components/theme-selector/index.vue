<template>
  <div class="theme-settings">
    <div class="mode-options" role="radiogroup" :aria-label="t('themeMode')">
      <label
        v-for="option in modeOptions"
        :key="option.value"
        class="mode-card"
        :class="{ 'is-selected': uiStore.mode === option.value }"
      >
        <span class="mode-preview" :class="'preview-' + option.value" aria-hidden="true">
          <span class="preview-sidebar"><i/><i/><i/></span>
          <span class="preview-main"><i/><i/><i/></span>
        </span>
        <span class="mode-caption">
          <span>{{ t(option.label) }}</span>
          <input
            type="radio"
            :name="modeGroup"
            :value="option.value"
            :checked="uiStore.mode === option.value"
            @change="uiStore.setMode(option.value)"
          >
        </span>
      </label>
    </div>

    <div v-for="group in colorGroups" :key="group.mode" class="color-group">
      <div class="color-title">{{ t(group.label) }}</div>
      <div class="swatches" role="radiogroup" :aria-label="t(group.label)">
        <button
          v-for="preset in themePresets"
          :key="preset.id"
          type="button"
          role="radio"
          class="swatch-item"
          :class="{ 'is-selected': currentTheme(group.mode) === preset.id }"
          :aria-checked="currentTheme(group.mode) === preset.id"
          :aria-label="t(preset.label)"
          @click="uiStore.setTheme(group.mode, preset.id)"
        >
          <span
            class="swatch-dot"
            :style="{ background: group.mode === 'dark' ? preset.dark : preset.light }"
          />
          <span class="swatch-label">{{ t(preset.label) }}</span>
        </button>
        <span
          class="swatch-item swatch-custom"
          :class="{ 'is-selected': currentTheme(group.mode) === CUSTOM_THEME_ID }"
        >
          <el-color-picker
            :model-value="currentCustom(group.mode)"
            :predefine="predefineColors"
            size="small"
            @change="color => uiStore.setCustomColor(group.mode, color)"
          />
          <span class="swatch-label">{{ t('customTheme') }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import {useId} from 'vue'
import {useI18n} from 'vue-i18n'
import {useUiStore} from '@/store/ui.js'
import {CUSTOM_THEME_ID, themePresets} from '@/utils/theme.js'

const {t} = useI18n()
const uiStore = useUiStore()
const modeGroup = useId()

const modeOptions = [
  {label: 'lightTheme', value: 'light'},
  {label: 'darkTheme', value: 'dark'},
  {label: 'followSystem', value: 'system'},
]

const colorGroups = [
  {mode: 'light', label: 'lightModeTheme'},
  {mode: 'dark', label: 'darkModeTheme'},
]

const predefineColors = themePresets.flatMap(preset => [preset.light, preset.dark])

function currentTheme(themeMode) {
  return themeMode === 'dark' ? uiStore.darkTheme : uiStore.lightTheme
}

function currentCustom(themeMode) {
  return themeMode === 'dark' ? uiStore.customDarkColor : uiStore.customLightColor
}
</script>

<style scoped lang="scss">
.theme-settings {
  display: grid;
  gap: 28px;
  width: 100%;
}

.mode-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  width: 100%;
  max-width: 480px;
}

.mode-card {
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--el-border-color);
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

.mode-preview {
  display: flex;
  aspect-ratio: 1.6;
  overflow: hidden;
  border: 1px solid #dfe1e5;
  border-radius: 4px;
  background: #ffffff;

  i {
    display: block;
    height: 6px;
    border-radius: 2px;
    background: #e2e4e8;
  }

  .preview-sidebar {
    display: grid;
    align-content: start;
    gap: 8px;
    width: 28%;
    padding: 12px 6px;
    background: #f0f1f3;

    i:first-child {
      background: #91caff;
    }
  }

  .preview-main {
    display: grid;
    flex: 1;
    align-content: start;
    gap: 12px;
    padding: 12px;

    i:first-child {
      width: 55%;
    }
  }

  &.preview-dark {
    background: #202124;
    border-color: #45474b;

    i {
      background: #505359;
    }

    .preview-sidebar {
      background: #303236;

      i:first-child {
        background: #409eff;
      }
    }
  }

  &.preview-system {
    background: linear-gradient(135deg, #ffffff 0 50%, #202124 50% 100%);
    border-color: #aeb1b8;

    .preview-sidebar {
      background: linear-gradient(135deg, #f0f1f3 0 50%, #303236 50% 100%);
    }
  }
}

.mode-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 30px;
  padding-top: 4px;
  font-size: 13px;
  color: var(--el-text-color-primary);

  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  input {
    flex-shrink: 0;
    margin: 0;
    accent-color: var(--el-color-primary);
    cursor: pointer;
  }
}

.color-group {
  display: grid;
  gap: 12px;
}

.color-title {
  font-size: 14px;
  font-weight: bold;
  color: var(--el-text-color-primary);
}

.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.swatch-item {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: none;
  background: none;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 3px;
    border-radius: 6px;
  }

  &.is-selected {
    .swatch-dot,
    :deep(.el-color-picker__trigger) {
      box-shadow: 0 0 0 2px var(--el-bg-color), 0 0 0 4px var(--el-color-primary);
    }

    .swatch-label {
      color: var(--el-color-primary);
      font-weight: bold;
    }
  }
}

.swatch-dot {
  width: 28px;
  height: 28px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 50%;
}

.swatch-custom {
  :deep(.el-color-picker__trigger) {
    width: 28px;
    height: 28px;
    padding: 2px;
    border-radius: 50%;
  }

  :deep(.el-color-picker__color) {
    border-radius: 50%;
  }
}
</style>
