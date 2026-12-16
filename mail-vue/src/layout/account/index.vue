<template>
  <div class="account-box glass-pane" :class="{ 'is-dark': uiStore.dark }">
    <div class="head-opt">
      <div class="head-title">
        <span class="head-title-icon">
          <Icon icon="lucide:mail" width="14" height="14" />
        </span>
        <span>{{ $t('account') }}</span>
        <span v-if="accounts.length" class="head-count">{{ accounts.length }}</span>
      </div>
      <div class="head-actions">
        <button
          v-perm="'account:add'"
          type="button"
          class="rail-add-btn"
          @click="add"
          :aria-label="$t('addAccount')"
        >
          <Icon icon="lucide:plus" width="14" height="14" />
          <span>{{ $t('add') }}</span>
        </button>
        <button type="button" class="rail-icon-btn glass-control" @click="refresh" aria-label="Refresh">
          <Icon icon="lucide:refresh-cw" width="14" height="14" :class="{ spinning: loading }" />
        </button>
      </div>
    </div>

    <el-scrollbar class="scrollbar" ref="scrollbarRef">
      <div class="account-list" v-infinite-scroll="getAccountList" :infinite-scroll-distance="600" :infinite-scroll-immediate="false">
        <button
          v-if="showNooneShortcut"
          type="button"
          class="noone-shortcut-card glass-card"
          :class="{ 'item-choose': nooneSelected }"
          @click="selectNoone"
        >
          <span class="noone-shortcut-icon">
            <Icon icon="lucide:at-sign" width="17" height="17" />
          </span>
          <span class="noone-shortcut-meta">
            <span class="noone-shortcut-title">{{ $t('noRecipientTitle') }}</span>
            <span class="noone-shortcut-desc">{{ $t('noRecipientInboxDesc') }}</span>
          </span>
          <span class="noone-shortcut-arrow">
            <Icon icon="lucide:chevron-right" width="15" height="15" />
          </span>
        </button>

        <div v-if="showNooneShortcut && accounts.length" class="rail-section-label">
          <span>{{ $t('accountListSection') }}</span>
          <span class="rail-section-count">{{ accounts.length }}</span>
        </div>

        <div
          class="account-card glass-card"
          :class="{ 'item-choose': isAccountSelected(item) }"
          :style="mailboxColors(item.accountId)"
          v-for="(item, index) in accounts"
          :key="item.accountId"
          @click="changeAccount(item)"
        >
          <div class="card-main">
            <div class="account-avatar">
              {{ (item.email?.[0] || '@').toUpperCase() }}
            </div>
            <div class="account-meta">
              <div class="account-title-row">
                <span class="account-local" :title="item.email">{{ splitEmail(item.email).local }}</span>
                <span
                  v-if="item.accountId === userStore.user.account.accountId"
                  class="primary-badge"
                >{{ $t('accountPrimary') }}</span>
              </div>
              <div class="account-domain" :title="item.email">
                <span class="domain-part">{{ splitEmail(item.email).domain }}</span>
                <span v-if="item.name && item.name !== splitEmail(item.email).local" class="account-alias">
                  · {{ item.name }}
                </span>
              </div>
            </div>
            <div class="card-corner-more" @click.stop>
              <span v-if="showNullSetting(item)" class="rail-more-disabled">
                <Icon icon="lucide:more-horizontal" width="15" height="15" />
              </span>
              <el-dropdown v-else trigger="click">
                <button type="button" class="corner-more-btn" :aria-label="$t('manage')">
                  <Icon icon="lucide:more-horizontal" width="15" height="15" />
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item v-if="hasPerm('email:send')" @click="openSetName(item)">{{ $t('rename') }}</el-dropdown-item>
                    <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId" @click="setAsTop(item, index)">{{ $t('pin') }}</el-dropdown-item>
                    <el-dropdown-item
                      v-if="item.accountId !== userStore.user.account.accountId && hasPerm('account:delete')"
                      @click="remove(item)"
                    >{{ $t('delete') }}</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>

          <div class="card-footer" @click.stop>
            <el-tooltip
              :content="item.allReceive ? $t('accountScopeAllTip') : $t('accountScopeSingleTip')"
              placement="top"
              :show-after="400"
            >
              <button
                type="button"
                class="scope-pill"
                :class="{ enabled: !!item.allReceive }"
                @click="setAllReceive(item)"
              >
                <span v-if="item.allReceive" class="scope-dot"></span>
                <Icon v-else icon="lucide:inbox" width="12.5" height="12.5" />
                <span>{{ item.allReceive ? $t('accountScopeAll') : $t('accountScopeSingle') }}</span>
              </button>
            </el-tooltip>

            <button
              type="button"
              class="copy-pill-btn"
              :class="{ copied: copiedId === item.accountId }"
              @click="copyAccount(item.email, item.accountId)"
              :aria-label="$t('copy')"
            >
              <Icon :icon="copiedId === item.accountId ? 'lucide:check' : 'lucide:copy'" width="12.5" height="12.5" />
              <span>{{ copiedId === item.accountId ? $t('copiedShort') : $t('copy') }}</span>
            </button>
          </div>
        </div>

        <!-- Initial Loading Skeleton -->
        <template v-if="loading">
          <div class="account-card skeleton-card glass-card" v-for="i in skeletonRows" :key="i">
            <el-skeleton animated>
              <template #template>
                <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">
                  <el-skeleton-item variant="rect" style="width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0" />
                  <div style="flex: 1; display: flex; flex-direction: column; gap: 6px">
                    <el-skeleton-item variant="text" style="width: 62%; height: 15px" />
                    <el-skeleton-item variant="text" style="width: 82%; height: 12px" />
                  </div>
                </div>
                <div style="display: flex; justify-content: space-between; padding-top: 9px; border-top: 1px solid var(--border-subtle)">
                  <el-skeleton-item variant="text" style="width: 82px; height: 24px; border-radius: 8px" />
                  <el-skeleton-item variant="text" style="width: 56px; height: 24px; border-radius: 8px" />
                </div>
              </template>
            </el-skeleton>
          </div>
        </template>

        <!-- Follow Loading Skeleton -->
        <template v-if="accounts.length > 0 && !noLoading">
          <div class="account-card skeleton-card glass-card">
            <el-skeleton animated>
              <template #template>
                <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">
                  <el-skeleton-item variant="rect" style="width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0" />
                  <div style="flex: 1; display: flex; flex-direction: column; gap: 6px">
                    <el-skeleton-item variant="text" style="width: 62%; height: 15px" />
                    <el-skeleton-item variant="text" style="width: 82%; height: 12px" />
                  </div>
                </div>
                <div style="display: flex; justify-content: space-between; padding-top: 9px; border-top: 1px solid var(--border-subtle)">
                  <el-skeleton-item variant="text" style="width: 82px; height: 24px; border-radius: 8px" />
                  <el-skeleton-item variant="text" style="width: 56px; height: 24px; border-radius: 8px" />
                </div>
              </template>
            </el-skeleton>
          </div>
        </template>

        <div class="noLoading" v-if="noLoading && accounts.length > 0">
          <div>{{ $t('noMoreData') }}</div>
        </div>
        <div class="empty" v-if="noLoading && accounts.length === 0">
          <el-empty :image-size="72" :description="$t('noMessagesFound')"/>
        </div>
      </div>
    </el-scrollbar>

    <el-dialog v-model="showAdd" :title="$t('addAccount')" append-to-body align-center class="account-modal-dialog">
      <div class="container">
        <el-input v-model="addForm.email" ref="addRef" size="large" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
          <template #append>
            <div class="domain-trigger" @click.stop="openSelect">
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
              <div class="domain-label">
                <span>{{ addForm.suffix }}</span>
                <Icon class="setting-icon" icon="lucide:chevron-down" width="14" height="14"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-button class="btn" size="large" type="primary" @click="submit" :loading="addLoading">
          {{ $t('add') }}
        </el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="setNameShow" :title="$t('changeUserName')" append-to-body align-center class="account-modal-dialog">
      <div class="container">
        <el-input v-model="accountName" size="large" type="text" :placeholder="$t('username')" autocomplete="off" @keyup.enter="setName" />
        <el-button class="btn" size="large" type="primary" @click="setName" :loading="setNameLoading">
          {{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import {Icon} from "@iconify/vue";
import {computed, nextTick, onUnmounted, reactive, ref, watch} from "vue";
import {
  accountList,
  accountAdd,
  accountDelete,
  accountSetName,
  accountSetAllReceive,
  accountSetAsTop
} from "@/request/account.js";
import {sleep} from "@/utils/time-utils.js"
import {isEmail} from "@/utils/verify-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {useUserStore} from "@/store/user.js";
import {useUiStore} from "@/store/ui.js";
import {hasPerm} from "@/perm/perm.js"
import {useI18n} from "vue-i18n";
import {useRoute, useRouter} from "vue-router";
import {AccountAllReceiveEnum} from "@/enums/account-enum.js";
import { nooneColors, useMailboxColors } from './colors.js'

const {t} = useI18n();
const route = useRoute();
const router = useRouter();
const uiStore = useUiStore();
const userStore = useUserStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const emailStore = useEmailStore();

const showNooneShortcut = computed(() => {
  if (!hasPerm('all-email:query')) return false
  return route.meta.name === 'email' || (route.meta.name === 'content' && route.params.mailbox === 'inbox')
})

function splitEmail(email) {
  const raw = String(email || '')
  const at = raw.indexOf('@')
  if (at === -1) return { local: raw, domain: '' }
  return { local: raw.slice(0, at), domain: raw.slice(at) }
}

const nooneSelected = computed(() => showNooneShortcut.value && emailStore.inboxTab === 'noone')

function isAccountSelected(item) {
  return accountStore.currentAccountId === item.accountId && !nooneSelected.value
}
const showAdd = ref(false)
const addLoading = ref(false);
const domainList = computed(() => settingStore.domainList)
const accounts = reactive([])
const mailboxColors = useMailboxColors(accounts, userStore.user.account?.accountId)
const activeColors = computed(() => nooneSelected.value ? nooneColors : mailboxColors(accountStore.currentAccountId))
defineExpose({ activeColors })
const noLoading = ref(false)
const loading = ref(false)
const followLoading = ref(false);
const setNameShow = ref(false)
const setNameLoading = ref(false)
const accountName = ref(null)
const addRef = ref({})
const scrollbarRef = ref({})
const copiedId = ref(null)
let account = null
let addFocusTimer = null
let copiedResetTimer = null
let first = true
let cursorAccountId = 0
let cursorSort = null
const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0]
})
let skeletonRows = 10
const queryParams = {
  size: 30
}

const mySelect = ref()

if (hasPerm('account:query')) {
  getAccountList()
}

watch(() => accountStore.changeUserAccountName, (newName) => {
  const target = accounts.find(item => item.accountId === userStore.user.account?.accountId) || accounts[0]
  if (target) {
    target.name = newName
  }
})

watch(() => settingStore.domainList, (list) => {
  if (!addForm.suffix && list.length > 0) {
    addForm.suffix = list[0]
  }
}, {immediate: true})

const openSelect = () => {
  mySelect.value.toggleMenu()
}

onUnmounted(() => {
  clearTimeout(addFocusTimer)
  clearTimeout(copiedResetTimer)
})

function getSkeletonRows() {
  if (accounts.length > 20) return skeletonRows = 20
  if (accounts.length === 0) return skeletonRows = 1
  skeletonRows = accounts.length
}

function setName() {
  if (setNameLoading.value) return
  let name = accountName.value
  if (name === account.name) {
    setNameShow.value = false
    return
  }
  if (!name) {
    ElMessage({
      message: t('emptyUserNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameLoading.value = true
  accountSetName(account.accountId, name).then(() => {
    account.name = name
    setNameShow.value = false

    if (account.accountId === userStore.user.account.accountId) {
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

function openSetName(accountItem) {
  accountName.value = accountItem.name
  account = accountItem
  setNameShow.value = true
}

function setAllReceive(account) {
  let allReceiveAccount = accounts.find(account => account.allReceive === AccountAllReceiveEnum.ENABLED);
  if (allReceiveAccount && allReceiveAccount.accountId !== account.accountId) allReceiveAccount.allReceive = AccountAllReceiveEnum.DISABLED;
  account.allReceive = account.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
  accountSetAllReceive(account.accountId).then(() => {
    changeAccount(account);
    emailStore.emailScroll?.refreshList();
    emailStore.sendScroll?.refreshList();
  }).catch(() => {
    account.allReceive = account.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
    if (allReceiveAccount) allReceiveAccount.allReceive = AccountAllReceiveEnum.ENABLED;
  })
}

function showNullSetting(item) {
  return !hasPerm('email:send') && !(item.accountId !== userStore.user.account.accountId && hasPerm('account:delete'))
}

function remove(account) {
  ElMessageBox.confirm(t('delConfirm', {msg: account.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    accountDelete(account.accountId).then(() => {
      const index = accounts.findIndex(item => item.accountId === account.accountId);
      if (index > -1) {
        accounts.splice(index, 1);
      }
      if (accountStore.currentAccountId === account.accountId) {
        const nextAcc = accounts[0] || userStore.user.account || {};
        accountStore.currentAccountId = nextAcc.accountId || 0;
        accountStore.currentAccount = nextAcc;
      }
      if (accounts.length < queryParams.size && !noLoading.value) {
        getAccountList()
      }
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    }).catch(() => {})
  }).catch(() => {})
}

function refresh() {
  if (loading.value) {
    return
  }
  loading.value = false
  followLoading.value = false
  noLoading.value = false
  cursorAccountId = 0
  cursorSort = null
  queryParams.accountId = 0
  queryParams.lastSort = null
  getSkeletonRows();
  scrollbarRef.value.setScrollTop(0)
  accounts.splice(0, accounts.length)
  getAccountList()
}

function selectNoone() {
  emailStore.setInboxTab('noone')
  if (route.meta.name === 'content') {
    router.push({ name: 'email' })
  }
  if (window.innerWidth <= 767) {
    uiStore.accountShow = false
  }
}

function changeAccount(account) {
  emailStore.setInboxTab('inbox')
  accountStore.currentAccountId = account.accountId
  accountStore.currentAccount = account
  if (route.meta.name === 'content' && route.params.mailbox === 'inbox') {
    router.push({ name: 'email' })
  }
  if (window.innerWidth <= 767) {
    uiStore.accountShow = false
  }
}

function add() {
  addForm.suffix = addForm.suffix || settingStore.domainList[0]
  showAdd.value = true
  clearTimeout(addFocusTimer)
  addFocusTimer = setTimeout(() => {
    addRef.value?.focus?.()
  }, 100)
}

function setAsTop(account) {
  accountSetAsTop(account.accountId).then(() => {
    ElMessage({
      message: t('setSuccess'),
      type: 'success',
      plain: true,
    })

    const curIdx = accounts.findIndex(item => item.accountId === account.accountId);
    if (curIdx > 0) {
      const [item] = accounts.splice(curIdx, 1);
      accounts.splice(1, 0, item);
    }
  }).catch(() => {});
}

async function copyAccount(account, accountId) {
  try {
    await navigator.clipboard.writeText(account);
    copiedId.value = accountId
    clearTimeout(copiedResetTimer)
    copiedResetTimer = setTimeout(() => {
      if (copiedId.value === accountId) copiedId.value = null
    }, 1500)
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
  const accountId = accounts.length > 0 ? cursorAccountId : 0;
  const lastSort = accounts.length > 0 ? cursorSort : null;

  accountList(accountId, queryParams.size, lastSort).then(async list => {
    let end = Date.now();
    let duration = end - start;
    if (duration < 300) {
      await sleep(300 - duration)
    }

    if (list.length < queryParams.size) {
      noLoading.value = true
    }
    if (list.length > 0) {
      const last = list.at(-1);
      cursorAccountId = last.accountId;
      cursorSort = last.sort;
    }
    if (accounts.length === 0) {
      accountStore.currentAccount = list[0] || {}
    }

    const existingIds = new Set(accounts.map(item => item.accountId));
    accounts.push(...list.filter(item => !existingIds.has(item.accountId)))
    loading.value = false
    followLoading.value = false
    first = false
  }).catch(() => {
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

  if (addForm.email.length < settingStore.settings.minEmailPrefix) {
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

  addLoading.value = true
  accountAdd(addForm.email + addForm.suffix).then(account => {
    addLoading.value = false
    addForm.email = ''
    accounts.push(account)
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    showAdd.value = false
    userStore.refreshUserInfo()
  }).catch(() => {
    addLoading.value = false
  })
}
</script>

<style scoped lang="scss">
.account-box {
  display: flex;
  flex-direction: column;
  background: linear-gradient(152deg,
    rgb(var(--glass-header-rgb) / calc(var(--rail-alpha) + .08)),
    rgb(var(--glass-rail-rgb) / var(--rail-alpha)) 49%,
    rgb(var(--glass-rail-rgb) / calc(var(--rail-alpha) - .18 * (1 - var(--rail-alpha)))));
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.head-opt {
  --accent-ink: var(--mailbox-ink);
  --brand-primary-soft: var(--mailbox-soft);
  --brand-primary: var(--mailbox-base);
  height: 48px;
  background: var(--glass-strip);
  padding: 0 14px 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.head-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 650;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.head-title-icon {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: var(--brand-primary-soft);
  color: var(--accent-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.head-count {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: var(--glass-tool);
  color: var(--text-secondary);
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.rail-add-btn {
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--accent-ink);
  background: var(--brand-primary-soft);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, transform 0.12s ease;

  &:hover {
    background: var(--brand-primary);
    color: #ffffff;
  }

  &:active {
    transform: scale(0.95);
  }
}

.rail-icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;

  &:hover {
    color: var(--text-primary);
    border-color: var(--border-strong);
  }

  &:active {
    transform: scale(0.92);
  }
}

.spinning {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.scrollbar {
  flex: 1;
  min-height: 0;
  width: 100%;
}

.account-list {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.rail-section-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 4px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.02em;
}

.rail-section-count {
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.noone-shortcut-card {
  position: relative;
  width: 100%;
  text-align: left;
  padding: 12px 13px;
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease;

  &::before {
    content: "";
    position: absolute;
    left: 0;
    top: 10px;
    bottom: 10px;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: #f59e0b;
    opacity: 0;
    transition: opacity 0.16s ease;
  }

  &:hover {
    border-color: rgba(245, 158, 11, 0.45);
    box-shadow: var(--card-shadow-hover);
    transform: translateY(-1px);

    .noone-shortcut-arrow {
      color: #d97706;
      transform: translateX(2px);
    }
  }

  &:active {
    transform: scale(0.985);
  }

  &.item-choose {
    background: linear-gradient(135deg, rgba(245, 158, 11, 0.10) 0%, var(--surface-elevated) 72%);
    border-color: rgba(245, 158, 11, 0.50);
    box-shadow: var(--card-shadow-hover);

    &::before {
      opacity: 1;
    }

    .noone-shortcut-icon {
      background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
      color: #ffffff;
      box-shadow: 0 3px 10px rgba(245, 158, 11, 0.28);
    }

    .noone-shortcut-arrow {
      color: #d97706;
    }
  }
}

.noone-shortcut-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(245, 158, 11, 0.13);
  color: #d97706;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;

  .dark & {
    color: #fbbf24;
    background: rgba(245, 158, 11, 0.18);
  }
}

.noone-shortcut-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.noone-shortcut-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.3;
}

.noone-shortcut-desc {
  font-size: 13px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.noone-shortcut-arrow {
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  transition: transform 0.16s ease, color 0.16s ease;
}

.account-card {
  --card-start: var(--mailbox-from);
  --card-end: var(--mailbox-to);
  --card-ink: color-mix(in srgb, var(--mailbox-to) 82%, #121436);
  --card-muted: color-mix(in srgb, var(--mailbox-from) 15%, #ffffffce);
  --card-rim: color-mix(in srgb, var(--mailbox-from) 80%, white);
  --card-rim-end: color-mix(in srgb, var(--mailbox-to) 60%, white);
  --card-pale: color-mix(in srgb, var(--mailbox-from) 18%, white);
  --card-soft: color-mix(in srgb, var(--mailbox-from) 8%, white);
  --card-haze: color-mix(in srgb, var(--mailbox-to) 20%, white);
  --card-glow: color-mix(in srgb, var(--mailbox-from) 27%, transparent);
  --card-shine: inset 0 1px 0 #ffffffcc;
  --card-lift: 0 4px 13px -4px var(--card-glow);

  position: relative;
  padding: 15px 14px 13px;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease, transform 0.16s ease;

  &::before {
    content: "";
    position: absolute;
    left: 0;
    top: 15px;
    bottom: 15px;
    width: 3px;
    border-radius: 0 99px 99px 0;
    background: linear-gradient(180deg, var(--card-start), var(--card-end));
    opacity: 0;
    transform: scaleY(0.5);
    transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover {
    border-color: color-mix(in srgb, var(--mailbox-from) 47%, var(--glass-edge));
    box-shadow: var(--glass-card-shadow), var(--card-lift);
    transform: translateY(-1px);

    .corner-more-btn {
      opacity: 1;
    }
  }

  &:active {
    transform: scale(0.985);
  }

  &.item-choose {
    border-color: transparent;
    background:
      linear-gradient(118deg, var(--card-pale), var(--card-soft) 48%, var(--card-haze)) padding-box,
      linear-gradient(118deg, var(--card-rim), color-mix(in srgb, var(--card-rim) 46%, var(--card-soft)) 49%, var(--card-rim-end)) border-box;
    box-shadow: var(--card-shine), var(--card-lift);

    .card-footer {
      border-top-color: color-mix(in srgb, var(--mailbox-from) 19%, transparent);
    }

    .scope-pill:not(.enabled):not(:hover), .copy-pill-btn:not(.copied):not(:hover) {
      background: var(--glass-tool);
      border-color: transparent;
    }

    &::before {
      opacity: 1;
      transform: scaleY(1);
    }
  }
}

.skeleton-card {
  cursor: default;
  box-shadow: none;
  &:hover {
    border-color: var(--border-subtle);
    box-shadow: none;
    transform: none;
  }
}

.card-main {
  display: flex;
  align-items: center;
  gap: 12px;
}

.account-avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  position: relative;
  isolation: isolate;
  background: linear-gradient(138deg, var(--card-muted), color-mix(in srgb, var(--mailbox-to) 14%, var(--card-muted)));
  color: var(--card-ink);
  box-shadow: inset 0 1px 1px #ffffff38;
  font-size: 15.5px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: color 0.18s ease, box-shadow 0.18s ease;

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background:
      radial-gradient(90% 80% at 18% -8%, #ffffff56, transparent 85%),
      linear-gradient(135deg, var(--mailbox-from) 3%, var(--mailbox-base) 55%, var(--mailbox-to));
    opacity: 0;
    transition: opacity .18s;
  }

  .item-choose & {
    color: white;
    text-shadow: 0 1px 2px #17123f23;
    box-shadow: inset 0 1px 1px #ffffff80, 0 3px 8px var(--card-glow);

    &::before { opacity: 1; }
  }
}

@media (prefers-reduced-motion: reduce) {
  .account-card, .account-card::before, .account-avatar, .account-avatar::before {
    transition: none;
  }
}

.account-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.account-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.account-local {
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.015em;
  color: var(--text-primary);
  line-height: 1.3;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.primary-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.5;
  background: color-mix(in srgb, var(--mailbox-from) 11%, transparent);
  border: 1px solid color-mix(in srgb, var(--mailbox-from) 25%, transparent);
  color: var(--card-ink);
}

.account-domain {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-size: 13px;
  line-height: 1.35;
  color: var(--text-secondary);

  .domain-part {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .account-alias {
    flex-shrink: 0;
    max-width: 84px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--text-muted);
  }
}

.card-corner-more {
  align-self: flex-start;
  margin-top: -2px;
  margin-right: -4px;
  flex-shrink: 0;
}

.corner-more-btn,
.rail-more-disabled {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
}

.corner-more-btn {
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  opacity: 1;
  transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;

  @media (hover: none) {
    opacity: 1;
  }

  &:hover {
    opacity: 1;
    background: var(--surface-subtle);
    border-color: var(--border-subtle);
    color: var(--text-primary);
  }

  &:active {
    transform: scale(0.9);
  }
}

.rail-more-disabled {
  opacity: 0.3;
}

.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border-subtle);
}

.scope-pill {
  height: 26px;
  padding: 0 9px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  background: var(--glass-tool);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;

  .scope-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--mailbox-from);
    box-shadow: 0 0 0 3px var(--card-glow);
    flex-shrink: 0;
  }

  &:hover {
    color: var(--text-primary);
    border-color: var(--border-subtle);
    background: var(--surface-hover);
  }

  &:active {
    transform: scale(0.95);
  }

  &.enabled {
    color: var(--card-ink);
    background: var(--card-muted);
    border-color: var(--card-rim-end);

    &:hover { border-color: var(--card-ink); }
  }
}

.copy-pill-btn {
  height: 26px;
  padding: 0 9px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
  background: var(--glass-tool);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, transform 0.12s ease;

  &:hover {
    background: var(--surface-subtle);
    border-color: var(--border-strong);
    color: var(--text-primary);
  }

  &:active {
    transform: scale(0.94);
  }

  &.copied {
    background: rgba(16, 185, 129, 0.12);
    border-color: rgba(16, 185, 129, 0.3);
    color: #059669;

    .dark & {
      color: #34d399;
      background: rgba(16, 185, 129, 0.18);
    }
  }
}

.empty {
  padding: 28px 10px;
  display: flex;
  justify-content: center;
  align-items: center;
}

.noLoading {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 8px 0 4px;
  font-size: 12px;
  color: var(--text-muted);
}

.btn {
  width: 100%;
  margin-top: 14px;
}

.domain-trigger {
  display: flex;
  align-items: center;
  cursor: pointer;
  position: relative;
}

.domain-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-primary);
}

.setting-icon {
  color: var(--text-muted);
}

:deep(.el-input-group__append) {
  padding: 0 10px !important;
  background: var(--surface-subtle) !important;
}

:deep(.el-dialog) {
  width: 400px !important;
  @media (max-width: 440px) {
    width: calc(100% - 32px) !important;
    margin-right: 16px !important;
    margin-left: 16px !important;
  }
}

.select {
  position: absolute;
  right: 0;
  width: 100px;
  opacity: 0;
  pointer-events: none;
}

.account-box.is-dark {
  .noone-shortcut-icon {
    background: rgba(245, 158, 11, 0.22);
    color: #fbbf24;
  }

  .noone-shortcut-card.item-choose {
    background: linear-gradient(135deg, rgba(245, 158, 11, 0.22) 0%, var(--surface-elevated) 75%);
    border-color: rgba(251, 191, 36, 0.52);

    .noone-shortcut-arrow {
      color: #fbbf24;
    }
  }

  .account-card {
    --card-start: var(--card-rim);
    --card-end: var(--card-rim-end);
    --card-ink: color-mix(in srgb, var(--mailbox-from) 36%, white);
    --card-muted: color-mix(in srgb, var(--mailbox-from) 25%, #16223bb5);
    --card-rim: color-mix(in srgb, var(--mailbox-from) 58%, white);
    --card-rim-end: color-mix(in srgb, var(--mailbox-to) 66%, white);
    --card-pale: color-mix(in srgb, var(--mailbox-from) 37%, #17243ce0);
    --card-soft: color-mix(in srgb, var(--mailbox-from) 14%, #172641e0);
    --card-haze: color-mix(in srgb, var(--mailbox-to) 44%, #18233ade);
    --card-shine: inset 0 1px 0 #ffffff25;
    --card-lift: 0 5px 14px -5px #000c2c68;
  }

  .card-footer {
    border-top-color: rgba(148, 163, 184, 0.14);
  }

  .scope-pill:not(.enabled) {
    background: rgba(38, 52, 82, 0.65);
    color: #cbd5e1;
  }

  .copy-pill-btn {
    color: #cbd5e1;
    border-color: rgba(148, 163, 184, 0.24);

    &:hover {
      background: rgba(51, 65, 95, 0.72);
      border-color: rgba(148, 163, 184, 0.42);
      color: #f8fafc;
    }

    &.copied {
      background: rgba(16, 185, 129, 0.22);
      border-color: rgba(52, 211, 153, 0.42);
      color: #6ee7b7;
    }
  }

  .corner-more-btn {
    color: #94a3b8;
    opacity: 0.85;

    &:hover {
      color: #f8fafc;
      background: rgba(51, 65, 95, 0.72);
    }
  }
}
</style>

<style lang="scss">
.account-modal-dialog {
  .el-input-group__append {
    padding: 0 12px !important;
    background: var(--surface-muted) !important;
  }
}
</style>
