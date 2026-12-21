<template>
  <div class="translation-status" :class="{ failed: !busy }">
    <template v-if="busy">
      <span class="spinner" aria-hidden="true"></span>
      <span role="status">{{ $t('tr.loading') }}</span>
      <span class="elapsed">{{ $t('tr.elapsed', { seconds }) }}</span>
      <button type="button" @click="$emit('cancel')">{{ $t('cancel') }}</button>
    </template>
    <template v-else>
      <span role="alert">{{ error }}</span>
      <button type="button" @click="$emit('retry')">{{ $t('tr.retry') }}</button>
    </template>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({ busy: Boolean, error: String })
defineEmits(['cancel', 'retry'])

// Keep the ticking clock isolated from the potentially large email DOM.
const seconds = ref(0)
watch(() => props.busy, (busy, _, onCleanup) => {
  if (!busy) return
  const start = Date.now()
  seconds.value = 0
  const timer = setInterval(() => { seconds.value = Math.floor((Date.now() - start) / 1000) }, 1000)
  onCleanup(() => clearInterval(timer))
}, { immediate: true })
</script>

<style scoped>
.translation-status {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--glass-strip);
  color: var(--text-primary);
  font-size: 13px;
}
.failed { color: var(--el-color-danger); }
.elapsed { font-variant-numeric: tabular-nums; color: var(--text-secondary); }
button {
  flex-shrink: 0;
  margin-left: auto;
  padding: 5px 9px;
  background: var(--surface-subtle);
  border-radius: 6px;
  color: var(--text-primary);
  cursor: pointer;
}
.spinner {
  width: 13px;
  height: 13px;
  border: 2px solid var(--border-strong);
  border-top-color: var(--el-color-primary);
  border-radius: 50%;
  animation: spin .8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
