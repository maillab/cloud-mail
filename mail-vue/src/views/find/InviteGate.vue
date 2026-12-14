<template>
  <aside v-if="grace && !editing" class="invite-notice">
    {{ tr('grace', {date: deadline}) }}
    <button type="button" @click="editing = true">{{ tr('title') }}</button>
  </aside>
  <slot v-if="state?.allowed && !editing" />
  <div v-else class="invite-page">
    <header>
      <h1><span class="mark"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1l-10 6L2 7zm0 3 10 6 10-6v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/></svg></span>{{ t('temporaryInbox.title') }}</h1>
      <nav>
        <LanguageSelect v-model="settings.publicMailboxLanguage"/>
        <AppInstallButton/>
        <a class="login" :href="loginHref">{{ t('loginBtn') }}</a>
      </nav>
    </header>
    <main :aria-busy="busy">
      <svg aria-hidden="true" class="key" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
        <path d="M14 13.8a6 6 0 1 0-4-4L2 18v4h4v-3h3v-3h2z"/>
        <circle cx="17" cy="7" r=".8"/>
      </svg>
      <h2>{{ tr('title') }}</h2>
      <p v-if="state?.mode === 'paused'" role="status">{{ tr('paused') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="!state || state.mode === 'paused'">
        <p v-if="busy" role="status">…</p>
        <button v-else type="button" @click="check()">{{ t('pwa.retry') }}</button>
      </template>
      <template v-else>
        <form @submit.prevent="redeem">
          <label for="invite-code">{{ tr('code') }}</label>
          <input id="invite-code" v-model.trim="code" placeholder="XXXX-XXXX-XXXX-XXXX" required maxlength="80"
                 autocapitalize="characters" autocomplete="one-time-code" spellcheck="false" dir="ltr" :disabled="busy"/>
          <label class="remember"><input type="checkbox" v-model="remember" :disabled="busy"/>{{ tr('remember') }}</label>
          <button type="submit" :disabled="busy || !code">{{ tr('enter') }}{{ busy ? '…' : '' }}</button>
        </form>
        <section v-if="botLink">
          <a class="apply" :href="botLink" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">
            <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M2 11 21 3q2-1 1 3l-3 14q-.4 2-2 1l-6-5 7-8-10 7-6-2q-2-1 0-2Z"/>
            </svg>
            <span>{{ tr('apply') }}</span> <span aria-hidden="true">↗</span>
          </a>
          <p>{{ tr('help') }}</p>
        </section>
        <button v-if="grace" type="button" class="cancel" :disabled="busy" @click="cancel">{{ t('cancel') }}</button>
      </template>
    </main>
  </div>
</template>

<script setup>
import {computed, onBeforeUnmount, onMounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import LanguageSelect from '@/components/language-select/index.vue'
import AppInstallButton from '@/components/app-install-button/index.vue'
import {useSettingStore} from '@/store/setting.js'
import {intlLanguage, normalizeLanguage} from '@/i18n/languages.js'
import http from '@/axios/index.js'
import messages from './gateLocales.js'

const {t, locale} = useI18n({useScope:'global'})
const {t: tr} = useI18n({useScope:'local', messages, inheritLocale:true})
const settings = useSettingStore()
const loginHref = computed(() => {
  const url = new URL('/login', window.location.href)
  url.hostname = url.hostname.replace(/^temp\./, 'box.')
  const lang = normalizeLanguage(settings.publicMailboxLanguage)
  if (lang) url.searchParams.set('lang', lang)
  return url.href
})
const state = ref(null)
const code = ref('')
const remember = ref(true)
const busy = ref(false)
const editing = ref(false)
const failure = ref('')
const error = computed(() => failure.value.startsWith('gate.')
  ? tr(failure.value.slice(5)) : failure.value ? t(failure.value) : '')
const grace = computed(() => state.value?.mode === 'invite' && state.value.allowed && !state.value.authorized && state.value.graceUntil > 0)
const deadline = computed(() => new Intl.DateTimeFormat(intlLanguage(locale.value), {
  dateStyle:'medium', timeStyle:'short'
}).format(state.value.graceUntil))
const botLink = computed(() => {
  const bot = state.value?.bot
  return bot && /^[a-zA-Z0-9_]+$/.test(bot) ? 'https://t.me/' + bot + '?start=invite' : ''
})

const offlineKey = 'findOfflineAccess'
let request
let timer
function cancel() {
  editing.value = false
  code.value = ''
  failure.value = ''
}
function saveOffline(value) {
  try {
    if (value) localStorage.setItem(offlineKey, '1')
    else localStorage.removeItem(offlineKey)
  } catch { /* Storage may be disabled. */ }
}
function offlineAllowed() {
  try { return localStorage.getItem(offlineKey) === '1' } catch { return false }
}
function setState(data) {
  if (!data || typeof data.allowed !== 'boolean' || !['public','invite','paused'].includes(data.mode)) throw new Error()
  state.value = data
  saveOffline(data.allowed)
  if (data.mode !== 'invite' || data.authorized) cancel()
  else if (!data.allowed) editing.value = false
}
function retryLater(delay) {
  clearTimeout(timer)
  if (state.value?.mode !== 'invite' || !state.value.allowed || document.hidden || !navigator.onLine) return
  if (grace.value && state.value.graceUntil > Date.now()) delay = Math.min(delay, state.value.graceUntil - Date.now() + 500)
  timer = setTimeout(refresh, delay)
}
async function check(submit = false) {
  if (busy.value) return
  clearTimeout(timer)
  if (!navigator.onLine) {
    if (!state.value && offlineAllowed()) state.value = {mode:'offline', allowed:true}
    failure.value = 'networkErrorMsg'
    return
  }
  const controller = new AbortController()
  request = controller
  const options = {noMsg:true, timeout:12000, signal:controller.signal}
  busy.value = true
  failure.value = ''
  let delay = 60000
  try {
    if (submit) {
      await http.post('/open/redeem', {code:code.value, remember:remember.value}, options)
      if (controller.signal.aborted) return
      code.value = ''
    }
    const response = await http.get('/open/access', options)
    if (controller.signal.aborted) return
    setState(response)
    if (submit && response.mode === 'invite' && !response.authorized) failure.value = 'gate.cookies'
  } catch (err) {
    if (controller.signal.aborted) return
    delay = 300000
    const status = err?.response?.status || err?.code
    if (status === 429 || status === 409) failure.value = 'gate.limit'
    else if (submit && [400,403,410,422].includes(status)) failure.value = 'gate.rejected'
    else {
      failure.value = !navigator.onLine || status === 'ERR_NETWORK' ? 'networkErrorMsg' : 'reqFailErrorMsg'
      if (state.value?.mode === 'offline' || (grace.value && Date.now() >= state.value.graceUntil)) state.value = null
    }
  } finally {
    if (!controller.signal.aborted) {
      busy.value = false
      retryLater(delay)
    }
  }
}
function redeem() {
  if (code.value) void check(true)
}
function refresh() {
  if (!document.hidden && navigator.onLine && !busy.value) void check()
}
function denied() {
  request?.abort()
  busy.value = false
  saveOffline(false)
  state.value = null
  cancel()
  void check()
}
onMounted(() => {
  window.addEventListener('mail-access-required', denied)
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
  void check()
})
onBeforeUnmount(() => {
  request?.abort()
  clearTimeout(timer)
  window.removeEventListener('mail-access-required', denied)
  window.removeEventListener('online', refresh)
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<style scoped>
.invite-page, .invite-notice { color:var(--ui-ink); overflow-wrap:anywhere; line-height:1.5; }
.invite-page { min-height:100dvh; background:var(--ui-bg); padding:0 16px 40px; }
header, h1, nav, .remember, .apply, .invite-notice { display:flex; align-items:center; gap:10px; }
header { max-width:1160px; margin:auto; min-height:78px; flex-wrap:wrap; justify-content:space-between; padding:12px 0; }
h1 { font-size:18px; }
.mark { display:grid; place-items:center; width:34px; height:34px; background:var(--ui-primary); color:white; border-radius:10px; flex:none; }
nav { min-width:0; gap:6px; flex-wrap:wrap; --language-control-border:var(--ui-line); --language-control-text:var(--ui-ink); --language-control-bg:var(--ui-surface); }
.login { color:var(--ui-focus); padding:11px 6px; font-weight:600; text-decoration:none; font-size:14px; }
main { max-width:446px; margin:clamp(14px,7vh,90px) auto 0; padding:clamp(18px,5vw,36px); background:var(--ui-surface); border:1px solid var(--ui-line); border-radius:16px; text-align:center; }
.key { color:var(--ui-focus); }
h2 { font-size:24px; margin:12px 0 24px; }
form { text-align:start; }
label { font-size:15px; font-weight:600; }
#invite-code { display:block; width:100%; min-height:48px; border:1px solid var(--ui-muted); border-radius:9px; background:var(--ui-surface); color:inherit; font:16px ui-monospace,monospace; padding:10px 12px; margin:8px 0; }
#invite-code::placeholder { color:var(--ui-muted); }
.remember { min-height:44px; margin-bottom:12px; font-weight:400; cursor:pointer; }
.remember input { width:18px; height:18px; flex:none; accent-color:var(--ui-primary); }
button, .apply { width:100%; min-height:46px; padding:10px 12px; border:1px solid var(--ui-primary); border-radius:9px; background:var(--ui-primary); color:white; font:inherit; font-weight:600; cursor:pointer; }
button:disabled { cursor:not-allowed; opacity:.75; }
button:not(:disabled):hover { filter:brightness(.9); }
section { margin-top:24px; border-top:1px solid var(--ui-line); padding-top:22px; }
.apply, .cancel { background:transparent; color:var(--ui-focus); border-color:var(--ui-focus); justify-content:center; text-decoration:none; }
.apply svg { flex:none; }
.apply:hover, .cancel:hover { background:var(--ui-surface-alt); }
.cancel { border:none; margin-top:10px; }
p { font-size:14px; color:var(--ui-muted); margin:0 0 16px; }
section p { margin:12px 0 0; }
p[role=alert] { color:var(--ui-danger); }
.invite-notice { justify-content:center; flex-wrap:wrap; background:var(--ui-surface); padding:8px 16px; border-bottom:1px solid var(--ui-line); }
.invite-notice button { width:auto; }
:is(input, a, button):focus-visible { outline:3px solid var(--ui-focus); outline-offset:3px; }
@media(max-width:600px) {
  .invite-page { padding-inline:12px; }
  nav { width:100%; }
  nav :deep(.language-picker) { flex:1 1 auto; }
  main { margin-top:8px; }
  h2 { font-size:21px; }
}
</style>
