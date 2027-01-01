<template>
  <button type="button" class="menu-toggle" :aria-label="label" :aria-expanded="expanded" @click="$emit('toggleClick')">
    <svg class="hamburger" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  </button>
</template>
<script setup lang="ts">
defineProps({isActive: Boolean, expanded: Boolean, label: {type: String, default: 'Toggle navigation'}})
defineEmits(['toggleClick'])
</script>
<style scoped>
.menu-toggle { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; flex-shrink: 0; border-radius: 50%; color: var(--mail-icon); cursor: pointer; transition: background 150ms; }
.menu-toggle:hover { background: var(--mail-nav-hover); }
.hamburger { width: 20px; height: 20px; }
</style>
