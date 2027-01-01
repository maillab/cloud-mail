<template>
  <div class="settings-page">
    <el-scrollbar height="100%">
      <div class="box">
        <header class="page-heading"><h1>{{ $t('settings') }}</h1><p>{{ settingStore.lang === 'zh' ? '管理账户、安全与个人偏好。' : 'Manage your account, security, and preferences.' }}</p></header>
        <div class="settings-workspace">
          <nav class="settings-nav" role="tablist" :aria-label="$t('settings')" @keydown="onSectionKeydown">
            <button v-for="section in sections" :key="section.id" :id="'settings-tab-' + section.id" type="button" role="tab" :aria-selected="activeSection === section.id" :tabindex="activeSection === section.id ? 0 : -1" :aria-controls="'settings-panel-' + section.id" :class="{ active: activeSection === section.id }" @click="activeSection = section.id"><span>{{ section.label }}</span></button>
          </nav>
          <div class="settings-content">
            <section v-if="activeSection === 'account'" id="settings-panel-account" role="tabpanel" aria-labelledby="settings-tab-account" class="settings-panel container">
              <div class="panel-heading"><h2>{{ $t('profile') }}</h2><p>{{ settingStore.lang === 'zh' ? '当前登录账户的基本信息。' : 'Basic information for your signed-in account.' }}</p></div>
              <div class="item setting-row"><div>{{ $t('emailAccount') }}</div><div>{{ userStore.user?.email }}</div></div>
              <div v-if="userStore.user?.name" class="item setting-row"><div>{{ settingStore.lang === 'zh' ? '名称' : 'Name' }}</div><div>{{ userStore.user?.name }}</div></div>
            </section>
            <section v-if="activeSection === 'appearance'" id="settings-panel-appearance" role="tabpanel" aria-labelledby="settings-tab-appearance" class="settings-panel appearance-panel">
              <div class="panel-heading"><h2>{{ settingStore.lang === 'zh' ? '外观与语言' : 'Appearance & language' }}</h2><p>{{ settingStore.lang === 'zh' ? '选择适合你的显示方式。' : 'Choose how your mailbox looks and feels.' }}</p></div>
              <div class="language setting-row"><div>{{ $t('preferredLanguage') }}</div><el-select :model-value="langSelect" class="language-select" :aria-label="$t('preferredLanguage')" @change="changeLang"><el-option label="中文" value="zh" @pointerdown.prevent.stop="changeLang('zh')"/><el-option label="English" value="en" @pointerdown.prevent.stop="changeLang('en')"/></el-select></div>
              <div class="theme-section"><h3 id="theme-label">{{ $t('themeStyle') }}</h3><ThemeSelector/></div>
            </section>
            <section v-if="activeSection === 'notifications'" id="settings-panel-notifications" role="tabpanel" aria-labelledby="settings-tab-notifications" class="settings-panel preference-item">
              <div class="panel-heading"><h2>{{ $t('noticeTitle') }}</h2><p>{{ settingStore.lang === 'zh' ? '查看站点发布的最新公告。' : 'View the latest announcements from your mail service.' }}</p></div>
              <div class="setting-row"><div>{{ $t('noticeInfo') }}</div><div><el-button @click="uiStore.showNotice()">{{ $t('viewNotice') }}</el-button></div></div>
            </section>
            <section v-if="activeSection === 'security'" id="settings-panel-security" role="tabpanel" aria-labelledby="settings-tab-security" class="settings-panel security-panel">
              <div class="panel-heading"><h2>{{ settingStore.lang === 'zh' ? '账户安全' : 'Account security' }}</h2><p>{{ settingStore.lang === 'zh' ? '管理登录密码与账户。' : 'Manage your sign-in password and account.' }}</p></div>
              <div class="setting-row"><div>{{ $t('password') }}</div><div><el-button @click="pwdShow = true">{{ $t('changePwdBtn') }}</el-button></div></div>
              <div class="del-email" v-perm="'my:delete'"><h3>{{ $t('deleteUser') }}</h3><p>{{ $t('delAccountMsg') }}</p><div><el-button type="danger" plain @click="deleteConfirm">{{ $t('deleteUserBtn') }}</el-button></div></div>
            </section>
          </div>
        </div>
    <el-dialog v-model="pwdShow" :title="$t('changePassword')" width="340">
      <div class="update-pwd">
        <el-input :aria-label="$t('newPassword')" type="password" show-password :placeholder="$t('newPassword')" v-model="form.password" autocomplete="off" @keyup.enter="submitPwd"/>
        <el-input :aria-label="$t('confirmPassword')" type="password" show-password :placeholder="$t('confirmPassword')" v-model="form.newPwd" autocomplete="off" @keyup.enter="submitPwd"/>
        <el-button type="primary" :loading="setPwdLoading" @click="submitPwd">{{$t('save')}}</el-button>
      </div>
    </el-dialog>
  </div>
    </el-scrollbar>
  </div>
</template>
<script setup lang="ts">
import {computed, nextTick, reactive, ref} from 'vue'
import {resetPassword, userDelete} from "@/request/my";
import {useUserStore} from "@/store/user";
import router from "@/router/index";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting";
import {useUiStore} from "@/store/ui";
import ThemeSelector from "@/components/theme-selector/index.vue";

const { t } = useI18n()
const settingStore = useSettingStore()
const uiStore = useUiStore()
const userStore = useUserStore();
const setPwdLoading = ref(false)
const langSelect = ref(settingStore.lang)
const activeSection = ref('account')
const sections = computed(() => [
  { id: 'account', label: settingStore.lang === 'zh' ? '账户信息' : 'Account' },
  { id: 'appearance', label: settingStore.lang === 'zh' ? '外观与语言' : 'Appearance & language' },
  { id: 'notifications', label: t('noticeTitle') },
  { id: 'security', label: settingStore.lang === 'zh' ? '账户安全' : 'Security' },
])

function onSectionKeydown(event: KeyboardEvent) {
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  const index = sections.value.findIndex(section => section.id === activeSection.value)
  const last = sections.value.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : (index + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1) + sections.value.length) % sections.value.length
  activeSection.value = sections.value[next].id
  nextTick(() => document.getElementById('settings-tab-' + activeSection.value)?.focus())
}

defineOptions({
  name: 'setting'
})

function changeLang(lang: "zh" | "en") {
  let setting = {}
  try {
    setting = JSON.parse(localStorage.getItem('setting') || '{}')
  } catch (e) {
    setting = {}
  }
  localStorage.setItem('setting', JSON.stringify({...setting, lang}))
  window.location.reload()
}

const pwdShow = ref(false)
const form = reactive({
  password: '',
  newPwd: '',
})

const deleteConfirm = () => {
  ElMessageBox.confirm(t('delAccountConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDelete().then(() => {
      localStorage.removeItem('token');
      router.replace('/login');
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  })
}


function submitPwd() {

  if (setPwdLoading.value) return

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password !== form.newPwd) {
    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  setPwdLoading.value = true
  resetPassword(form.password).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
    pwdShow.value = false
    setPwdLoading.value = false
    form.password = ''
    form.newPwd = ''
  }).catch(() => {
    setPwdLoading.value = false
  })

}

</script>
<style scoped lang="scss">
.settings-page { height: 100%; min-height: 0; min-width: 0; overflow: hidden; background: var(--mail-surface); }
.box { width: min(100%, 1180px); margin: 0 auto; padding: 28px 32px; }
.page-heading { margin-bottom: 28px; }
.page-heading h1 { font-size: 24px; font-weight: 600; letter-spacing: -.5px; line-height: 1.4; }
.page-heading p { color: var(--mail-muted); margin-top: 6px; font-size: 13px; }
.settings-workspace { display: grid; grid-template-columns: 184px minmax(0,1fr); gap: 32px; align-items: start; }
.settings-nav { display: flex; flex-direction: column; gap: 4px; }
.settings-nav button { width: 100%; min-height: 40px; padding: 10px 12px; display: flex; align-items: center; gap: 10px; border-radius: 8px; color: var(--mail-muted); cursor: pointer; text-align: left; font-size: 13px; line-height: 1.5; }
.settings-nav button:hover { color: var(--mail-ink); background: var(--mail-hover); }
.settings-nav button.active { color: var(--mail-accent); background: var(--mail-selected); font-weight: 600; }
.settings-content { min-width: 0; }
.settings-panel { min-height: 320px; border: 1px solid var(--mail-border); border-radius: 12px; padding: 24px; background: var(--mail-surface); }
.panel-heading { padding-bottom: 22px; border-bottom: 1px solid var(--mail-border); margin-bottom: 8px; }
.panel-heading h2 { font-size: 17px; font-weight: 600; line-height: 1.5; }
.panel-heading p { color: var(--mail-muted); margin-top: 5px; font-size: 13px; }
.setting-row { display: grid; grid-template-columns: minmax(100px, .8fr) minmax(0,1.5fr); gap: 24px; align-items: center; width: 100%; min-height: 72px; padding: 16px 0; border-bottom: 1px solid var(--mail-border); font-size: 13px; }
.setting-row:last-child { border-bottom: 0; }
.setting-row > div:first-child { color: var(--mail-muted); }
.setting-row > div:last-child { min-width: 0; overflow-wrap: anywhere; }
.language-select { width: 180px; max-width: 100%; }
.theme-section { padding-top: 22px; }
.theme-section h3 { font-size: 14px; font-weight: 500; margin-bottom: 18px; }
.del-email { margin-top: 28px; padding-top: 24px; border-top: 1px solid var(--mail-border); display: grid; gap: 14px; }
.del-email h3 { font-size: 14px; font-weight: 600; color: var(--el-color-danger); }
.del-email p { font-size: 13px; color: var(--mail-muted); }
.update-pwd { display: grid; gap: 16px; }
@media(max-width: 767px) {
 .box { padding: 22px 16px; }
 .page-heading { margin-bottom: 20px; }
 .page-heading h1 { font-size: 22px; }
 .settings-workspace { grid-template-columns: minmax(0,1fr); gap: 20px; }
 .settings-nav { flex-direction: row; overflow-x: auto; padding: 0 0 8px; border-bottom: 1px solid var(--mail-border); gap: 4px; }
 .settings-nav button { width: auto; flex-shrink: 0; white-space: nowrap; min-height: 38px; padding: 8px 10px; }
 .settings-panel { padding: 20px; min-height: 280px; }
 .setting-row { gap: 14px; grid-template-columns: minmax(80px,.8fr) minmax(0,1.2fr); }
}
@media(max-width: 380px) { .setting-row { grid-template-columns: minmax(0,1fr); gap: 10px; } }
</style>
