<template>
  <span class="mail-loading" role="status" :aria-label="$t('refresh')" :style="{ width: size + 'px', height: size + 'px' }">
    <svg viewBox="0 0 32 32" aria-hidden="true"><circle class="track" cx="16" cy="16" r="12"/><circle class="spinner" cx="16" cy="16" r="12"/></svg>
  </span>
</template>
<script setup>
defineProps({ size: { type: Number, default: 30 } })
</script>
<style scoped>
.mail-loading { display: inline-flex; flex-shrink: 0; color: var(--mail-accent); }
svg { width: 100%; height: 100%; fill: none; stroke-width: 2.5; }
.track { stroke: var(--mail-border); }
.spinner { stroke: currentColor; stroke-linecap: round; stroke-dasharray: 48 76; transform-origin: center; animation: mail-spin 1s linear infinite; }
@keyframes mail-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 3s; } }
</style>
