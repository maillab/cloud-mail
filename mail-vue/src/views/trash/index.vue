<template>
  <emailScroll type="trash" ref="scroll"
               :search-params="search.searchParams"
               :get-email-list="getEmailList"
               :email-delete="trashDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               :email-read="emailRead"
               show-unread
               :show-account-icon="false"
               actionLeft="4px"
               @jump="jumpContent" />
</template>

<script setup lang="ts">
import type {MailScroll} from '@/store/email'
import type {EmailRow} from '@/types/email'
import emailScroll from '@/components/email-scroll/index.vue'
import {onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {emailList, emailRead, trashDelete} from '@/request/email'
import {starAdd, starCancel} from '@/request/star'
import {useEmailStore} from '@/store/email'
import router from '@/router/index'

defineOptions({ name: 'trash' })

const emailStore = useEmailStore()
const scroll = ref<MailScroll | null>(null)
const search = emailStore.mailboxSearch('trash')
watch(() => search.searchParams, () => scroll.value?.refreshList())

onMounted(() => {
  emailStore.trashScroll = scroll.value
})
onBeforeUnmount(() => {
  emailStore.trashScroll = null
})

function getEmailList(emailId: number, size: number, createTime?: string) {
  const params = search.searchParams
  return emailList({folder: 'trash', emailId, size, createTime}, params)
}

// 详情页根据来源提供恢复操作，并在回收站内同步星标。
function jumpContent(email: EmailRow) {
  emailStore.contentData = {
    email: { ...email },
    delType: 'trash',
    showStar: true,
    showReply: false,
    showUnread: true
  }
  router.push({name: 'content', params: {mailbox: 'trash'}})
}
</script>
