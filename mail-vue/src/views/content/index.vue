<template>
  <div class="box" :class="{'has-reader-actions': showReaderActions}">
    <div class="header-actions" role="group" :aria-label="$t('emailActions')">
      <button class="ag-icon-button reader-back" type="button" :aria-label="$t('backToMailbox')" :title="$t('backToMailbox')" @click="handleBack">
        <Icon icon="lucide:arrow-left" width="20" height="20" aria-hidden="true"/>
        <span>{{ $t(folderLabel) }}</span>
      </button>
      <button v-if="emailStore.contentData.showStar" class="ag-icon-button star-toggle" type="button" :aria-label="$t('star')" :title="$t('star')" :aria-pressed="Boolean(email.isStar)" @click="changeStar">
        <Icon icon="lucide:star" width="19" height="19"/>
      </button>
      <div v-if="showReaderActions" class="reader-actions">
        <button v-if="canDelete" class="ag-icon-button reader-delete" type="button" :aria-label="$t('delete')" :title="$t('delete')" @click="handleDelete">
          <Icon icon="lucide:trash-2" width="20" height="20" aria-hidden="true"/>
        </button>
        <button v-if="canReply" class="ag-icon-button" type="button" :aria-label="$t('reply')" :title="$t('reply')" @click="openReply">
          <Icon icon="lucide:reply" width="20" height="20" aria-hidden="true"/>
          <span>{{ $t('reply') }}</span>
        </button>
        <button v-if="canReply" class="ag-icon-button" type="button" :aria-label="$t('forward')" :title="$t('forward')" @click="openForward">
          <Icon icon="lucide:forward" width="20" height="20" aria-hidden="true"/>
          <span>{{ $t('forward') }}</span>
        </button>
      </div>
    </div>
    <el-scrollbar class="scrollbar">
      <div class="container">
        <component :is="isPhone ? 'h1' : 'h2'" class="email-title" tabindex="-1" ref="subjectHeading">
          {{ email.subject || $t('noSubject') }}
        </component>
        <div class="content">
          <div class="email-info">
            <div class="address-meta">
              <div class="send"><span class="send-source">{{$t('from')}}</span>
                <div class="send-name" ref="sendNameRef" :class="{ 'is-wrapped': senderWrapped }">
                  <span class="send-name-title">{{ email.name }}</span>
                  <span class="send-email"><{{ email.sendEmail }}></span>
                  <span class="sent-via" v-if="sentViaEmail">
                    <el-tooltip effect="dark" :content="$t('sentVia', { email: sentViaEmail })">
                      <span>
                        <el-tag size="small" disable-transitions>{{ $t('sentViaTag') }}</el-tag>
                      </span>
                    </el-tooltip>
                  </span>
                </div>
              </div>
              <div class="receive"><span class="source">{{$t('recipient')}}</span><span class="receive-email">{{  formateReceive(email.recipient) }}</span></div>
              <div class="receive" v-if="ccText"><span class="source">{{$t('cc')}}</span><span class="receive-email">{{ ccText }}</span></div>
              <div class="date">
                <div>{{ formatDetailDate(email.createTime) }}</div>
              </div>
            </div>
            <el-alert v-if="email.status === 3" :closable="false" :title="toMessage(email.message)" class="email-msg" type="error" show-icon />
            <el-alert v-if="email.status === 4" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
            <el-alert v-if="email.status === 5" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
          </div>
          <el-scrollbar class="htm-scrollbar" :class="!email.attList?.length ? 'bottom-distance' : ''">
            <ShadowHtml class="shadow-html" :html="formatImage(email.content)" v-if="email.content" />
            <pre v-else class="email-text" >{{email.text}}</pre>
          </el-scrollbar>
          <div class="att" v-if="email.attList?.length > 0">
            <div class="att-title">
              <span>{{$t('attachments')}}</span>
              <span>{{$t('attCount',{total: email.attList.length})}}</span>
            </div>
            <div class="att-box">

              <div class="att-item" v-for="att in email.attList" :key="att.attId">
                <div class="att-icon">
                  <Icon v-bind="getIconByName(att.filename)" />
                </div>
                <div class="att-name" :title="att.filename">
                  {{ att.filename }}
                </div>
                <div class="att-size">{{ formatBytes(att.size) }}</div>
                <div class="opt-icon att-icon">
                  <button v-if="isImage(att.filename)" class="ag-icon-button" type="button" :aria-label="$t('preview')" :title="$t('preview')" @click="showImage(att.key)">
                    <Icon icon="lucide:eye" width="18" height="18"/>
                  </button>
                  <a class="ag-icon-button" :href="cvtR2Url(att.key)" download :aria-label="$t('downloadAttachment')" :title="$t('downloadAttachment')">
                    <Icon icon="lucide:download" width="18" height="18"/>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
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
<script setup>
import ShadowHtml from '@/components/shadow-html/index.vue'
import {computed, reactive, ref, watch, onMounted, onUnmounted, nextTick} from "vue";
import {useRoute, useRouter} from 'vue-router'
import {ElMessage, ElMessageBox} from 'element-plus'
import {emailDelete, emailRead} from "@/request/email.js";
import {Icon} from "@iconify/vue";
import {useEmailStore} from "@/store/email.js";
import {useAccountStore} from "@/store/account.js";
import {formatDetailDate} from "@/utils/day.js";
import {starAdd, starCancel} from "@/request/star.js";
import {getExtName, formatBytes} from "@/utils/file-utils.js";
import {cvtR2Url,toOssDomain} from "@/utils/convert.js";
import {getIconByName} from "@/utils/icon-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {allEmailDelete} from "@/request/all-email.js";
import {useUiStore} from "@/store/ui.js";
import {useI18n} from "vue-i18n";
import {EmailUnreadEnum} from "@/enums/email-enum.js";
import {hasPerm} from '@/perm/perm.js'
const { t } = useI18n()

const uiStore = useUiStore();
const settingStore = useSettingStore();
const accountStore = useAccountStore();
const emailStore = useEmailStore();
const router = useRouter()
const route = useRoute()
const phone = window.matchMedia('(max-width: 767px)')
const isPhone = ref(phone.matches)
const syncPhone = () => { isPhone.value = phone.matches }
const subjectHeading = ref(null)
const folders = {
  inbox: ['email', 'inbox'],
  sent: ['send', 'sent'],
  starred: ['star', 'starred'],
  'all-mail': ['all-email', 'allMail'],
}
const folder = computed(() => folders[route.params.mailbox] || folders.inbox)
const folderLabel = computed(() => folder.value[1])
const canDelete = computed(() => hasPerm('email:delete'))
const canReply = computed(() => emailStore.contentData.showReply && hasPerm('email:send'))
const showReaderActions = computed(() => canDelete.value || canReply.value)
const sendNameRef = ref(null)
const senderWrapped = ref(false)
let senderResizeObserver = null

const showPreview = ref(false)
const srcList = reactive([])


const email = computed(() => emailStore.contentData.email || {
  emailId: 0,
  attList: [],
  content: '',
  text: '',
  recipient: '[]',
})

const ccText = computed(() => formateReceive(email.value.cc))

const sentViaEmail = computed(() => {
  const raw = String(email.value.senderEmail || '').trim()
  if (!raw) return ''
  const matched = raw.match(/<([^>]+)>/)
  const address = (matched ? matched[1] : raw).trim()
  if (!address || address.toLowerCase() === String(email.value.sendEmail || '').trim().toLowerCase()) return ''
  return address
})

watch(() => accountStore.currentAccountId, () => {
  handleBack()
})

let readRequesting = false

function contentWidth(el) {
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


function tryMarkRead() {
  if (!emailStore.contentData.showUnread || readRequesting) return
  const current = email.value
  if (!current?.emailId || current.unread !== EmailUnreadEnum.UNREAD) return

  // 等详情数据就绪（detailMap 已写入，或正文已有内容）再标已读
  const full = emailStore.detailMap[current.emailId]
  const detailReady = !!full || !!(current.content || current.text)
  if (!detailReady) return

  readRequesting = true
  const emailId = current.emailId
  current.unread = EmailUnreadEnum.READ
  if (emailStore.detailMap[emailId]) {
    emailStore.detailMap[emailId].unread = EmailUnreadEnum.READ
  }
  emailStore.markListRead(emailId)
  emailRead([emailId]).finally(() => {
    readRequesting = false
  })
}

watch(
  () => [
    email.value?.emailId,
    email.value?.content,
    email.value?.text,
    emailStore.detailMap[email.value?.emailId]
  ],
  () => tryMarkRead(),
  { flush: 'post' }
)

watch(
  () => [email.value?.name, email.value?.sendEmail, sentViaEmail.value],
  () => nextTick(updateSenderWrap)
)

onMounted(() => {
  tryMarkRead()
  phone.addEventListener('change', syncPhone)
  if (isPhone.value) subjectHeading.value?.focus({preventScroll: true})
  window.addEventListener('keydown', handleKeyDown);
  senderResizeObserver = new ResizeObserver(() => updateSenderWrap())
  if (sendNameRef.value) senderResizeObserver.observe(sendNameRef.value)
  nextTick(updateSenderWrap)
})

onUnmounted(() => {
  emailStore.contentData.showUnread = false;
  readRequesting = false
  window.removeEventListener('keydown', handleKeyDown);
  phone.removeEventListener('change', syncPhone)
  senderResizeObserver?.disconnect()
})

function handleKeyDown(event) {
  if (event.key !== 'Escape') return;
  if (showPreview.value) return;
  if (document.querySelector('.el-message-box')) return;
  const writeBox = document.querySelector('.write-box');
  if (writeBox && writeBox.offsetParent !== null) return;
  handleBack();
}

function openReply() {
  uiStore.writerRef.openReply(email.value)
}

function openForward() {
  uiStore.writerRef.openForward(email.value)
}

function toMessage(message) {
  return  message ? JSON.parse(message).message : '';
}

function formatImage(content) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return  content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

function showImage(key) {
  if (!isImage(key)) return;
  const url = cvtR2Url(key)
  srcList.length = 0
  srcList.push(url)
  showPreview.value = true
}

function isImage(filename) {
  return ['png', 'jpg', 'jpeg', 'bmp', 'gif','jfif'].includes(getExtName(filename))
}

function formateReceive(recipient) {
  if (!recipient) return ''
  recipient = JSON.parse(recipient)
  return recipient.map(item => item.address).join(', ')
}

function changeStar() {
  if (email.value.isStar) {
    email.value.isStar = 0;
    starCancel(email.value.emailId).then(() => {
      email.value.isStar = 0;
      emailStore.cancelStarEmailId = email.value.emailId
      setTimeout(() => emailStore.cancelStarEmailId = 0)
      emailStore.starScroll?.deleteEmail([email.value.emailId])
    }).catch((e) => {
      console.error(e)
      email.value.isStar = 1;
    })
  } else {
    email.value.isStar = 1;
    starAdd(email.value.emailId).then(() => {
      email.value.isStar = 1;
      emailStore.addStarEmailId = email.value.emailId
      setTimeout(() => emailStore.addStarEmailId = 0)
      emailStore.starScroll?.addItem(email.value)
    }).catch((e) => {
      console.error(e)
      email.value.isStar = 0;
    })
  }
}

const handleBack = () => {
  const previous = router.options.history.state.back
  if (typeof previous === 'string' && router.resolve(previous).name === folder.value[0]) {
    router.back()
  } else {
    router.replace({name: folder.value[0]})
  }
}

const handleDelete = () => {
  ElMessageBox.confirm(t('delEmailConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    if (emailStore.contentData.delType === 'logic') {
      emailDelete(email.value.emailId).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.value.emailId]
      })
    } else  {

      allEmailDelete(email.value.emailId).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.value.emailId]
      })
    }

    handleBack()
  }).catch(() => {})
}
</script>
<style scoped lang="scss">
.box {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  overflow: hidden;
}

.header-actions {
  padding: 4px 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--ag-border);
  .star-toggle[aria-pressed="true"] {
    color: var(--ag-warning);
    :deep(path) { fill: currentColor; }
  }
  .reader-back { order: -2; }
  .reader-delete { order: -1; }
  .reader-actions { display: contents; }
  .reader-back span, .reader-actions span { display: none; }
}

@media (max-width: 767px) {
  .box {
    position: relative;
    padding-bottom: env(safe-area-inset-bottom);
    &.has-reader-actions { padding-bottom: calc(55px + env(safe-area-inset-bottom)); }
  }
  .header-actions {
    justify-content: space-between;
    min-height: 53px;
    padding: 4px 12px;
    background: var(--ag-bg);

    .ag-icon-button { min-width: 44px; height: 44px; }
    .reader-back {
      display: inline-flex;
      width: auto;
      max-width: calc(100% - 48px);
      gap: 6px;
      padding-inline: 6px 10px;
      color: var(--ag-accent-text);
      font-size: 15px;
      font-weight: 600;
      span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      svg { flex: none; }
    }
    .reader-actions {
      position: absolute;
      z-index: 2;
      inset: auto 0 0;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 8px;
      min-height: 55px;
      padding: 5px 14px calc(5px + env(safe-area-inset-bottom));
      border-top: 1px solid var(--ag-border);
      background: var(--ag-surface);
      .ag-icon-button { display: inline-flex; justify-content: center; gap: 6px; width: auto; flex: 1; color: var(--ag-accent-text); font-size: 14px; }
      .reader-delete { flex: 0 0 44px; color: var(--ag-text-muted); }
      span { display: block; }
    }
  }
}

.scrollbar {
  height: 100%;
  width: 100%;
}

.container {
  font-size: 14px;
  max-width: 980px;
  margin: 0 auto;
  padding: 24px 28px 0;
  @media (max-width: 1023px) {
    padding-left: 15px;
    padding-right: 15px;
  }

  .email-title {
    font-size: 23px;
    line-height: 1.35;
    font-weight: 650;
    margin: 0 0 14px;
    overflow-wrap: anywhere;
  }

  .content {
    display: flex;
    flex-direction: column;

    .att {
      margin-top: 30px;
      margin-bottom: 30px;
      border: 1px solid var(--light-border-color);
      padding: 14px;
      border-radius: 6px;
      width: fit-content;
      max-width: 100%;
      .att-box {
        width: min(410px, 100%);
        max-width: 600px;
        display: grid;
        gap: 12px;
        grid-template-rows: 1fr;
      }

      .att-title {
        margin-bottom: 8px;
        display: flex;
        justify-content: space-between;
        span:first-child {
          font-weight: bold;
        }
      }

      .att-item {
        div {
          align-self: center;
        }
        background: var(--light-ill);
        padding: 5px 7px;
        border-radius: 4px;
        align-self: start;
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto auto;
        .att-icon {
          display: grid;
        }

        .att-size {
          color: var(--secondary-text-color);
        }

        .att-name {
          margin-left: 8px;
          margin-right: 8px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          word-break: break-all;
        }

        .att-image {
          width: 60px;
          height: 60px;
          object-fit: contain;
        }

        .opt-icon {
          padding-left: 10px;
          color: var(--secondary-text-color);
          align-items: center;
          display: flex;
          gap: 2px;
          a {
            color: var(--secondary-text-color);
            align-items: center;
            display: flex;
          }
        }
      }
    }

    .email-info {

      border-bottom: 1px solid var(--light-border-color);
      margin-bottom: 20px;
      padding-bottom: 8px;
      @media (max-width: 1024px) {
        margin-bottom: 15px;
      }
      .date {
        color: var(--regular-text-color);
        margin-bottom: 6px;
      }

      .email-msg {
        max-width: 400px;
        width: fit-content;
        margin-bottom: 15px;
      }

      .address-meta {
        display: grid;
        grid-template-columns: max-content minmax(0, 1fr);
        column-gap: 10px;
        row-gap: 6px;
        align-items: baseline;
      }

      .send,
      .receive {
        display: contents;
      }

      .send {
        .send-name {
          color: var(--regular-text-color);
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          column-gap: 6px;

          .send-email {
            max-width: 100%;
            overflow-wrap: anywhere;
          }

          &.is-wrapped {
            .send-name-title {
              order: 1;
            }

            .sent-via {
              order: 2;
            }

            .send-email {
              order: 3;
              flex-basis: 100%;
            }
          }
        }
      }

      .receive {
        .receive-email {
          max-width: 700px;
          word-break: break-word;
        }
        span:nth-child(2) {
          color: var(--regular-text-color);
        }
      }

      .date {
        grid-column: 1 / -1;
      }

      .send-source,
      .source {
        white-space: nowrap;
        font-weight: bold;
        text-align: left;
      }
    }
  }
}

.shadow-html::after  {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--message-block-color); /* 半透明黑色蒙层 */
  pointer-events: none; /* 不影响点击 */
}

.email-text {
  font-family: inherit;
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
}

@media (max-width: 767px) {
  .container { padding: 20px 18px 0; font-size: 15px; }
  .container .email-title { font-size: 25px; line-height: 1.24; margin-bottom: 16px; }
  .container .email-title:focus { outline: none; }
  .email-text { font-size: 16px; line-height: 1.58; }
  .shadow-html { --mail-reader-font-size: 16px; --mail-reader-line-height: 1.58; }
  .att .ag-icon-button { width: 44px; height: 44px; }
}

.bottom-distance {
  margin-bottom: 30px;
}


</style>
