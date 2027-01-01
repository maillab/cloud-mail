<template>
  <section class="shares">
    <div class="toolbar">
      <el-input v-model="search" clearable :placeholder="t('shareSearch')" :aria-label="t('shareSearch')"
                @keyup.enter="load(1)" @clear="load(1)" />
      <el-button :disabled="busy" @click="load(1)">{{ t('search') }}</el-button>
      <el-button type="primary" :disabled="busy" @click="open()">＋ {{ t('shareNew') }}</el-button>
    </div>
    <p class="hint">{{ t('shareHint') }}</p>
    <div class="list" :aria-busy="busy">
      <div class="row headings">
        <span>{{ t('shareAddress') }}</span><span>{{ t('shareExpires') }}</span><span>{{ t('shareActions') }}</span>
      </div>
      <div v-for="row in rows" :key="row.id" class="row">
        <strong>{{ row.address }}</strong>
        <div class="expiry">
          <el-tag v-if="!row.token" type="warning" size="small">{{ t('shareInactive') }}</el-tag>
          <el-tag v-else :type="expired(row) ? 'info' : 'success'" size="small" effect="light">
            {{ t(expired(row) ? 'expired' : 'shareActive') }}
          </el-tag>
          {{ date(row.expiresAt) }}
        </div>
        <div>
          <el-button link type="primary" :disabled="busy || !row.token || expired(row)" @click="copy(link(row))">{{ t('shareCopy') }}</el-button>
          <el-button link :disabled="busy || !row.token" @click="open(row)">{{ t('shareRotate') }}</el-button>
          <el-button link type="danger" :disabled="busy" @click="revoke(row)">{{ t('shareRevoke') }}</el-button>
        </div>
      </div>
      <p v-if="!busy && !rows.length" class="empty">{{ t(search ? 'shareNotFound' : 'shareNone') }}</p>
    </div>
    <el-pagination v-if="total > size" :current-page="page" :page-size="size" :total="total" :disabled="busy"
                   layout="prev, pager, next" :pager-count="5" @current-change="load" />

    <el-dialog v-model="editing" append-to-body :title="t(selected ? 'shareRotate' : 'shareNew')"
               width="min(480px, 92vw)" :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy">
      <el-form label-position="top">
        <template v-if="selected">
          <strong>{{ selected.address }}</strong>
          <p class="note">{{ t('shareRotateHint') }}</p>
        </template>
        <template v-else>
          <el-radio-group v-model="manual">
            <el-radio-button :value="false">{{ t('shareGenerate') }}</el-radio-button>
            <el-radio-button :value="true">{{ t('shareManual') }}</el-radio-button>
          </el-radio-group>
          <p class="note">{{ t('shareScope') }}</p>
          <el-form-item v-if="manual" :label="t('shareAddress')">
            <el-input type="textarea" v-model="addresses" :rows="4" :placeholder="t('sharePlaceholder')" />
          </el-form-item>
          <div v-else class="options">
            <el-form-item :label="t('shareDomain')">
              <el-select v-model="domain">
                <el-option v-for="item in domains" :key="item" :value="item" />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('shareCount')">
              <el-input-number v-model="count" :min="1" :max="50" :precision="0" controls-position="right" />
            </el-form-item>
          </div>
        </template>
        <el-form-item :label="t('shareDuration')">
          <el-select v-model="hours">
            <el-option v-for="(label, value) in durations" :key="value" :value="Number(value)" :label="t(label)" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="editing = false">{{ t('cancel') }}</el-button>
        <el-button type="primary" :loading="busy" :disabled="!valid" @click="save">{{ t('confirm') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog :model-value="created.length > 0" :title="t('shareCreated')" append-to-body width="min(540px, 92vw)"
               @close="created = []">
      <el-input type="textarea" readonly :rows="Math.min(8, created.length * 3)" :model-value="output" />
      <template #footer>
        <el-button type="primary" @click="copy(output)">{{ t(created.length === 1 ? 'shareCopy' : 'shareBulk') }}</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/store/setting'
import { createShares, listShares, revokeShare, rotateShare } from '@/request/inbox-share'
import type { ShareCreateDto } from '@entity/dto/inbox-share'
import type { InboxShare } from '@entity/vo/inbox-share'

const { t, locale } = useI18n()
const settings = useSettingStore()
const domains = computed(() => settings.domainList.map(d => d.replace(/^@/, '')))
const rows = ref<InboxShare[]>([])
const created = ref<InboxShare[]>([])
const selected = ref<InboxShare>()
const editing = ref(false)
const busy = ref(false)
const search = ref('')
const page = ref(1)
const size = 15
const total = ref(0)
const manual = ref(false)
const count = ref(1)
const domain = ref('')
const addresses = ref('')
const durations = { 1: 'shareHour', 24: 'shareDay', 168: 'shareWeek', 720: 'shareMonth' }
const hours = ref<ShareCreateDto['hours']>(24)
const recipients = computed(() => addresses.value.split(/[\s,;，；]+/).filter(Boolean))
const valid = computed(() => selected.value || (manual.value
  ? recipients.value.length > 0 && recipients.value.length <= 50 : domain.value && count.value))
const now = ref(Date.now())
const clock = window.setInterval(() => { now.value = Date.now() }, 10000)
onUnmounted(() => clearInterval(clock))
const expired = (row: InboxShare) => row.expiresAt <= now.value
const date = (time: number) => new Date(time).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' })
const link = (row: InboxShare) => location.origin + '/share#' + row.token
const output = computed(() => created.value.map(row =>
  created.value.length === 1 ? link(row) : row.address + '\t' + link(row)).join('\n'))

async function refresh(num: number) {
  const result = await listShares({ num, size, search: search.value.trim() })
  rows.value = result.items
  total.value = result.total
  page.value = num
  now.value = Date.now()
}

async function run(operation: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await operation()
  } catch {
    // The shared HTTP client reports API errors without logging link data.
  } finally {
    busy.value = false
  }
}

const load = (num: number) => run(() => refresh(num))
onMounted(() => load(1))

function open(row?: InboxShare) {
  selected.value = row
  domain.value = domains.value[0] || ''
  manual.value = !domain.value
  addresses.value = ''
  count.value = 1
  hours.value = 24
  editing.value = true
}

function save() {
  return run(async () => {
    const duration = hours.value
    created.value = selected.value
      ? [await rotateShare(selected.value.id, duration)]
      : await createShares(manual.value
        ? { addresses: recipients.value, hours: duration }
        : { count: count.value, domain: domain.value, hours: duration })
    editing.value = false
    if (!selected.value) search.value = ''
    await refresh(selected.value ? page.value : 1)
  })
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(t('copySuccessMsg'))
  } catch {
    ElMessage.error(t('copyFailMsg'))
  }
}

async function revoke(row: InboxShare) {
  const confirmed = await ElMessageBox.confirm(t('shareRevokeHint', { address: row.address }), t('shareRevoke'), {
    type: 'warning', confirmButtonText: t('shareRevoke'), cancelButtonText: t('cancel')
  }).catch(() => false)
  if (!confirmed) return
  await run(async () => {
    await revokeShare(row.id)
    ElMessage.success(t('shareRevoked'))
    await refresh(rows.value.length === 1 && page.value > 1 ? page.value - 1 : page.value)
  })
}
</script>

<style scoped>
.shares { height: 100%; overflow: auto; padding: 22px clamp(14px, 3vw, 40px); min-width: 0; }
.toolbar, .expiry, .options { display: flex; gap: 12px; align-items: center; }
.toolbar .el-input { max-width: 300px; }
.toolbar .el-button:last-child { margin-left: auto; }
.hint, .note { color: var(--el-text-color-regular); margin: 16px 0 22px; }
.options .el-form-item:first-child { flex: 1; min-width: 0; }
.options .el-input-number { width: 104px; }
.list { border: 1px solid var(--el-border-color-lighter); border-radius: 10px; overflow: hidden; }
.row { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(210px, 1fr) max(260px, 27%); gap: 12px; padding: 17px 18px; align-items: center; }
.row + .row { border-top: 1px solid var(--el-border-color-lighter); }
.row strong { font-weight: 500; overflow-wrap: anywhere; }
.row > :last-child { text-align: right; }
.headings, .expiry { font-size: 13px; color: var(--el-text-color-regular); }
.headings { background: var(--el-fill-color-lighter); padding-block: 12px; }
.empty { text-align: center; padding: 56px 0; color: var(--el-text-color-secondary); }
.el-pagination { margin-top: 18px; justify-content: flex-end; }
@media (max-width: 1060px) {
  .row { grid-template-columns: 1fr; gap: 9px; padding: 15px; }
  .headings { display: none; }
  .row > :last-child { text-align: left; }
  .toolbar { flex-wrap: wrap; gap: 8px; }
  .toolbar .el-input { flex: 1; min-width: 110px; }
}
</style>
