<template>
  <emailScroll type="star" ref="scroll"
               :search-params="search.searchParams"
               :allow-star="false"
               :cancel-success="cancelStar"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :email-read="emailRead"
               show-unread
               :star-add="starAdd"
               :star-cancel="starCancel"
               @jump="jumpContent"
               actionLeft="6px"
               :show-account-icon="false"
  />
</template>

<script setup lang="ts">
import type {MailScroll} from '@/store/email'
import type {EmailRow} from '@/types/email'
import emailScroll from "@/components/email-scroll/index.vue"
import {emailDelete, emailRead} from "@/request/email";
import {starAdd, starCancel, starList} from "@/request/star";
import {useEmailStore} from "@/store/email";
import {defineOptions, onBeforeUnmount, onMounted, ref, watch} from "vue";
import router from "@/router/index";

defineOptions({
  name: 'star'
})

const scroll = ref<MailScroll | null>(null)
const emailStore = useEmailStore();
const search = emailStore.mailboxSearch('star')
watch(() => search.searchParams, () => scroll.value?.refreshList())

function jumpContent(email: EmailRow) {
  emailStore.contentData.email = { ...email }
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  router.push({name: 'content', params: {mailbox: 'starred'}})
}

function getEmailList(emailId: number, size: number) {
  const params = search.searchParams
  return starList(emailId, size, params)
}

function cancelStar(email: EmailRow) {
  scroll.value?.deleteEmail([email.emailId])
}

onMounted(() => {
  emailStore.starScroll = scroll.value
})
onBeforeUnmount(() => {
  emailStore.starScroll = null
})

</script>
