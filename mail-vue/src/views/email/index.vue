<template>
  <emailScroll ref="scroll"
               :cancel-success="cancelStar"
               :star-success="addStar"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               :email-read="emailRead"
               :show-unread="true"
               :search-params="emailStore.searchParams"
               actionLeft="4px"
               @jump="jumpContent"
               @refresh-success="onRefreshSuccess"
  >
  </emailScroll>
</template>

<script setup lang="ts">
import { accountConst, emailConst, settingConst, timeSortConst } from '@entity-const'
import type {MailScroll} from '@/store/email'
import type {EmailRow} from '@/types/email'
import {useAccountStore} from "@/store/account";
import {useEmailStore} from "@/store/email";
import {useSettingStore} from "@/store/setting";
import emailScroll from "@/components/email-scroll/index.vue"
import {emailList, emailDelete, emailLatest, emailRead} from "@/request/email";
import {starAdd, starCancel} from "@/request/star";
import {defineOptions, onBeforeUnmount, onMounted, ref, watch} from "vue";
import {sleep} from "@/utils/time-utils";
import router from "@/router/index";
import {
  type MailNotification,
  inboxWs,
  isAutoRefreshEnabled,
} from "@/websocket/client";

defineOptions({
  name: 'email'
})

const emailStore = useEmailStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const scroll = ref<MailScroll | null>(null)
const existIds = new Set<number>();
let pullTimer: number | null = null

onMounted(() => {
  emailStore.emailScroll = scroll.value;
  // 收件箱实时：推送或重连后再拉 emailLatest，不按间隔轮询
  inboxWs.start({
    isEnabled: () => isAutoRefreshEnabled(settingStore.settings.autoRefresh),
    onMessage: onWsMessage,
    onReconnect: () => schedulePullLatest(),
  });
})

onBeforeUnmount(() => {
  emailStore.emailScroll = null
  if (pullTimer) {
    window.clearTimeout(pullTimer)
    pullTimer = null
  }
  inboxWs.stop()
})

watch(() => accountStore.currentAccountId, () => {
  scroll.value?.refreshList();
})

watch(
  () => emailStore.searchParams,
  () => {
    scroll.value?.refreshList()
  },
  {deep: true}
)

watch(() => settingStore.settings.autoRefresh, () => {
  inboxWs.sync()
})

function onRefreshSuccess() {
  inboxWs.retryNow()
}

function jumpContent(email: EmailRow) {
  emailStore.contentData.email = { ...email }
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  router.push({name: 'content', params: {mailbox: 'inbox'}})
}

// 推送到达：非「全部收取」时忽略其它账号的信。
function onWsMessage(event: MailNotification) {
  const allReceive = accountStore.currentAccount?.allReceive
  if (allReceive !== accountConst.allReceive.OPEN && event?.accountId != null && Number(event.accountId) !== Number(accountStore.currentAccountId)) {
    return
  }
  schedulePullLatest()
}

// 短时间多条推送合并成一次补拉。
function schedulePullLatest() {
  if (pullTimer) {
    window.clearTimeout(pullTimer)
  }
  pullTimer = window.setTimeout(() => {
    pullTimer = null
    void pullLatest()
  }, 150)
}

// 按当前列表最新 id 拉取之后的新邮件并插入。
async function pullLatest() {
  const searchParams = emailStore.searchParams
  if (searchParams.text || searchParams.startDate || searchParams.endDate) {
    return
  }

  if (scroll.value?.firstLoad) {
    return
  }

  const latestId = scroll.value?.latestEmail?.emailId
  const accountId = accountStore.currentAccountId
  const allReceive = scroll.value?.latestEmail?.allReceive

  if (latestId == null || accountId !== scroll.value?.latestEmail?.reqAccountId) {
    return
  }

  try {
    const list = await emailLatest(latestId, accountId, allReceive);

    if (accountId !== accountStore.currentAccountId || allReceive !== accountStore.currentAccount?.allReceive) {
      return
    }

    if (list.length > 0) {
      for (const email of list) {
        if (!existIds.has(email.emailId)) {

          existIds.add(email.emailId)
          scroll.value?.addItem(email)

          await sleep(50)
        }

      }

    }
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && (e.code === 401 || e.code === 403)) {
      settingStore.settings.autoRefresh = settingConst.autoRefresh.CLOSE;
      inboxWs.sync();
    }
    console.error(e)
  }
}

function addStar(email: EmailRow) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email: EmailRow) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}

function getEmailList(emailId: number, size: number) {
  const accountId =  accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount?.allReceive;
  return emailList({accountId, allReceive, emailId, timeSort: timeSortConst.DESC, size, type: emailConst.type.RECEIVE}, emailStore.searchParams).then(data => {
    if (!data.latestEmail) return data
    return {...data, latestEmail: {...data.latestEmail, reqAccountId: accountId, allReceive}}
  })
}

</script>
<style>
.icon {
  cursor: pointer;
}
</style>
