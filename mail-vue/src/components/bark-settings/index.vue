<template>
  <div class="bark-settings">
    <div class="bark-description">{{ t('barkDesc') }}</div>
    <div v-loading="loading" class="bark-body">
      <div class="bark-enable-row">
        <span>{{ t('barkEnable') }}</span>
        <el-switch
            v-model="enabled"
            :disabled="loading || saving || testing"
        />
      </div>
      <div>
        <div class="bark-label">{{ t('barkPushUrls') }}</div>
        <div class="bark-url-list">
          <div v-for="(url, index) in pushUrlRows" :key="index" class="bark-url-row">
            <el-input
                v-model="pushUrlRows[index]"
                :placeholder="t('barkPushUrlPlaceholder')"
                :disabled="loading || saving || testing"
                clearable
            />
            <el-button
                type="danger"
                plain
                :disabled="loading || saving || testing"
                @click="removePushUrl(index)"
            >
              {{ t('delete') }}
            </el-button>
          </div>
        </div>
        <el-button
            v-if="pushUrlRows.length < 20"
            text
            type="primary"
            :disabled="loading || saving || testing"
            @click="addPushUrl"
        >
          + {{ t('barkAddPushUrl') }}
        </el-button>
      </div>
      <div class="bark-hint">{{ t('barkPushUrlsHint') }}</div>
      <div class="bark-hint">{{ t('barkTestHint') }}</div>
      <div class="bark-actions">
        <el-button
            :loading="testing"
            :disabled="loading || saving || !hasPushUrls"
            @click="handleTest"
        >
          {{ t('barkTest') }}
        </el-button>
        <el-button
            type="primary"
            :loading="saving"
            :disabled="loading || testing"
            @click="handleSave"
        >
          {{ t('save') }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { getBarkSettings, saveBarkSettings, testBark } from '@/request/bark.js'

defineOptions({
  name: 'bark-settings'
})

const { t } = useI18n()
const loading = ref(true)
const saving = ref(false)
const testing = ref(false)
const enabled = ref(false)
const pushUrlRows = ref([''])

const hasPushUrls = computed(() => pushUrlRows.value.some(url => String(url || '').trim()))

function applySettings(data) {
  enabled.value = Boolean(data?.enabled)
  const urls = Array.isArray(data?.pushUrls) ? data.pushUrls.map(url => String(url)) : []
  pushUrlRows.value = urls.length ? urls : ['']
}

function currentPushUrls() {
  return pushUrlRows.value.map(url => String(url || '').trim()).filter(Boolean)
}

function addPushUrl() {
  if (pushUrlRows.value.length >= 20) return
  pushUrlRows.value.push('')
}

function removePushUrl(index) {
  pushUrlRows.value.splice(index, 1)
  if (pushUrlRows.value.length === 0) {
    pushUrlRows.value.push('')
  }
}

async function load() {
  loading.value = true
  try {
    applySettings(await getBarkSettings())
  } catch {
    // The request interceptor displays the server's error message.
  } finally {
    loading.value = false
  }
}

async function persist(showSuccess) {
  if (saving.value) return false
  saving.value = true
  try {
    const data = await saveBarkSettings({
      enabled: enabled.value,
      pushUrls: currentPushUrls()
    })
    applySettings(data)
    if (showSuccess) {
      ElMessage({
        message: t('barkSaveSuccess'),
        type: 'success',
        plain: true
      })
    }
    return true
  } catch {
    return false
  } finally {
    saving.value = false
  }
}

async function handleSave() {
  if (testing.value) return
  await persist(true)
}

async function handleTest() {
  if (testing.value || saving.value || !hasPushUrls.value) return
  testing.value = true
  try {
    if (!await persist(false)) return
    await testBark()
    ElMessage({
      message: t('barkTestSuccess'),
      type: 'success',
      plain: true
    })
  } catch {
    // The request interceptor displays the server's error message.
  } finally {
    testing.value = false
  }
}

onMounted(load)
defineExpose({ refresh: load })
</script>

<style scoped lang="scss">
.bark-settings {
  width: 100%;
  max-width: 720px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 14px;
}

.bark-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bark-description,
.bark-hint {
  color: var(--regular-text-color);
  line-height: 1.6;
  opacity: .85;
}

.bark-enable-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0;
}

.bark-label {
  margin-bottom: 8px;
  font-size: 13px;
}

.bark-url-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 8px;
}

.bark-url-row {
  display: flex;
  align-items: center;
  gap: 10px;

  .el-input {
    flex: 1;
    min-width: 0;
  }

  .el-button {
    flex: none;
    margin-left: 0;
  }
}

.bark-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.bark-hint {
  font-size: 12px;
}
</style>
