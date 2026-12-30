<template>
  <div class="settings-page">
    <el-scrollbar height="100%">
  <div class="box">
    <div class="container">
      <div class="title">{{$t('profile')}}</div>
      <div class="item setting-row">
        <div>{{$t('emailAccount')}}</div>
        <div>{{ userStore.user.email }}</div>
      </div>
      <div class="item setting-row">
        <div>{{$t('password')}}</div>
        <div>
          <el-button type="primary" @click="pwdShow = true">{{$t('changePwdBtn')}}</el-button>
        </div>
      </div>
    </div>
    <div class="preference-item" v-if="passkeyEnabled">
      <div class="title">{{$t('passkeyTitle')}}</div>
      <div class="passkey-actions">
        <el-button type="primary" :loading="passkeyAdding" @click="addPasskey">{{$t('passkeyAddBtn')}}</el-button>
      </div>
      <div v-if="passkeyList.length === 0" class="passkey-empty">{{$t('passkeyEmpty')}}</div>
      <div v-else class="passkey-list">
        <div v-for="item in passkeyList" :key="item.passkeyId" class="passkey-item">
          <div class="passkey-info">
            <div class="passkey-name">{{ item.name }}</div>
            <div class="passkey-meta">
              <span>{{$t('passkeyCreatedAt')}}: {{ item.createTime }}</span>
              <span v-if="item.lastUsedTime"> · {{$t('passkeyLastUsed')}}: {{ item.lastUsedTime }}</span>
            </div>
          </div>
          <div class="passkey-ops">
            <el-button size="small" @click="handleRenamePasskey(item)">{{$t('passkeyRenameBtn')}}</el-button>
            <el-button size="small" type="danger" plain @click="handleDeletePasskey(item)">{{$t('delete')}}</el-button>
          </div>
        </div>
      </div>
    </div>
    <div class="language">
      <div class="title">{{$t('language')}}</div>
      <div class="language-row setting-row">
        <div>{{$t('preferredLanguage')}}</div>
        <el-select
            :model-value="langSelect"
            class="language-select"
            placeholder="Select"
            @change="changeLang"
        >
          <el-option label="中文" value="zh" @pointerdown.prevent.stop="changeLang('zh')"/>
          <el-option label="English" value="en" @pointerdown.prevent.stop="changeLang('en')"/>
        </el-select>
      </div>
    </div>
    <div class="preference-item">
      <div class="title" id="theme-label">{{$t('themeStyle')}}</div>
      <ThemeSelector/>
    </div>
    <div class="preference-item">
      <div class="title">{{$t('noticeTitle')}}</div>
      <div class="language-row setting-row">
        <div>{{$t('noticeInfo')}}</div>
        <div>
          <el-button @click="uiStore.showNotice()">{{$t('viewNotice')}}</el-button>
        </div>
      </div>
    </div>
    <div class="del-email" v-perm="'my:delete'">
      <div class="title">{{$t('deleteUser')}}</div>
      <div style="color: var(--regular-text-color);">
        {{$t('delAccountMsg')}}
      </div>
      <div>
        <el-button type="primary" @click="deleteConfirm">{{$t('deleteUserBtn')}}</el-button>
      </div>
    </div>
    <el-dialog v-model="pwdShow" :title="$t('changePassword')" width="340">
      <div class="update-pwd">
        <el-input type="password" :placeholder="$t('newPassword')" v-model="form.password" autocomplete="off" @keyup.enter="submitPwd"/>
        <el-input type="password" :placeholder="$t('confirmPassword')" v-model="form.newPwd" autocomplete="off" @keyup.enter="submitPwd"/>
        <el-button type="primary" :loading="setPwdLoading" @click="submitPwd">{{$t('save')}}</el-button>
      </div>
    </el-dialog>
  </div>
    </el-scrollbar>
  </div>
</template>
<script setup>
import {computed, reactive, ref, watch, defineOptions} from 'vue'
import {resetPassword, userDelete} from "@/request/my.js";
import {deletePasskey, getPasskeyList, getPasskeyRegisterOptions, renamePasskey, verifyPasskeyRegister} from "@/request/passkey.js";
import {browserSupportsWebAuthn, startRegistration} from "@simplewebauthn/browser";
import {useUserStore} from "@/store/user.js";
import router from "@/router/index.js";
import {useI18n} from "vue-i18n";
import {useSettingStore} from "@/store/setting.js";
import {useUiStore} from "@/store/ui.js";
import ThemeSelector from "@/components/theme-selector/index.vue";

const { t } = useI18n()
const settingStore = useSettingStore()
const uiStore = useUiStore()
const userStore = useUserStore();
const setPwdLoading = ref(false)
const langSelect = ref(settingStore.lang)
const passkeyEnabled = computed(() => settingStore.settings.passkeySwitch === 0 && browserSupportsWebAuthn())
const passkeyList = ref([])
const passkeyAdding = ref(false)

async function loadPasskeys() {
  if (!passkeyEnabled.value) return
  try {
    passkeyList.value = await getPasskeyList()
  } catch {
    passkeyList.value = []
  }
}

watch(passkeyEnabled, (enabled) => {
  if (enabled) loadPasskeys()
  else passkeyList.value = []
}, { immediate: true })

async function addPasskey() {
  if (passkeyAdding.value) return
  let name = ''
  try {
    const promptResult = await ElMessageBox.prompt(t('passkeyNamePlaceholder'), t('passkeyAddBtn'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      inputValue: 'Passkey'
    })
    name = promptResult.value || 'Passkey'
  } catch {
    return
  }

  passkeyAdding.value = true
  try {
    const { challengeId, options } = await getPasskeyRegisterOptions()
    const attestation = await startRegistration({ optionsJSON: options })
    await verifyPasskeyRegister({ challengeId, response: attestation, name })
    ElMessage({
      message: t('passkeyAddSuccess'),
      type: 'success',
      plain: true,
    })
    await loadPasskeys()
  } catch (err) {
    if (err?.name === 'NotAllowedError') return
    ElMessage({
      message: err?.message || t('passkeyAddFailed'),
      type: 'error',
      plain: true,
    })
  } finally {
    passkeyAdding.value = false
  }
}

async function handleRenamePasskey(item) {
  let newName = ''
  try {
    const promptResult = await ElMessageBox.prompt(t('passkeyNamePlaceholder'), t('passkeyRenameBtn'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      inputValue: item.name
    })
    newName = (promptResult.value || '').trim()
    if (!newName) return
  } catch {
    return
  }

  try {
    await renamePasskey(item.passkeyId, newName)
    item.name = newName
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    ElMessage({
      message: err?.message || t('passkeyRenameFailed'),
      type: 'error',
      plain: true,
    })
  }
}

function handleDeletePasskey(item) {
  ElMessageBox.confirm(t('passkeyDeleteConfirm', { name: item.name }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await deletePasskey(item.passkeyId)
    await loadPasskeys()
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true,
    })
  }).catch(() => {})
}

defineOptions({
  name: 'setting'
})

function changeLang(lang) {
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
.settings-page {
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.box {
  padding: 40px 40px;

  @media (max-width: 767px) {
    padding: 30px 30px;
  }

  .update-pwd {
    display: flex;
    flex-direction: column;
    gap: 15px;
  }

  .title {
    font-size: 18px;
    font-weight: bold;
  }

  .container {
    font-size: 14px;
    display: grid;
    gap: 20px;
    margin-bottom: 40px;

  }

  .preference-item,
  .language {
    display: flex;
    flex-direction: column;
    gap: 20px;
    margin-bottom: 40px;
    align-items: flex-start;

  }

  .setting-row {
    width: 100%;
    display: grid;
    grid-template-columns: 120px 220px;
    align-items: center;
    column-gap: 110px;
    font-size: 14px;

    > div:first-child {
      font-weight: bold;
      min-width: 0;
      text-align: left;
    }

    > div:last-child {
      min-width: 0;
      overflow: hidden;
      text-align: left;
    }

    @media (max-width: 767px) {
      grid-template-columns: 120px minmax(0, 1fr);
      column-gap: 24px;
    }
  }

  .language-select {
    width: 110px;
    max-width: 100%;
  }

  .passkey-empty {
    color: var(--regular-text-color);
    font-size: 14px;
  }

  .passkey-list {
    width: 100%;
    max-width: 560px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .passkey-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 6px;
  }

  .passkey-info {
    min-width: 0;
  }

  .passkey-name {
    font-weight: bold;
    font-size: 14px;
    word-break: break-all;
  }

  .passkey-meta {
    margin-top: 4px;
    font-size: 12px;
    color: var(--regular-text-color);
  }

  .passkey-ops {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }

  .del-email {
    font-size: 14px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
}
</style>
