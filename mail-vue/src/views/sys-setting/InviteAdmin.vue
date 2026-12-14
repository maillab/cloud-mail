<template>
  <section class="access-card">
    <button type="button" class="access-heading" :aria-expanded="open" :disabled="busy" @click="toggle">
      {{ l.title }} <span aria-hidden="true">{{ open ? '−' : '+' }}</span>
    </button>
    <div v-if="open" class="access-body" :aria-busy="busy">
      <div class="toolbar">
        <button v-for="key in tabs" :key="key" :aria-pressed="tab === key" type="button"
                :disabled="busy" @click="choose(key)">
          {{ key === 'settings' ? t('tabSetting') : l[key] }}
          <span v-if="key === 'pending' && data">{{ pending.length }}</span>
        </button>
        <button type="button" :disabled="busy" @click="load">{{ l.refresh }}</button>
      </div>
      <p v-if="busy" role="status">…</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <fieldset v-if="data" :disabled="busy">
        <template v-if="tab === 'settings'">
          <p>{{ data.ready ? '@' + data.bot : l.missing }}</p>
          <form @submit.prevent="changeMode">
            <label>{{ l.mode }}
              <select v-model="mode">
                <option v-for="key in ['public','invite','paused']" :key="key" :value="key">{{ l[key] }}</option>
              </select>
            </label>
            <label v-if="mode === 'invite' && !data.graceUntil && data.mode === 'public'">
              <input type="checkbox" v-model="grace"> {{ l.grace }}
            </label>
            <button class="primary" :disabled="mode === data.mode" type="submit">{{ t('save') }}</button>
          </form>
          <p v-if="data.mode === 'invite' && data.graceUntil > Date.now()">{{ l.public }} · {{ t('validUntil') }} {{ stamp(data.graceUntil) }}</p>
        </template>
        <template v-else>
          <div class="section-title">
            <h3>{{ tab === 'pending' ? l.requests : l[tab] }}</h3>
            <button v-if="tab === 'approved'" type="button" @click="edit(null)">{{ l.create }}</button>
          </div>
          <form v-if="editor" @submit.prevent="submitEdit">
            <strong>{{ editor.id || l.create }}</strong>
            <label v-if="!editor.id">{{ l.count }} <input type="number" min="1" max="20" required v-model.number="editor.count"></label>
            <label>{{ l.limit }} <input type="number" min="1" max="20" required v-model.number="editor.limit"></label>
            <label>{{ t('validUntil') }} <input type="datetime-local" v-model="editor.until"></label>
            <label>{{ l.note }} <input maxlength="120" v-model.trim="editor.note"></label>
            <button class="primary" type="submit">{{ t('save') }}</button>
            <button type="button" @click="editor=null">{{ t('cancel') }}</button>
          </form>
          <div v-if="codes.length" role="status">
            <p>{{ l.once }}</p>
            <textarea dir="ltr" readonly :aria-label="t('regKey')" :value="codes.join('\n')" @focus="$event.target.select()"></textarea>
            <button type="button" @click="copy">{{ t('copy') }}</button>
            <button type="button" @click="codes=[]">{{ t('confirm') }}</button>
          </div>
          <div class="entry columns" aria-hidden="true">
            <span>{{ tab === 'devices' ? l.devices : l.applicant }}</span>
            <span>{{ tab === 'pending' ? l.requested : t('date') }}</span>
            <span>{{ t('action') }}</span>
          </div>
          <p v-if="!items.length">{{ t('noticeTypeNone') }}</p>
          <div class="entry" v-for="item in items" :key="item.id">
            <div>
              <strong><bdi>{{ item.label || item.name || item.note || item.id }}</bdi></strong>
              <small><bdi>{{ item.owner || item.id }}</bdi></small>
              <small v-if="item.note">{{ item.note }}</small>
              <small v-if="tab === 'approved'">{{ l.devices }} {{ item.uses }}/{{ item.limit_count }} · {{ t('validUntil') }} {{ item.expires ? stamp(item.expires) : t('unlimited') }}</small>
            </div>
            <span>{{ stamp(item.created) }}</span>
            <div class="actions">
              <template v-if="tab === 'pending'">
                <button class="primary" type="button" :disabled="!data.ready" @click="act('approve',item,l.approve)">{{ l.approve }}</button>
                <button type="button" @click="act('deny',item,l.deny)">{{ l.deny }}</button>
              </template>
              <button v-else-if="tab === 'devices'" type="button" @click="act('revoke',item,l.revoke)">{{ l.revoke }}</button>
              <template v-else>
                <button type="button" @click="edit(item)">{{ t('tabSetting') }}</button>
                <button v-if="!item.id.startsWith('m_')" :disabled="!data.ready" type="button" @click="act('resend',item,l.resend)">{{ l.resend }}</button>
                <button type="button" @click="act('deny',item,t('disable'))">{{ t('disable') }}</button>
              </template>
            </div>
          </div>
          <p v-if="tab === 'pending'">{{ data.ready ? l.hint : l.missing }}</p>
        </template>
      </fieldset>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import http from '@/axios/index.js'
import messages from './adminLocales.js'

const { t, locale } = useI18n({ useScope: 'global' })
const l = computed(() => messages[locale.value])
const tabs = ['pending', 'approved', 'devices', 'settings']
const open = ref(false), tab = ref('pending'), data = ref(null), busy = ref(false), error = ref('')
const mode = ref('public'), grace = ref(false), editor = ref(null), codes = ref([])
const pending = computed(() => data.value.requests.filter(r => r.status === 'pending'))
const items = computed(() => tab.value === 'devices' ? data.value.devices :
  tab.value === 'pending' ? pending.value : data.value.requests.filter(r => r.status === 'approved'))
const stamp = ms => new Date(ms).toLocaleString(locale.value, {dateStyle:'short', timeStyle:'short'})
const endpoint = '/access/manage'
const config = {noMsg: true, timeout: 20000}

function toggle() {
  open.value = !open.value
  if (open.value) load()
  else { data.value = null; codes.value = []; editor.value = null }
}

function choose(key) {
  tab.value = key
  editor.value = null
  if (data.value) mode.value = data.value.mode
  grace.value = false
}

async function load(body) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (body?.action) {
      const result = await http.post(endpoint, body, config)
      if (body.action === 'create') codes.value = result.codes
      editor.value = null
      ElMessage.success(t('saveSuccessMsg'))
    }
    data.value = await http.get(endpoint, config)
    choose(tab.value)
  } catch (e) {
    error.value = typeof e?.code === 'number' && e.message ? e.message : t('reqFailErrorMsg')
  } finally {
    busy.value = false
  }
}

async function confirmAction(message, body) {
  try {
    await ElMessageBox.confirm(message, l.value.title, {
      confirmButtonText:t('confirm'), cancelButtonText:t('cancel'), type:'warning'
    })
  } catch { return }
  await load(body)
}

function act(action, item, text) {
  return confirmAction([text, item.name || item.label, item.id].filter(Boolean).join(' · '), { action, id:item.id })
}

function changeMode() {
  const keepOpen = mode.value === 'invite' && data.value.mode === 'public' && !data.value.graceUntil && grace.value
  confirmAction(l.value[mode.value] + (keepOpen ? ' · ' + l.value.grace : ''), { action:'mode', mode:mode.value, grace:keepOpen })
}

function edit(item) {
  const d = item?.expires ? new Date(item.expires) : null
  editor.value = { id:item?.id, limit:item?.limit_count ?? 3, note:item?.note || '', count:1,
    until:d ? new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,16) : '' }
}

function submitEdit() {
  const {id, count, limit, note, until} = editor.value
  const expires = until ? new Date(until).getTime() : 0
  if (until && !(expires > Date.now())) return ElMessage.warning(t('expired'))
  load({ ...(id ? {action:'update', id} : {action:'create', count}), limit, note, expires })
}

async function copy() {
  try {
    await navigator.clipboard.writeText(codes.value.join('\n'))
    ElMessage.success(t('copySuccessMsg'))
  } catch { ElMessage.warning(t('copyBlocked')) }
}
</script>

<style scoped>
.access-card { width:100%; max-width:900px; background:var(--el-bg-color); color:var(--el-text-color-primary); border:1px solid var(--el-border-color); border-radius:8px; overflow-wrap:anywhere; font-size:14px; }
button, input, textarea, select { font:inherit; color:inherit; background:var(--el-bg-color); padding:8px 12px; border:1px solid var(--el-border-color); border-radius:7px; max-width:100%; min-height:42px; }
button { cursor:pointer; font-weight:600; }
button:disabled { opacity:.6; cursor:default; }
button:hover:not(:disabled),button[aria-pressed=true] { border-color:var(--el-color-primary); }
button[aria-pressed=true] { box-shadow:inset 0 -3px var(--el-color-primary); }
.primary { color:white; background:#175cd3; border-color:#175cd3; }
.access-heading, .section-title { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
.access-heading { width:100%; font-size:16px; padding:16px 20px; border:0; }
.access-body { padding:0 18px 16px; }
.toolbar, .actions, form { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.toolbar { padding-block:12px; border-block:1px solid var(--el-border-color); }
.toolbar button:last-child { margin-inline-start:auto; }
fieldset { border:0; min-width:0; padding:0; margin:0; }
.section-title, p, form { margin-block:16px; }
.entry { display:grid; grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.4fr); gap:10px; padding:14px 10px; align-items:center; border-bottom:1px solid var(--el-border-color); }
.columns { background:var(--el-fill-color-light); }
small { display:block; font-size:13px; line-height:1.6; }
label { display:flex; flex-wrap:wrap; gap:6px; align-items:center; min-width:0; }
textarea { display:block; width:100%; min-height:100px; margin-block:10px; }
@media(max-width:700px) {
  .entry { display:flex; flex-direction:column; align-items:stretch; padding-inline:0; }
  .columns { display:none; }
  .access-body { padding-inline:12px; }
  button { min-height:44px; }
}
</style>
