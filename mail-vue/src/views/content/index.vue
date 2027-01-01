<template>
  <div v-if="email" class="box">
    <div class="header-actions">
      <ActionTip :label="t('back')">
        <Icon class="icon" icon="material-symbols-light:arrow-back-ios-new" width="20" height="20" @click="handleBack"/>
      </ActionTip>
      <div class="actions-right">
        <ActionTip v-if="hasPerm('email:delete')" :label="t(emailStore.contentData.delType === 'trash' ? 'deletePermanently' : 'delete')">
          <Icon class="icon" icon="uiw:delete" width="16" height="16" @click="handleDelete"/>
        </ActionTip>
        <ActionTip v-if="summary && emailStore.contentData.showStar" :label="t(summary.isStar ? 'unstar' : 'star')">
          <span class="star">
            <Icon class="icon" @click="changeStar" v-if="summary.isStar" icon="fluent-color:star-16" width="20" height="20"/>
            <Icon class="icon" @click="changeStar" v-else icon="solar:star-line-duotone" width="18.5" height="18.5"/>
          </span>
        </ActionTip>
        <ActionTip v-if="emailStore.contentData.showReply" :label="t('reply')">
          <Icon class="icon" @click="openReply" icon="fluent-mdl2:reply" width="19" height="19" />
        </ActionTip>
        <ActionTip v-if="emailStore.contentData.showReply" :label="t('forward')">
          <Icon class="icon" @click="openForward" icon="iconoir:arrow-up-right" width="20" height="20" />
        </ActionTip>
        <folder-menu v-if="canMove" :folders="emailStore.folders" :current-id="email.folderId"
                     :moving="moving" @move="handleMove" />
        <ActionTip v-if="emailStore.contentData.delType === 'trash'" :label="t('restore')">
          <el-button link class="restore-button"
                     :aria-label="t('restore')" @click="handleRestore">
            <Icon icon="carbon:reset-alt" width="18" height="18" />
          </el-button>
        </ActionTip>
      </div>
    </div>
    <div></div>
    <el-scrollbar class="scrollbar">
      <div class="container">
        <div class="email-title">
          {{ email.subject }}
        </div>
        <div class="content">
          <div class="email-info">
            <div class="address-meta">
              <div class="send">
                <span class="mail-avatar" :class="'tone-' + senderTone">{{ senderInitial }}</span>
                <div class="send-name" ref="sendNameRef" :class="{ 'is-wrapped': senderWrapped }">
                  <span class="send-name-title">{{ email.name }}</span>
                  <span class="send-email">&lt;{{ email.sendEmail }}&gt;</span>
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
          <el-scrollbar v-if="detail" class="htm-scrollbar" :class="!email.attList?.length ? 'bottom-distance' : ''">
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
                <div class="att-icon" @click="showImage(att.key)">
                  <Icon v-bind="getIconByName(att.filename)" />
                </div>
                <div class="att-name" @click="showImage(att.key)">
                  {{ att.filename }}
                </div>
                <div class="att-size">{{ formatBytes(att.size) }}</div>
                <div class="opt-icon att-icon">
                  <Icon v-if="isImage(att.filename)" icon="hugeicons:view" width="22" height="22" @click="showImage(att.key)"/>
                  <a :href="cvtR2Url(att.key)" download>
                    <Icon icon="system-uicons:push-down" width="22" height="22"/>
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
import ActionTip from '@/components/email-scroll/action-tip.vue'
import {hasPerm} from '@/perm/perm.js'
import ShadowHtml from '@/components/shadow-html/index.vue'
import {computed, reactive, ref, watch, onMounted, onUnmounted, nextTick} from "vue";
import {useRoute, useRouter} from 'vue-router'
import FolderMenu from '@/components/email-scroll/folder-menu.vue'
import {useMailDetail} from '@/composables/useMailDetail.js'
import {useMailActions} from '@/composables/useMailActions.js'
import {emailDelete, emailRead, trashDelete} from "@/request/email.js";
import {Icon} from "@iconify/vue";
import {useEmailStore} from "@/store/email.js";
import {useUserStore} from '@/store/user.js'
import {useAccountStore} from "@/store/account.js";
import {formatDetailDate} from "@/utils/day.js";
import {starAdd, starCancel} from "@/request/star.js";
import {getExtName, formatBytes} from "@/utils/file-utils.js";
import {cvtR2Url,toOssDomain} from "@/utils/convert.js";
import {getIconByName} from "@/utils/icon-utils.js";
import {avatarInitial, avatarTone} from "@/utils/avatar.js";
import {useSettingStore} from "@/store/setting.js";
import {allEmailDelete} from "@/request/all-email.js";
import {useUiStore} from "@/store/ui.js";
import {useWriterStore} from "@/store/writer.js";
import {useI18n} from "vue-i18n";
import {EmailUnreadEnum} from "@/enums/email-enum.js";
const { t } = useI18n()

const uiStore = useUiStore();
const writerStore = useWriterStore();
const settingStore = useSettingStore();
const accountStore = useAccountStore();
const emailStore = useEmailStore();
const router = useRouter()
const route = useRoute()
const sendNameRef = ref(null)
const senderWrapped = ref(false)
let senderResizeObserver = null

const showPreview = ref(false)
const srcList = reactive([])


const summary = computed(() => emailStore.contentData.email)
const admin = route.params.mailbox === 'all-mail'
const userId = useUserStore().user.userId
const readDetail = useMailDetail()
const detail = ref(emailStore.openDetail(summary.value?.emailId, admin, userId))
// 列表提供当前邮件状态，缓存的详情只补充正文和附件。
const email = computed(() => {
  if (!detail.value) return summary.value
  const { content, text, attList } = detail.value
  return { ...detail.value, ...summary.value, content, text, attList }
})

onMounted(async () => {
  // 先显示列表中的邮件头，正文与附件就绪后再替换。
  if (!detail.value) {
    const source = router.currentRoute.value
    const id = summary.value?.emailId
    if (!id) return router.replace({name: 'email'})
    await readDetail(id, admin)
    if (source !== router.currentRoute.value || id !== summary.value?.emailId) return
    detail.value = emailStore.openDetail(id, admin, userId)
    if (!detail.value) {
      if (window.history.state?.back) return router.back()
      return router.replace({name: 'email'})
    }
    await nextTick()
  }
  senderResizeObserver = new ResizeObserver(updateSenderWrap)
  if (sendNameRef.value) senderResizeObserver.observe(sendNameRef.value)
  nextTick(updateSenderWrap)
  const {emailId, unread} = email.value
  if (emailStore.contentData.showUnread && !admin && unread === EmailUnreadEnum.UNREAD) {
    emailRead([emailId]).then(() => {
      emailStore.updateCachedEmail(emailId, {unread: EmailUnreadEnum.READ})
    }).catch(console.error)
  }
})

const senderInitial = computed(() => avatarInitial(email.value?.name || email.value?.sendEmail))
const senderTone = computed(() => avatarTone(email.value?.name || email.value?.sendEmail))

const ccText = computed(() => formateReceive(email.value?.cc))

const sentViaEmail = computed(() => {
  const raw = String(email.value?.senderEmail || '').trim()
  if (!raw) return ''
  const matched = raw.match(/<([^>]+)>/)
  const address = (matched ? matched[1] : raw).trim()
  if (!address || address.toLowerCase() === String(email.value.sendEmail || '').trim().toLowerCase()) return ''
  return address
})

watch(() => accountStore.currentAccountId, () => {
  handleBack()
})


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

function handleKeyDown(event) {
  if (event.key !== 'Escape') return;
  if (showPreview.value) return;
  if (document.querySelector('.el-message-box')) return;
  const writeBox = document.querySelector('.write-box');
  if (writeBox && writeBox.offsetParent !== null) return;
  // 写信面板铺在主内容区上，此时 Escape 由写信页自己处理
  if (document.querySelector('.compose-page')) return;
  handleBack();
}

function openReply() {
  if (!detail.value) return
  writerStore.startReply(email.value)
}

function openForward() {
  if (!detail.value) return
  writerStore.startForward(email.value)
}

function toMessage(message) {
  return  message ? JSON.parse(message).message : '';
}

function formatImage(content) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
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

async function changeStar() {
  const item = summary.value
  const id = item.emailId
  const inTrash = emailStore.contentData.delType === 'trash'
  const next = item.isStar ? 0 : 1
  item.isStar = next
  try {
    await (next ? starAdd(id) : starCancel(id))
  } catch (error) {
    item.isStar = 1 - next
    console.error(error)
    return
  }
  emailStore.updateCachedEmail(id, {isStar: next})
  // 回收站的邮件在恢复后才进入星标列表。
  if (inTrash) return
  if (next) emailStore.starScroll?.addItem(item)
  else emailStore.starScroll?.deleteEmail([id])
}

const handleBack = () => {
  router.back()
}

const {changeMail, restoreMail, moveMessages, moving} = useMailActions()
const canMove = computed(() => email.value?.emailId
    && ['inbox', 'sent', 'folder', 'starred'].includes(route.params.mailbox))

async function handleMove(folderId) {
  const id = email.value.emailId
  const source = route.fullPath
  if (await moveMessages(folderId, [id]) && route.fullPath === source && email.value.emailId === id) {
    router.back()
  }
}

// 恢复成功后返回回收站列表，列表通过 mailChange 移除已恢复的邮件。
async function handleRestore() {
  if (await restoreMail([email.value.emailId])) router.back()
}

// 同一封邮件可以从不同列表打开。根据来源选择删除接口和确认流程。
async function handleDelete() {
  const ids = [email.value.emailId]
  const type = emailStore.contentData.delType
  let success
  if (type === 'physics') {
    success = await changeMail('physics', ids, allEmailDelete, 'delEmailConfirm')
  } else if (type === 'trash') {
    success = await changeMail('trashDelete', ids, trashDelete, 'trashDeleteConfirm')
  } else {
    success = await changeMail('move', ids, emailDelete)
  }
  if (success) router.back()
}
</script>
<style scoped lang="scss">
.box {
  height: 100%;
  overflow: hidden;
}

.header-actions {
  height: 48px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-shadow: var(--header-actions-border);
  font-size: 18px;
  color: var(--regular-text-color);

  .actions-right {
    display: flex;
    align-items: center;
    gap: 18px;
  }

  .restore-button {
    padding: 0;
    border: none;
    height: 20px;
  }

  .star {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 21px;
  }
  .icon {
    cursor: pointer;
    transition: color 0.15s ease;
  }
  .icon:hover {
    color: var(--el-color-primary);
  }
}


.scrollbar {
  height: calc(100% - 48px);
  width: 100%;
}

.container {
  font-size: 14px;
  padding-left: 28px;
  padding-right: 28px;
  padding-top: 18px;
  @media (max-width: 1023px) {
    padding-left: 16px;
    padding-right: 16px;
    padding-top: 14px;
  }

  .email-title {
    font-size: 19px;
    font-weight: 600;
    line-height: 1.45;
    letter-spacing: -0.005em;
    margin-bottom: 16px;
    word-break: break-word;
  }

  .htm-scrollbar {
  }

  .content {
    display: flex;
    flex-direction: column;

    .att {
      margin-top: 26px;
      margin-bottom: 26px;
      border: 1px solid var(--light-border-color);
      padding: 12px 14px 14px;
      border-radius: 10px;
      width: fit-content;
      .att-box {
        min-width: min(410px,calc(100vw - 60px));
        max-width: 600px;
        display: grid;
        gap: 8px;
        grid-template-rows: 1fr;
      }

      .att-title {
        margin-bottom: 10px;
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        font-size: 13px;
        span:first-child {
          font-weight: 600;
        }
        span:last-child {
          font-size: 12px;
          color: var(--secondary-text-color);
        }
      }

      .att-item {
        cursor: pointer;
        div {
          align-self: center;
        }
        background: var(--light-ill);
        border: 1px solid transparent;
        padding: 7px 10px;
        border-radius: 7px;
        align-self: start;
        display: grid;
        grid-template-columns: auto 1fr auto auto;
        transition: background 0.15s ease, border-color 0.15s ease;

        &:hover {
          background: var(--mail-hover);
          border-color: var(--light-border-color);
        }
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
          gap: 8px;
          cursor: pointer;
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
      margin-bottom: 22px;
      padding-bottom: 14px;
      @media (max-width: 1024px) {
        margin-bottom: 16px;
      }

      > div:first-child {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        column-gap: 18px;
        align-items: start;
      }

      .date {
        grid-column: 2;
        grid-row: 1 / span 2;
        color: var(--secondary-text-color);
        font-size: 12.5px;
        white-space: nowrap;
        padding-top: 1px;
      }

      .email-msg {
        max-width: 400px;
        width: fit-content;
        margin-top: 10px;
        margin-bottom: 4px;
      }

      .send {
        display: flex;
        align-items: center;
        margin-bottom: 6px;
        min-width: 0;

        .mail-avatar {
          width: 36px;
          height: 36px;
          font-size: 15px;
          margin-right: 12px;
        }

        .send-name {
          color: var(--secondary-text-color);
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          column-gap: 6px;
          min-width: 0;
          font-size: 13px;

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

        .send-name-title {
          color: var(--el-text-color-primary);
          font-weight: 600;
          font-size: 15px;
        }
      }

      .receive {
        margin-bottom: 4px;
        padding-left: 48px;
        display: flex;
        align-items: baseline;
        min-width: 0;
        .receive-email {
          max-width: 700px;
          word-break: break-word;
          font-size: 13px;
        }
        span:nth-child(2) {
          color: var(--regular-text-color);
        }
      }

      .source {
        white-space: nowrap;
        font-weight: 500;
        font-size: 12px;
        color: var(--secondary-text-color);
        padding-right: 12px;
        min-width: 3.9em;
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

.bottom-distance {
  margin-bottom: 30px;
}


</style>
