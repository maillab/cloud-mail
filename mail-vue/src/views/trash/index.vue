<template>
  <emailScroll type="trash" ref="scroll"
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

<script setup>
import emailScroll from '@/components/email-scroll/index.vue'
import {onMounted, ref} from 'vue'
import {emailList, emailRead, trashDelete} from '@/request/email.js'
import {starAdd, starCancel} from '@/request/star.js'
import {useEmailStore} from '@/store/email.js'
import router from '@/router/index.js'

defineOptions({ name: 'trash' })

const emailStore = useEmailStore()
const scroll = ref(null)

onMounted(() => {
  emailStore.trashScroll = scroll
})

// 摘要和完整邮件共用同一组分页参数，确保两次请求从相同位置开始。
function getEmailList(emailId, size, createTime) {
  return emailStore.fetchList(full => emailList({folder: 'trash', emailId, size, full, createTime}))
}

// 详情页根据来源提供恢复操作，并在回收站内同步星标。
function jumpContent(email) {
  emailStore.contentData = {
    email: emailStore.toContentEmail(email),
    delType: 'trash',
    showStar: true,
    showReply: false,
    showUnread: true
  }
  router.push({name: 'content', params: {mailbox: 'trash'}})
}
</script>
