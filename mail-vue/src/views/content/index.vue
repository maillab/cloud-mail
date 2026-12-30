<template>
  <div v-if="email" class="box">
    <div class="header-actions">
      <Icon class="icon" icon="material-symbols-light:arrow-back-ios-new" width="20" height="20" @click="handleBack"/>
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
      <el-tooltip v-if="canTranslate" effect="dark" :content="translateActionText">
        <span class="translate-trigger">
          <Icon class="icon translate-icon" :class="{ active: hasTranslation }" @click="toggleTranslate" icon="material-symbols:translate" width="20" height="20"/>
        </span>
      </el-tooltip>
      <folder-menu v-if="canMove" :folders="emailStore.folders" :current-id="currentFolder(email)"
                   :moving="moving" @move="handleMove" />
      <ActionTip v-if="emailStore.contentData.delType === 'trash'" :label="t('restore')">
        <el-button link class="restore-button"
                   :aria-label="t('restore')" @click="handleRestore">
          <Icon icon="carbon:reset-alt" width="18" height="18" />
        </el-button>
      </ActionTip>
    </div>
    <div></div>
    <el-scrollbar class="scrollbar">
      <div class="container">
        <div class="email-title-row">
          <div class="email-title">
            {{ displayEmail.subject }}
          </div>
          <el-tag v-if="hasTranslation && showTranslated" size="small" type="info" effect="plain" class="translated-tag">
            {{ $t('machineTranslated') }}
          </el-tag>
        </div>
        <div class="translate-bar" v-if="canTranslate">
          <span class="translate-bar-label">
            <Icon icon="material-symbols:translate" width="18" height="18"/>
            {{ $t('emailTranslation') }}
          </span>
          <el-select v-model="targetLang" size="small" class="translate-lang-select" :disabled="translating" @change="handleTargetLangChange">
            <el-option v-for="item in translateLanguages" :key="item.value" :label="$t(item.labelKey)" :value="item.value"/>
          </el-select>
          <el-button size="small" :loading="translating" :type="hasTranslation && showTranslated ? 'default' : 'primary'" @click="toggleTranslate">
            {{ translateActionText }}
          </el-button>
          <el-button v-if="hasTranslation" size="small" link type="primary" @click="clearTranslation">
            {{ $t('clearTranslation') }}
          </el-button>
        </div>
        <div class="content">
          <div class="email-info">
            <div class="address-meta">
              <div class="send"><span class="send-source">{{$t('from')}}</span>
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
            <el-alert v-if="email.status === 3" :closable="false" :title="toMessage(email.message)" class="email-msg" type="error" show-icon />
            <el-alert v-if="email.status === 4" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
            <el-alert v-if="email.status === 5" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
          </div>
          <el-scrollbar v-if="detail" class="htm-scrollbar" :class="!email.attList?.length ? 'bottom-distance' : ''">
            <ShadowHtml class="shadow-html" :html="formatImage(displayEmail.content)" v-if="displayEmail.content" />
            <pre v-else class="email-text" >{{displayEmail.text}}</pre>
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
import {recipients} from '@/utils/mail-recipients.js'
import ActionTip from '@/components/email-scroll/action-tip.vue'
import {hasPerm} from '@/perm/perm.js'
import ShadowHtml from '@/components/shadow-html/index.vue'
import {computed, reactive, ref, watch, onMounted, onUnmounted, nextTick} from "vue";
import {useRoute, useRouter} from 'vue-router'
import FolderMenu from '@/components/email-scroll/folder-menu.vue'
import {useMailDetail} from '@/composables/useMailDetail.js'
import {useMailActions} from '@/composables/useMailActions.js'
import {emailDelete, emailRead, emailTranslate, trashDelete} from "@/request/email.js";
import {Icon} from "@iconify/vue";
import {useEmailStore} from "@/store/email.js";
import {useUserStore} from '@/store/user.js'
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
import {
  TRANSLATE_LANGUAGES,
  resolveDefaultTargetLang,
  resolveTranslatedContent,
  isTranslateConfigured
} from '@/utils/translation.js';
const { t } = useI18n()

const uiStore = useUiStore();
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
  if (sendNameRef.value) {
    updateSenderWrap()
    senderResizeObserver = new ResizeObserver(updateSenderWrap)
    senderResizeObserver.observe(sendNameRef.value)
  }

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
  if (emailStore.contentData.showUnread && !admin && readState(email.value) === EmailUnreadEnum.UNREAD) {
    setReadState([email.value.emailId], EmailUnreadEnum.READ, emailRead)
  }
})

const translation = ref(null)
const showTranslated = ref(false)
const translating = ref(false)
const translateLanguages = TRANSLATE_LANGUAGES
const targetLang = ref(resolveDefaultTargetLang(settingStore.settings.translateTargetLang, settingStore.lang))

const canTranslate = computed(() => isTranslateConfigured(settingStore.settings) && settingStore.userTranslateEnabled !== false)
const hasTranslation = computed(() => Boolean(translation.value))
const displayEmail = computed(() => resolveTranslatedContent(email.value, translation.value, showTranslated.value))
const translateActionText = computed(() => {
  if (translating.value) return t('translating')
  if (!hasTranslation.value) return t('translate')
  return showTranslated.value ? t('showOriginal') : t('showTranslation')
})

function displayName(name, address) {
  const label = name?.trim() || ''
  const prefix = address?.trim().split('@')[0]
  return label.toLowerCase() === prefix?.toLowerCase() ? '' : label
}

const senderName = computed(() => displayName(email.value?.name, email.value?.sendEmail))
const toRecipients = computed(() => recipients(email.value).map(({name, address}) => ({
  name: displayName(name, address),
  address
})))
const ccText = computed(() => recipients({recipient: email.value?.cc}).map(item => item.address).join(', '))

watch(() => email.value?.emailId, () => {
  resetTranslationState()
})

function resetTranslationState() {
  translation.value = null
  showTranslated.value = false
  translating.value = false
}

function clearTranslation() {
  resetTranslationState()
}

function handleTargetLangChange() {
  resetTranslationState()
}

async function toggleTranslate() {
  if (!canTranslate.value || translating.value) return
  if (hasTranslation.value) {
    showTranslated.value = !showTranslated.value
    return
  }
  translating.value = true
  try {
    const data = await emailTranslate({
      subject: email.value.subject || '',
      content: email.value.content || '',
      text: email.value.text || '',
      targetLang: targetLang.value
    })
    if (data && typeof data === 'object') {
      translation.value = data
      showTranslated.value = true
    }
  } finally {
    translating.value = false
  }
}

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
  handleBack();
}

function openReply() {
  if (!detail.value) return
  uiStore.writerRef.openReply(email.value)
}

function openForward() {
  if (!detail.value) return
  uiStore.writerRef.openForward(email.value)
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

const {changeMail, restoreMail, moveMessages, moving, currentFolder, readState, setReadState} = useMailActions()
const canMove = computed(() => email.value?.emailId
    && ['inbox', 'sent', 'folder', 'starred'].includes(route.params.mailbox))

function handleMove(folderId) {
  return moveMessages(folderId, [email.value.emailId], undefined, handleBack)
}

function handleRestore() {
  return restoreMail([email.value.emailId], handleBack)
}

// 同一封邮件可以从不同列表打开。根据来源选择删除接口和确认流程。
function handleDelete() {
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
.box {
  height: 100%;
  overflow: hidden;
}

.header-actions {
  padding: 9px 15px 9px;
  display: flex;
  align-items: center;
  gap: 22px;
  box-shadow: var(--header-actions-border);
  font-size: 18px;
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
  }
  .translate-trigger {
    display: inline-flex;
    align-items: center;
  }
  .translate-icon.active {
    color: var(--el-color-primary);
  }
}


.scrollbar {
  height: calc(100% - 38px);
  width: 100%;
}

.container {
  font-size: 14px;
  padding-left: 20px;
  padding-right: 20px;
  padding-top: 10px;
  @media (max-width: 1023px) {
    padding-left: 15px;
    padding-right: 15px;
  }

  .email-title-row {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 10px;

    .email-title {
      margin-bottom: 0;
    }
  }

  .email-title {
    font-size: 20px;
    font-weight: bold;
    margin-bottom: 10px;
  }

  .translated-tag {
    margin-top: 4px;
  }

  .translate-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    margin-bottom: 15px;
    border: 1px solid var(--light-border-color);
    border-radius: 6px;
    background: var(--light-ill);
    font-size: 13px;
    color: var(--regular-text-color);

    .translate-bar-label {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-weight: bold;
      color: var(--el-text-color-primary);
    }

    .translate-lang-select {
      width: 150px;
    }
  }

  .htm-scrollbar {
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
      .att-box {
        min-width: min(410px,calc(100vw - 60px));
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
        cursor: pointer;
        div {
          align-self: center;
        }
        background: var(--light-ill);
        padding: 5px 7px;
        border-radius: 4px;
        align-self: start;
        display: grid;
        grid-template-columns: auto 1fr auto auto;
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
      margin-bottom: 20px;
      padding-bottom: 8px;
      @media (max-width: 1024px) {
        margin-bottom: 15px;
      }
      .date {
        color: #5e5e5e;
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
          color: #5e5e5e;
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

      .send-name-title,
      .recipient-name {
        color: var(--el-text-color-primary);
        font-weight: normal;
      }

      .receive {
        .receive-email {
          max-width: 700px;
          word-break: break-word;
        }
        > span:nth-child(2) {
          color: #5e5e5e;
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

.bottom-distance {
  margin-bottom: 30px;
}


</style>
