<template>
  <div id="login-box" :style=" background ? 'background: var(--el-bg-color)' : ''">
    <div class="oauth-loading" :class="oauthLoading ? 'loading-show' : 'loading-hide'">
      <loading/>
    </div>
    <div id="background-wrap" v-if="!settingStore.settings.background"></div>
    <div v-else class="login-bg" :style="background"></div>
    <div class="form-wrapper">
      <div class="welcome-panel">
        <div class="welcome-brand"><span class="welcome-mark"><Icon icon="mail-ui:envelope-simple-bold" width="28" height="28"/></span><span>{{ settingStore.settings.title }}</span></div>
        <div class="welcome-content">
          <span class="welcome-eyebrow">CLOUD MAIL</span>
          <h2>{{ settingStore.lang === 'zh' ? '让每一次沟通，' : 'A little more clarity.' }}<br/>{{ settingStore.lang === 'zh' ? '都清晰有序。' : 'In every conversation.' }}</h2>
          <p>{{ settingStore.lang === 'zh' ? '你的邮件、你的空间。轻松收发，专注重要的每一封。' : 'Your mail. Your space. Stay organized and focus on the conversations that matter.' }}</p>
          <div class="welcome-preview" aria-hidden="true">
            <div class="preview-top"><span/><span/><span/><i/></div>
            <div class="preview-body"><div class="preview-nav"><i/><i/><i/><i/></div><div class="preview-messages"><div v-for="n in 3" :key="n"><span class="preview-avatar"/><span class="preview-lines"><i/><i/></span><Icon icon="mail-ui:star" width="14"/></div></div></div>
            <span class="preview-envelope"><Icon icon="mail-ui:envelope-simple" width="34" height="34"/></span>
          </div>
        </div>
        <span class="welcome-footer">{{ settingStore.lang === 'zh' ? '每一天，从井然有序开始。' : 'A calmer start to your day.' }}</span>
      </div>
      <div class="container">
        <div class="brand-lockup">
          <span class="brand-mark">
            <Icon icon="mdi:email-outline" width="18" height="18"/>
          </span>
          <span class="brand-text">{{ settingStore.settings.title }}</span>
        </div>
        <h1 class="form-title">{{ show === 'login' ? $t('loginBtn') : $t('regBtn') }}</h1>
        <p class="form-desc" v-if="show === 'login'">{{ $t('loginTitle') }}</p>
        <p class="form-desc" v-else>{{ $t('regTitle') }}</p>
        <div class="form-body" v-show="show === 'login'">
          <el-input :class="!hideLoginDomain ? 'email-input' : ''" v-model="form.email"
                    type="text" :placeholder="$t('emailAccount')" autocomplete="username" :aria-label="$t('emailAccount')" @keyup.enter="submit">
            <template #append v-if="!hideLoginDomain">
              <div role="button" tabindex="0" :aria-label="$t('select')" @click.stop="openSelect" @keydown.enter.prevent="openSelect" @keydown.space.prevent="openSelect">
                <el-select
                    v-if="show === 'login'"
                    ref="mySelect"
                    v-model="suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
                <div style="color: var(--el-text-color-primary)">
                  <span>{{ suffix }}</span>
                  <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
                </div>
              </div>
            </template>
          </el-input>
          <el-input v-model="form.password" :placeholder="$t('password')" type="password" show-password autocomplete="current-password" :aria-label="$t('password')" @keyup.enter="submit">
          </el-input>
          <div id="login-turnstile">
            <div v-if="show === 'login' && verifyShow" class="auth-turnstile">
              <div ref="loginTurnstileContainer" :key="turnstileContainerKey"></div>
              <span class="turnstile-error" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('loginBtn')}) }}</span>
            </div>
          </div>
          <el-button class="btn" type="primary" @click="submit" :loading="loginLoading"
          >{{ $t('loginBtn') }}
          </el-button>
          <el-button v-for="p in oauthProviders" :key="p.key" class="btn" style="margin-top: 10px" @click="oauthLogin(p.key)">
            <el-avatar v-if="p.iconType === 'image'" :src="p.icon" :size="18" style="margin-right: 10px" />
            <Icon v-else :icon="p.icon" width="18" height="18" style="margin-right: 10px" />
            {{ p.label }}
          </el-button>
        </div>
        <div class="form-body" v-show="show !== 'login'">
          <el-input :class="!hideLoginDomain ? 'email-input' : ''" v-model="registerForm.email" type="text" :placeholder="$t('emailAccount')"
                    autocomplete="username" :aria-label="$t('emailAccount')" @keyup.enter="submitRegister">
            <template #append v-if="!hideLoginDomain">
              <div role="button" tabindex="0" :aria-label="$t('select')" @click.stop="openSelect" @keydown.enter.prevent="openSelect" @keydown.space.prevent="openSelect">
                <el-select
                    v-if="show !== 'login'"
                    ref="mySelect"
                    v-model="suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
                <div>
                  <span>{{ suffix }}</span>
                  <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
                </div>
              </div>
            </template>
          </el-input>
          <el-input v-model="registerForm.password" :placeholder="$t('password')" type="password" show-password autocomplete="new-password" :aria-label="$t('password')" @keyup.enter="submitRegister"/>
          <el-input v-model="registerForm.confirmPassword" :placeholder="$t('confirmPwd')" type="password" show-password
                    autocomplete="new-password" :aria-label="$t('confirmPwd')" @keyup.enter="submitRegister"/>
          <el-input :aria-label="$t('regKey')" v-if="settingStore.settings.regKey === settingConst.regKey.OPEN" v-model="registerForm.code" :placeholder="$t('regKey')"
                    type="text" autocomplete="off" @keyup.enter="submitRegister"/>
          <el-input :aria-label="$t('regKeyOptional')" v-if="settingStore.settings.regKey === settingConst.regKey.OPTIONAL" v-model="registerForm.code"
                    :placeholder="$t('regKeyOptional')" type="text" autocomplete="off" @keyup.enter="submitRegister"/>
          <div id="register-turnstile">
            <div v-if="show === 'register' && verifyShow" class="auth-turnstile">
              <div ref="registerTurnstileContainer" :key="turnstileContainerKey"></div>
              <span class="turnstile-error" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('regBtn')}) }}</span>
            </div>
          </div>
          <el-button class="btn" style="margin: 0" type="primary" @click="submitRegister" :loading="registerLoading"
          >{{ $t('regBtn') }}
          </el-button>
          <el-button v-for="p in oauthProviders" :key="p.key" class="btn" style="margin-top: 10px" @click="oauthLogin(p.key)">
            <el-avatar v-if="p.iconType === 'image'" :src="p.icon" :size="18" style="margin-right: 10px" />
            <Icon v-else :icon="p.icon" width="18" height="18" style="margin-right: 10px" />
            {{ p.label }}
          </el-button>
        </div>
        <template v-if="settingStore.settings.register === settingConst.register.OPEN">
          <button type="button" class="switch" @click="show = 'register'" v-if="show === 'login'">{{ $t('noAccount') }}
            <span>{{ $t('regSwitch') }}</span></button>
          <button type="button" class="switch" @click="show = 'login'" v-else>{{ $t('hasAccount') }} <span>{{ $t('loginSwitch') }}</span>
          </button>
        </template>
      </div>
    </div>
    <el-dialog class="bind-dialog" v-model="showBindForm"  :title="$t('regBtn')" >
      <div class="bind-container">
        <el-input :aria-label="$t('emailAccount')" :class="!hideLoginDomain ? 'email-input' : ''" v-model="bindForm.email" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="bind">
          <template #append v-if="!hideLoginDomain">
            <div role="button" tabindex="0" :aria-label="$t('select')" @click.stop="openSelect" @keydown.enter.prevent="openSelect" @keydown.space.prevent="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="suffix"
                  :placeholder="$t('select')"
                  class="select"
              >
                <el-option
                    v-for="item in domainList"
                    :key="item"
                    :label="item"
                    :value="item"
                />
              </el-select>
              <div>
                <span>{{ suffix }}</span>
                <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-input :aria-label="$t('regKey')" v-if="settingStore.settings.regKey === settingConst.regKey.OPEN" v-model="bindForm.code" :placeholder="$t('regKey')"
                  type="text" autocomplete="off" @keyup.enter="bind"/>
        <el-input :aria-label="$t('regKeyOptional')" v-if="settingStore.settings.regKey === settingConst.regKey.OPTIONAL" v-model="bindForm.code"
                  :placeholder="$t('regKeyOptional')" type="text" autocomplete="off" @keyup.enter="bind"/>
        <el-button class="btn" type="primary" @click="bind" :loading="bindLoading"
        >{{ $t('confirm') }}
        </el-button>
      </div>
    </el-dialog>
    <a v-show="settingStore.settings.projectLink" :aria-label="'GitHub'" class="github" href="https://github.com/maillab/cloud-mail">
      <Icon icon="mingcute:github-line"  width="20" height="20" />
    </a>
  </div>
</template>

<script setup lang="ts">
import '@/icons/mail-ui'
import { settingConst, verifyMode } from '@entity-const'
import {getTurnstile} from '@/utils/turnstile-script'
import router from "@/router";
import {useRoute} from "vue-router";
import {computed, nextTick, onBeforeUnmount, reactive, ref, watch} from "vue";
import {login} from "@/request/login";
import {register} from "@/request/login";
import {websiteConfig} from "@/request/setting";
import {isEmail} from "@/utils/verify-utils";
import {useSettingStore} from "@/store/setting";
import {useUiStore} from "@/store/ui";
import {Icon} from "@iconify/vue";
import {cvtR2Url} from "@/utils/convert";
import {initUser} from '@/init/init'
import {useI18n} from "vue-i18n";
import {oauthBindUser, oauthLinuxDoLogin, oauthGithubLogin, oauthGoogleLogin} from "@/request/ouath";
import {reloadTurnstileScript} from "@/utils/turnstile-script";
import loading from "@/components/loading/index.vue";

const {t} = useI18n();
const uiStore = useUiStore();
const settingStore = useSettingStore();
const route = useRoute();
const loginLoading = ref(false)
const bindLoading = ref(false)
const oauthLoading = ref(false);
const showBindForm = ref(false);
const show = ref('login')

const oauthKeys = ['linuxdo', 'github', 'google'] as const
type Provider = typeof oauthKeys[number]

const oauthProvider = computed(() => {
  const fromState = route.query.state
  const provider = oauthKeys.find(key => key === fromState)
  if (provider) return provider
  const fromStore = sessionStorage.getItem('oauthProvider')
  return oauthKeys.find(key => key === fromStore) ?? null
})

const oauthProviders = computed(() => {
  const allProviders = [
    { key: 'google', label: 'Google', icon: 'devicon:google', iconType: 'iconify' },
    { key: 'github', label: 'GitHub', icon: 'codicon:github-inverted', iconType: 'iconify' },
    { key: 'linuxdo', label: 'LinuxDo', icon: '/image/linuxdo.webp', iconType: 'image' },
  ] as const
  return allProviders.filter(p => settingStore.settings[`${p.key}Switch`] === settingConst.oauthSwitch.OPEN)
})

const bindForm = reactive({
  email: '',
  oauthUserId: '',
  code: ''
})

const form = reactive({
  email: '',
  password: '',

});
const mySelect = ref<{toggleMenu(): void} | null>(null)
const suffix = ref('')
const registerForm = reactive({
  email: '',
  password: '',
  confirmPassword: '',
  code: ''
})
const domainList = settingStore.domainList;
const registerLoading = ref(false)
suffix.value = domainList[0]
const verifyShow = ref(false)
let verifyToken = ''
let turnstileId: string | null = null
const botJsError = ref(false)
let turnstileLoading = false
const loginTurnstileContainer = ref<HTMLElement | null>(null)
const registerTurnstileContainer = ref<HTMLElement | null>(null)
const turnstileContainer = computed(() => show.value === 'login' ? loginTurnstileContainer.value : registerTurnstileContainer.value)
const turnstileContainerKey = ref(0)

function clearTurnstile() {
  if (turnstileId !== null) window.turnstile?.remove(turnstileId)
  turnstileId = null
  verifyShow.value = false
  botJsError.value = false
  verifyToken = ''
}

watch(show, clearTurnstile)
onBeforeUnmount(clearTurnstile)

function renderTurnstile(api: NonNullable<Window['turnstile']>, container: HTMLElement) {
  turnstileId = api.render(container, {
    sitekey: settingStore.settings.siteKey,
    size: 'flexible',
    callback: (token: string) => {
      if (turnstileContainer.value !== container) return
      verifyToken = token
      botJsError.value = false
    },
    'expired-callback': () => {
      if (turnstileContainer.value === container) verifyToken = ''
    },
    'error-callback': () => {
      if (turnstileContainer.value !== container) return true
      verifyToken = ''
      botJsError.value = true
      return true
    }
  })
}

async function showTurnstile() {
  if (turnstileLoading) return
  verifyToken = ''
  botJsError.value = false
  verifyShow.value = true
  turnstileLoading = true
  await nextTick()
  let container = turnstileContainer.value
  try {
    if (!container) return
    if (turnstileId !== null) {
      getTurnstile().reset(turnstileId)
    } else {
      renderTurnstile(getTurnstile(), container)
    }
  } catch (error) {
    if (turnstileContainer.value !== container) return
    turnstileId = null
    turnstileContainerKey.value++
    await nextTick()
    container = turnstileContainer.value
    try {
      if (!container) return
      const api = await reloadTurnstileScript()
      if (turnstileContainer.value === container) renderTurnstile(api, container)
    } catch (error) {
      if (turnstileContainer.value === container) botJsError.value = true
      console.warn('Turnstile recovery failed', error)
    }
  } finally {
    turnstileLoading = false
  }
}

function needsTurnstile(mode?: number, open?: boolean) {
  if (verifyToken || (mode !== verifyMode.OPEN && !(mode === verifyMode.COUNT && open))) return false
  if (!verifyShow.value || botJsError.value) showTurnstile()
  else if (!turnstileLoading) ElMessage({message: t('botVerifyMsg'), type: 'error', plain: true})
  return true
}

const loginOpacity = computed(() => {
  const opacity = settingStore.settings.loginOpacity
  return uiStore.dark ? `rgba(0, 0, 0, ${opacity})` : `rgba(255, 255, 255, ${opacity})`
})

const hideLoginDomain = computed(() => settingStore.settings.loginDomain === settingConst.loginDomain.HIDE)

const background = computed(() => {

  return settingStore.settings.background ? {
    'background-image': `url(${cvtR2Url(settingStore.settings.background)})`,
    'background-repeat': 'no-repeat',
    'background-size': 'cover',
    'background-position': 'center'
  } : ''
})

const openSelect = () => {
  mySelect.value?.toggleMenu()
}

const getFullEmail = (email: string) => {
  return hideLoginDomain.value ? email : email + suffix.value
}

const getEmailName = (email: string) => {
  return email.split('@')[0]
}

function oauthLogin(provider: Provider) {
  const clientId = settingStore.settings[`${provider}ClientId`]
  const redirectUri = encodeURIComponent(window.location.origin + '/login')
  sessionStorage.setItem('oauthProvider', provider)
  const authorizeUrls = {
    linuxdo: `https://connect.linux.do/oauth2/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=openid+profile+email&state=${provider}`,
    github: `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&scope=user:email&state=${provider}`,
    google: `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=openid+profile+email&state=${provider}`,
  }
  window.location.href = authorizeUrls[provider]
}

const loginFns = {
  linuxdo: oauthLinuxDoLogin,
  github: oauthGithubLogin,
  google: oauthGoogleLogin,
}

oauthGetUser();

async function oauthGetUser() {

  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  if (!code || !oauthProvider.value) return

  const provider = oauthProvider.value
  oauthLoading.value = true
  sessionStorage.removeItem('oauthProvider')
  window.history.replaceState({}, '', window.location.origin + window.location.pathname)

  loginFns[provider](code, window.location.origin + '/login').then(data => {

    bindForm.oauthUserId = data.userInfo.oauthUserId ?? '';

    if (!data.token) {
      showBindForm.value = true
      oauthLoading.value = false
      return;
    }

    saveToken(data.token);
  }).catch(() => {
    oauthLoading.value = false
  })
}

function bind() {

  if (bindLoading.value) return

  if (!bindForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }


  if (getEmailName(bindForm.email).length < (settingStore.settings.minEmailPrefix ?? 0)) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  let email = getFullEmail(bindForm.email);


  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (settingStore.settings.regKey === settingConst.regKey.OPEN) {

    if (!bindForm.code) {

      ElMessage({
        message: t('emptyRegKeyMsg'),
        type: 'error',
        plain: true,
      })
      return
    }

  }

  const form = {email, oauthUserId: bindForm.oauthUserId, code: bindForm.code}

  bindLoading.value = true
  oauthBindUser(form).then(data => {
    if (!data.token) {
      bindLoading.value = false
      ElMessage.error(t('reqFailErrorMsg'))
      return
    }
    saveToken(data.token)
  }).catch(() => {
    bindLoading.value = false
  })
}

const submit = () => {

  if (loginLoading.value) return

  if (!form.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  let email = getFullEmail(form.email);

  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  const {loginVerify, loginVerifyOpen} = settingStore.settings
  if (needsTurnstile(loginVerify, loginVerifyOpen)) return

  const token = verifyToken
  loginLoading.value = true
  login(email, form.password, token).then(data => saveToken(data.token)).catch(res => {
    if (res.code === 400) settingStore.settings.loginVerifyOpen = true
    if (show.value === 'login' && (token || res.code === 400)) showTurnstile()
  }).finally(() => {
    loginLoading.value = false
  })
}

async function saveToken(token: string) {
  localStorage.setItem('token', token)
  refreshWebsiteConfig()
  await initUser()
  await router.replace({name: 'layout'})
  uiStore.showNotice()
  oauthLoading.value = false;
  bindLoading.value = false;
}

function refreshWebsiteConfig() {
  websiteConfig().then(setting => {
    settingStore.settings = setting
    settingStore.domainList = setting.domainList ?? []
    if (!suffix.value && settingStore.domainList.length > 0) {
      suffix.value = settingStore.domainList[0]
    }
    document.title = setting.title ?? ''
  }).catch(e => {
    console.error(e)
  })
}


function submitRegister() {

  if (registerLoading.value) return

  if (!registerForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  console.log(registerForm.email)

  if (getEmailName(registerForm.email).length < (settingStore.settings.minEmailPrefix ?? 0)) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  const email = getFullEmail(registerForm.email);

  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!registerForm.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (registerForm.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (registerForm.password !== registerForm.confirmPassword) {

    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (settingStore.settings.regKey === settingConst.regKey.OPEN) {

    if (!registerForm.code) {

      ElMessage({
        message: t('emptyRegKeyMsg'),
        type: 'error',
        plain: true,
      })
      return
    }

  }

  const {registerVerify, regVerifyOpen} = settingStore.settings
  if (needsTurnstile(registerVerify, regVerifyOpen)) return

  registerLoading.value = true

  const form = {
    email,
    password: registerForm.password,
    token: verifyToken,
    code: registerForm.code
  }

  register(form).then(({regVerifyOpen}) => {
    show.value = 'login'
    registerForm.email = ''
    registerForm.password = ''
    registerForm.confirmPassword = ''
    registerForm.code = ''
    registerLoading.value = false
    settingStore.settings.regVerifyOpen = regVerifyOpen
    ElMessage({
      message: t('regSuccessMsg'),
      type: 'success',
      plain: true,
    })
  }).catch(res => {

    registerLoading.value = false

    if (res.code === 400) settingStore.settings.regVerifyOpen = true
    if (show.value === 'register' && (form.token || res.code === 400)) showTurnstile()
  });
}

</script>


<style scoped lang="scss">

#login-box { min-height: 100%; height: 100%; display: flex; flex-direction: column; padding: 32px; overflow: auto; position: relative; background: var(--mail-canvas); color: var(--mail-ink); }
.form-wrapper { position: relative; z-index: 1; display: grid; grid-template-columns: minmax(0, 1fr) 440px; flex-shrink: 0; width: min(1000px, 100%); min-height: 580px; margin: auto; border: 1px solid var(--mail-border); border-radius: 16px; overflow: hidden; box-shadow: var(--mail-shadow); background: v-bind(loginOpacity); }
.welcome-panel { padding: 36px 44px 28px; display: flex; flex-direction: column; background: var(--mail-canvas); border-right: 1px solid var(--mail-border); position: relative; overflow: hidden; }
.welcome-brand { display: flex; align-items: center; gap: 12px; font-size: 19px; font-weight: 600; letter-spacing: -.5px; }
.welcome-mark { display: grid; place-items: center; width: 44px; height: 44px; background: var(--mail-accent); color: var(--mail-surface); border-radius: 10px; }
.welcome-content { margin: auto 0; padding: 46px 0 32px; }
.welcome-eyebrow { color: var(--mail-accent); letter-spacing: 2.5px; font-size: 11px; font-weight: 700; }
.welcome-content h2 { font-size: clamp(28px, 3vw, 34px); font-weight: 500; letter-spacing: -1.3px; line-height: 1.45; margin: 16px 0; }
.welcome-content p { font-size: 14px; line-height: 1.9; color: var(--mail-muted); max-width: 330px; }
.welcome-footer { color: var(--mail-muted); font-size: 12px; }
.welcome-preview { position: relative; margin-top: 32px; width: 100%; max-width: 330px; border: 1px solid var(--mail-border); border-radius: 10px; background: var(--mail-surface); box-shadow: 0 12px 28px rgb(11 87 208 / 7%); padding: 14px; transform: none; }
.preview-top { display: flex; align-items: center; gap: 4px; padding-bottom: 12px; border-bottom: 1px solid var(--mail-border); }
.preview-top > span { width: 5px; height: 5px; border-radius: 50%; background: var(--mail-border); }
.preview-top > i { width: 55%; height: 14px; background: var(--mail-canvas); border-radius: 6px; margin-left: 22px; }
.preview-body { display: flex; gap: 14px; padding-top: 12px; }
.preview-nav { width: 22%; display: grid; align-content: start; gap: 9px; padding-top: 4px; }
.preview-nav i { height: 8px; background: var(--mail-canvas); border-radius: 5px; }
.preview-nav i:first-child { background: var(--mail-accent-soft); height: 16px; }
.preview-messages { flex: 1; min-width: 0; }
.preview-messages > div { display: flex; gap: 9px; align-items: center; padding: 9px 0; border-bottom: 1px solid var(--mail-border); color: var(--mail-muted); }
.preview-messages > div:last-child { border: 0; }
.preview-avatar { width: 23px; height: 23px; background: var(--mail-accent-soft); border-radius: 50%; flex-shrink: 0; }
.preview-messages > div:nth-child(2) .preview-avatar { background: #fce8e6; }
.preview-messages > div:nth-child(3) .preview-avatar { background: #e6f4ea; }
.preview-lines { flex: 1; display: grid; gap: 5px; }
.preview-lines i { height: 5px; background: var(--mail-border); border-radius: 4px; }
.preview-lines i:first-child { width: 60%; }
.preview-envelope { position: absolute; bottom: -12px; right: -12px; width: 60px; height: 60px; display: grid; place-items: center; color: var(--mail-accent); background: var(--mail-surface); border: 1px solid var(--mail-border); border-radius: 10px; transform: none; box-shadow: var(--mail-shadow); }
.container { min-width: 0; display: flex; flex-direction: column; justify-content: center; padding: 40px; }
.brand-lockup { display: none; align-items: center; gap: 10px; margin-bottom: 28px; font-weight: 600; }
.brand-mark { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--mail-accent-soft); color: var(--mail-accent); }
.form-title { font-size: 28px; line-height: 1.3; letter-spacing: -.8px; font-weight: 500; }
.form-desc { margin: 10px 0 30px; color: var(--mail-muted); font-size: 13px; line-height: 1.8; }
.form-body .el-input { height: 48px; margin-bottom: 16px; }
.form-body .btn { width: 100%; min-height: 44px; border-radius: 8px; font-weight: 600; }
.form-body .btn + .btn { margin-left: 0; }
.form-body :deep(.el-input__wrapper) { padding: 1px 14px; border-radius: 10px; background: var(--mail-surface); box-shadow: 0 0 0 1px var(--mail-border) inset; }
.form-body :deep(.el-input__wrapper.is-focus) { box-shadow: 0 0 0 2px var(--mail-accent) inset; }
.email-input :deep(.el-input__wrapper) { border-radius: 10px 0 0 10px; }
:deep(.el-input-group__append) { padding: 0 12px; background: var(--mail-canvas); border-radius: 0 10px 10px 0; color: var(--mail-ink); box-shadow: 0 0 0 1px var(--mail-border) inset; font-size: 13px; }
:deep(.el-input-group__append > div) { cursor: pointer; }
.switch { cursor: pointer; align-self: flex-start; margin-top: 26px; text-align: left; font-size: 13px; line-height: 1.8; color: var(--mail-muted); }
.switch span { margin-left: 5px; color: var(--mail-accent); font-weight: 600; }
.switch:hover span { text-decoration: underline; }
.bind-container { display: grid; gap: 16px; }
:deep(.bind-dialog) { width: min(420px, calc(100% - 32px)); }
.setting-icon { display: inline-block; vertical-align: middle; }
.select { position: absolute; right: 30px; width: 100px; opacity: 0; pointer-events: none; visibility: hidden; }
.github { position: fixed; bottom: 18px; right: 18px; z-index: 2; display: grid; place-items: center; width: 38px; height: 38px; border: 1px solid var(--mail-border); border-radius: 50%; background: var(--mail-surface); color: var(--mail-muted); }
.github:hover { color: var(--mail-accent); background: var(--mail-accent-soft); }
.auth-turnstile { margin-bottom: 18px; }
.turnstile-error { color: var(--el-color-danger); font-size: 12px; }
.oauth-loading { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; background: var(--loadding-background); }
.loading-show { opacity: 1; transition: opacity 200ms; }
.loading-hide { opacity: 0; pointer-events: none; transition: opacity 200ms; }
.login-bg { position: fixed; inset: 0; background-size: cover !important; background-position: center !important; }
#background-wrap { display: none; }
@media (max-width: 800px) { #login-box { padding: 24px 16px; } .form-wrapper { grid-template-columns: 1fr; min-height: 0; width: min(460px, 100%); margin: auto; border-radius: 8px; } .welcome-panel { display: none; } .container { padding: 36px 30px; } .brand-lockup { display: flex; } .form-title { font-size: 26px; } }
@media (max-width: 380px) { .container { padding: 28px 22px; } .form-wrapper { margin: auto; } }

</style>
