<template>
  <emailScroll ref="sendScroll"
               :cancel-success="cancelStar"
               :star-success="addStar"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               show-status
               actionLeft="4px"
               :star-cancel="starCancel"
               :search-params="sendStore.searchParams"
               @jump="jumpContent"
               :type="'send'"
  >
  </emailScroll>
</template>

<script setup lang="ts">
import { emailConst, timeSortConst } from '@entity-const'
import type {MailScroll} from '@/store/email'
import type {EmailRow} from '@/types/email'
import {useAccountStore} from "@/store/account";
import {useEmailStore} from "@/store/email";
import {useSendStore} from "@/store/send";
import emailScroll from "@/components/email-scroll/index.vue"
import {emailList, emailDelete} from "@/request/email";
import {starAdd, starCancel} from "@/request/star";
import {defineOptions, onBeforeUnmount, onMounted, ref, watch} from "vue";
import router from "@/router/index";

defineOptions({
  name: 'send'
})

const emailStore = useEmailStore();
const sendStore = useSendStore();
const accountStore = useAccountStore();
const sendScroll = ref<MailScroll | null>(null)
onMounted(() => {
  emailStore.sendScroll = sendScroll.value;
})
onBeforeUnmount(() => {
  emailStore.sendScroll = null
})

watch(() => accountStore.currentAccountId, () => {
  sendScroll.value?.refreshList();
})

watch(
  () => sendStore.searchParams,
  () => {
    sendScroll.value?.refreshList()
  },
  {deep: true}
)

function jumpContent(email: EmailRow) {
  emailStore.contentData.email = { ...email }
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  router.push({name: 'content', params: {mailbox: 'sent'}})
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
  return emailList({accountId, allReceive, emailId, timeSort: timeSortConst.DESC, size, type: emailConst.type.SEND}, sendStore.searchParams).then(data => {
    if (!data.latestEmail) return data
    return {...data, latestEmail: {...data.latestEmail, reqAccountId: accountId, allReceive}}
  })
}

</script>

<style scoped>
.icon {
  cursor: pointer;
}
</style>
