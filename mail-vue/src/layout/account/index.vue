<template>
  <div class="account-box" :class="{ 'panel-mode': panel }">
    <div class="head-opt">
      <span class="head-title" v-if="panel">{{ $t('account') }}</span>
      <div class="head-actions">
        <button v-perm="'account:add'" type="button" class="icon-btn" :aria-label="$t('addAccount')" :title="$t('addAccount')" @click="add">
          <Icon icon="ion:add-outline" width="18" height="18"/>
        </button>
        <button type="button" class="icon-btn" :aria-label="$t('refresh')" :title="$t('refresh')" @click="refresh">
          <Icon icon="ion:reload" width="17" height="17"/>
        </button>
        <button v-if="panel" type="button" class="icon-btn" :aria-label="settingStore.lang === 'zh' ? '关闭' : 'Close'" @click="uiStore.closeAccountPanel()"><span aria-hidden="true" class="close-glyph">×</span></button>
      </div>
    </div>
    <el-scrollbar class="scrollbar" ref="scrollbarRef" :style="panelScrollStyle">
      <div v-infinite-scroll="getAccountList" :infinite-scroll-distance="600" :infinite-scroll-immediate="false">
        <div class="acct-item" role="button" tabindex="0" :aria-pressed="accountStore.currentAccountId === item.accountId" @keydown.enter.self="changeAccount(item)" @keydown.space.prevent.self="changeAccount(item)"
             :class="{ active: accountStore.currentAccountId === item.accountId }"
             v-for="(item, index) in accounts" :key="item.accountId"
             @click="changeAccount(item)">
          <span class="acct-avatar">{{ avatarInitial(item.email) }}</span>
          <span class="acct-meta">
            <span class="acct-email">{{ item.email }}</span>
            <span class="acct-sub" v-if="item.name">{{ item.name }}</span>
          </span>
          <span class="acct-actions" @click.stop>
            <button type="button" class="icon-btn" :class="{ 'is-on': item.allReceive }" :aria-pressed="!!item.allReceive" :aria-label="$t('receiveEmail')" :title="$t('receiveEmail')"
                    @click="setAllReceive(item)">
              <Icon v-if="!item.allReceive" icon="fluent:mail-24-regular" width="17" height="17"/>
              <Icon v-else icon="fluent:folder-mail-24-regular" width="17" height="17"/>
            </button>
            <button type="button" class="icon-btn" :aria-label="$t('copyEmail')" :title="$t('copyEmail')" @click="copyAccount(item.email)">
              <Icon icon="fluent:clipboard-24-regular" width="17" height="17"/>
            </button>
            <el-dropdown trigger="click" placement="bottom-end">
              <button type="button" class="icon-btn" :aria-label="$t('manage')">
                <Icon icon="material-symbols-light:more-vert" width="18" height="18"/>
              </button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item @click="openSetName(item)">{{ $t('changeSender') }}</el-dropdown-item>
                  <el-dropdown-item v-if="item.accountId !== userStore.user?.account?.accountId" @click="setAsTop(item, index)">{{ $t('pin') }}</el-dropdown-item>
                  <el-dropdown-item v-if="item.accountId !== userStore.user?.account?.accountId && hasPerm('account:delete')"
                                    @click="remove(item)">{{ $t('delete') }}
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </span>
        </div>

        <!-- Initial Loading Skeleton -->
        <template v-if="loading">
          <div class="acct-item is-skeleton" v-for="i in skeletonRows" :key="i">
            <el-skeleton animated>
              <template #template>
                <div class="skeleton-row">
                  <el-skeleton-item variant="circle" style="width: 32px; height: 32px"/>
                  <div class="skeleton-lines">
                    <el-skeleton-item variant="text" style="width: 70%"/>
                    <el-skeleton-item variant="text" style="width: 40%"/>
                  </div>
                </div>
              </template>
            </el-skeleton>
          </div>
        </template>

        <!-- Follow Loading Skeleton -->
        <template v-if="accounts.length > 0 && !noLoading">
          <div class="acct-item is-skeleton">
            <el-skeleton animated>
              <template #template>
                <div class="skeleton-row">
                  <el-skeleton-item variant="circle" style="width: 32px; height: 32px"/>
                  <div class="skeleton-lines">
                    <el-skeleton-item variant="text" style="width: 70%"/>
                    <el-skeleton-item variant="text" style="width: 40%"/>
                  </div>
                </div>
              </template>
            </el-skeleton>
          </div>
        </template>

        <div class="noLoading" v-if="noLoading && accounts.length > 0 && !panel">
          <div>{{ $t('noMoreData') }}</div>
        </div>
        <div class="empty" v-if="noLoading && accounts.length === 0">
          <el-empty :description="$t('noMessagesFound')"/>
        </div>
      </div>

    </el-scrollbar>
    <el-dialog v-model="showAdd" :title="$t('addAccount')" append-to-body width="min(440px, calc(100vw - 32px))" align-center>
      <div class="container">
        <el-input v-model="addForm.email" ref="addRef" :aria-label="$t('emailAccount')" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
          <template #append>
            <div @click.stop="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="addForm.suffix"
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
                <span>{{ addForm.suffix }}</span>
                <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading"
        >{{ $t('add') }}
        </el-button>
      </div>
      <div
          ref="turnstileContainer"
          :key="turnstileContainerKey"
          class="add-email-turnstile"
          :class="verifyShow ? 'turnstile-show' : 'turnstile-hide'"
          :data-sitekey="settingStore.settings.siteKey"
          data-callback="onTurnstileSuccess"
          data-error-callback="onTurnstileError"
      >
        <span style="font-size: 12px;color: var(--el-color-danger)" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('add')}) }}</span>
      </div>
    </el-dialog>
    <el-dialog append-to-body v-model="setNameShow" :title="$t('changeSender')" width="min(440px, calc(100vw - 32px))" align-center class="acct-dialog">
      <div class="dialog-body">
        <label class="dialog-label">{{ $t('sender') }}</label>
        <el-input v-model="accountName" :aria-label="$t('sender')" type="text" :placeholder="$t('sender')" autocomplete="off"
                  size="large" @keyup.enter="setName"/>
      </div>
      <template #footer>
        <el-button text @click="setNameShow = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" class="dialog-submit" :loading="setNameLoading" @click="setName">
          {{ $t('save') }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import { accountConst, verifyMode } from '@entity-const'
import type { Account } from '@entity/account'
import type { ScrollbarInstance } from 'element-plus'
import {getTurnstile} from '@/utils/turnstile-script'
import {Icon} from "@iconify/vue";
import {computed, nextTick, reactive, ref, watch} from "vue";
import {
  accountList,
  accountAdd,
  accountDelete,
  accountSetName,
  accountSetAllReceive,
  accountSetAsTop
} from "@/request/account";
import {sleep} from "@/utils/time-utils"
import {isEmail} from "@/utils/verify-utils";
import {useSettingStore} from "@/store/setting";
import {useAccountStore} from "@/store/account";
import {useEmailStore} from "@/store/email";
import {useUserStore} from "@/store/user";
import {useUiStore} from "@/store/ui";
import {avatarInitial} from "@/utils/avatar";
import {hasPerm} from "@/perm/perm"
import {useI18n} from "vue-i18n";
import {reloadTurnstileScript} from "@/utils/turnstile-script";

const props = defineProps({
  // 嵌在左下角浮层里使用时的紧凑模式
  panel: {
    type: Boolean,
    default: false
  }
})

const {t} = useI18n();
const userStore = useUserStore();
const uiStore = useUiStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const emailStore = useEmailStore();
const showAdd = ref(false)
const addLoading = ref(false);
const domainList = computed(() => settingStore.domainList)
const accounts = reactive<Account[]>([])
const noLoading = ref(false)
const loading = ref(false)
const followLoading = ref(false);
const verifyShow = ref(false)
const setNameShow = ref(false)
const setNameLoading = ref(false)
const accountName = ref('')
const addRef = ref<HTMLInputElement | null>(null)
const scrollbarRef = ref<ScrollbarInstance | null>(null)
let selectedAccount: Account | null = null
let turnstileId: string | null = null
const botJsError = ref(false)
let verifyToken = ''
let verifyErrorCount = 0
let turnstileRecoveryAttempted = false
const turnstileContainer = ref<HTMLElement | null>(null)
const turnstileContainerKey = ref(0)
let first = true
const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0]
})
let skeletonRows = 10
const queryParams = {
  size: 30
}
// 浮层里按账号数量收缩高度：少量账号不留大片空白，超出上限仍可滚动。
const panelScrollStyle = computed(() => {
  if (!props.panel) return undefined
  const rows = accounts.length || 3
  return { height: `min(${Math.min(rows * 64, 320)}px, 46vh)` }
})

const mySelect = ref<{toggleMenu(): void} | null>(null)

if (hasPerm('account:query')) {
  getAccountList()
}

watch(() => settingStore.domainList, (list) => {
  if (!addForm.suffix && list.length > 0) {
    addForm.suffix = list[0]
  }
}, {immediate: true})


const openSelect = () => {
  mySelect.value?.toggleMenu()
}

async function recoverTurnstile() {
  if (turnstileRecoveryAttempted) return
  turnstileRecoveryAttempted = true
  botJsError.value = false
  verifyToken = ''
  turnstileId = null
  turnstileContainerKey.value++
  try {
    const api = await reloadTurnstileScript()
    await nextTick()
    if (!showAdd.value || !turnstileContainer.value) return
    turnstileId = api.render(turnstileContainer.value)
  } catch (error) {
    botJsError.value = true
    console.warn('Turnstile recovery failed', error)
  } finally {
    turnstileRecoveryAttempted = false
  }
}

window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) {
    return
  }
  verifyErrorCount++
  console.warn('人机验加载失败', e)
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) {
        turnstileId = getTurnstile().render('.add-email-turnstile')
      } else {
        getTurnstile().reset(turnstileId);
      }
    })
  }, 1500)
};

window.onTurnstileSuccess = (token) => {
  verifyToken = token;
};

function getSkeletonRows() {
  if (accounts.length > 20) return skeletonRows = 20
  if (accounts.length === 0) return skeletonRows = 1
  skeletonRows = accounts.length
}

function setName() {

  const account = selectedAccount
  if (!account || setNameLoading.value) return

  const name = accountName.value

  if (name === account.name) {
    setNameShow.value = false
    return
  }

  if (!name) {
    ElMessage({
      message: t('emptySenderNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameLoading.value = true
  accountSetName(account.accountId, name).then(() => {
    account.name = name
    setNameShow.value = false

    if (account.accountId === userStore.user?.account.accountId) {
      userStore.user.name = name
    }

    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
  }).finally(() => {
    setNameLoading.value = false
  })
}

function openSetName(accountItem: Account) {
  accountName.value = accountItem.name ?? ''
  selectedAccount = accountItem
  setNameShow.value = true
}

function setAllReceive(account: Account) {
  const previous = account.allReceive
  const allReceiveAccount = accounts.find(account => account.allReceive === accountConst.allReceive.OPEN);
  if (allReceiveAccount && allReceiveAccount.accountId !== account.accountId) allReceiveAccount.allReceive = accountConst.allReceive.CLOSE;
  account.allReceive = previous === accountConst.allReceive.CLOSE ? accountConst.allReceive.OPEN : accountConst.allReceive.CLOSE;
  accountSetAllReceive(account.accountId).catch(() => {
    account.allReceive = previous;
    if (allReceiveAccount) allReceiveAccount.allReceive = accountConst.allReceive.OPEN;
  }).then(() => {
    changeAccount(account);
    emailStore.emailScroll?.refreshList();
    emailStore.sendScroll?.refreshList();
  })
}


function itemBg(accountId: number) {
  return accountStore.currentAccountId === accountId ? 'item-choose' : ''
}



function remove(account: Account) {
  ElMessageBox.confirm(t('delConfirm', {msg: account.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    accountDelete(account.accountId).then(() => {
      const index = accounts.findIndex(item => item.accountId === account.accountId);
      accounts.splice(index, 1);
      if (accounts.length < queryParams.size) {
        getAccountList()
      }
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  });
}

function refresh() {
  if (loading.value) {
    return
  }
  loading.value = false
  followLoading.value = false
  noLoading.value = false
  getSkeletonRows();
  scrollbarRef.value?.setScrollTop(0)
  accounts.splice(0, accounts.length)
  getAccountList()
}

function changeAccount(account: Account) {
  accountStore.currentAccountId = account.accountId
  accountStore.currentAccount = account
  if (props.panel) {
    uiStore.closeAccountPanel()
  }
}

function add() {
  addForm.suffix = addForm.suffix || settingStore.domainList[0]
  showAdd.value = true
  setTimeout(() => {
    addRef.value?.focus()
  }, 100)
}

function setAsTop(account: Account, index: number) {
  accountSetAsTop(account.accountId).then(() => {
    ElMessage({
      message: t('setSuccess'),
      type: 'success',
      plain: true,
    })

    const [item] = accounts.splice(index, 1);
    accounts.splice(1, 0, item);

  });
}

async function copyAccount(account: string) {
  try {
    await navigator.clipboard.writeText(account);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true,
    })
  }
}

function getAccountList() {

  if (loading.value || followLoading.value || noLoading.value) return;

  if (accounts.length === 0) {
    loading.value = true
  } else {
    followLoading.value = true
  }

  let start = Date.now();

  const accountId = accounts.at(-1)?.accountId ?? 0;
  const lastSort = accounts.at(-1)?.sort;

  accountList(accountId, queryParams.size, lastSort).then(async list => {

    let end = Date.now();
    let duration = end - start;
    if (duration < 300) {
      await sleep(300 - duration)
    }

    if (list.length < queryParams.size) {
      noLoading.value = true
    }
    if (accounts.length === 0 && !accountStore.currentAccount?.accountId) {
      accountStore.currentAccount = list[0]
    }

    accounts.push(...list)
    first = false
  }).catch(() => {}).finally(() => {
    loading.value = false
    followLoading.value = false
  })
}


function submit() {

  if (addLoading.value) return

  if (!addForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (addForm.email.length < (settingStore.settings.minEmailPrefix ?? 0)) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!isEmail(addForm.email + addForm.suffix)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!verifyToken && (settingStore.settings.addEmailVerify === verifyMode.OPEN || (settingStore.settings.addEmailVerify === verifyMode.COUNT && settingStore.settings.addVerifyOpen))) {
    if (turnstileRecoveryAttempted) return
    if (!verifyShow.value) {
      verifyShow.value = true
      nextTick(() => {
        if (!turnstileId) {
          try {
            turnstileId = getTurnstile().render('.add-email-turnstile')
          } catch (e) {
            botJsError.value = true
            console.log('人机验证js加载失败')
            recoverTurnstile()
          }
        } else {
          getTurnstile().reset('.add-email-turnstile')
        }
      })
    } else if (botJsError.value) {
      recoverTurnstile()
    } else {
      ElMessage({
        message: t('botVerifyMsg'),
        type: "error",
        plain: true
      })
    }
    return;
  }

  addLoading.value = true
  accountAdd(addForm.email + addForm.suffix, verifyToken).then(account => {
    addForm.email = ''
    accounts.push(account)
    verifyToken = ''
    settingStore.settings.addVerifyOpen = account.addVerifyOpen
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    verifyShow.value = false
    showAdd.value = false
    userStore.refreshUserInfo()
  }).catch(res => {
    if (res.code === 400) {
      verifyToken = ''
      if (turnstileId) {
        getTurnstile().reset(turnstileId)
      } else {
        nextTick(() => {
          turnstileId = getTurnstile().render('.add-email-turnstile')
        })
      }
      verifyShow.value = true
    }
  }).finally(() => {
    addLoading.value = false
  })
}
</script>
<style scoped lang="scss">
.account-box {

  border-right: 1px solid var(--mail-hairline) !important;
  background-color: var(--mail-surface);
  height: 100%;
  overflow: hidden;

  .head-opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    height: 48px;
    padding: 0 10px 0 14px;
    box-shadow: var(--header-actions-border);

    .head-title {
      font-size: 15px;
      font-weight: 600;
      letter-spacing: 0.06em;
      color: var(--secondary-text-color);
    }

    .head-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-left: auto;
    }
  }

  .icon-btn {
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    color: var(--secondary-text-color);
    cursor: pointer;
    transition: background 0.12s ease, color 0.12s ease;

    &:hover {
      background: var(--mail-nav-hover);
      color: var(--el-text-color-primary);
    }

    &.is-on {
      color: var(--el-color-primary);
    }
  }

  .scrollbar {
    width: 100%;
    height: calc(100% - 48px);
    overflow: auto;
    @media (max-width: 767px) {
      height: calc(100% - 98px);
    }

    .empty {
      display: flex;
      justify-content: center;
      align-items: center;
      height: 100%;
    }

    .noLoading {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 10px 0;
      color: var(--secondary-text-color);
    }
  }

  /* 账号行：头像 + 邮箱 / 备注，操作按钮只在悬停时出现 */
  .acct-item {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 4px 4px;
    padding: 12px 8px 12px 12px;
    border-radius: 10px;
    cursor: pointer;
    transition: background 0.12s ease;

    &:hover {
      background: var(--mail-nav-hover);
    }

    &.active {
      background: var(--choose-account-background);
    }

    &.is-skeleton {
      cursor: default;
      pointer-events: none;

      &:hover {
        background: transparent;
      }
    }
  }

  .acct-avatar {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 600;
    background: var(--el-color-primary-light-8);
    color: var(--el-color-primary);
    user-select: none;
  }

  .acct-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.4;
  }

  .acct-email {
    font-size: 13px;
    color: var(--el-text-color-primary);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .acct-sub {
    font-size: 11.5px;
    color: var(--secondary-text-color);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .acct-actions {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    opacity: 0;
    transition: opacity 0.12s ease;

    .icon-btn {
      width: 26px;
      height: 26px;
      border-radius: 7px;
    }
  }

  .acct-item:focus-within .acct-actions,
  .acct-item:hover .acct-actions,
  .acct-item.active .acct-actions {
    opacity: 1;
  }

  /* 触屏没有悬停，直接常显 */
  @media (hover: none) {
    .acct-actions {
      opacity: 1;
    }
  }

  .skeleton-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
  }

  .skeleton-lines {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .btn {
    width: 100%;
    margin-top: 15px;
  }

  .dialog-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dialog-label {
    font-size: 12.5px;
    color: var(--secondary-text-color);
  }

  .dialog-submit {
    border-radius: 8px;
    padding-left: 22px;
    padding-right: 22px;
  }

  /* 左下角浮层里的紧凑模式 */
  &.panel-mode {
    border-right: none !important;
    height: auto;

    .head-opt {
      height: 34px;
      box-shadow: none;
      padding: 0 2px 0 4px;
      margin-bottom: 4px;
    }

    .scrollbar {
      height: auto;
    }

    .acct-item {
      margin-left: 0;
      margin-right: 0;
    }

    .noLoading {
      padding: 6px 0;
    }
  }
}



.setting-icon {
  position: relative;
  top: 6px;
}

:deep(.el-input-group__append) {
  padding: 0 !important;
  padding-left: 8px !important;
  background: var(--el-bg-color);
}

.close-glyph { font-size: 24px; line-height: 1; }

.select {
  position: absolute;
  right: 30px;
  width: 100px;
  opacity: 0;
  pointer-events: none;
}

:deep(.el-pagination .el-select) {
  width: 100px;
  background: var(--el-bg-color);
}

.add-email-turnstile {
  margin-top: 15px;
}

.turnstile-show {
  opacity: 1;
}

.turnstile-hide {
  opacity: 0;
  pointer-events: none;
  position: fixed;
}

</style>
