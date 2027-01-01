<template>
  <emailScroll ref="scroll"
               :search-params="search.searchParams"
               :allow-star="false"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               @jump="jumpContent"
               actionLeft="6px"
               :show-account-icon="false"
               :show-first-loading="false"
               :showStar="false"
               @delete-draft="deleteDraft"
               :type="'draft'"
  >
    <template #name="props">
      <span v-if="props.email.receiveEmail?.length || (search.searchParams.text && ['sender', 'senderAddress'].includes(search.searchParams.type))"
            class="send-email" v-html="props.email.nameHtml"></span>
      <span v-else class="send-email">({{ $t('noRecipient') }})</span>
    </template>
    <template #subject="props">
      <span v-if="props.email.subject" v-html="props.email.subjectHtml"></span>
      <span v-else>({{ $t('noSubject') }})</span>
    </template>
  </emailScroll>
</template>

<script setup>
import emailScroll from "@/components/email-scroll/index.vue"
import {emailDelete} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {defineOptions, ref, watch, toRaw} from "vue";
import {useUiStore} from "@/store/ui.js";
import {useWriterStore} from "@/store/writer.js";
import {useEmailStore} from '@/store/email.js'
import {userDraftStore} from "@/store/draft.js";
import db from "@/db/db.js"

defineOptions({
  name: 'draft'
})

const draftStore = userDraftStore();
const search = useEmailStore().mailboxSearch('draft')
const uiStore = useUiStore();
const writerStore = useWriterStore();
const scroll = ref({})

watch(() => draftStore.setDraft, async () => {

  const draft = toRaw(draftStore.setDraft)
  const draftId = draft.draftId
  const attachments = toRaw(draftStore.setDraft.attachments)

  delete draft.draftId
  delete draft.attachments

  if (!draft.content && !draft.subject && !(draft.receiveEmail.length > 0)) {
    await db.value.draft.delete(draftId);
    await db.value.att.delete(draftId);
    draftStore.refreshList++
    return;
  }

  await db.value.draft.update(draftId, draft);
  await db.value.att.update(draftId, {attachments: attachments});
  draftStore.refreshList++
}, {
  deep: true
})

watch([() => draftStore.refreshList, () => search.searchParams], () => {
  scroll.value.refreshList()
})

async function getEmailList() {
  const {type, text, startDate, endDate} = search.searchParams
  const keyword = text.trim().toLowerCase()
  // 草稿和搜索日期均为 UTC，直接按 createTime 索引限定范围。
  const drafts = db.value.draft
  let query
  if (startDate && endDate) query = drafts.where('createTime').between(startDate, endDate, true, true)
  else if (startDate) query = drafts.where('createTime').aboveOrEqual(startDate)
  else if (endDate) query = drafts.where('createTime').belowOrEqual(endDate)
  else query = drafts.orderBy('createTime')

  if (keyword) {
    const matches = value => String(value ?? '').toLowerCase().includes(keyword)
    query = query.filter(draft => {
      switch (type) {
        case 'sender': return matches(draft.name)
        case 'senderAddress': return matches(draft.sendEmail)
        case 'recipientAddress': return draft.receiveEmail?.some(matches) ?? false
        case 'content': {
          if (draft.text || !draft.content) return matches(draft.text)
          const template = document.createElement('template')
          template.innerHTML = draft.content
          return matches(template.content.textContent)
        }
        default: return matches(draft.subject)
      }
    })
  }
  const list = await query.reverse().toArray()
  return {list, total: list.length}
}

async function deleteDraft(draftIds) {
  await db.value.draft.bulkDelete(draftIds);
  draftStore.refreshList++
}

async function jumpContent(email) {
  const att = await db.value.att.get(email.draftId)
  email.attachments = att.attachments
  writerStore.startDraft(email)
}

</script>
<style>
.send-email {
  font-weight: normal;
}
</style>
