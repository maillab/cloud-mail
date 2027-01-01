<template>
  <el-config-provider :locale="settingStore.lang === 'zh' ? zhCn : undefined">
    <router-view />
  </el-config-provider>
</template>
<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { watch } from "vue";
import {useSettingStore} from "@/store/setting";
const settingStore = useSettingStore()
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import('@/icons/index')
const { locale } = useI18n()
locale.value = settingStore.lang
document.documentElement.lang = settingStore.lang === 'zh' ? 'zh-CN' : 'en'
watch(() => settingStore.lang, lang => { locale.value = lang; document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en' })
</script>
