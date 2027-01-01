<template>
  <main class="box-404">
    <div class="error-card">
      <span class="error-mark"><Icon icon="mail-ui:envelope-simple-open" width="42" height="42"/></span>
      <span class="error-code">404</span>
      <h1>{{ $t('error404') }}</h1>
      <p>{{ settingStore.lang === 'zh' ? '这个页面可能已被移动。回到邮箱，继续你的沟通。' : 'This page may have moved. Head back to your mailbox to continue.' }}</p>
      <el-button type="primary" @click="router.replace({name: 'layout'})"><Icon icon="mail-ui:arrow-left" width="18" height="18"/>{{ $t('home') }}</el-button>
    </div>
  </main>
</template>
<script setup lang="ts">
import '@/icons/mail-ui'
import {Icon} from '@iconify/vue';
import router from '@/router/index';
import {useSettingStore} from '@/store/setting';
const settingStore = useSettingStore();
</script>
<style scoped>
.box-404 { display: grid; place-items: center; width: 100%; min-height: 100dvh; padding: 24px; background: var(--mail-canvas); }
.error-card { width: min(100%,480px); padding: 40px 32px; display: flex; flex-direction: column; align-items: center; text-align: center; border: 1px solid var(--mail-border); border-radius: 12px; background: var(--mail-surface); }
.error-mark { display: grid; place-items: center; width: 48px; height: 48px; color: var(--mail-muted); }
.error-code { margin-top: 20px; color: var(--mail-muted); font-size: 12px; font-weight: 500; letter-spacing: 1px; }
h1 { margin-top: 10px; color: var(--mail-ink); font-size: 22px; font-weight: 600; line-height: 1.5; }
p { margin: 12px 0 24px; font-size: 13px; line-height: 1.8; color: var(--mail-muted); }
.el-button { min-height: 40px; gap: 8px; border-radius: 8px; }
@media(max-width:480px) { .box-404 { padding: 16px; } .error-card { padding: 32px 24px; } }
</style>
