<template>
  <div :class="accountShow && !isPhone ? 'main-box-show' : 'main-box-hide'">
    <el-drawer v-if="isPhone && hasPerm('account:query')" v-model="uiStore.accountShow"
               class="phone-sheet" direction="btt" size="min(72dvh, 600px)"
               :title="$t('mailboxes')" append-to-body>
      <div ref="accountDock" class="account-dock"></div>
    </el-drawer>
    <Teleport :to="accountDock || 'body'" :disabled="!isPhone || !accountDock">
      <account :class="accountShow ? 'show' : 'hide'" :inert="!accountShow"
               :sheet="isPhone" @close="uiStore.accountShow = false" />
    </Teleport>
    <router-view class="main-view" v-slot="{ Component,route }">
      <keep-alive :include="['email','all-email','send','sys-setting','star','user','role','analysis','reg-key','draft']">
        <component :is="Component" :key="route.name"/>
      </keep-alive>
    </router-view>
  </div>
</template>
<script setup>
import account from '@/layout/account/index.vue'
import {useUiStore} from "@/store/ui.js";
import {useSettingStore} from "@/store/setting.js";
import {computed, onBeforeUnmount, onMounted, ref, watch} from "vue";
import { useRoute } from 'vue-router'
import { hasPerm } from "@/perm/perm.js"

const settingStore = useSettingStore()
const uiStore = useUiStore();
const route = useRoute()
const compactAccounts = window.matchMedia('(max-width: 767px)')
const isPhone = ref(compactAccounts.matches)
const accountDock = ref(null)

let elNotification = null

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === 0 && hasPerm('account:query')
})

watch(() => uiStore.changeNotice, () => {

  const settings = settingStore.settings

  let data = {
    notice: settings.notice,
    noticeWidth: settings.noticeWidth,
    noticeTitle: settings.noticeTitle,
    noticeContent: settings.noticeContent,
    noticeType: settings.noticeType,
    noticeDuration: settings.noticeDuration,
    noticePosition: settings.noticePosition,
    noticeOffset: settings.noticeOffset
  }

  showNotice(data)
})

watch(() => uiStore.changePreview, () => {
  showNotice(uiStore.previewData)
})

function showNotice(data) {

  if (data.notice === 1) {
    return;
  }

  if (elNotification) {
    elNotification.close()
  }

  const style = document.createElement('style');
  style.innerHTML = `
  .custom-notice.el-notification {
    --el-notification-width: min(${data.noticeWidth}px,calc(100% - 30px)) !important;
  }
  `;

  document.head.appendChild(style);

  elNotification = ElNotification({
    title: data.noticeTitle,
    message: `<div style="width: 100%;height: 100%;">${data.noticeContent}</div>`,
    type: data.noticeType === 'none' ? '' : data.noticeType,
    duration: data.noticeDuration,
    position: data.noticePosition,
    offset: data.noticeOffset,
    dangerouslyUseHTMLString: true,
    customClass: 'custom-notice'
  })
}

onMounted(() => {
  compactAccounts.addEventListener('change', handleResize)
})

onBeforeUnmount(() => {
  compactAccounts.removeEventListener('change', handleResize)
})

const handleResize = () => {
  isPhone.value = compactAccounts.matches
  if (['content','email','send'].includes(route.meta.name)) {
    uiStore.accountShow = !isPhone.value
  }
}

</script>
<style lang="scss" scoped>

.account-dock { height: 100%; }

.hide {
  display: none;
}

.account-dock .hide { display: grid; }

.main-box-show {
  display: grid;
  grid-template-columns: min(216px, 29%) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.main-box-hide {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
}


.main-view {
  background: var(--el-bg-color);
  min-width: 0;
  min-height: 0;
}


.navigation {
  height: 30px;
  border-bottom: solid 1px var(--el-menu-border-color);
  display: inline-flex;
  justify-items: center;
  align-items: center;
  width: 100%;
  .tag {
    background: var(--el-bg-color);
    margin-left: 5px;
  }
}
</style>
