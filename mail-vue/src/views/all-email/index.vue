<template>
  <div class="email-list-box">
    <emailScroll ref="sysEmailScroll"
                 :get-email-list="getEmailList"
                 :email-delete="allEmailDelete"
                 :star-add="starAdd"
                 :star-cancel="starCancel"
                 :show-star="false"
                 show-user-info
                 show-status
                 actionLeft="4px"
                 :show-account-icon="false"
                 :time-sort="params.timeSort"
                                  @jump="jumpContent"
                 @refresh-success="onRefreshSuccess"
                 @right-search="rightSearch"
                 :search-params="allEmailStore.searchParams"
                 :type="'all-email'"

    >
      <template #first>
        <ActionTip :label="t('clearEmail')">
          <button type="button" class="clear-mail-button" :aria-label="t('clearEmail')" @click="openBathDelete"><Icon icon="fluent:broom-sparkle-16-regular" width="20" height="20"/></button>
        </ActionTip>
      </template>
    </emailScroll>
    <el-dialog v-model="showBathDelete" :title="$t('clearEmail')" width="min(440px, calc(100vw - 32px))"
               @closed="closedClear">
      <div class="clear-email">
        <el-input v-model="clearParams.sendName" :placeholder="$t('sender')" @keyup.enter="batchDelete"/>
        <el-input v-model="clearParams.subject" :placeholder="$t('subject')" @keyup.enter="batchDelete"/>
        <el-input v-model="clearParams.sendEmail" :placeholder="$t('sendEmailAddress')" @keyup.enter="batchDelete"/>
        <el-input v-model="clearParams.toEmail" :placeholder="$t('toEmail')" @keyup.enter="batchDelete"/>
        <el-date-picker popper-class="my-date-picker"
                        v-model="clearTime"
                        type="daterange"
                        :teleported="false"
                        unlink-panels
                        :range-separator="t('to')"
                        size="default"
        />
        <div class="clear-button">
          <el-select v-model="clearParams.type" style="width: 200px">
            <el-option key="eq" :label="t('equal')" value="eq"/>
            <el-option key="left" :label="t('leading')" value="left"/>
            <el-option key="include" :label="t('include')" value="include"/>
          </el-select>
          <el-button :loading="clearLoading" type="primary" @click="batchDelete">{{ t('clear') }}</el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { settingConst, timeSortConst } from '@entity-const'
import type { AllEmailListDto, EmailBatchDeleteDto } from '@entity/dto/email'
import type {MailScroll} from '@/store/email'
import type {EmailRow} from '@/types/email'
import ActionTip from '@/components/email-scroll/action-tip.vue'
import {trimMailSearch} from '@/utils/mail-search'
import {starAdd, starCancel} from "@/request/star";
import emailScroll from "@/components/email-scroll/index.vue"
import {defineOptions, reactive, ref, watch, onMounted, onBeforeUnmount} from "vue";
import {useAllEmailStore} from "@/store/all-email";
import {useEmailStore} from "@/store/email";
import {
  allEmailList,
  allEmailDelete,
  allEmailBatchDelete,
  allEmailLatest
} from "@/request/all-email";
import {Icon} from "@iconify/vue";
import router from "@/router/index";
import {useI18n} from 'vue-i18n';
import {toUtc} from "@/utils/day";
import {sleep} from "@/utils/time-utils";
import {useSettingStore} from "@/store/setting";
import {allEmailWs, isAutoRefreshEnabled} from "@/websocket/client";

defineOptions({
  name: 'all-email'
})

const {t} = useI18n();
const emailStore = useEmailStore();
const allEmailStore = useAllEmailStore();
const settingStore = useSettingStore();
const clearTime = ref<[Date, Date] | null>(null)
const sysEmailScroll = ref<MailScroll | null>(null)
const showBathDelete = ref(false)
const clearLoading = ref(false)
let pullTimer: number | null = null

onMounted(() => {
  // 全部邮件实时：连共享 hub，含无人收件；重连后补拉
  allEmailWs.start({
    isEnabled: () => isAutoRefreshEnabled(settingStore.settings.autoRefresh),
    onMessage: () => schedulePullLatest(),
    onReconnect: () => schedulePullLatest(),
  });
})

onBeforeUnmount(() => {
  if (pullTimer) {
    window.clearTimeout(pullTimer)
    pullTimer = null
  }
  allEmailWs.stop()
})

watch(() => settingStore.settings.autoRefresh, () => {
  allEmailWs.sync()
})

function onRefreshSuccess() {
  allEmailWs.retryNow()
}

const params = reactive<Pick<AllEmailListDto, 'timeSort'>>({
  timeSort: timeSortConst.DESC,
})

const clearParams = reactive<EmailBatchDeleteDto>({
  subject: '',
  sendEmail: '',
  sendName: '',
  startTime: '',
  toEmail: '',
  endTime: '',
  type: 'eq',
})

function resetClearParams() {
  clearParams.subject = ''
  clearParams.sendEmail = ''
  clearParams.sendName = ''
  clearParams.startTime = ''
  clearParams.toEmail = ''
  clearParams.endTime = ''
}

function closedClear() {
  resetClearParams()
  clearParams.type = 'eq'
  clearParams.endTime = ''
  clearTime.value = null
}

watch(
  () => allEmailStore.searchParams,
  () => {
    sysEmailScroll.value?.refreshList?.()
  },
  {deep: true}
)

function openBathDelete() {
  showBathDelete.value = true
}

function batchDelete() {

  if (clearLoading.value) return

  if (clearTime.value) {
    clearParams.startTime = toUtc(clearTime.value[0]).format("YYYY-MM-DD HH:mm:ss")
    clearParams.endTime = toUtc(clearTime.value[1]).add(1, 'day').format("YYYY-MM-DD HH:mm:ss")
  }

  if (!clearParams.sendEmail && !clearParams.sendName && !clearParams.subject && !clearParams.toEmail && !clearTime.value) {
    showBathDelete.value = false
    return
  }

  ElMessageBox.confirm(
      t('delAllConfirm'),
      {
        confirmButtonText: t('confirm'),
        cancelButtonText: t('cancel'),
        type: 'warning',
      }
  ).then(() => {
    clearLoading.value = true

    allEmailBatchDelete(clearParams).then(() => {
      ElMessage({
        message: t('clearSuccess'),
        type: "success",
        plain: true
      })
      resetClearParams()
      sysEmailScroll.value?.refreshList();
    }).finally(() => {
      clearLoading.value = false
    })
  })
}

function rightSearch(type: string, value: string) {
  const typeMap: Record<string, string> = {name: 'sender', user: 'user', account: 'account', subject: 'subject'}
  allEmailStore.setSearchParams({
    text: trimMailSearch(value),
    type: typeMap[type] || 'subject',
    startDate: '',
    endDate: '',
  })
}

function jumpContent(email: EmailRow) {
  emailStore.contentData.email = { ...email }
  emailStore.contentData.delType = 'physics'
  emailStore.contentData.showStar = false
  emailStore.contentData.showReply = false
  router.push({name: 'content', params: {mailbox: 'all-mail'}})
}


function getEmailList(emailId: number, size: number) {
  const search = allEmailStore.searchParams
  return allEmailList({
    emailId,
    size,
    timeSort: params.timeSort,
    type: search.status || 'all',
    text: search.text,
    searchType: search.type,
    startDate: search.startDate,
    endDate: search.endDate,
  })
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
  const latestId = sysEmailScroll.value?.latestEmail?.emailId

  if (!latestId && latestId !== 0) {
    return
  }

  if (sysEmailScroll.value?.firstLoad) {
    return
  }

  const search = allEmailStore.searchParams
  if (search.text || search.startDate || search.endDate || (search.status && search.status !== 'all' && search.status !== 'receive')) {
    return
  }

  try {
    const curTimeSort = params.timeSort
    const curStatus = search.status
    const list = await allEmailLatest(latestId)

    if (list.length === 0) {
      return
    }

    if (params.timeSort !== curTimeSort || allEmailStore.searchParams.status !== curStatus) {
      return
    }

    for (let email of list) {
      sysEmailScroll.value?.addItem(email)
      await sleep(50)
    }
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && (e.code === 401 || e.code === 403)) {
      settingStore.settings.autoRefresh = settingConst.autoRefresh.CLOSE;
      allEmailWs.sync();
    }
    console.error(e)
  }
}

</script>
<style>

@media (max-width: 767px) {
  .my-date-picker .el-picker-panel__body {
    min-width: auto;

  }

  .my-date-picker::after {
    content: "";
    position: absolute; /* 脱离文档流，不会撑开 */
    left: 0;
    right: 0;
    height: 20px;
    background: transparent; /* 方便看效果 */
  }

  .my-date-picker .el-date-range-picker__content {
    width: 100%;
  }

  .my-date-picker.el-date-range-picker {
    width: 300px;
  }

  .el-tooltip .el-picker_popper {
    padding-bottom: 200px;
  }

  .my-date-picker .el-date-range-picker__content.is-left {
    border-right: 0;
  }
}

</style>
<style scoped lang="scss">
.email-list-box {
  height: 100%;
  width: 100%;
  overflow: hidden;
}


.clear-email {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.clear-button {
  display: flex;
  align-items: center;
  gap: 16px;

  .el-button {
    width: 100%;
  }
}

:deep(.el-date-editor.el-input__wrapper) {
  width: 100%;
}

.clear-mail-button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; color: var(--mail-muted); cursor: pointer; }
.clear-mail-button:hover { background: var(--mail-hover); color: var(--mail-accent); }
</style>
