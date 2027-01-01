<template>
  <div class="email-container">
    <div class="header-actions">
      <el-checkbox
          v-model="checkAll"
          :indeterminate="isIndeterminate"
          :disabled="!visibleEmails.length || loading"
          @change="handleCheckAllChange"
      >
      </el-checkbox>
      <div class="header-left" :style="'padding-left:' + actionLeft">

        <Icon class="icon reload" icon="ion:reload" width="18" height="18" @click="refresh"/>
        <slot name="first"></slot>
        <ActionTip v-if="checkedEmailCount && canDelete" :label="t(type === 'trash' ? 'deletePermanently' : 'delete')">
          <Icon class="icon delete" icon="uiw:delete" width="16" height="16" @click="handleDelete"/>
        </ActionTip>
        <ActionTip v-if="showUnread && selectedReceivedIds.length" :label="t('markAsRead')">
          <Icon class="icon delete" icon="fluent:mail-read-20-regular" width="21" height="21" @click="handleRead"/>
        </ActionTip>
        <folder-menu v-if="checkedEmailCount && canMove" :folders="emailStore.folders" :moving="moving"
                     :current-id="selectedFolderId" :email-ids="getSelectedMailsIds()" @move="moveMessages($event, getSelectedMailsIds())" />
        <ActionTip v-if="type === 'trash' && checkedEmailCount" :label="t('restore')">
          <el-button link class="restore-button"
                     :aria-label="t('restore')" @click="restoreMail(getSelectedMailsIds())">
            <Icon icon="carbon:reset-alt" width="18" height="18" />
          </el-button>
        </ActionTip>
      </div>

      <div class="header-right">
        <span v-if="type === 'trash' && !firstLoad && settingStore.settings.trashCleanDays && settingStore.settings.trashCleanDays > 0" class="trash-cleanup-hint" :class="{ 'has-selection': checkedEmailCount }">
          {{ t('trashCleanupHint', { days: settingStore.settings.trashCleanDays }, settingStore.settings.trashCleanDays) }}
        </span>
        <span class="email-count" v-if="visibleTotal">{{ $t('emailCount', {total: visibleTotal}) }}</span>
        <ActionTip v-if="showAccountIcon" :label="t('mailboxList')">
          <Icon class="more-icon icon" width="16" height="16" icon="akar-icons:dot-grid-fill" @click="changeAccountShow"/>
        </ActionTip>
      </div>
    </div>

    <div ref="scroll" class="scroll">
      <UseVirtualList height="100%" ref="scrollbarRef"
                        @scroll="onScroll"
                        :list="list"
                        :options="{ itemHeight: itemHeight, overscan: 15 }"
                        class="virtual"
                        style="height: 100%"
                        v-if="!showLoading && visibleEmails.length > 0"
                        :key="keyCount"
        >
          <template #default="{ data: item, index }" >
            <div :class="['email-row', props.type, { 'right-checked': item.rightChecked }]"
                 :data-checked="item.checked"
                 @pointerenter="schedulePrefetch($event, item.emailId)"
                 @pointerleave="cancelPrefetch"
                 @pointerdown="cancelPrefetch"
                 @click="jumpDetails(item)"
                 v-if="!item.expand"
                 :key="props.type === 'draft' ? item.draftId : item.emailId"
                 @contextmenu="handleContextmenu($event, item)"
            >
              <el-checkbox :class=" props.type === 'all-email' ? 'all-email-checkbox' : 'checkbox'"
                           v-model="item.checked"
                           :disabled="!item.checked && isSelectMax"
                           @click.stop></el-checkbox>
              <div @click.stop="starChange(item)" class="pc-star" v-if="showStar">
                <Icon v-if="item.isStar === emailConst.isStar.YES" icon="fluent-color:star-16" width="20" height="20"/>
                <Icon v-else icon="solar:star-line-duotone" width="18" height="18"/>
              </div>
              <div v-if="!showStar"></div>
              <div class="title" :class="accountShow ? 'title-column' : 'title-column'">

                <div class="email-sender" :style=" (showStatus ? 'gap: 10px;' : '') + ((readState(item) === emailConst.unread.UNREAD && showUnread)  ? 'font-weight: bold' : '')">
                  <div class="email-status" v-if="showStatus">
                    <el-tooltip v-if="item.statusIcon" effect="dark" :content="item.statusIcon.content">
                      <Icon :icon="item.statusIcon.icon" :style="`color: ${item.statusIcon.color}`" width="20" height="20"/>
                    </el-tooltip>
                  </div>
                  <div v-else></div>
                  <span class="name">
                    <span>
                      <div class="unread" v-if="isMobile && (readState(item) === emailConst.unread.UNREAD && showUnread) "/>
                      <slot name="name" :email="item"><span v-html="item.nameHtml"></span></slot>
                    </span>
                    <span>
                      <Icon v-if="item.isStar === emailConst.isStar.YES" icon="fluent-color:star-16" width="18" height="18"/>
                    </span>
                  </span>
                  <span class="phone-time">{{ item.formatCreateTime }}</span>
                </div>
                <div>
                  <div class="email-text">
                    <span class="email-subject" :style="(readState(item) === emailConst.unread.UNREAD && showUnread)  ? 'font-weight: bold' : ''">
                      <div class="unread" v-if="!isMobile && (readState(item) === emailConst.unread.UNREAD && showUnread) "/>
                      <span v-if="item.code" class="code-tag" @click.stop="copyCode(item.code)">[{{ t('codeLabel') }}{{ item.code }}]</span>
                      <span class="subject-text">
                        <slot name="subject" :email="item" >
                          <span v-html="item.subjectHtml"></span>
                        </slot>
                      </span>
                    </span>
                    <span class="email-content" v-html="item.listHtml"></span>
                  </div>
                  <div class="user-info" v-if="showUserInfo">
                    <div class="user">
                      <span>
                        <Icon icon="mynaui:user" width="20" height="20"/>
                      </span>
                      <span v-html="item.userEmailHtml"></span>
                    </div>
                    <div class="account">
                      <span>
                        <Icon icon="mdi-light:email" width="20" height="20"/>
                      </span>
                      <span v-html="item.accountEmailHtml"></span>
                    </div>
                  </div>
                </div>
              </div>
              <div class="email-right" :style="showUserInfo ? 'align-self: start;':''">
                <span class="email-time" :style="(readState(item) === emailConst.unread.UNREAD && showUnread) ? 'font-weight: bold' : ''">{{ item.formatCreateTime }}</span>
              </div>
            </div>
            <skeletonBlock v-else-if="item.expand === 'loading'"
                           :rows="1"
                           :showStar="showStar"
                           :accountShow="accountShow"
                           :showStatus="showStatus"
                           :showUserInfo="showUserInfo"
                           :type="type"/>
            <div class="noLoading" v-else-if="item.expand === 'noMoreData'">
              <div>{{ $t('noMoreData') }}</div>
            </div>
          </template>
        </UseVirtualList>
      <skeletonBlock v-if="firstLoad && showFirstLoading"
                       :rows="20"
                       :showStar="showStar"
                       :accountShow="accountShow"
                       :showStatus="showStatus"
                       :showUserInfo="showUserInfo"
                       :type="type"/>
      <skeletonBlock v-if="showLoading"
                       :rows="skeletonRows"
                       :showStar="showStar"
                       :accountShow="accountShow"
                       :showStatus="showStatus"
                       :showUserInfo="showUserInfo"
                       :type="type"/>
      <div class="empty" v-if="noLoading && visibleEmails.length === 0 && !loading">
        <el-empty :image-size="isMobile ? 120 : undefined" :description="$t('noMessagesFound')"/>
      </div>
    </div>
    <el-dropdown
        ref="dropdownRef"
        @visible-change="visibleChange"
        :virtual-ref="triggerRef"
        :show-arrow="false"
        :popper-options="{
      modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
    }"
        virtual-triggering
        trigger="contextmenu"
        placement="bottom-start"
    >
      <template #dropdown>
        <el-dropdown-menu v-if="rightClickEmail" class="email-context-menu">
          <el-dropdown-item v-if="canReply" @click="openReply(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent-mdl2:reply" width="19" height="19"  />
                <span>{{t('reply')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="canReply" @click="openForward(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:arrow-up-right" width="19" height="19"  />
                <span>{{t('forward')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" @click="handleSearch('user', rightClickEmail.userEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="20" height="20" />
                <span>{{t('searchUser')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' " @click="handleSearch('account', rightClickEmail.toEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="20" height="20" />
                <span>{{t('searchEmail')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" :disabled="!rightClickEmail.subject?.trim()"
                            @click="handleSearch('subject', rightClickEmail.subject)">
            <div class="right-dropdown-item">
              <Icon icon="iconoir:search" width="20" height="20" />
              <span>{{ t('searchSubject') }}</span>
            </div>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' " @click="handleSearch('name', rightClickEmail.name)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="20" height="20" />
                <span>{{t('searchSender')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="type === 'trash'" @click="restoreMail([rightClickEmail.emailId])">
            <div class="right-dropdown-item">
              <Icon icon="carbon:reset-alt" width="20" height="20" />
              <span>{{ t('restore') }}</span>
            </div>
          </el-dropdown-item>
          <el-dropdown-item v-if="canDelete"
                            :divided="canReply || type === 'trash' || type === 'all-email'" @click="deleteMessages([rightClickEmail.emailId], 'delOneEmailConfirm')">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="uiw:delete" width="16" height="20" style="margin-left: 1px;margin-right: 3px" />
                <span>{{ t(type === 'trash' ? 'deletePermanently' : 'delete') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <li v-if="canToggleRead || canMove || showStar" role="separator" class="el-dropdown-menu__item--divided"></li>
          <el-dropdown-item v-if="canToggleRead" @click="toggleRead(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon :icon="isRead ? 'fluent:mail-unread-28-regular' : 'fluent:mail-read-20-regular'" width="20" height="20" />
                <span>{{ t(isRead ? 'markAsUnread' : 'markAsRead') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <folder-menu v-if="canMove && dropdownShow" :key="rightClickEmail.emailId" class="move-submenu" :folders="emailStore.folders"
                       placement="right-start" :current-id="currentFolder(rightClickEmail)" @move="moveFromMenu"
                       :email-ids="rightClickEmail.checked ? getSelectedMailsIds() : [rightClickEmail.emailId]"
                       @create="dropdownRef?.handleClose()">
            <button type="button" class="el-dropdown-menu__item right-dropdown-item move-trigger" :disabled="moving">
              <Icon icon="carbon:folder-move-to" width="19" height="19" />
              <span>{{ t('moveToFolder') }}</span>
              <Icon class="move-arrow" icon="bi:chevron-right" width="14" height="14" />
            </button>
          </folder-menu>
          <el-dropdown-item v-if="showStar" @click="starChange(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon v-if="rightClickEmail.isStar === emailConst.isStar.YES" icon="fluent-color:star-16" width="20" height="20"/>
                <Icon v-else icon="solar:star-line-duotone" width="19" height="19"/>
                <span>{{ t(rightClickEmail.isStar === emailConst.isStar.YES ? 'unstar' : 'star') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="rightClickEmail.code" @click="copyCode(rightClickEmail.code)" >
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent-color:clipboard-24" width="20" height="20" />
                <span>{{t('copyCode')}}</span>
              </div>
            </template>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import { emailConst, isDel, settingConst, timeSortConst } from '@entity-const'
import type { DropdownInstance } from 'element-plus'
import type {EmailPage, EmailRow, LatestEmail, ReadFlag, SearchParams} from '@/types/email'
import type {RemovalAction} from '@/store/email'
import type {ComponentPublicInstance, PropType} from 'vue'
import ActionTip from '@/components/email-scroll/action-tip.vue'
import {Icon} from "@iconify/vue";
import {useMailDetail} from '@/composables/useMailDetail'
import {useMailActions} from '@/composables/useMailActions'
import skeletonBlock from "@/components/email-scroll/skeleton/index.vue"
import {computed, onActivated, onDeactivated, reactive, ref, watch, nextTick, onMounted, onUnmounted } from "vue";
import {useAccountStore} from '@/store/account'
import FolderMenu from './folder-menu.vue'
import {useEmailStore} from "@/store/email";
import {useUiStore} from "@/store/ui";
import {useSettingStore} from "@/store/setting";
import {recipientNames} from '@/utils/mail-recipients'
import {sleep} from "@/utils/time-utils"
import {fromNow} from "@/utils/day";
import {useI18n} from "vue-i18n";
import {hasPerm} from '@/perm/perm'
import { UseVirtualList } from '@vueuse/components'
import { useEventListener, useScroll } from '@vueuse/core'

const props = defineProps({
  folderId: {type: Number, default: 0},
  getEmailList: {type: Function as PropType<(id: number, size: number, date?: string) => Promise<EmailPage>>, required: true},
  emailDelete: {type: Function as PropType<(ids: number[]) => Promise<unknown>>, required: true},
  emailRead: Function as PropType<(ids: number[], unread: ReadFlag) => Promise<unknown>>,
  starAdd: Function as PropType<(id: number) => Promise<unknown>>,
  starCancel: Function as PropType<(id: number) => Promise<unknown>>,
  cancelSuccess: Function as PropType<(email: EmailRow) => void>,
  starSuccess: Function as PropType<(email: EmailRow) => void>,
  actionLeft: {
    type: String,
    default: '0'
  },
  timeSort: {
    type: Number,
    default: timeSortConst.DESC,
  },
  showStatus: {
    type: Boolean,
    default: false
  },
  showAccountIcon: {
    type: Boolean,
    default: true,
  },
  showUserInfo: {
    type: Boolean,
    default: false
  },
  showStar: {
    type: Boolean,
    default: true
  },
  allowStar: {
    type: Boolean,
    default: true
  },
  type: {
    type: String,
    default: 'email'
  },
  showFirstLoading: {
    type: Boolean,
    default: true
  },
  showUnread: {
    type: Boolean,
    default: false
  },
  searchParams: {
    type: Object as PropType<SearchParams>,
    default: () => ({})
  }
})

const emit = defineEmits(['jump', 'refresh-before', 'refresh-success', 'delete-draft', 'right-search'])

const {t} = useI18n()
const settingStore = useSettingStore()
const uiStore = useUiStore();
const emailStore = useEmailStore();
const readDetail = useMailDetail()
const canReply = computed(() => ['email', 'send', 'folder', 'star'].includes(props.type))
const canDelete = computed(() => hasPerm(props.type === 'all-email' ? 'all-email:delete' : 'email:delete'))
const canMove = computed(() => ['email', 'send', 'folder', 'star'].includes(props.type))
const {changeMail, restoreMail, moveMessages, moving, readState, currentFolder, setReadState} = useMailActions()
const loading = ref(false);
const showLoading = computed(() => loading.value && props.type !== 'draft')
const followLoading = ref(false);
const noLoading = ref(false);
const emailList = reactive<EmailRow[]>([])

// 保留原列表和分页游标，删除失败时只需解除过滤。
function removesFromList(action?: RemovalAction) {
  if (props.type === 'draft') return false
  if (action === 'physics') return true
  if (props.type === 'trash') return action === 'trashDelete' || action === 'restore'
  return props.type !== 'all-email' && action === 'move'
}

const folderList = computed(() => ['email', 'send', 'folder'].includes(props.type))
const visibleEmails = computed(() => {
  const {pendingRemovals, pendingMoves} = emailStore
  if (props.type === 'draft' || (!pendingRemovals.size && !pendingMoves.size)) return emailList
  return emailList.filter(item => {
    if (removesFromList(pendingRemovals.get(item.emailId))) return false
    const target = pendingMoves.get(item.emailId)
    return target === undefined || !folderList.value || target === props.folderId
  })
})
const selectedFolderId = computed(() => {
  if (props.type !== 'star') return props.folderId
  const selected = visibleEmails.value.filter(item => item.checked)
  const id = selected.length && currentFolder(selected[0])
  return id && selected.every(item => currentFolder(item) === id) ? id : 0
})
const expandList = reactive<{emailId: number; expand: 'loading' | 'noMoreData'}[]>([])
const total = ref(0);
const visibleTotal = computed(() => Math.max(0, total.value - (emailList.length - visibleEmails.value.length)))
const checkAll = ref(false);
const isIndeterminate = ref(false);
const scroll = ref(null)
const firstLoad = ref(true)
let scrollTop = 0
const latestEmail = ref<LatestEmail>()
const scrollbarRef = ref<(ComponentPublicInstance & {scrollTo(index: number): void}) | null>(null)
// iPad can report a Mac platform when requesting desktop websites.
const isMacOS = /Mac/.test(navigator.platform) && navigator.maxTouchPoints <= 1
let reqLock = false
const changesDuringQuery = new Map<number, Partial<EmailRow>>()
let refreshPending = false
let isMobile = ref(innerWidth < 1367)
let skeletonRows = 0
const timePaddingRight = ref('');
const keyCount = ref(0);
const dropdownRef = ref<DropdownInstance | null>(null);
const dropdownCloseLock = ref(false);
const dropdownShow = ref(false);
const rightClickEmail = ref<EmailRow | null>(null);
const canToggleRead = computed(() => props.showUnread && rightClickEmail.value?.type === emailConst.type.RECEIVE)
const selectedReceivedIds = computed(() => visibleEmails.value.filter(item => item.checked && item.type === emailConst.type.RECEIVE).map(item => item.emailId))
const isRead = computed(() => rightClickEmail.value && readState(rightClickEmail.value) === emailConst.unread.READ)
const MAX_SELECT_COUNT = 95;
const checkedEmailCount = ref(0);
const isSelectMax = computed(() => checkedEmailCount.value >= MAX_SELECT_COUNT);
let timer: ReturnType<typeof setInterval> | undefined
const position = ref(
    DOMRect.fromRect({
      x: 0,
      y: 0,
    })
)

const triggerRef = ref({
  getBoundingClientRect() {
    return position.value;
  }
})

const queryParam = reactive({
  size: 50
});

defineExpose({
  refreshList,
  deleteEmail,
  addItem,
  handleList,
  emailList,
  firstLoad,
  loading,
  latestEmail,
  noLoading,
  total
})

onActivated(() => {
  requestAnimationFrame(() => {
    const index = scrollTop / itemHeight.value
    scrollbarRef.value?.scrollTo(index);
  })
})

onMounted(() => {
  timer = setInterval(() => {
    emailList.forEach(email => {
      email.formatCreateTime = fromNow(email.createTime);
    })
  }, 1000 * 60);
})

onUnmounted(() => {
  clearInterval(timer)
})

getEmailList()

useEventListener(window, 'resize', () => {
  isMobile.value = innerWidth < 1367
})

function onScroll(e: Event) {
  if (e.target instanceof Element) scrollTop = e.target.scrollTop;
}

const { arrivedState } = useScroll(() => scrollbarRef.value?.$el as HTMLElement | undefined, {
  offset: { bottom: isMobile.value ? 2200 : 1500 }
})


const list = computed(() => {
  return [...visibleEmails.value, ...expandList]
})

const itemHeight = computed(() => {
    if (props.type === 'all-email') {
      return isMobile.value ? 132 : 65;
    } else  {
      return isMobile.value ? 83 : 48;
    }
})

watch(() => visibleEmails.value.length, () => {
  updateHasScrollbar();
})

watch(scrollbarRef, () => {
  updateHasScrollbar();
})

// 强制刷新 (itemHeight 更改后虚拟滚动列表不会自己更新)
watch(itemHeight, () => {
  keyCount.value ++
})

watch(followLoading, (isFollowLoading) => {
  if (isFollowLoading) {
    expandList.push({
      emailId: 0,
      expand: 'loading'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'loading')
    expandList.splice(index, 1);
  }
});

watch(noLoading, (isNoLoading) => {
  if (isNoLoading) {
    expandList.push({
      emailId: 0,
      expand: 'noMoreData'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'noMoreData')
    expandList.splice(index, 1);
  }
})


// 监听是否到达底部
watch(() => arrivedState.bottom, (isBottom) => {
  if (isBottom && !loading.value) {
    loadData();
  }
});

watch(
    () => visibleEmails.value.map(item => item.checked),
    () => {
      updateCheckStatus();
    },
    {deep: true}
);


// KeepAlive 缓存的列表同时接收操作事件，各自根据邮件是否仍应显示来更新。
watch(() => emailStore.mailChange, change => {
  if (!change || props.type === 'draft') return
  const {action, ids} = change
  if (action === 'read' || action === 'moveToFolder') {
    // 刷新或搜索的旧响应可能晚于操作成功返回。
    if (reqLock) {
      const patch = action === 'read' ? {unread: change.unread} : {folderId: change.folderId}
      for (const id of ids) changesDuringQuery.set(id, {...changesDuringQuery.get(id), ...patch})
    }
    if (action === 'read') return
  }
  if (action === 'moveToFolder') {
    // 文件夹归属已同步到缓存，移动不改变星标列表的成员和顺序。
    if (props.type === 'star') {
      for (const item of emailList) {
        if (item.checked && ids.includes(item.emailId)) item.checked = false
      }
      return
    }
    if (!folderList.value) return
    if (props.folderId === change.folderId) {
      refreshList()
    } else if (reqLock || emailList.some(item => ids.includes(item.emailId))) {
      deleteEmail(ids)
    }
    return
  }
  if (removesFromList(action)) {
    deleteEmail(ids)
  } else if (props.type === 'all-email') {
    // 回收站删除可能是逻辑删除或物理删除，重新查询以获取正确的标记和总数。
    if (action === 'trashDelete') refreshList()
  } else if (action === 'restore' || (props.type === 'trash' && action === 'move')) {
    refreshList()
  }
}, {flush: 'sync'})

useEventListener(window, 'wheel', () => {
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
  }
})

async function openReply(email: EmailRow) {
  const detail = await readDetail(email.emailId)
  if (detail) uiStore.writerRef?.openReply(detail)
}

async function openForward(email: EmailRow) {
  const detail = await readDetail(email.emailId)
  if (detail) uiStore.writerRef?.openForward(detail)
}

function visibleChange(e: boolean) {
  dropdownShow.value = e;
  dropdownCloseLock.value = true;
  setTimeout(() => {
    dropdownCloseLock.value = false;
  },1500)

  if (!e && rightClickEmail.value?.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }
}

const handleContextmenu = (event: MouseEvent, email: EmailRow) => {

  if (props.type === 'draft') {
    return
  }

  if (rightClickEmail.value?.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }

  const { clientX, clientY } = event
  position.value = DOMRect.fromRect({
    x: clientX,
    y: clientY,
  })
  event.preventDefault();
  dropdownRef.value?.handleOpen();

  rightClickEmail.value = email;
  rightClickEmail.value.rightChecked = true
}

function updateHasScrollbar() {
  nextTick(() => {

    if (isMacOS) {
      timePaddingRight.value = '15px'
      return
    }

    const doc = document.querySelector('.virtual');
    if (doc) {
      if (doc.scrollHeight > doc.clientHeight) {
        timePaddingRight.value = '6px';
      } else {
        timePaddingRight.value = '15px'
      }
    }
  })
}

function getSkeletonRows() {
  if (emailList.length > 20) return skeletonRows = 20
  if (emailList.length === 0) return skeletonRows = 1
  skeletonRows = emailList.length
}

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === settingConst.manyEmail.OPEN
})

async function starChange(email: EmailRow) {
  if (!props.starAdd || !props.starCancel) return
  const previous = email.isStar
  const adding = previous !== emailConst.isStar.YES
  if (adding && !props.allowStar) return
  const isStar = adding ? emailConst.isStar.YES : emailConst.isStar.NO
  email.isStar = isStar
  try {
    await (adding ? props.starAdd(email.emailId) : props.starCancel(email.emailId))
  } catch (error) {
    email.isStar = previous
    console.error(error)
    return
  }
  emailStore.updateCachedEmail(email.emailId, {isStar})
  if (adding) props.starSuccess?.(email)
  else props.cancelSuccess?.(email)
}

function changeAccountShow() {
  uiStore.accountShow = !uiStore.accountShow;
}

function handleRead() {
  return markRead(selectedReceivedIds.value, emailConst.unread.READ)
}

function toggleRead(email: EmailRow) {
  const unread = readState(email) === emailConst.unread.READ ? emailConst.unread.UNREAD : emailConst.unread.READ
  return markRead([email.emailId], unread)
}

async function markRead(ids: number[], unread: ReadFlag) {
  if (!props.emailRead) return
  const selected = visibleEmails.value.filter(item => item.checked && ids.includes(item.emailId))
  for (const item of selected) item.checked = false
  if (!await setReadState(ids, unread, props.emailRead)) {
    for (const item of selected) item.checked = true
  }
}

function moveFromMenu(folderId: number) {
  if (!rightClickEmail.value) return
  const {emailId} = rightClickEmail.value
  dropdownRef.value?.handleClose()
  return moveMessages(folderId, [emailId])
}

// 右键和批量删除共用此入口。普通邮件直接移入回收站，回收站和全部邮件需要确认。
function deleteMessages(ids: number[], confirmKey?: string) {
  if (props.type === 'all-email') return changeMail('physics', ids, props.emailDelete, confirmKey)
  if (props.type === 'trash') return changeMail('trashDelete', ids, props.emailDelete, 'trashDeleteConfirm')
  return changeMail('move', ids, props.emailDelete)
}

function handleSearch(type: string, value?: string | null) {
  emit('right-search', type, value ?? '');
}

async function copyCode(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true
    })
  }
}

// 草稿保存在本地，按草稿 ID 交给父组件删除。
function handleDelete() {
  if (props.type === 'draft') {
    const draftIds = getSelectedDraftsIds()
    ElMessageBox.confirm(t('delEmailsConfirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    }).then(() => emit('delete-draft', draftIds)).catch(() => {})
    return
  }
  return deleteMessages(getSelectedMailsIds(), 'delEmailsConfirm')
}

// 从当前列表移除命中的行。多个列表收到相同的 ID，只按实际移除数扣减总数。
function deleteEmail(emailIds: number[]) {
  const before = emailList.length
  for (let i = emailList.length - 1; i >= 0; i--) {
    if (emailIds.includes(emailList[i].emailId)) emailList.splice(i, 1)
  }
  if (total.value) total.value = Math.max(0, total.value - (before - emailList.length))
  if (reqLock) refreshPending = true
  if (emailList.length < queryParam.size && !noLoading.value) {
    getEmailList()
  }
}

function addItem(email: EmailRow) {
  if (props.type === 'star') {
    const filters = emailStore.mailboxSearches.star
    if (filters?.text || filters?.startDate || filters?.endDate) {
      refreshList()
      return false
    }
  }

  const existIndex = emailList.findIndex(item => item.emailId === email.emailId)

  if (existIndex > -1) {
    return false;
  }

  // 同一封邮件在不同列表中的搜索条件可能不同。
  email = {...email}
  email.formatCreateTime = fromNow(email.createTime);
  if (latestEmail.value && email.emailId > latestEmail.value.emailId) {
    latestEmail.value.emailId = email.emailId
  }

  if (props.timeSort === timeSortConst.ASC) {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }

    total.value++
    return true;
  }


  const index = emailList.findIndex(item => item.emailId < email.emailId)

  if (index !== -1) {
    handleList([email]);
    emailList.splice(index, 0, email);
  } else {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }
  }

  total.value++
  return true;
}

function handleCheckAllChange(val: boolean | string | number) {
  if (val) {
    let count = 0;
    visibleEmails.value.forEach(item => {
      if (count < MAX_SELECT_COUNT) {
        item.checked = true;
        count++;
      } else {
        item.checked = false;
      }
    });
  } else {
    visibleEmails.value.forEach(item => item.checked = false);
  }
  isIndeterminate.value = false;
}

// 获取选中的邮件列表id
function getSelectedMailsIds() {
  return visibleEmails.value.filter(item => item.checked).map(item => item.emailId);
}

function getSelectedDraftsIds() {
  return visibleEmails.value.filter(item => item.checked).map(item => item.draftId);
}

function updateCheckStatus() {
  const checkedCount = visibleEmails.value.filter(item => item.checked).length;
  checkedEmailCount.value = checkedCount;
  const atMax = checkedCount >= MAX_SELECT_COUNT;
  checkAll.value = visibleEmails.value.length > 0 && (checkedCount === visibleEmails.value.length || atMax);
  isIndeterminate.value = checkedCount > 0 && !checkAll.value;
}

function toggleRowChecked(email: EmailRow) {
  if (!email.checked && isSelectMax.value) {
    return
  }
  email.checked = !email.checked
}

let hoverTimer: ReturnType<typeof setTimeout> | undefined
function cancelPrefetch() {
  clearTimeout(hoverTimer)
}

function schedulePrefetch(event: PointerEvent, id: number) {
  cancelPrefetch()
  if (event.pointerType !== 'mouse' || !id || props.type === 'draft') return
  const row = event.currentTarget
  if (!(row instanceof Element)) return
  const admin = props.type === 'all-email'
  hoverTimer = setTimeout(() => {
    if (!row.isConnected || !row.matches(':hover') || checkedEmailCount.value || dropdownShow.value) return
    if (!emailStore.cachedDetail(id, admin)) emailStore.loadDetail(id, admin, true).catch(() => {})
  }, 120)
}

watch(() => useAccountStore().currentAccountId, cancelPrefetch, {flush: 'sync'})
onDeactivated(cancelPrefetch)
onUnmounted(cancelPrefetch)

function jumpDetails(email: EmailRow) {
  cancelPrefetch()

  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
    return;
  }

  if (!dropdownCloseLock.value) {
    const sel = window.getSelection();
    if (sel?.toString().trim()) {
      return
    }
  }

  if (checkedEmailCount.value > 0) {
    toggleRowChecked(email)
    return
  }

  emit('jump', email)
}


function getEmailList(refresh = false) {

  if (reqLock) return Promise.resolve(false);

  let emailId = emailList.at(-1)?.emailId ?? 0;

  reqLock = true

  if (!refresh) {

    if (loading.value || noLoading.value) {
      reqLock = false
      return Promise.resolve(false)
    }

  } else {
    getSkeletonRows()
    emailId = 0
    loading.value = true
    scrollTop = 0
  }

  if (emailList.length === 0) {
    loading.value = true
  } else {
    followLoading.value = !refresh;
  }
  let start = Date.now();

  // 回收站按创建时间和 ID 翻页。刷新时清空两个游标，从最新一页开始。
  return props.getEmailList(emailId, queryParam.size, emailId ? emailList.at(-1)?.createTime : undefined).then(async data => {
    let end = Date.now();
    let duration = end - start;
    if (props.type !== 'draft' && duration < 300 && !emailId) {
        await sleep(300 - duration)
    }
    firstLoad.value = false

    let list = data.list.map(item => ({
      ...item,
      ...changesDuringQuery.get(item.emailId),
      checked: false
    }));


    if (refresh) {
      emailList.length = 0
    }

    if (!emailId) {
      latestEmail.value = data.latestEmail
      total.value = data.total ?? list.length
    }

    handleList(list);
    emailList.push(...list);
    if (refresh) scrollbarRef.value?.scrollTo(0);

    noLoading.value = props.type === 'draft' || data.list.length < queryParam.size;
    followLoading.value = !noLoading.value;

    return true;
  }).finally(() => {
    changesDuringQuery.clear()
    loading.value = false
    reqLock = false
    // 请求期间可能已发生删除或恢复。等旧请求结束后合并刷新，避免旧结果覆盖最新状态。
    if (refreshPending) {
      refreshPending = false
      refreshList()
    }
  })
}

function handleList(list: EmailRow[]) {
  list.forEach(email => {
    email.formatCreateTime = fromNow(email.createTime);
    const statusIconMap: Record<number, EmailRow["statusIcon"]> = {
      [emailConst.status.RECEIVE]: { icon: 'ic:round-mark-email-read', color: '#51C76B', content: t('received') },
      [emailConst.status.SENT]: { icon: 'bi:send-arrow-up-fill',  color: '#51C76B', content: t('sent') },
      [emailConst.status.DELIVERED]: { icon: 'bi:send-check-fill',     color: '#51C76B', content: t('delivered') },
      [emailConst.status.BOUNCED]: { icon: 'bi:send-x-fill',         color: '#F56C6C', content: t('bounced') },
      [emailConst.status.FAILED]: { icon: 'bi:send-x-fill',         color: '#F56C6C', content: t('bounced') },
      [emailConst.status.COMPLAINED]: { icon: 'bi:send-exclamation-fill', color: '#FBBD08', content: t('complained') },
      [emailConst.status.DELAYED]: { icon: 'bi:send-arrow-up-fill',  color: '#FBBD08', content: t('delayed') },
      [emailConst.status.NOONE]: { icon: 'ic:round-mark-email-read', color: '#FBBD08', content: t('noRecipient') },
    };

    if (email.type === emailConst.type.SEND) email.unread = emailConst.unread.READ
    email.statusIcon = email.status == null ? undefined : statusIconMap[email.status];
    if (props.type === 'all-email' && email.isDel === isDel.DELETE && email.statusIcon) {
      email.statusIcon.color = 'var(--el-color-info)'
      email.statusIcon.content = t('deletedMailStatus', {status: email.statusIcon.content})
    }
    applyHighlight(email);
  })
}

const highlightField = computed(() => props.searchParams.text?.trim() ? props.searchParams.type : '')

function applyHighlight(email: EmailRow) {
  const field = highlightField.value
  const draft = props.type === 'draft'
  if (props.type === 'send' && field !== 'recipientAddress') {
    email.nameHtml = renderHighlight(recipientNames(email), 'recipientName')
  } else if (field === 'senderAddress') {
    email.nameHtml = renderHighlight(email.sendEmail, 'senderAddress')
  } else if (draft && field !== 'sender') {
    email.nameHtml = renderHighlight(email.receiveEmail?.join(','), 'recipientAddress')
  } else if (field === 'recipientAddress') {
    email.nameHtml = renderHighlight(email.toEmail, 'recipientAddress')
  } else {
    email.nameHtml = renderHighlight(email.name, 'sender')
  }
  email.subjectHtml = renderHighlight(email.subject, 'subject')
  email.listHtml = renderHighlight(draft ? email.text : email.summary, 'content')
  email.userEmailHtml = renderHighlight(email.userEmail, 'user')
  email.accountEmailHtml = renderHighlight(email.type === emailConst.type.RECEIVE ? email.toEmail : email.sendEmail, 'account')
}

watch([() => props.searchParams.text, () => props.searchParams.type], () => {
  emailList.forEach(applyHighlight);
})

function refresh() {
  emit('refresh-before')
  checkAll.value = false;
  isIndeterminate.value = false;
  getEmailList(true).then(ok => {
    if (ok) emit('refresh-success')
  }).catch(() => {})
}

function refreshList() {
  if (reqLock) {
    refreshPending = true
    return
  }
  checkAll.value = false;
  isIndeterminate.value = false;
  getEmailList(true);
}

function loadData() {
  getEmailList()
}


function escapeHtml(value: unknown) {
  return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
}

function renderHighlight(value: unknown, field: string) {
  const text = value == null ? '' : String(value)
  if (!text) return '\u200B'
  const keyword = field === highlightField.value && props.searchParams.text?.trim()
  if (!keyword) return escapeHtml(text)
  const pattern = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  let html = ''
  let lastIndex = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    html += escapeHtml(text.slice(lastIndex, index))
    html += `<mark class="search-hit">${escapeHtml(match[0])}</mark>`
    lastIndex = index + match[0].length
  }
  html += escapeHtml(text.slice(lastIndex))
  return html
}

</script>
<style lang="scss" scoped>
:deep(.search-hit) {
  background-color: var(--search-hit-background);
  color: inherit;
  padding: 0;
  border-radius: 2px;
}


.email-container {
  display: grid;
  grid-template-rows: auto 1fr;
  padding: 0;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  height: 100%;
}

.scroll {
  margin: 0;
  height: 100%;
  overflow: hidden;

  .virtual {
    will-change: scroll-position;
  }

  .empty {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    width: 100%;
  }

  .noLoading {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 15px 0 0 0;
    color: var(--secondary-text-color);
  }

  .follow-loading {
    height: 60px;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .loading {
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--loadding-background);
    height: 100%;
    width: 100%;
    position: absolute;
    z-index: 1;
    top: 0;
    left: 0;
  }

  .loading-show {
    transition: all 200ms ease 200ms;
    opacity: 1;
  }

  .loading-hide {
    pointer-events: none;
    transition: var(--loading-hide-transition);
    opacity: 0;
  }
}

:deep(.email-row) {
  display: flex;
  padding: 8px 0;
  justify-content: space-between;
  box-shadow: var(--header-actions-border);
  cursor: pointer;
  align-items: center;
  position: relative;
  transition: background 0.15s ease-in-out, box-shadow 0.15s ease-in-out;
  height: 48px;
  @media (max-width: 1366px) {
    height: 83px;
  }

  @media (pointer: coarse) {
    /* 触屏 */
    user-select: none;
  }
  &.all-email {
    height: 65px;
    .email-status {
      align-self: start;
    }
    @media (max-width: 1366px) {
      height: 132px;
    }
  }
  .user-info {
    display: flex;
    flex-wrap: wrap;
    column-gap: 10px;
    margin-top: 5px;
    margin-bottom: 2px;
    color: var(--email-scroll-content-color);
    @media (max-width: 1366px) {
      flex-direction: column;
    }

    .user, .account {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      transition: all 300ms;
      line-height: 12px;
      max-width: 300px;
      min-width: 0;

      @media (max-width: 1223px) {
        max-width: 280px;
      }

      span:first-child {
        position: relative;
      }

      span:last-child {
        margin-left: 5px;
        position: relative;
        bottom: 5px;
      }
    }
  }

  .checkbox,
  .all-email-checkbox {
    display: flex;
    box-sizing: border-box;
    width: var(--mail-checkbox-width);
    padding-left: 15px;
    padding-right: 20px;
    justify-content: center;
  }

  .all-email-checkbox {
    @media (min-width: 1367px) {
      justify-content: start;
      height: 100%;
      align-self: start;
      padding-bottom: 30px;
    }
  }

  @media (min-width: 1367px) {
    // 没有星标的列表补上星标列宽度，让主题列与收件箱对齐。
    &.draft .title,
    &.all-email .title {
      grid-template-columns: calc(var(--mail-sender-width) + var(--mail-star-width)) 1fr;
    }
  }

  .title-column {
    @media (max-width: 1366px) {
      grid-template-columns: 1fr !important;
      gap: 4px !important;
    }
  }

  .title {
    flex: 1;
    display: grid;
    grid-template-columns: var(--mail-sender-width) 1fr;
    @media (max-width: 1366px) {
      padding-right: 15px;
    }
    @media (max-width: 1366px) {
      grid-template-columns: 1fr;
      gap: 4px;
    }

    .email-sender {
      color: var(--el-text-color-primary);
      display: grid;
      grid-template-columns: auto 1fr auto;

      .email-status {
        display: flex;
        align-items: center;
      }

      .name {
        display: grid;
        gap: 5px;
        grid-template-columns: auto 1fr;

        > span:last-child {
          display: flex;
          align-items: center;
        }

        @media (min-width: 1366px) {
          grid-template-columns: 1fr;
          > span:last-child {
            display: none;
          }
        }

        > span:first-child {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .name-skeleton {
          width: 150px;
          height: 1rem;
          @media (max-width: 767px) {
            width: 130px;
          }
        }
      }

      .phone-time {
        font-weight: normal;
        font-size: 12px;
        @media (min-width: 1367px) {
          display: none;
        }
      }
    }

    .email-text-skeleton {
      .text-skeleton-one {
        width: 80%;
        height: 16px;
        @media (max-width: 1366px) {
          width: 40%;
        }
        @media (max-width: 767px) {
          width: 70%;
        }
      }

      .text-skeleton-two {
        width: min(300px, 100%);
        height: 16px;
        @media (min-width: 1367px) {
          display: none;
        }
        @media (max-width: 1366px) {
          width: 100%;
        }
      }
    }

    .email-text {
      display: grid;
      grid-template-columns: auto 1fr;
      @media (max-width: 1366px) {
        grid-template-columns: 1fr;
      }

      .email-subject {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow: hidden;
        white-space: nowrap;
        min-width: 0;
        @media (min-width: 1367px) {
          padding-left: var(--mail-subject-padding);
        }
      }

      .code-tag {
        flex: 0 0 auto;
        max-width: 170px;
        height: 20px;
        line-height: 20px;
        font-size: 14px;
        color: var(--el-text-color-primary);
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        cursor: pointer;
      }

      .subject-text {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        min-width: 0;
      }

      .email-content {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        padding-left: 10px;
        color: var(--email-scroll-content-color);
        @media (max-width: 1366px) {
          padding-left: 0;
          margin-top: 0;
        }
      }
    }
  }


  .email-right {
    text-align: right;
    font-size: 12px;
    white-space: nowrap;
    display: flex;
    padding-left: 15px;
    align-items: center;
    @media (max-width: 1366px) {
      display: none;
    }
  }

  .email-right-skeleton {
    @media (max-width: 1366px) {
      display: none;
    }
  }

  &:hover {
    background-color: var(--email-hover-background);
    z-index: 0;
  }

  &.right-checked,
  &.right-checked:hover {
    background-color: var(--email-right-click-background);
  }

  &[data-checked="true"],
  &[data-checked="true"]:hover,
  &.right-checked[data-checked="true"],
  &.right-checked[data-checked="true"]:hover {
    background-color: var(--email-hover-background);
  }
}


.phone-star {
  display: none;
}

.pc-star {
  display: flex;
  width: var(--mail-star-width);
}

@media (max-width: 1366px) {
  .pc-star {
    display: none;
  }
  .phone-star {
    display: block;
    align-self: end;
    padding-right: 16px;
    padding-top: 8px;
  }
  .star-pd {
    padding-top: 6px !important;
  }
}

.email-time {
  padding-right: v-bind(timePaddingRight);
}

:deep(.el-scrollbar__view) {
  height: 100%;
}

.header-actions {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 15px;
  padding: 3px 15px;
  box-shadow: var(--header-actions-border);

  .restore-button {
    padding: 0;
    border: none;
    height: 20px;
  }

  .header-left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    position: relative;
    column-gap: 22px;
    row-gap: 8px;
    padding-left: 2px;
    color: var(--el-text-color-primary);;
  }

  .header-right {
    display: grid;
    grid-template-columns: auto auto;
    align-items: start;
    height: 100%;
    color: var(--el-text-color-primary);;

    .trash-cleanup-hint {
      margin-top: 6px;

      @media (width < 390px) {
        &.has-selection {
          display: none;
        }
      }

      &:has(+ .email-count) {
        margin-right: 15px;

        @media (min-width: 1367px) {
          margin-right: 20px;
        }
      }
    }

    .email-count {
      white-space: nowrap;
      margin-top: 6px;
    }
  }

  .icon {
    font-size: 18px;
    cursor: pointer;
  }

  .reload {
    margin-left: 2px;
  }

  .more-icon {
    margin-top: 8px;
    margin-left: 15px;
  }
}

.email-context-menu {
  min-width: 165px;
}

.right-dropdown-item {
  display: flex;
  gap: 10px;
}

.move-submenu,
.move-trigger {
  width: 100%;
}

.move-trigger {
  border: 0;
  background: transparent;
  font-family: inherit;

  &:hover, &[aria-expanded="true"] {
    color: var(--el-dropdown-menuItem-hover-color);
    background: var(--el-dropdown-menuItem-hover-fill);
  }
}

.move-arrow {
  margin-left: auto;
}

.unread {
  height: 6px;
  width: 6px;
  background: var(--el-color-primary);
  margin-bottom: 2px;
  margin-right: 5px;
  border-radius: 50%;
  display: inline-block;
  justify-content: center;
}

</style>
