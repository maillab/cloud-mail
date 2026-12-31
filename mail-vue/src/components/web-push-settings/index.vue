<template>
  <div class="web-push-settings">
    <div class="web-push-status-row">
      <div class="web-push-status">
        <span class="status-dot" :class="{ active: state.enabled }"></span>
        <span>{{ statusText }}</span>
      </div>
      <div class="web-push-actions">
        <el-button
            v-if="state.enabled"
            :loading="testing"
            :disabled="changing"
            @click="sendTest"
        >
          {{ t('webPushTest') }}
        </el-button>
        <el-button
            v-if="state.enabled"
            type="danger"
            plain
            :loading="changing"
            @click="disable"
        >
          {{ t('webPushDisable') }}
        </el-button>
        <el-button
            v-else-if="canEnable"
            type="primary"
            :loading="changing"
            :disabled="testing"
            @click="enable"
        >
          {{ t('webPushEnable') }}
        </el-button>
      </div>
    </div>
    <div class="web-push-hint">{{ description }}</div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import {
  disableWebPush,
  enableWebPush,
  getCurrentPushSubscription,
  getWebPushState
} from '@/utils/web-push.js'
import { testPush } from '@/request/push.js'

defineOptions({
  name: 'web-push-settings'
})

const { t } = useI18n()
const loading = ref(true)
const changing = ref(false)
const testing = ref(false)
const loadError = ref(false)
const state = ref({
  supported: false,
  reason: 'unsupported',
  enabled: false,
  configured: false,
  permission: 'unsupported'
})

const statusText = computed(() => {
  if (loading.value) return t('webPushChecking')
  if (loadError.value) return t('webPushUnavailable')
  if (!state.value.supported) return t('webPushUnavailable')
  if (!state.value.configured) return t('webPushAdminDisabled')
  return state.value.enabled ? t('webPushEnabled') : t('webPushDisabled')
})

const description = computed(() => {
  if (loading.value) return ''
  if (loadError.value) return t('webPushLoadFailed')
  if (!state.value.supported) {
    if (state.value.reason === 'insecure') return t('webPushInsecure')
    if (state.value.reason === 'iosInstall') return t('webPushIosInstall')
    return t('webPushUnsupported')
  }
  if (!state.value.configured) return t('webPushAdminDisabledHint')
  if (state.value.permission === 'denied') return t('webPushPermissionDenied')
  return t('webPushDesc')
})

const canEnable = computed(() => {
  return !loading.value
      && !loadError.value
      && state.value.supported
      && state.value.configured
      && state.value.permission !== 'denied'
})

async function refresh() {
  loading.value = true
  loadError.value = false
  try {
    state.value = await getWebPushState()
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function enable() {
  if (changing.value) return
  changing.value = true
  try {
    await enableWebPush()
    await refresh()
    if (state.value.enabled) {
      ElMessage({
        message: t('webPushEnabledSuccess'),
        type: 'success',
        plain: true
      })
    }
  } catch (error) {
    if (error?.reason === 'denied') {
      ElMessage({
        message: t('webPushPermissionDenied'),
        type: 'warning',
        plain: true
      })
      await refresh()
    } else if (error?.reason) {
      await refresh()
    } else if (typeof error?.code !== 'number') {
      ElMessage({
        message: t('webPushEnableFailed'),
        type: 'error',
        plain: true
      })
    }
  } finally {
    changing.value = false
  }
}

async function disable() {
  if (changing.value) return
  changing.value = true
  try {
    await disableWebPush()
    await refresh()
    ElMessage({
      message: t('webPushDisabledSuccess'),
      type: 'success',
      plain: true
    })
  } catch (error) {
    await refresh()
    if (typeof error?.code !== 'number') {
      ElMessage({
        message: t('webPushDisableFailed'),
        type: 'error',
        plain: true
      })
    }
  } finally {
    changing.value = false
  }
}

async function sendTest() {
  if (testing.value) return
  testing.value = true
  try {
    const subscription = await getCurrentPushSubscription()
    if (!subscription) {
      await refresh()
      return
    }
    await testPush(subscription.endpoint)
    ElMessage({
      message: t('webPushTestSuccess'),
      type: 'success',
      plain: true
    })
  } catch (error) {
    if (typeof error?.code !== 'number') {
      ElMessage({
        message: t('webPushTestFailed'),
        type: 'error',
        plain: true
      })
    }
    await refresh()
  } finally {
    testing.value = false
  }
}

onMounted(refresh)
defineExpose({ refresh })
</script>

<style scoped lang="scss">
.web-push-settings {
  width: 100%;
  max-width: 720px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 14px;
}

.web-push-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
}

.web-push-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--regular-text-color);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--el-text-color-secondary);
  flex: none;

  &.active {
    background: var(--el-color-success);
  }
}

.web-push-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.web-push-hint {
  color: var(--regular-text-color);
  line-height: 1.6;
  opacity: .85;
}
</style>
