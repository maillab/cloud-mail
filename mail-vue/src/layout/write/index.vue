<template>
  <div class="compose-page" :class="{ 'is-minimized': writerStore.minimized }">
    <div class="compose-head" @dblclick.self="writerStore.toggleExpanded()">
      <button type="button" class="head-title" :aria-expanded="!writerStore.minimized" @click="writerStore.minimized = false">{{ form.subject || $t('compose') }}</button>
      <div class="head-actions">
        <button type="button" class="head-btn compose-minimize" :aria-label="settingStore.lang === 'zh' ? (writerStore.minimized ? '还原写信窗口' : '最小化写信窗口') : (writerStore.minimized ? 'Restore compose' : 'Minimize compose')" @click="writerStore.toggleMinimized()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path :d="writerStore.minimized ? 'M6 15l6-6 6 6' : 'M5 17h14'"/></svg>
        </button>
        <button type="button" class="head-btn compose-expand" :aria-label="settingStore.lang === 'zh' ? (writerStore.expanded ? '还原窗口大小' : '展开写信窗口') : (writerStore.expanded ? 'Restore window size' : 'Expand compose')" :aria-pressed="writerStore.expanded" @click="writerStore.toggleExpanded()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path v-if="writerStore.expanded" d="M8 8V4h12v12h-4M4 8h12v12H4z"/><rect v-else x="4" y="4" width="16" height="16" rx="1"/></svg>
        </button>
        <button type="button" class="head-btn compose-close" :aria-label="settingStore.lang === 'zh' ? '关闭写信窗口' : 'Close compose'" @click="close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 6l12 12M6 18L18 6"/></svg>
        </button>
      </div>
    </div>

    <div v-show="!writerStore.minimized" class="compose-body" :inert="switchingDraft" :aria-busy="switchingDraft">
      <div class="field from-field">
        <span class="field-label">{{ $t('sender') }}</span>
        <span class="from-name">{{ form.name }}</span>
        <span class="from-email">&lt;{{ form.sendEmail }}&gt;</span>
      </div>
      <div class="address-fields">
          <el-input-tag  @add-tag="addTagChange" tag-type="primary" @input="value => updateSuggest('receive', value)" size="large" v-model="form.receiveEmail" >
            <template #prefix>
              <div class="item-title" >{{ $t('recipient') }}</div>
              <el-select
                  ref="mySelect"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="status => suggestStatusChange('receive', status)"
                  @change="value => suggestChange('receive', value)"
              >
                <el-option
                    v-for="item in selectRecipientList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: var(--mail-muted);"
                />
              </el-select>
            </template>
            <template #suffix>
              <div class="address-actions">
                <button type="button" class="address-toggle" v-if="form.manyType !== 'divide' && !showCc" @click.stop="openCc">CC</button>
                <button type="button" class="address-toggle" v-if="form.manyType !== 'divide' && !showBcc" @click.stop="openBcc">BCC</button>
                <button type="button" class="add-contact" :aria-label="t('recentContacts')" @click.stop="openContacts('receive')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M19 7v6m-3-3h6"/></svg></button>
              </div>
            </template>
          </el-input-tag>
          <el-input-tag v-if="form.manyType !== 'divide' && showCc" ref="ccInputRef" tag-type="primary" size="large" v-model="form.ccEmail" @input="value => updateSuggest('cc', value)" @add-tag="addCcTag">
            <template #prefix>
              <div class="item-title">{{ $t('cc') }}</div>
              <el-select
                  ref="ccSelectRef"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="status => suggestStatusChange('cc', status)"
                  @change="value => suggestChange('cc', value)"
              >
                <el-option
                    v-for="item in ccSuggestList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: var(--mail-muted);"
                />
              </el-select>
            </template>
            <template #suffix>
              <div class="address-actions">
                <button type="button" class="add-contact" :aria-label="t('recentContacts')" @click.stop="openContacts('cc')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M19 7v6m-3-3h6"/></svg></button>
              </div>
            </template>
          </el-input-tag>
          <el-input-tag v-if="form.manyType !== 'divide' && showBcc" ref="bccInputRef" tag-type="primary" size="large" v-model="form.bccEmail" @input="value => updateSuggest('bcc', value)" @add-tag="addBccTag">
            <template #prefix>
              <div class="item-title">{{ $t('bcc') }}</div>
              <el-select
                  ref="bccSelectRef"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="status => suggestStatusChange('bcc', status)"
                  @change="value => suggestChange('bcc', value)"
              >
                <el-option
                    v-for="item in bccSuggestList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: var(--mail-muted);"
                />
              </el-select>
            </template>
            <template #suffix>
              <div class="address-actions">
                <button type="button" class="add-contact" :aria-label="t('recentContacts')" @click.stop="openContacts('bcc')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M19 7v6m-3-3h6"/></svg></button>
              </div>
            </template>
          </el-input-tag>
        </div>
        <el-input v-model="form.subject" :placeholder="t('subject')" size="large"  @focus="hideEmptyCcBcc" style="padding-bottom: 4px" />
        <tinyEditor :def-value="defValue" ref="editor" @change="change" @focus="focusChange" />
        <div class="button-item">
          <el-dropdown class="send-action" split-button type="primary" trigger="click" @click="sendEmail" @command="selectSendMode">
            {{ sendButtonLabel }}
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="together">{{ togetherSendLabel }}</el-dropdown-item>
                <el-dropdown-item command="divide">{{ separateSendLabel }}</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <button type="button" class="att-add" :aria-label="t('addAttachment')" @click="chooseFile">
            <Icon icon="iconamoon:attachment-fill" width="24" height="24"/>
          </button>
          <button type="button" class="att-clear" :aria-label="t('clear')" @click="clearContent">
            <Icon icon="icon-park-outline:clear-format" width="24" height="24 "/>
          </button>
          <div class="att-list">
            <div class="att-item" v-for="(item,index) in form.attachments" :key="index">
              <Icon v-bind="getIconByName(item.filename)"/>
              <span class="att-filename">{{ item.filename }}</span>
              <span class="att-size">{{ formatBytes(item.size) }}</span>
              <button type="button" class="remove-attachment" :aria-label="t('delete') + ' ' + item.filename" @click="delAtt(index)"><Icon icon="material-symbols-light:close-rounded" width="20" height="20"/></button>
            </div>
          </div>
        </div>
    </div>
    <el-dialog top="10vh" v-model="showContacts" @closed="clearSelectContact" :title="t('recentContacts')">
      <el-table class="contacts-table" ref="contactsTabRef" row-key="email" :data="contacts" style="height: 445px" @row-click="toggleContactRow">
        <el-table-column type="selection" width="32" />
        <el-table-column property="email" :label="t('emailAccount')" >
          <template #default="props">
            <div class="email-row">{{ props.row.email }}</div>
          </template>
        </el-table-column>
        <el-table-column width="55" label="" >
          <template #default>
            <div style="display: flex;">
              <Icon icon="mage:user" style="color: var(--el-text-color-primary)" width="22" height="22" color="#606266" />
            </div>
          </template>
        </el-table-column>
      </el-table>
      <div class="contacts-bottom">
        <el-button type="default" @click="deleteContact">{{t('clear')}}</el-button>
        <el-button type="primary" @click="chooseContact">{{t('selectContacts')}}</el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import type {EmailRow, MailForm} from '@/types/email'
import tinyEditor from '@/components/tiny-editor/index.vue'
import {h, nextTick, onMounted, onUnmounted, reactive, ref, toRaw, computed, watch} from "vue";
import {Icon} from "@iconify/vue";
import {useUserStore} from "@/store/user";
import {emailSend} from "@/request/email";
import {replyAddresses} from '@/utils/mail-recipients'
import {isEmail} from "@/utils/verify-utils";
import {useAccountStore} from "@/store/account";
import {useEmailStore} from "@/store/email";
import {fileToBase64, formatBytes} from "@/utils/file-utils";
import {getIconByName} from "@/utils/icon-utils";
import sendPercent from "@/components/send-percent/index.vue"
import {escapeEmailText, sanitizeEmailHtml} from '@/utils/email-html'
import {toOssDomain} from "@/utils/convert";
import {formatDetailDate} from "@/utils/day";
import {useSettingStore} from "@/store/setting";
import {userDraftStore} from "@/store/draft";
import {useWriterStore} from "@/store/writer";
import db from "@/db/db";
import dayjs from "dayjs";
import {useI18n} from "vue-i18n";
import router from "@/router/index";
import {ElMessageBox} from "element-plus";

type Contact = {email: string}
type Target = 'receive' | 'cc' | 'bcc'

defineExpose({
  open,
  openReply,
  openForward,
  openDraft
})

const {t} = useI18n()
const writerStore = useWriterStore();
const draftStore = userDraftStore()
const settingStore = useSettingStore()
const emailStore = useEmailStore();
const accountStore = useAccountStore()
const editor = ref<InstanceType<typeof tinyEditor> | null>(null)
const userStore = useUserStore();

// 写信面板由 writerStore.open 控制挂载，关闭即卸载
function leaveCompose() {
  writerStore.closeCompose()
}

const switchingDraft = ref(false)
let appliedIntent = false
let pendingIntent: { intent: 'new' | 'reply' | 'forward' | 'draft'; payload: any } | null = null

function showDraftSaveError() {
  ElMessage.error(settingStore.lang === 'zh' ? '草稿保存失败，当前内容已保留，请重试。' : 'Could not save the draft. Your message is still open; please try again.')
}

function hasDraftContent() {
  return !!(editor.value?.getContent?.() || form.subject || form.receiveEmail.length || form.ccEmail.length || form.bccEmail.length || form.attachments.length)
}

async function persistCurrentDraft() {
  const database = db.value
  if (!database) throw new Error('draft database is not ready')
  form.content = editor.value?.getContent() ?? ''
  const snapshot = JSON.parse(JSON.stringify(toRaw(form)))
  const attachments = snapshot.attachments
  let draftId = snapshot.draftId
  delete snapshot.draftId
  delete snapshot.attachments
  snapshot.createTime = dayjs().utc().format('YYYY-MM-DD HH:mm:ss')
  await database.transaction('rw', database.draft, database.att, async () => {
    if (draftId) await database.draft.put({...snapshot, draftId})
    else draftId = await database.draft.add(snapshot)
    await database.att.put({draftId, attachments})
  })
  draftStore.refreshList++
  return draftId
}

// The inbox remains interactive: save the current message before opening a
// reply or another draft. During a save, the latest requested intent wins.
async function applyIntent() {
  if (!writerStore.intent) return
  pendingIntent = {intent: writerStore.intent, payload: writerStore.intentPayload}
  writerStore.clearIntent()
  if (switchingDraft.value) return
  switchingDraft.value = true
  try {
    while (pendingIntent) {
      let next = pendingIntent
      pendingIntent = null
      if (appliedIntent && hasDraftContent()) await persistCurrentDraft()
      if (pendingIntent) { next = pendingIntent; pendingIntent = null }
      initializeIntent(next.intent, next.payload)
      appliedIntent = true
      await new Promise(resolve => setTimeout(resolve, 0))
      await nextTick()
    }
  } catch {
    pendingIntent = null
    showDraftSaveError()
  } finally {
    switchingDraft.value = false
  }
}

function initializeIntent(intent: 'new' | 'reply' | 'forward' | 'draft', payload: any) {
  switch (intent) {
    case 'reply':
      openReply(payload)
      break
    case 'forward':
      openForward(payload)
      break
    case 'draft':
      resetForm()
      openDraft(payload)
      break
    default:
      resetForm()
      open()
  }
}

const percent = ref(0)
let percentMessage: ReturnType<typeof ElMessage> | null = null
let sending = false
const defValue = ref('')
const contactsTabRef = ref<{
  getSelectionRows(): Contact[]
  toggleRowSelection(row: Contact): void
  clearSelection(): void
} | null>(null)
const showContacts = ref(false)
const contactTarget = ref('receive')
const showCc = ref(false)
const showBcc = ref(false)
const ccInputRef = ref<{focus(): void} | null>(null)
const bccInputRef = ref<{focus(): void} | null>(null)
const mySelect = ref<{toggleMenu(): void} | null>(null)
const ccSelectRef = ref<{toggleMenu(): void} | null>(null)
const bccSelectRef = ref<{toggleMenu(): void} | null>(null)
const suggestOpen = { receive: false, cc: false, bcc: false }
const backReply = reactive({
  receiveEmail: [] as string[],
  subject: '',
  content: '',
  sendType: ''
})
const form = reactive<MailForm>({
  sendEmail: '',
  receiveEmail: [],
  ccEmail: [],
  bccEmail: [],
  accountId: -1,
  name: '',
  subject: '',
  content: '',
  sendType: '',
  manyType: 'together',
  text: '',
  emailId: 0,
  attachments: [],
  draftId: null,
})

const selectRecipientList = ref<string[]>([])
const ccSuggestList = ref<string[]>([])
const bccSuggestList = ref<string[]>([])
const suggestListMap = { receive: selectRecipientList, cc: ccSuggestList, bcc: bccSuggestList }
const suggestSelectMap = { receive: mySelect, cc: ccSelectRef, bcc: bccSelectRef }
const suggestFieldMap = { receive: 'receiveEmail', cc: 'ccEmail', bcc: 'bccEmail' } as const

const contacts = computed(() => writerStore.sendRecipientRecord.map(item => ({email: item})))
const togetherSendLabel = computed(() => {
  if (form.sendType === 'reply') return t('reply')
  if (form.sendType === 'forward') return t('forward')
  return t('send')
})
const separateSendLabel = computed(() => {
  if (form.sendType === 'reply') return t('separateReply')
  if (form.sendType === 'forward') return t('separateForward')
  return t('separateSend')
})
const sendButtonLabel = computed(() => {
  if (form.manyType === 'divide') return separateSendLabel.value
  return togetherSendLabel.value
})

function clearCcBcc() {
  form.ccEmail = []
  form.bccEmail = []
  showCc.value = false
  showBcc.value = false
}

function selectSendMode(mode: MailForm['manyType']) {
  form.manyType = mode
  if (mode === 'divide') {
    clearCcBcc()
  }
}

function targetAddressKey() {
  if (contactTarget.value === 'cc') return 'ccEmail'
  if (contactTarget.value === 'bcc') return 'bccEmail'
  return 'receiveEmail'
}

function openContacts(target = 'receive') {
  contactTarget.value = target
  showContacts.value = true
  nextTick(() => {
    form[targetAddressKey()].forEach(item => {
      if (writerStore.sendRecipientRecord.includes(item)) {
        contactsTabRef.value?.toggleRowSelection({email: item});
      }
    })
  })
}

function deleteContact() {
  ElMessageBox.confirm(t('confirmDeletionOfContacts'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    const contactList = (contactsTabRef.value?.getSelectionRows() ?? []).map(item => item.email);
    const key = targetAddressKey()
    form[key] = form[key].filter(item => !contactList.includes(item));
    writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(item => !contactList.includes(item));
  })
}

function chooseContact() {

  const contactList = (contactsTabRef.value?.getSelectionRows() ?? []).map(item => item.email);
  const key = targetAddressKey()
  contactList.forEach(item => {
    if (!form[key].includes(item)) {
      form[key].push(item);
    }
  })

  form[key] = form[key].filter(item => {
    return contactList.includes(item) || !writerStore.sendRecipientRecord.includes(item);
  });

  showContacts.value = false
}

function clearSelectContact() {
  contactsTabRef.value?.clearSelection();
}

function toggleContactRow(row: Contact, column: {type: string}) {
  if (column?.type === 'selection') return
  contactsTabRef.value?.toggleRowSelection(row)
}

function toggleSuggest(target: Target) {
  suggestSelectMap[target].value?.toggleMenu()
}

function suggestStatusChange(target: Target, status: boolean) {
  suggestOpen[target] = status
}

function suggestChange(target: Target, value: string) {
  form[suggestFieldMap[target]].push(value)
}

function updateSuggest(target: Target, value: string) {
  const field = suggestFieldMap[target]
  const list = writerStore.sendRecipientRecord.filter(item => value && !form[field].includes(item) && item.startsWith(value)).slice(0, 10)
  suggestListMap[target].value = list

  if (!suggestOpen[target] && list.length > 0) {
    toggleSuggest(target)
  }

  if (suggestOpen[target] && list.length === 0) {
    toggleSuggest(target)
  }
}

function closeOpenSuggest() {
  for (const target of ['receive', 'cc', 'bcc'] as const) {
    if (suggestOpen[target]) toggleSuggest(target)
  }
}

function addAddressTag(list: string[], val: string | string[]) {
  const emails = Array.from(new Set(
      String(val).split(/[,，]/).map(item => item.trim()).filter(item => item)
  ));

  list.splice(list.length - 1, 1)

  let has = false
  emails.forEach(email => {
    if (isEmail(email) && !list.includes(email)) {
      list.push(email)
      has = true
    }
  })
  return has
}

function addTagChange(val: string | string[]) {
  if (addAddressTag(form.receiveEmail, val) && suggestOpen.receive) toggleSuggest('receive')
}

function addCcTag(val: string | string[]) {
  if (addAddressTag(form.ccEmail, val) && suggestOpen.cc) toggleSuggest('cc')
}

function addBccTag(val: string | string[]) {
  if (addAddressTag(form.bccEmail, val) && suggestOpen.bcc) toggleSuggest('bcc')
}

function openCc() {
  showCc.value = true
  nextTick(() => ccInputRef.value?.focus?.())
}

function openBcc() {
  showBcc.value = true
  nextTick(() => bccInputRef.value?.focus?.())
}

function hideEmptyCcBcc() {
  if (showCc.value && form.ccEmail.length === 0) {
    showCc.value = false
  }
  if (showBcc.value && form.bccEmail.length === 0) {
    showBcc.value = false
  }
}

function clearContent() {
  hideEmptyCcBcc()
  ElMessageBox.confirm(t('clearContentConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    resetForm()
  })

}

function delAtt(index: number) {
  form.attachments.splice(index, 1);
}

function chooseFile() {
  hideEmptyCcBcc()
  const doc = document.createElement("input")
  doc.setAttribute("type", "file")
  doc.multiple = true;
  doc.click()
  doc.onchange = async () => {

    const fileList = doc.files;
    if (!fileList) return;

    for (const file of fileList) {

      const size = file.size
      const filename = file.name
      const contentType = file.type

      const content = await fileToBase64(file)
      form.attachments.push({content, filename, size, contentType})

    }

  }
}

function notifySendFailure({code, message}: {code: number; message: string}) {
  ElNotification({
    title: t('sendFailMsg'),
    type: code === 403 ? 'warning' : 'error',
    message: h('span', {style: 'color: teal'}, message),
    position: 'bottom-right'
  })
}

async function sendEmail() {
  if (!userStore.canSendEmail) {
    notifySendFailure({code: 403, message: t('noSendPermission')})
    return
  }
  hideEmptyCcBcc()

  if (form.receiveEmail.length === 0) {
    ElMessage({
      message: t('emptyRecipientMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.subject) {
    ElMessage({
      message: t('emptySubjectMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  form.content = (editor.value?.getContent() ?? '');

  if (!form.content) {
    ElMessage({
      message: t('emptyContentMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (sending) {
    ElMessage({
      message: t('sendingErrorMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  percentMessage = ElMessage({
    message: () => h(sendPercent, {value: percent.value, desc: t('sending')}),
    dangerouslyUseHTMLString: true,
    plain: true,
    duration: 0,
    customClass: 'message-bottom'
  })

  sending = true

  emailSend(form, (e) => {
    if (e.total) percent.value = Math.round((e.loaded * 98) / e.total)
  }).then(result => {
    const emailList = Array.isArray(result) ? result : result.emails
    const email = emailList[0]
    emailList.forEach(item => {
      emailStore.sendScroll?.addItem(item)
    })

    userStore.refreshUserInfo();
    addRecipientRecord();

    if (!Array.isArray(result) && result.failedRecipients?.length) {
      form.receiveEmail = result.failedRecipients
      ElNotification({
        title: t('partialSendMsg', {count: emailList.length, failed: result.failedRecipients.length}),
        type: 'warning',
        message: result.error,
        position: 'bottom-right'
      })
      return
    }

    ElNotification({
      title: t('sendSuccessMsg'),
      type: "success",
      message: h('span', {style: 'color: teal'}, email.subject ?? ''),
      position: 'bottom-right'
    })

    if (form.draftId) {
      form.subject = ''
      form.content = ''
      form.receiveEmail = []
      draftStore.setDraft = {...toRaw(form)}
    }

    resetForm();
    leaveCompose();
  }).catch((e) => {
    notifySendFailure(e)
    if (e.code === 401) {
      localStorage.removeItem('token');
      router.replace('/login');
    }
    addRecipientRecord();
  }).finally(() => {
    percentMessage?.close()
    percent.value = 0
    sending = false
  })
}

function addRecipientRecord() {
  const seen = new Set<string>()
  const addresses: string[] = []
  for (const email of [...form.receiveEmail, ...form.ccEmail, ...form.bccEmail]) {
    const key = String(email).trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    addresses.push(email)
  }

  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(
      email => !seen.has(String(email).trim().toLowerCase())
  );

  writerStore.sendRecipientRecord.unshift(...addresses);
  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.slice(0, 500);
}

function resetForm() {
  form.receiveEmail = []
  form.ccEmail = []
  form.bccEmail = []
  showCc.value = false
  showBcc.value = false
  form.subject = ''
  form.content = ''
  form.manyType = 'together'
  form.attachments = []
  form.sendType = ''
  form.emailId = 0
  form.draftId = null
  backReply.content = ''
  backReply.subject = ''
  backReply.receiveEmail = []
  backReply.sendType = ''
  editor.value?.clearEditor()
}

function change(content: string, text: string) {
  form.content = content;
  form.text = text
}

function focusChange() {
  closeOpenSuggest()
  hideEmptyCcBcc()
}

function openForward(email: EmailRow) {
  resetForm();

  email.subject = email.subject || ''

  form.subject = email.subject
  form.sendType = 'forward'

  defValue.value = ''

  setTimeout(() => {
    defValue.value = quotedBody(email)
    open()

    nextTick(() => {
      backReply.content = (editor.value?.getContent() ?? '')
      backReply.subject = form.subject
      backReply.receiveEmail = [...form.receiveEmail]
      backReply.sendType = form.sendType
    })

  });
}

function openReply(email: EmailRow) {

  resetForm();

  email.subject = email.subject || ''

  form.receiveEmail = replyAddresses(email)
  form.subject = (
      email.subject.startsWith('Re:') ||
      email.subject.startsWith('Re：') ||
      email.subject.startsWith('回复：') ||
      email.subject.startsWith('回复:')) ? email.subject : 'Re: ' + email.subject
  form.sendType = 'reply'
  form.emailId = email.emailId

  defValue.value = ''

  setTimeout(() => {
    defValue.value = `
    <div></div>
    <div>
    <br>
        ${formatDetailDate(email.createTime)} ${escapeEmailText(email.name)} &lt;${escapeEmailText(email.sendEmail)}&gt; ${t('wrote')}:
    </div>
    <blockquote class="mceNonEditable" style="margin: 0 0 0 0.8ex;border-left: 1px solid rgb(204,204,204);padding-left: 1ex;">
      <article>
          ${quotedBody(email)}
      </article>
    </blockquote>`
    open()

    nextTick(() => {
      backReply.content = (editor.value?.getContent() ?? '')
      backReply.subject = form.subject
      backReply.receiveEmail = [...form.receiveEmail]
      backReply.sendType = form.sendType
    })
  })

}

function quotedBody(email: EmailRow) {
  if (!email.content) {
    return `<pre style="font-family: inherit;word-break: break-word;white-space: pre-wrap;margin: 0">${escapeEmailText(email.text)}</pre>`
  }
  const domain = toOssDomain(settingStore.settings.r2Domain)
  return sanitizeEmailHtml(email.content.replace(/{{domain}}/g, domain + '/'))
}

function open() {
  if (!accountStore.currentAccount?.email) {
    if (!userStore.user) return
    form.sendEmail = userStore.user.email;
    form.accountId = userStore.user.account.accountId;
    form.name = userStore.user.name ?? '';
  } else {
    form.sendEmail = accountStore.currentAccount.email;
    form.accountId = accountStore.currentAccount.accountId;
    form.name = accountStore.currentAccount.name ?? '';
  }
  editor.value?.focus()
}

function openDraft(draft: MailForm) {
  Object.assign(form, {...draft, manyType: draft.manyType || 'together'})
  form.ccEmail = draft.ccEmail || []
  form.bccEmail = draft.bccEmail || []
  if (form.manyType === 'divide') {
    clearCcBcc()
  }
  showCc.value = form.ccEmail.length > 0
  showBcc.value = form.bccEmail.length > 0
  defValue.value = ''
  setTimeout(() => defValue.value = form.content)
  editor.value?.focus()
}

const handleKeyDown = (event: KeyboardEvent) => {
  const target = event.target as Element | null
  if (event.key === 'Escape' && !writerStore.minimized && target?.closest?.('.compose-page') && !showContacts.value) {
    close()
  }
};

watch(() => writerStore.intent, intent => {
  if (intent) applyIntent()
}, {flush: 'post'})

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  applyIntent();
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
});

async function close() {
  if (switchingDraft.value) return

  closeOpenSuggest();

  form.content = editor.value?.getContent() ?? '';

  if (form.draftId) {
    const database = db.value
    if (!database) {
      showDraftSaveError()
      return
    }
    const draftId = form.draftId
    try {
      if (hasDraftContent()) await persistCurrentDraft()
      else {
        await database.transaction('rw', database.draft, database.att, async () => {
          await database.draft.delete(draftId)
          await database.att.delete(draftId)
        })
        draftStore.refreshList++
      }
    } catch { showDraftSaveError(); return }
    resetForm()
    leaveCompose()
    return;
  }

  if (!(form.content || form.subject || form.receiveEmail.length > 0 || form.ccEmail.length > 0 || form.bccEmail.length > 0 || form.attachments.length > 0)) {
    resetForm()
    leaveCompose()
    return;
  }

  if (backReply.sendType === 'reply' || backReply.sendType === 'forward') {
    let subjectFlag = form.subject === backReply.subject
    const contentFlag = (editor.value?.getContent() ?? '') === backReply.content
    const receiveFlag = form.receiveEmail.length === backReply.receiveEmail.length
        && form.receiveEmail.every((address, index) => address === backReply.receiveEmail[index])
    if (subjectFlag && contentFlag && receiveFlag && form.attachments.length === 0) {
      resetForm();
      close()
      return;
    }
  }

  ElMessageBox.confirm(t('saveDraftConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning',
    distinguishCancelAndClose: true
  }).then(async () => {
    await persistCurrentDraft()
    await nextTick(() => {
      resetForm()
    })
    leaveCompose()
  }).catch((action) => {
    if (action instanceof Error) showDraftSaveError()
    if (action === 'cancel') {
      resetForm()
      leaveCompose()
    }
  })

}

</script>
<style>
.write-select .el-select-dropdown__list {
  padding: 4px 4px !important;
}
.write-select .el-select-dropdown__item {
  padding: 0 10px 0 10px;
}

.write-select .el-select-dropdown {
  min-width: 0 !important;
}
</style>
<style scoped lang="scss">
.compose-page { height: 100%; display: grid; grid-template-rows: 48px minmax(0,1fr); background: var(--mail-surface); color: var(--mail-ink); overflow: hidden; }
.compose-page.is-minimized { grid-template-rows: 48px; }
.compose-head { display: flex; align-items: center; gap: 12px; padding: 0 12px 0 20px; border-bottom: 1px solid var(--mail-border); background: var(--mail-canvas); min-width: 0; }
.head-btn { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 6px; color: var(--mail-muted); cursor: pointer; }
.head-btn:hover { background: var(--mail-hover); color: var(--mail-accent); }
.head-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; font-size: 14px; font-weight: 600; cursor: pointer; }
.head-actions { margin-left: auto; display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
.send-action { flex-shrink: 0; }
.send-action :deep(.el-button-group .el-button) { height: 36px; font-weight: 500; border-radius: 0; }
.send-action :deep(.el-button-group .el-button:first-child) { padding: 0 20px; border-radius: 8px 0 0 8px; }
.send-action :deep(.el-button-group .el-button:last-child) { padding: 0 10px; border-radius: 0 8px 8px 0; }
.compose-body { min-height: 0; display: grid; grid-template-rows: auto auto auto minmax(80px,1fr) auto; padding: 0 20px 14px; overflow-y: auto; }
.from-field { display: flex; align-items: center; gap: 8px; min-height: 48px; font-size: 13px; border-bottom: 1px solid var(--mail-border); overflow: hidden; }
.field-label { flex: none; color: var(--mail-muted); min-width: 3em; }
.from-name { flex: none; font-weight: 500; }
.from-email { color: var(--mail-muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.address-fields { display: grid; }
.compose-body :deep(.el-input-tag), .compose-body :deep(.el-input__wrapper) { box-shadow: none; border-radius: 0; border-bottom: 1px solid var(--mail-border); background: transparent; }
.compose-body :deep(.el-input-tag.is-focused), .compose-body :deep(.el-input__wrapper.is-focus) { border-bottom-color: var(--mail-accent); }
.compose-body :deep(.el-input-tag) { padding: 7px 0; min-height: 48px; }
.compose-body :deep(.el-input-tag__prefix) { padding-left: 0; margin-left: 0; }
.compose-body :deep(.el-input__wrapper) { padding-left: 0; padding-right: 0; }
.compose-body :deep(.el-input-tag__suffix) { padding-right: 0; }
.address-actions { display: flex; align-items: center; gap: 10px; }
.address-toggle { padding: 6px; border-radius: 6px; color: var(--mail-muted); font-size: 12px; font-weight: 500; cursor: pointer; }
.address-toggle:hover { background: var(--mail-hover); color: var(--mail-accent); }
.item-title { color: var(--mail-muted); min-width: 3em; font-size: 13px; }
.button-item { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding-top: 12px; border-top: 1px solid var(--mail-border); min-width: 0; }
.att-add, .att-clear { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 36px; height: 36px; border-radius: 6px; color: var(--mail-muted); cursor: pointer; }
.att-add:hover, .att-clear:hover { background: var(--mail-hover); color: var(--mail-accent); }
.att-list { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; max-height: 112px; overflow-y: auto; }
.att-list:not(:empty) { order: -1; flex-basis: 100%; padding-bottom: 4px; }
.att-item { display: grid; grid-template-columns: auto minmax(0,1fr) auto auto; align-items: center; gap: 8px; min-width: 0; max-width: 100%; min-height: 34px; padding: 3px 8px; font-size: 12px; background: var(--mail-canvas); border: 1px solid var(--mail-border); border-radius: 8px; }
.att-filename { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.att-size { color: var(--mail-muted); white-space: nowrap; font-size: 11px; }
.remove-attachment { display: inline-flex; color: var(--mail-muted); border-radius: 50%; cursor: pointer; }
.remove-attachment:hover { color: var(--mail-accent); background: var(--mail-accent-soft); }
.email-row { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
:deep(.el-dialog) { width: min(460px, calc(100vw - 32px)); border-radius: 12px; }
.contacts-bottom { display: flex; justify-content: flex-end; margin-top: 20px; }
.contacts-table :deep(.el-table__row) { cursor: pointer; }
.add-contact { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; color: var(--mail-muted); cursor: pointer; }
.add-contact:hover { color: var(--mail-accent); }
.write-select { position: absolute; width: 300px; left: 60px; z-index: 0; opacity: 0; pointer-events: none; }
.icon { cursor: pointer; }
@media (max-width: 767px) {
  .compose-head { padding: 0 12px; gap: 8px; }
  .compose-expand { display: none; }
  .compose-body { padding: 0 16px 12px; }
  .button-item { gap: 4px; }
  .att-item { gap: 5px; }
}
</style>
