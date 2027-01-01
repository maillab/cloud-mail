<template>
  <main>
    <header>
      <div class="brand">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <rect x="2" y="4.5" width="20" height="15" rx="3"/><path d="m3 6 9 7 9-7"/>
        </svg>
        Cloud Mail
      </div>
      <span class="badge">{{ t('shareReadOnly') }}</span>
    </header>
    <section v-if="inbox">
      <div class="title">
        <h1>{{ inbox.address }}</h1>
        <button :disabled="loading" @click="load">{{ t(loading ? 'shareLoading' : 'shareRefresh') }}</button>
      </div>
      <p>{{ t('shareExpires') }} · {{ date(inbox.expiresAt) }}</p>
      <p v-if="!inbox.messages.length" class="panel">{{ t('shareEmpty') }}</p>
      <details v-for="(message, index) in inbox.messages" :key="index" :open="index === 0">
        <summary>
          <span class="sender">{{ message.sender || t('shareUnknown') }}</span>
          <time>{{ date(message.created) }}</time>
          <strong>{{ message.subject || t('noSubject') }}</strong>
        </summary>
        <div class="body"><div v-if="message.code" class="code">{{ t('codeLabel') }}<b>{{ message.code }}</b></div>{{ message.body }}</div>
        <a v-for="url in message.links" :key="url" :href="url" target="_blank" rel="noopener noreferrer nofollow">{{ url }}</a>
      </details>
      <footer>{{ t('shareRecent') }}</footer>
    </section>
    <section v-else class="panel" role="status">
      <h1>{{ t(loading ? 'shareLoading' : failed ? 'shareFailure' : 'shareUnavailable') }}</h1>
      <button v-if="!loading && failed" @click="load">{{ t('shareRefresh') }}</button>
      <p v-else-if="!loading">{{ t('shareAsk') }}</p>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SharedInbox } from '@entity/vo/inbox-share'

const { t, locale } = useI18n()
const inbox = ref<SharedInbox>()
const loading = ref(true)
const failed = ref(false)
const date = (value: string | number) =>
  new Date(typeof value === 'number' ? value : value.replace(' ', 'T') + 'Z')
    .toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' })

let pending: AbortController | undefined
let expiry: number | undefined
function clear() {
  pending?.abort()
  clearTimeout(expiry)
  inbox.value = undefined
}

async function load() {
  clear()
  const token = location.hash.slice(1)
  failed.value = false
  loading.value = false
  if (!/^[a-f0-9]{32}\.[\w-]{43}$/.test(token)) return
  const controller = pending = new AbortController()
  loading.value = true
  try {
    const response = await fetch('/api/shared-inbox', {
      headers: { Authorization: 'Bearer ' + token },
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal
    })
    if (response.status === 404) return
    if (!response.ok) throw Error()
    const result: SharedInbox = await response.json()
    if (controller.signal.aborted) return
    inbox.value = result
    const checkExpiry = () => {
      const remaining = result.expiresAt - Date.now()
      if (remaining <= 0) clear()
      else expiry = window.setTimeout(checkExpiry, Math.min(remaining, 86400000))
    }
    checkExpiry()
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (pending === controller) loading.value = false
  }
}

onMounted(() => {
  window.addEventListener('hashchange', load)
  window.addEventListener('pagehide', clear)
  window.addEventListener('pageshow', restore)
  void load()
})
function restore(event: PageTransitionEvent) {
  if (event.persisted) void load()
}
onUnmounted(() => {
  clear()
  window.removeEventListener('hashchange', load)
  window.removeEventListener('pagehide', clear)
  window.removeEventListener('pageshow', restore)
})
</script>

<style scoped>
:global(body) { margin: 0; background: #f5f7fb; color: #1a2940; font: 15px/1.6 system-ui, sans-serif; }
main { max-width: 740px; margin: 0 auto; padding: 32px clamp(16px, 5vw, 50px) 64px; overflow-wrap: anywhere; }
header, .title, .brand { display: flex; gap: 12px; align-items: center; justify-content: space-between; }
header { margin-bottom: 36px; }
.brand { font-weight: 700; font-size: 20px; letter-spacing: -.5px; }
svg, a { color: #2463cd; }
.badge { color: #2658a4; border: 1px solid #d2e1fa; background: #ebf2ff; border-radius: 20px; padding: 4px 12px; font-size: 13px; }
h1 { margin: 0; font-size: clamp(20px, 3.5vw, 26px); line-height: 1.35; }
button { font: inherit; cursor: pointer; border: 1px solid #ced9e9; background: white; color: #235aba; padding: 6px 16px; border-radius: 8px; flex: none; }
button:hover { background: #edf4ff; }
p, time, footer { font-size: 13px; color: #586a83; }
p { margin: 6px 0 26px; }
details, .panel { background: white; border: 1px solid #dfe6f0; border-radius: 14px; margin: 12px 0; }
.panel, footer { text-align: center; padding: 22px 12px; }
.panel { padding-block: 52px; }
.panel p { margin: 10px 0 0; }
.panel button { margin-top: 16px; }
details[open] { padding-bottom: 20px; }
summary { cursor: pointer; padding: 18px 22px; display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 6px 14px; }
summary::-webkit-details-marker { display: none; }
strong { grid-column: 1 / -1; font-size: 17px; }
.sender { font-size: 14px; color: #3863a3; }
.body { border-top: 1px solid #e5ebf3; margin: 0 22px; padding-top: 18px; white-space: pre-wrap; }
.code { margin-bottom: 14px; }
.code b { display: inline-block; color: #2058a5; background: #edf4ff; padding: 2px 10px; border-radius: 6px; letter-spacing: 2px; user-select: all; }
a { display: block; margin: 14px 22px 0; }
@media (max-width: 520px) {
  main { padding-top: 22px; }
  header { margin-bottom: 28px; }
  summary { grid-template-columns: 1fr; padding: 15px; gap: 2px; }
  .body, a { margin-inline: 15px; }
  strong { margin-top: 6px; }
}
</style>
