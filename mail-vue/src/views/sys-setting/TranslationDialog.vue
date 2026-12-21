<template>
  <el-dialog v-model="visible" :title="$t('tr.title')" width="min(510px, 94vw)" append-to-body align-center>
    <p class="description">{{ $t('tr.privacy') }} {{ $t('tr.usage') }}</p>
    <el-alert v-if="!settings.hasAi" type="warning" :closable="false" :title="$t('tr.noAi')" />
    <el-form label-position="left" label-width="auto" :disabled="busy">
      <el-form-item :label="$t('tr.enable')"><el-switch v-model="draft.enabled"/></el-form-item>
      <el-form-item :label="$t('tr.trigger')">
        <el-select v-model="draft.auto">
          <el-option :label="$t('tr.manual')" :value="false"/>
          <el-option :label="$t('tr.auto')" :value="true"/>
        </el-select>
      </el-form-item>
      <el-form-item :label="$t('tr.target')">
        <el-select v-model="draft.target">
          <el-option v-for="(label, code) in languages" :key="code" :label="label" :value="code"/>
        </el-select>
      </el-form-item>
      <el-form-item :label="$t('tr.mode')">
        <el-select v-model="draft.mode">
          <el-option v-for="item in ['translated','both']" :key="item" :label="$t('tr.' + item)" :value="item"/>
        </el-select>
      </el-form-item>
      <el-form-item :label="$t('tr.skipSame')"><el-switch v-model="draft.skipSame"/></el-form-item>
      <el-form-item :label="$t('tr.cache')"><el-switch v-model="draft.cache"/></el-form-item>
      <el-form-item v-if="draft.cache" :label="$t('tr.days')">
        <el-input-number v-model="draft.days" :min="1" :max="365" :precision="0"/>
      </el-form-item>
      <el-form-item :label="$t('tr.maxChars')">
        <el-input-number v-model="draft.maxChars" :min="1" :max="60000" :precision="0"/>
      </el-form-item>
      <el-form-item :label="$t('tr.daily')">
        <el-input-number v-model="draft.daily" :min="1" :max="10000" :precision="0"/>
      </el-form-item>
      <el-form-item :label="$t('tr.model')"><el-input v-model.trim="draft.model" placeholder="@cf/…"/></el-form-item>
    </el-form>
    <div class="controls">
      <el-button size="small" :disabled="busy || !settings.hasAi || !settings.translation.enabled || dirty" @click="test">
        {{ $t('tr.test') }}
      </el-button>
      <el-button size="small" :disabled="busy" @click="clearCache">{{ $t('tr.clear') }}</el-button>
    </div>
    <p v-if="dirty" class="description">{{ $t('tr.saveFirst') }}</p>
    <p v-else-if="sample" class="sample">{{ sample }}</p>
    <template #footer>
      <el-button @click="visible = false" :disabled="busy">{{ $t('cancel') }}</el-button>
      <el-button type="primary" @click="save" :loading="busy" :disabled="!dirty">{{ $t('save') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { languages } from '@/utils/mail-translation.js'
import { settingSet } from '@/request/setting.js'
import { testTranslation, clearTranslationCache } from '@/request/translation.js'
import { useSettingStore } from '@/store/setting.js'

const { t } = useI18n()
const props = defineProps({ settings: Object })
const emit = defineEmits(['saved'])
const store = useSettingStore()
const visible = ref(false)
const busy = ref(false)
const sample = ref('')
const draft = ref({})
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(props.settings.translation))

function open() {
  draft.value = { ...props.settings.translation }
  sample.value = ''
  visible.value = true
}
defineExpose({ open })

async function run(task) {
  busy.value = true
  try { await task() } catch { /* HTTP interceptor displays the error */ }
  finally { busy.value = false }
}

function save() {
  const translation = { ...draft.value }
  run(async () => {
    await settingSet({ translation })
    store.settings.translation = translation
    emit('saved')
    sample.value = ''
    ElMessage.success(t('saveSuccessMsg'))
  })
}

function test() {
  run(async () => {
    sample.value = ''
    sample.value = (await testTranslation()).lines.join('\n')
  })
}

async function clearCache() {
  const confirmed = await ElMessageBox.confirm(t('tr.clearConfirm'), t('tr.clear')).catch(() => false)
  if (confirmed) run(async () => {
    await clearTranslationCache()
    ElMessage.success(t('tr.cleared'))
  })
}
</script>

<style scoped>
.description { color: var(--text-secondary); font-size: 13px; line-height: 1.55; margin: 0 0 14px; }
.el-form { margin: 16px 0; }
.el-form-item { margin-bottom: 10px; }
.el-input-number { max-width: 100%; }
.controls { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.controls .el-button { margin: 0; }
.sample { padding: 12px; background: var(--surface-subtle); border-radius: 8px; overflow-wrap: anywhere; }
</style>
