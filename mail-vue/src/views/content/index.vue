<template>
  <div v-if="email" class="box">
    <div class="header-actions">
      <ActionTip :label="t('back')">
        <button type="button" class="message-action back-action" :aria-label="t('back')" @click="handleBack"><Icon class="icon" icon="material-symbols-light:arrow-back-ios-new" width="20" height="20"/></button>
      </ActionTip>
      <div class="actions-right">
        <ActionTip v-if="hasPerm('email:delete')" :label="t(emailStore.contentData.delType === 'trash' ? 'deletePermanently' : 'delete')">
          <button type="button" class="message-action" :aria-label="t('delete')" @click="handleDelete"><Icon class="icon" icon="uiw:delete" width="16" height="16"/></button>
        </ActionTip>
        <ActionTip v-if="summary && emailStore.contentData.showStar" :label="t(summary.isStar === emailConst.isStar.YES ? 'unstar' : 'star')">
          <button type="button" class="message-action" :aria-label="t(summary.isStar === emailConst.isStar.YES ? 'unstar' : 'star')" :aria-pressed="summary.isStar === emailConst.isStar.YES" @click="changeStar">
            <Icon v-if="summary.isStar === emailConst.isStar.YES" icon="fluent-color:star-16" width="20" height="20"/>
            <Icon v-else icon="solar:star-line-duotone" width="19" height="19"/>
          </button>
        </ActionTip>
        <ActionTip v-if="emailStore.contentData.showReply" :label="t('reply')">
          <button type="button" class="message-action" :aria-label="t('reply')" @click="openReply"><Icon class="icon" icon="fluent-mdl2:reply" width="19" height="19" /></button>
        </ActionTip>
        <ActionTip v-if="emailStore.contentData.showReply" :label="t('forward')">
          <button type="button" class="message-action" :aria-label="t('forward')" @click="openForward"><Icon class="icon" icon="iconoir:arrow-up-right" width="20" height="20" /></button>
        </ActionTip>
        <folder-menu v-if="canMove" :email-ids="[email.emailId]" :folders="emailStore.folders" :current-id="currentFolder(email)"
                     :moving="moving" @move="handleMove" />
        <ActionTip v-if="emailStore.contentData.delType === 'trash'" :label="t('restore')">
          <el-button link class="restore-button"
                     :aria-label="t('restore')" @click="handleRestore">
            <Icon icon="carbon:reset-alt" width="18" height="18" />
          </el-button>
        </ActionTip>
      </div>
    </div>
    <el-scrollbar ref="messageScrollbar" class="scrollbar">
      <div class="container">
        <h1 class="email-title">
          {{ email.subject || $t('subject') }}
        </h1>
        <div class="content">
          <div class="email-info">
            <div class="address-meta">
              <div class="send">
                <div class="send-name" ref="sendNameRef" :class="{ 'is-wrapped': senderWrapped }">
                  <span v-if="senderName" class="send-name-title">{{ senderName }}</span>
                  <span class="send-email">{{ senderName ? '<' + email.sendEmail + '>' : email.sendEmail }}</span>
                  <span class="sent-via" v-if="sentViaEmail">
                    <el-tooltip effect="dark" :content="$t('sentVia', { email: sentViaEmail })">
                      <span>
                        <el-tag size="small" disable-transitions>{{ $t('sentViaTag') }}</el-tag>
                      </span>
                    </el-tooltip>
                  </span>
                </div>
              </div>
              <div class="receive">
                <span class="source">{{$t('recipient')}}</span>
                <span class="receive-email">
                  <template v-for="(item, index) in toRecipients" :key="index">{{ index ? ', ' : '' }}<span v-if="item.name" class="recipient-name">{{ item.name + ' ' }}</span>{{ item.address }}</template>
                </span>
              </div>
              <div class="receive" v-if="ccText"><span class="source">{{$t('cc')}}</span><span class="receive-email">{{ ccText }}</span></div>
              <div class="date">
                <div>{{ formatDetailDate(email.createTime) }}</div>
              </div>
            </div>
            <el-alert v-if="email.status === emailConst.status.BOUNCED" :closable="false" :title="toMessage(email.message)" class="email-msg" type="error" show-icon />
            <el-alert v-if="email.status === emailConst.status.COMPLAINED" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
            <el-alert v-if="email.status === emailConst.status.DELAYED" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
          </div>
          <el-scrollbar v-if="detail" class="htm-scrollbar" :class="!email.attList?.length ? 'bottom-distance' : ''">
            <ShadowHtml class="shadow-html" :html="formatImage(email.content)" v-if="email.content" />
            <pre v-else class="email-text" >{{email.text}}</pre>
          </el-scrollbar>
          <div class="att" v-if="email.attList?.length">
            <div class="att-title">
              <span>{{$t('attachments')}}</span>
              <span>{{$t('attCount',{total: email.attList.length})}}</span>
            </div>
            <div class="att-box">

              <div class="att-item" v-for="att in email.attList" :key="att.attId">
                <button type="button" class="att-icon" :aria-label="t('preview') + ' ' + att.filename" :disabled="!isImage(att.filename ?? '')" @click="showImage(att.key)">
                  <Icon v-bind="getIconByName(att.filename ?? '')" />
                </button>
                <button type="button" class="att-name" :title="att.filename ?? ''" :aria-label="t('preview') + ' ' + (att.filename ?? '')" :disabled="!isImage(att.filename ?? '')" @click="showImage(att.key)">
                  {{ att.filename }}
                </button>
                <div class="att-size">{{ formatBytes(att.size ?? 0) }}</div>
                <div class="opt-icon att-icon">
                  <button v-if="isImage(att.filename ?? '')" type="button" class="attachment-preview" :aria-label="t('preview') + ' ' + att.filename" @click="showImage(att.key)"><Icon icon="hugeicons:view" width="22" height="22"/></button>
                  <a :href="cvtR2Url(att.key)" download :aria-label="att.filename ?? ''">
                    <Icon icon="system-uicons:push-down" width="22" height="22"/>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="message-footer" v-if="emailStore.contentData.showReply && detail">
        <el-button @click="openReply"><Icon icon="fluent-mdl2:reply" width="17" height="17"/>{{ t('reply') }}</el-button>
        <el-button @click="openForward"><Icon icon="iconoir:arrow-up-right" width="18" height="18"/>{{ t('forward') }}</el-button>
      </div>
    </el-scrollbar>
    <el-image-viewer
        v-if="showPreview"
        :url-list="srcList"
        show-progress
        @close="showPreview = false"
    />
  </div>
</template>
<script setup lang="ts">
import { emailConst } from '@entity-const'
import type { EmailDetailVo } from '@entity/vo/email'
import {recipients} from '@/utils/mail-recipients'
import ActionTip from '@/components/email-scroll/action-tip.vue'
import {hasPerm} from '@/perm/perm'
import ShadowHtml from '@/components/shadow-html/index.vue'
import {computed, reactive, ref, watch, onMounted, onUnmounted, nextTick} from "vue";
import {useRoute, useRouter} from 'vue-router'
import FolderMenu from '@/components/email-scroll/folder-menu.vue'
import {useMailDetail} from '@/composables/useMailDetail'
import {useMailActions} from '@/composables/useMailActions'
import {emailDelete, emailRead, trashDelete} from "@/request/email";
import {Icon} from "@iconify/vue";
import {useEmailStore} from "@/store/email";
import {useUserStore} from '@/store/user'
import {useAccountStore} from "@/store/account";
import {formatDetailDate} from "@/utils/day";
import {starAdd, starCancel} from "@/request/star";
import {getExtName, formatBytes} from "@/utils/file-utils";
import {cvtR2Url,toOssDomain} from "@/utils/convert";
import {getIconByName} from "@/utils/icon-utils";
import {useSettingStore} from "@/store/setting";
import {allEmailDelete} from "@/request/all-email";
import {useWriterStore} from "@/store/writer";
import {useI18n} from "vue-i18n";
const { t } = useI18n()

const writerStore = useWriterStore();
const settingStore = useSettingStore();
const accountStore = useAccountStore();
const emailStore = useEmailStore();
const router = useRouter()
const route = useRoute()
const sendNameRef = ref<HTMLElement | null>(null)
const senderWrapped = ref(false)
let senderResizeObserver: ResizeObserver | null = null

const showPreview = ref(false)
const srcList = reactive<string[]>([])


const summary = computed(() => emailStore.contentData.email)
const admin = computed(() => route.params.mailbox === 'all-mail')
const messageScrollbar = ref<{ setScrollTop: (top: number) => void } | null>(null)
const userId = useUserStore().user?.userId
const readDetail = useMailDetail()
const detail = ref<EmailDetailVo | null>(null)
// 列表提供当前邮件状态，缓存的详情只补充正文和附件。
const email = computed(() => {
  if (!detail.value) return summary.value
  const { content, text, attList } = detail.value
  return { ...detail.value, ...(summary.value ?? {}), content, text, attList }
})

const {changeMail, restoreMail, moveMessages, moving, currentFolder, readState, setReadState} = useMailActions()

// The reader stays mounted in split view, so each selection must load its own body.
watch([() => summary.value?.emailId, admin], async ([id, isAdmin], previous, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  detail.value = null
  if (!id) return router.replace({name: 'email'})
  let loaded = emailStore.openDetail(id, isAdmin, userId)
  if (!loaded) {
    await readDetail(id, isAdmin)
    if (cancelled || id !== summary.value?.emailId) return
    loaded = emailStore.openDetail(id, isAdmin, userId)
  }
  if (cancelled) return
  if (!loaded) {
    if (window.history.state?.back) return router.back()
    return router.replace({name: 'email'})
  }
  detail.value = loaded
  await nextTick()
  if (cancelled) return
  messageScrollbar.value?.setScrollTop(0)
  updateSenderWrap()
  if (emailStore.contentData.showUnread && !isAdmin && email.value && readState(email.value) === emailConst.unread.UNREAD) {
    setReadState([id], emailConst.unread.READ, emailRead)
  }
}, {immediate: true})

onMounted(() => {
  senderResizeObserver = new ResizeObserver(updateSenderWrap)
  if (sendNameRef.value) senderResizeObserver.observe(sendNameRef.value)
  nextTick(updateSenderWrap)
})

function displayName(name?: string | null, address?: string | null) {
  const label = name?.trim() || ''
  const prefix = address?.trim().split('@')[0]
  return label.toLowerCase() === prefix?.toLowerCase() ? '' : label
}

const senderName = computed(() => displayName(email.value?.name, email.value?.sendEmail))
const toRecipients = computed(() => recipients(email.value ?? {}).map(({name, address}) => ({
  name: displayName(name, address),
  address
})))
const ccText = computed(() => recipients({recipient: email.value?.cc}).map(item => item.address).join(', '))

const sentViaEmail = computed(() => {
  const raw = String(email.value?.senderEmail || '').trim()
  if (!raw) return ''
  const matched = raw.match(/<([^>]+)>/)
  const address = (matched ? matched[1] : raw).trim()
  if (!address || address.toLowerCase() === String(email.value?.sendEmail || '').trim().toLowerCase()) return ''
  return address
})

watch(() => accountStore.currentAccountId, () => {
  handleBack()
})


function contentWidth(el: Element) {
  const range = document.createRange()
  range.selectNodeContents(el)
  const width = range.getBoundingClientRect().width
  range.detach()
  return width
}

function updateSenderWrap() {
  const root = sendNameRef.value
  if (!root) return
  const name = root.querySelector('.send-name-title')
  const mail = root.querySelector('.send-email')
  const tag = root.querySelector('.sent-via')
  if (!name || !mail) {
    senderWrapped.value = false
    return
  }
  const gap = 6
  let need = contentWidth(name) + gap + contentWidth(mail)
  if (tag) need += gap + contentWidth(tag)
  senderWrapped.value = need > root.clientWidth + 0.5
}


watch(
  () => [email.value?.name, email.value?.sendEmail, sentViaEmail.value],
  () => nextTick(updateSenderWrap)
)

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
})

onUnmounted(() => {
  emailStore.contentData.showUnread = false;
  window.removeEventListener('keydown', handleKeyDown);
  senderResizeObserver?.disconnect()
})

function handleKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  if (showPreview.value) return;
  if (document.querySelector('.el-message-box')) return;
  const writeBox = document.querySelector<HTMLElement>('.write-box');
  if (writeBox && writeBox.offsetParent !== null) return;
  // The floating composer handles Escape while it is open.
  if (document.querySelector('.compose-page')) return;
  handleBack();
}

function openReply() {
  if (!detail.value || !email.value) return
  writerStore.startReply(email.value)
}

function openForward() {
  if (!detail.value || !email.value) return
  writerStore.startForward(email.value)
}

function toMessage(message?: string | null) {
  return  message ? JSON.parse(message).message : '';
}

function formatImage(content: string) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

function showImage(key: string) {
  if (!isImage(key)) return;
  const url = cvtR2Url(key)
  srcList.length = 0
  srcList.push(url)
  showPreview.value = true
}

function isImage(filename: string) {
  return ['png', 'jpg', 'jpeg', 'bmp', 'gif','jfif'].includes(getExtName(filename))
}

async function changeStar() {
  const item = summary.value
  if (!item) return
  const id = item.emailId
  const inTrash = emailStore.contentData.delType === 'trash'
  const previous = item.isStar
  const adding = previous !== emailConst.isStar.YES
  const next = adding ? emailConst.isStar.YES : emailConst.isStar.NO
  item.isStar = next
  try {
    await (adding ? starAdd(id) : starCancel(id))
  } catch (error) {
    item.isStar = previous
    console.error(error)
    return
  }
  emailStore.updateCachedEmail(id, {isStar: next})
  // 回收站的邮件在恢复后才进入星标列表。
  if (inTrash) return
  if (adding) emailStore.starScroll?.addItem(item)
  else emailStore.starScroll?.deleteEmail([id])
}

const handleBack = () => {
  router.back()
}

const canMove = computed(() => email.value?.emailId
    && ['inbox', 'sent', 'folder', 'starred'].includes(String(route.params.mailbox)))

function handleMove(folderId: number) {
  if (!email.value) return
  return moveMessages(folderId, [email.value.emailId], undefined, handleBack)
}

function handleRestore() {
  if (!email.value) return
  return restoreMail([email.value.emailId], handleBack)
}

// 同一封邮件可以从不同列表打开。根据来源选择删除接口和确认流程。
function handleDelete() {
  if (!email.value) return
  const ids = [email.value.emailId]
  const type = emailStore.contentData.delType
  if (type === 'physics') {
    return changeMail('physics', ids, allEmailDelete, 'delEmailConfirm', handleBack)
  } else if (type === 'trash') {
    return changeMail('trashDelete', ids, trashDelete, 'trashDeleteConfirm', handleBack)
  } else {
    return changeMail('move', ids, emailDelete, undefined, handleBack)
  }
}
</script>
<style scoped lang="scss">
.box { height: 100%; overflow: hidden; background: var(--mail-surface); color: var(--mail-ink); }
.header-actions { height: 56px; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--mail-border); color: var(--mail-muted); }
.message-action { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; color: var(--mail-muted); cursor: pointer; }
.message-action:hover { background: var(--mail-hover); color: var(--mail-accent); }
.actions-right { display: flex; align-items: center; gap: 8px; margin-left: auto; }
/* 分栏阅读时列表始终可见，不需要返回箭头；窄屏仍保留返回。 */
@media (min-width: 1200px) { .back-action { display: none; } }
.header-actions .icon { cursor: pointer; transition: color .15s; }
.header-actions .icon:hover { color: var(--mail-accent); }
.restore-button, .star { padding: 0; display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 32px; }
.scrollbar { height: calc(100% - 56px); width: 100%; }
.container { max-width: 920px; margin: 0 auto; padding: 28px 28px 0; font-size: 14px; }
.email-title { font-size: 23px; line-height: 1.45; font-weight: 500; letter-spacing: -.025em; margin: 0 0 28px; overflow-wrap: anywhere; }
.content { display: flex; flex-direction: column; min-width: 0; }
.email-info { border-bottom: 1px solid var(--mail-border); padding-bottom: 20px; margin-bottom: 28px; }
.address-meta { display: grid; grid-template-columns: minmax(0,1fr) auto; column-gap: 20px; align-items: start; }
.send { display: flex; align-items: center; margin-bottom: 6px; min-width: 0; }
.send-name { display: flex; flex-wrap: wrap; align-items: center; column-gap: 6px; min-width: 0; font-size: 12px; color: var(--mail-muted); }
.send-name-title { color: var(--mail-ink); font-size: 14px; font-weight: 600; }
.send-email { max-width: 100%; overflow-wrap: anywhere; }
.send-name.is-wrapped .send-name-title { order: 1; }
.send-name.is-wrapped .sent-via { order: 2; }
.send-name.is-wrapped .send-email { order: 3; flex-basis: 100%; }
.receive { display: flex; align-items: baseline; min-width: 0; padding-left: 0; margin-bottom: 4px; font-size: 12px; }
.source { flex: none; min-width: 3.9em; padding-right: 10px; color: var(--mail-muted); }
.receive-email { max-width: 720px; overflow-wrap: anywhere; color: var(--mail-muted); }
.date { grid-column: 2; grid-row: 1 / span 3; padding-top: 2px; color: var(--mail-muted); font-size: 12px; white-space: nowrap; }
@media(min-width: 1200px) and (max-width: 1650px) { .address-meta { grid-template-columns: minmax(0,1fr); } .date { grid-column: 1; grid-row: auto; padding-top: 5px; } }
.email-msg { max-width: 560px; margin-top: 14px; border-radius: 10px; }
.email-text { font-family: inherit; font-size: 14px; line-height: 1.8; white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.shadow-html { position: relative; }
.shadow-html::after { content: ''; position: absolute; inset: 0; background: var(--message-block-color); pointer-events: none; }
.bottom-distance { margin-bottom: 20px; }
.att { margin: 28px 0; padding-top: 20px; border-top: 1px solid var(--mail-border); }
.att-title { display: flex; align-items: baseline; gap: 12px; margin-bottom: 14px; font-size: 13px; font-weight: 600; }
.att-title span:last-child { color: var(--mail-muted); font-size: 12px; font-weight: 400; }
.att-box { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 10px; max-width: 900px; }
.att-item { display: grid; grid-template-columns: auto minmax(0,1fr) auto auto; align-items: center; gap: 10px; padding: 14px; min-width: 0; background: var(--mail-canvas); border: 1px solid var(--mail-border); border-radius: 12px; transition: background .15s, border-color .15s; }
.att-item:hover { background: var(--mail-hover); border-color: var(--mail-accent); }
.att-icon { display: flex; align-items: center; color: inherit; cursor: pointer; }
button.att-icon:disabled, .att-name:disabled { cursor: default; opacity: 1; }
.attachment-preview { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; color: var(--mail-muted); cursor: pointer; }
.attachment-preview:hover { background: var(--mail-accent-soft); color: var(--mail-accent); }
.att-name { font-size: 12px; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mail-ink); cursor: pointer; }
.att-size { color: var(--mail-muted); font-size: 11px; white-space: nowrap; }
.opt-icon { gap: 8px; color: var(--mail-muted); }
.opt-icon a { display: inline-flex; align-items: center; color: inherit; }
.opt-icon a:hover { color: var(--mail-accent); }
.message-footer { display: flex; align-items: center; gap: 10px; max-width: 920px; padding: 20px 28px 32px; margin: 0 auto; }
.message-footer .el-button { margin: 0; border-radius: 8px; padding: 10px 20px; height: 40px; }
.message-footer svg { margin-right: 8px; }
@media (max-width: 767px) {
  .header-actions { height: 52px; padding: 0 16px; }
  .actions-right { gap: 16px; }
  .scrollbar { height: calc(100% - 52px); }
  .container { padding: 20px 18px 0; }
  .email-title { font-size: 21px; margin-bottom: 22px; }
  .address-meta { grid-template-columns: minmax(0,1fr); }
  .date { grid-column: 1; grid-row: auto; padding: 5px 0 0; font-size: 11px; }
  .receive { padding-left: 0; }
  .email-info { margin-bottom: 22px; }
  .att-item { padding: 12px; gap: 8px; }
  .message-footer { padding: 16px 18px 28px; }
}
</style>
