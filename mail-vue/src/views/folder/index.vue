<template>
  <emailScroll type="folder" ref="scroll" :folder-id="folderId"
               :get-email-list="getEmailList"
               :email-delete="emailDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               :star-success="addStar"
               :cancel-success="cancelStar"
               :email-read="emailRead"
               :show-account-icon="false"
               show-unread
               actionLeft="4px"
               @jump="jumpContent" />
</template>

<script setup>
import {onBeforeUnmount, onMounted, ref} from 'vue'
import {useRouter} from 'vue-router'
import emailScroll from '@/components/email-scroll/index.vue'
import {emailList, emailDelete, emailRead} from '@/request/email.js'
import {starAdd, starCancel} from '@/request/star.js'
import {useEmailStore} from '@/store/email.js'

const props = defineProps({folderId: {type: Number, required: true}})
const router = useRouter()
const emailStore = useEmailStore()
const scroll = ref(null)
onMounted(() => {
  emailStore.folderScrolls[props.folderId] = scroll.value
})
onBeforeUnmount(() => {
  delete emailStore.folderScrolls[props.folderId]
})

function getEmailList(emailId, size) {
  const params = {folderId: props.folderId, emailId, size}
  return emailStore.fetchList(full => emailList({...params, full}))
}

function jumpContent(email) {
  emailStore.contentData = {
    email: emailStore.toContentEmail(email),
    delType: 'logic',
    showStar: true,
    showReply: true,
    showUnread: true
  }
  router.push({name: 'content', params: {mailbox: 'folder'}})
}

function addStar(email) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}
</script>
