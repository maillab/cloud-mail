<template>
  <div class="user-box">
    <header class="admin-heading"><div class="heading-copy"><h1>{{ $t('allUsers') }}</h1><p>{{ locale === 'zh' ? '集中管理用户、邮箱与访问权限。' : 'Manage users, mailboxes, and account access.' }}</p></div><el-button type="primary" @click="openAdd"><Icon icon="mail-ui:plus" width="18" height="18"/>{{ $t('addUser') }}</el-button></header>
    <div class="header-actions">
      <div class="search"><el-input v-model="params.email" :placeholder="$t('searchByEmail')" :aria-label="$t('searchByEmail')" clearable @keyup.enter="search"/></div>
      <el-select v-model="params.status" :aria-label="$t('tabStatus')" class="status-select">
        <el-option :label="$t('all')" :value="statusFilter.ALL"/><el-option :label="$t('active')" :value="userConst.status.NORMAL"/><el-option :label="$t('banned')" :value="userConst.status.BAN"/><el-option :label="$t('deleted')" :value="statusFilter.DELETED"/>
      </el-select>
      <el-button class="icon-button" text circle :aria-label="$t('searchByEmail')" :title="$t('searchByEmail')" @click="search"><Icon icon="mail-ui:magnifying-glass" width="20" height="20"/></el-button>
      <el-button class="icon-button" text circle :aria-label="$t('tabRegisteredAt')" :title="$t('tabRegisteredAt')" @click="changeTimeSort"><Icon :icon="params.timeSort === timeSortConst.ASC ? 'mail-ui:sort-descending' : 'mail-ui:sort-ascending'" width="20" height="20"/></el-button>
      <el-button class="icon-button" text circle :aria-label="locale === 'zh' ? '刷新' : 'Refresh'" :title="locale === 'zh' ? '刷新' : 'Refresh'" @click="refresh"><Icon icon="mail-ui:arrow-clockwise" width="20" height="20"/></el-button>
      <el-button class="icon-button danger-action" text circle :aria-label="$t('delete')" :title="$t('delete')" @click="delUser"><Icon icon="mail-ui:trash" width="20" height="20"/></el-button>
    </div>
    <el-scrollbar ref="scrollbarRef" class="scrollbar">
      <div>
        <div class="loading" :class="tableLoading ? 'loading-show' : 'loading-hide'"
             :style="first ? 'background: transparent' : ''">
          <loading/>
        </div>
        <el-table
            @filter-change="tableFilter"
            :empty-text="first ? '' : undefined"
            :data="users"
            :preserve-expanded-content="preserveExpanded"
            style="width: 100%;"
            ref="tableRef"
            @cell-contextmenu="handleContextmenu"
            :cell-class-name="cellClassName"
        >
          <el-table-column :width="expandWidth" type="selection" :selectable="row => row.type !== userConst.type.ADMIN" />
          <el-table-column show-overflow-tooltip :tooltip-formatter="tableRowFormatter" :label="$t('tabEmailAddress')"
                           :min-width="emailWidth">
            <template #default="props">
              <div style="display: flex;gap: 5px;align-items: center">
                <div class="email-row">{{ props.row.email }}</div>
                <template v-if="oauthPlatform(props.row)">
                  <el-avatar v-if="oauthPlatform(props.row)?.iconType === 'image'"
                             :src="oauthPlatform(props.row)?.icon ?? ''"
                             :size="16"
                             class="oauth-platform-icon"/>
                  <Icon v-else
                        :icon="oauthPlatform(props.row)?.icon ?? ''"
                        width="16"
                        height="16"
                        class="oauth-platform-icon"/>
                </template>
              </div>
            </template>
          </el-table-column>
          <el-table-column :formatter="formatterReceive" label-class-name="receive" column-key="receive"
                           :filtered-value="filteredValue" :filters="filters" :width="receiveWidth"
                           :label="$t('tabReceived')"
                           prop="receiveEmailCount"/>
          <el-table-column :formatter="formatterSend" label-class-name="send" column-key="send"
                           :filtered-value="filteredValue" :filters="filters" v-if="sendNumShow" :label="$t('tabSent')"
                           prop="sendEmailCount"/>
          <el-table-column :formatter="formatterAccount" label-class-name="account" column-key="account"
                           :filtered-value="filteredValue" :filters="filters" v-if="accountNumShow"
                           :label="$t('tabMailboxes')"
                           prop="accountCount"/>
          <el-table-column v-if="createTimeShow" :label="$t('tabRegisteredAt')" min-width="160" prop="createTime">
            <template #default="props">
              {{ tzDayjs(props.row.createTime).format('YYYY-MM-DD HH:mm') }}
            </template>
          </el-table-column>
          <el-table-column v-if="statusShow" min-width="60px" :label="$t('tabStatus')" prop="status">
            <template #default="props">
              <el-tag disable-transitions v-if="props.row.isDel === isDel.DELETE" type="info">{{ $t('deleted') }}</el-tag>
              <el-tag disable-transitions v-else-if="props.row.status === userConst.status.NORMAL" type="primary">{{ $t('active') }}</el-tag>
              <el-tag disable-transitions v-else-if="props.row.status === userConst.status.BAN" type="danger">{{ $t('banned') }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column v-if="typeShow" :label="$t('tabRole')" min-width="140" prop="type">
            <template #default="props">
              <div class="type">
                {{ toRoleName(props.row.type) }}
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="$t('tabSetting')" :width="settingWidth">
            <template #default="props">
              <el-button size="small" type="primary" v-if="(props.row.type === userConst.type.ADMIN && userStore.user?.type !== userConst.type.ADMIN)" >{{ $t('action') }}</el-button>
              <el-dropdown v-else >
                <el-button size="small" type="primary">{{ $t('action') }}</el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item @click="openSetPwd(props.row)" >{{ $t('chgPwd') }}</el-dropdown-item>
                    <el-dropdown-item @click="openSetType(props.row)" >{{ $t('perm') }}</el-dropdown-item>
                    <template v-if="props.row.type !== userConst.type.ADMIN">
                      <el-dropdown-item v-if="props.row.isDel !== isDel.DELETE" @click="setStatus(props.row)">
                        {{ setStatusName(props.row) }}
                      </el-dropdown-item>
                      <el-dropdown-item v-else @click="restore(props.row)">{{ $t('restore') }}</el-dropdown-item>
                    </template>
                    <el-dropdown-item @click="openAccountList(props.row.userId)" >{{ $t('account') }}</el-dropdown-item>
                    <el-dropdown-item @click="openDetails(props.row)" >{{ $t('details') }}</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
        <div class="pagination" v-if="total > 10">
          <el-pagination
              :size="pageSize"
              :current-page="params.num"
              :page-size="params.size"
              :pager-count="pagerCount"
              :page-sizes="[10, 15, 20, 25, 30, 50]"
              background
              :layout="layout"
              :total="total"
              @size-change="sizeChange"
              @current-change="numChange"
          />
          <el-pagination
              v-if="phonePageShow"
              :size="pageSize"
              :current-page="params.num"
              :page-size="params.size"
              :pager-count="pagerCount"
              :page-sizes="[10, 15, 20, 25, 30, 50]"
              background
              layout="sizes, total"
              :total="total"
              @size-change="sizeChange"
              @current-change="numChange"
          />
        </div>
      </div>
    </el-scrollbar>
    <el-dialog class="dialog" v-model="setPwdShow" :title="$t('changePassword')" @closed="resetUserForm">
      <div class="dialog-box">
        <el-input :aria-label="$t('newPassword')" v-model="userForm.password" type="password" show-password :placeholder="$t('newPassword')" autocomplete="off" @keyup.enter="updatePwd">
        </el-input>
        <el-button class="btn" type="primary" :loading="settingLoading" @click="updatePwd"
        >{{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
    <el-dialog class="dialog" v-model="setTypeShow" :title="$t('changePerm')" @closed="resetUserForm">
      <div class="dialog-box">
        <el-input disabled :model-value="$t('admin')" v-if="userForm.type === userConst.type.ADMIN"/>
        <el-select v-else v-model="userForm.type" placeholder="Select">
          <el-option v-for="item in roleList" :label="item.name" :value="item.roleId" :key="item.roleId"/>
        </el-select>
        <el-button :disabled="userForm.type === userConst.type.ADMIN" class="btn" :loading="settingLoading" type="primary" @click="setType"
        >{{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
    <el-dialog v-model="showAdd" :title="$t('addUser')" @closed="resetAddForm">
      <div class="container">
        <el-input :aria-label="$t('emailAccount')" v-model="addForm.email" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
          <template #append>
            <div @click.stop="openSelect">
              <div inert>
                <el-select
                    ref="mySelect"
                    v-model="addForm.suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
              </div>
              <div>
                <span>{{ addForm.suffix }}</span>
                <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-input :aria-label="$t('password')" type="password" show-password v-model="addForm.password" :placeholder="$t('password')" @keyup.enter="submit"/>
        <el-select v-model="addForm.type" :placeholder="$t('perm')">
          <el-option v-for="item in roleList" :label="item.name" :value="item.roleId" :key="item.roleId"/>
        </el-select>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading"
        >{{ $t('add') }}
        </el-button>
      </div>
    </el-dialog>
    <el-dialog class="account-dialog" v-model="accountShow" :title="t('userAccount')" @closed="resetAccountList" >
      <el-table :data="accountList" style="height: 480px" v-loading="accountLoading" element-loading-background="transparent" :empty-text="accountLoading ? '' : undefined">
        <el-table-column property="email" :label="t('emailAccount')" >
          <template #default="props">
            <div class="email-row">{{ props.row.email }}</div>
          </template>
        </el-table-column>
        <el-table-column property="address" :label="t('tabStatus')"  :width="locale === 'en' ? 75 : 65" >
          <template #default="props">
            <el-tag type="primary" disable-transitions v-if="props.row.isDel === isDel.NORMAL">{{$t('active')}}</el-tag>
            <el-tag type="info" disable-transitions v-if="props.row.isDel === isDel.DELETE">{{$t('deleted')}}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('action')" :width="locale === 'en' ? 75 : 65" >
          <template #default="props">
            <el-dropdown trigger="click">
              <el-button type="primary" size="small">{{t('action')}}</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item @click="deleteAccount(props.row)">{{ $t('delete') }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>
      <div class="account-pagination">
        <el-pagination
            :disabled="accountLoading"
            background

            layout="prev, pager, next"
            :pager-count="3"
            :total="accountParams.total"
            @current-change="accountCurChange"
        />
      </div>
    </el-dialog>
    <el-dialog class="account-dialog" v-if="userDetails" v-model="detailsShow" :title="t('userDetails')">
      <div class="details">
        <div class="email-row" :title="userDetails.email">
          <span class="details-item-title">{{ $t('tabEmailAddress') }}:</span>{{ userDetails.email }}
        </div>
        <div v-if="userDetails.platform || userDetails.username" class="oauth-details">
          <el-avatar :src="userDetails.avatar ?? undefined" :size="30" class="oauth-avatar"/>
          <span>{{ $t('username') }}：{{ userDetails.username }}</span>
          <span v-if="userDetails.trustLevel != null">
            {{ $t('trustLevel') }}：<el-tag type="success">{{ userDetails.trustLevel }}</el-tag>
          </span>
        </div>
        <div v-if="!sendNumShow"><span
            class="details-item-title">{{ $t('tabSent') }}:</span>{{ userDetails.sendEmailCount }}
        </div>
        <div v-if="!accountNumShow"><span class="details-item-title">{{ $t('tabMailboxes') }}:</span>{{
            userDetails.accountCount
          }}
        </div>
        <div v-if="!createTimeShow"><span class="details-item-title">{{ $t('tabRegisteredAt') }}:</span>{{
            userDetails.createTime ? tzDayjs(userDetails.createTime).format('YYYY-MM-DD HH:mm') : ''
          }}
        </div>
        <div v-if="!typeShow"><span class="details-item-title">{{ $t('perm') }}:</span>
          {{ toRoleName(userDetails.type) }}
        </div>
        <div v-if="!statusShow">
          <span class="details-item-title">{{ $t('tabStatus') }}:</span>
          <el-tag disable-transitions v-if="userDetails.isDel === isDel.DELETE" type="info">{{ $t('deleted') }}</el-tag>
          <el-tag disable-transitions v-else-if="userDetails.status === userConst.status.NORMAL" type="primary">{{ $t('active') }}
          </el-tag>
          <el-tag disable-transitions v-else-if="userDetails.status === userConst.status.BAN" type="danger">{{ $t('banned') }}
          </el-tag>
        </div>
        <div><span class="details-item-title">{{ $t('registrationIp') }}:</span>{{
            userDetails.createIp || $t('unknown')
          }}
        </div>
        <div><span class="details-item-title">{{ $t('recentIP') }}:</span>{{
            userDetails.activeIp || $t('unknown')
          }}
        </div>
        <div><span class="details-item-title">{{ $t('recentActivity') }}:</span>{{
            userDetails.activeTime ? tzDayjs(userDetails.activeTime).format('YYYY-MM-DD') : $t('unknown')
          }}
        </div>
        <div><span
            class="details-item-title">{{ $t('loginDevice') }}:</span>{{ userDetails.device || $t('unknown') }}
        </div>
        <div><span class="details-item-title">{{ $t('loginSystem') }}:</span>{{ userDetails.os || $t('unknown') }}
        </div>
        <div><span
            class="details-item-title">{{ $t('browserLogin') }}:</span>{{ userDetails.browser || $t('unknown') }}
        </div>
        <div>
          <span class="details-item-title">{{ $t('sendEmail') }}:</span>
          <span>{{ formatSendCount(userDetails) }}</span>
          <el-tag style="margin-left: 10px" v-if="canSend(userDetails)">
            {{ formatSendType(userDetails) }}
          </el-tag>
          <el-button size="small" style="margin-left: 10px"
                     v-if="canSend(userDetails) && userDetails.sendAction.sendCount"
                     @click="resetSendCount(userDetails)" type="primary">{{ $t('reset') }}
          </el-button>
        </div>
      </div>
    </el-dialog>
    <el-dropdown
        :show-timeout="0"
        :hide-timeout="0"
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
        <el-dropdown-menu v-if="rightClickUser">
          <el-dropdown-item @click="openSetPwd(rightClickUser)">
            <template #default>
              <div class="right-dropdown-item">
                <icon icon="fluent:fingerprint-20-filled" width="22" height="22" />
                <span>{{t('changePassword')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item @click="openSetType(rightClickUser)">
            <template #default>
              <div class="right-dropdown-item">
                <icon icon="fluent:lock-closed-16-regular" width="21" height="21" />
                <span>{{ t('setRole') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="rightClickUser.type !== userConst.type.ADMIN">
            <template #default>
              <div class="right-dropdown-item" v-if="rightClickUser.isDel !== isDel.DELETE" @click="setStatus(rightClickUser)" >
                <Icon icon="ion:reload" v-if="rightClickUser.status === userConst.status.BAN" style="margin-left: 1px;margin-right: 1px" width="19" height="19" />
                <Icon icon="ion:ban-outline" v-else style="margin-left: 1px;margin-right: 1px" width="19" height="19" />
                <span>{{ setRightStatusName(rightClickUser) }}</span>
              </div>
              <div class="right-dropdown-item" v-else @click="restore(rightClickUser)">
                <Icon icon="ion:reload" style="margin-left: 1px;margin-right: 1px" width="19" height="19" />
                <span>{{ t('restoreUser') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item @click="openAccountList(rightClickUser.userId)" >
            <template #default>
              <div class="right-dropdown-item" >
                <Icon icon="hugeicons:mailbox-01" width="20" height="20" />
                <span>{{ t('userEmail') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item @click="openDetails(rightClickUser)" >
            <template #default>
              <div class="right-dropdown-item" >
                <Icon icon="si:user-alt-2-line" width="20" height="20" />
                <span>{{ t('userDetails') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="rightClickUser.type !== userConst.type.ADMIN" @click="delOneUser(rightClickUser)" >
            <template #default>
              <div class="right-dropdown-item" >
                <Icon icon="uiw:delete" width="18" height="18" style="margin-left: 1px;margin-right: 1px" />
                <span>{{ t('adminDeleteUser') }}</span>
              </div>
            </template>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import '@/icons/mail-ui'
import { isDel, roleConst, timeSortConst, userConst } from '@entity-const'
import type { Account } from '@entity/account'
import type { UserListDto } from '@entity/dto/user'
import type { DropdownInstance, ScrollbarInstance } from 'element-plus'
import type { UserVo } from '@entity/vo/user'
import type {UserQuery} from '@/types/user'
import type {RoleOption} from '@/types/role'
import {onActivated, onBeforeUnmount, defineOptions, h, reactive, ref, watch} from 'vue'
import {
  userList,
  userDelete,
  userSetPwd,
  userSetStatus,
  userSetType,
  userAdd,
  userRestSendCount,
  userRestore,
  userDeleteAccount,
  userAllAccount
} from '@/request/user'
import {roleSelectUse} from "@/request/role";
import {Icon} from "@iconify/vue";
import loading from "@/components/loading/index.vue";
import {tzDayjs} from "@/utils/day";
import {useSettingStore} from "@/store/setting";
import {isEmail} from "@/utils/verify-utils";
import {useRoleStore} from "@/store/role";
import {useUserStore} from "@/store/user";
import {useI18n} from 'vue-i18n';

type User = UserVo & {checkedClass: string}

defineOptions({
  name: 'user'
})

const {t, locale} = useI18n();
const roleStore = useRoleStore()
const userStore = useUserStore()
const settingStore = useSettingStore()
const oauthPlatformMap = {
  google: { key: 'google', label: 'Google', icon: 'devicon:google', iconType: 'iconify' },
  github: { key: 'github', label: 'GitHub', icon: 'codicon:github-inverted', iconType: 'iconify' },
  linuxdo: { key: 'linuxdo', label: 'LinuxDo', icon: '/image/linuxdo.webp', iconType: 'image' },
}
function oauthPlatform(row: User) {
  if (row.platform === 'google' || row.platform === 'github' || row.platform === 'linuxdo') {
    return oauthPlatformMap[row.platform]
  }
  // 旧数据可能只有 username、无 platform
  if (row?.username) return oauthPlatformMap.linuxdo
  return null
}
const filteredValue = ['normal', 'del']
const filters = [{text: t('active'), value: 'normal'}, {text: t('deleted'), value: 'del'}]
const preserveExpanded = ref(false)
const emailWidth = ref<number | undefined>(230)
const expandWidth = ref(40)
const settingWidth = ref<number>()
const sendNumShow = ref(true)
const accountNumShow = ref(true)
const createTimeShow = ref(true)
const statusShow = ref(true)
const typeShow = ref(true)
const receiveWidth = ref<number>()
const phonePageShow = ref(false)
const detailsShow = ref(false);
const layout = ref('prev, pager, next,  sizes, total')
const pageSize = ref<'' | 'small'>('')
const users = ref<User[]>([])
const tableRef = ref<{getSelectionRows(): User[]} | null>(null)
const userDetails = ref<User | null>(null)
const total = ref(0)
const first = ref(true)
const scrollbarRef = ref<ScrollbarInstance | null>(null)
const accountLoading = ref(false)
const dropdownRef = ref<DropdownInstance | null>(null);
const dropdownShow = ref(false);
const rightClickUser = ref<User | null>(null);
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
const domainList = settingStore.domainList

const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0],
  password: '',
  type: null as number | null,
})

const statusFilter = { ALL: -1, DELETED: -2 } as const
const params = reactive<UserListDto>({
  email: '',
  num: 1,
  size: 15,
  timeSort: timeSortConst.DESC,
  status: statusFilter.ALL
})
let chooseUser: User | undefined
const userForm = reactive({
  password: '',
  type: -1,
  userId: 0,
})

const showAdd = ref(false)
const accountShow = ref(false)
const addLoading = ref(false);
const setTypeShow = ref(false)
const setPwdShow = ref(false)
const pagerCount = ref(10)
const settingLoading = ref(false)
const tableLoading = ref(true)
const roleList = reactive<RoleOption[]>([])
const mySelect = ref<{toggleMenu(): void} | null>(null)
const accountList = reactive<Account[]>([])
const accountParams = reactive({
  size: 10,
  num: 1,
  total: 0,
  userId: 0,
})

roleSelectUse().then(list => {
  roleList.length = 0
  roleList.push(...list)
})

const paramsStar = localStorage.getItem('user-params')
if (paramsStar) {
  const localParams = JSON.parse(paramsStar)
  params.num = localParams.num
  params.size = localParams.size
  params.timeSort = localParams.timeSort
  params.status = localParams.status
}

watch(() => params, () => {
  localStorage.setItem('user-params', JSON.stringify(params))
}, {
  deep: true
})

watch(() => roleStore.refresh, () => {
  roleSelectUse().then(list => {
    roleList.length = 0
    roleList.push(...list)
  })
})

watch(() => userStore.refreshList, () => {
  getUserList(false)
})

getUserList()

const filterItem = reactive({
  send: ['normal', 'del'],
  account: ['normal', 'del'],
  receive: ['normal', 'del']
})

window.addEventListener('wheel', (event) => {
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
  }
})

function visibleChange(e: boolean) {
  dropdownShow.value = e;
  if (!e && rightClickUser.value) rightClickUser.value.checkedClass = '';
}

function cellClassName({row}: {row: User}) {
  return row.checkedClass;
}

const handleContextmenu = (row: User, column: unknown, cell: unknown, event: MouseEvent) => {

  if (row.type === userConst.type.ADMIN && userStore.user?.type !== userConst.type.ADMIN) {
    return
  }

  if (rightClickUser.value) rightClickUser.value.checkedClass = '';

  const { clientX, clientY } = event
  position.value = DOMRect.fromRect({
    x: clientX,
    y: clientY,
  })
  event.preventDefault()
  dropdownRef.value?.handleOpen()

  row.checkedClass = 'checked-row';
  rightClickUser.value = row;
}

function deleteAccount(account: Account) {
  ElMessageBox.confirm(t('delConfirm', {msg: account.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDeleteAccount(account.accountId).then(() => {
      getAccountList()
      ElMessage({
        message: t('delSuccessMsg'),
        type: "success",
        plain: true
      })
    })
  });
}
function accountCurChange(e: number) {
  accountParams.num = e
  getAccountList()
}

function resetAccountList() {
  accountList.length = 0
  accountParams.num = 1
  accountParams.size = 10
  accountParams.total = 0
}

function openAccountList(userId: number) {
  accountParams.userId = userId
  getAccountList(true)
  accountShow.value = true
}

function openDetails(user: User) {
  userDetails.value = user;
  detailsShow.value = true;
}

function getAccountList(loading = false) {
  accountLoading.value = loading
  userAllAccount(accountParams.userId,accountParams.num, accountParams.size).then(({list,total}) => {
    accountList.length = 0
    accountList.push(...list)
    accountParams.total = total
  }).finally(() => {
    accountLoading.value = false
  })
}

function tableFilter(e: Partial<typeof filterItem>) {

  if (e.send) filterItem.send = e.send
  if (e.account) filterItem.account = e.account
  if (e.receive) filterItem.receive = e.receive

}

function formatterSend(e: User) {

  if (filterItem.send.length === 2) {
    return String(e.sendEmailCount + e.delSendEmailCount)
  }

  if (filterItem.send.includes('normal')) {
    return String(e.sendEmailCount)
  }

  if (filterItem.send.includes('del')) {
    return String(e.delSendEmailCount)
  }

  return '0'
}

function formatterAccount(e: User) {

  if (filterItem.account.length === 2) {
    return String(e.accountCount + e.delAccountCount)
  }

  if (filterItem.account.includes('normal')) {
    return String(e.accountCount)
  }

  if (filterItem.account.includes('del')) {
    return String(e.delAccountCount)
  }

  return '0'
}

function formatterReceive(e: User) {


  if (filterItem.receive.length === 2) {
    return String(e.receiveEmailCount + e.delReceiveEmailCount)
  }

  if (filterItem.receive.includes('normal')) {
    return String(e.receiveEmailCount)
  }

  if (filterItem.receive.includes('del')) {
    return String(e.delReceiveEmailCount)
  }

  return '0'
}

function setStatusName(user: User) {
  if (user.isDel === isDel.DELETE) return t('restore')
  if (user.status === userConst.status.NORMAL) return t('btnBan')
  if (user.status === userConst.status.BAN) return t('enable')
}

function setRightStatusName(user: User) {
  if (user.isDel === isDel.DELETE) return t('adminDeleteUser')
  if (user.status === userConst.status.NORMAL) return t('banUser')
  if (user.status === userConst.status.BAN) return t('enableUser')
}

const tableRowFormatter = (data: {row: User}) => {
  return data.row.email
}

const openSelect = () => {
  mySelect.value?.toggleMenu()
}

function resetAddForm() {
  addForm.email = ''
  addForm.password = ''
}

function openAdd() {
  showAdd.value = true
}

function submit() {

  if (addLoading.value) return

  if (!addForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!isEmail(addForm.email + addForm.suffix)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!addForm.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (addForm.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!addForm.type) {
    ElMessage({
      message: t('emptyRole'),
      type: "error",
      plain: true
    })
    return
  }

  addLoading.value = true
  const form = {email: addForm.email + addForm.suffix, password: addForm.password, type: addForm.type}
  userAdd(form).then(() => {
    addLoading.value = false
    showAdd.value = false
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    getUserList(false)
  }).finally(() => {
    addLoading.value = false
  })
}


function canSend(user: User) {
  return user.sendAction.hasPerm && user.sendAction.sendType !== roleConst.sendType.BAN
}

function formatSendType(user: User) {
  if (user.sendAction.sendType === roleConst.sendType.DAY) return t('daily')
  if (user.sendAction.sendType === roleConst.sendType.COUNT) return t('total')
  if (user.sendAction.sendType === roleConst.sendType.INTERNAL) return t('sendInternal')
}

function formatSendCount(user: User) {

  if (!canSend(user)) {
    return t('unauthorized')
  }

  if (!user.sendAction.sendCount) {
    return t('unlimited');
  }

  let count = user.sendCount + '/' + user.sendAction.sendCount

  return count
}

function toRoleName(type: number) {

  if (type === userConst.type.ADMIN) {
    return t('admin')
  }

  const index = roleList.findIndex(role => role.roleId === type)
  if (index > -1) {
    return roleList[index].name
  }
  return ""
}

function resetSendCount(user: User) {

  ElMessageBox.confirm(t('reSendConfirm', {msg: user.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userRestSendCount(user.userId).then(() => {
      ElMessage({
        message: t('reSuccessMsg'),
        type: "success",
        plain: true
      })
      user.sendCount = '0'
    })
  });
}

function delUser() {
  const rows = tableRef.value?.getSelectionRows() ?? [];
  const userIds = rows.map(row => row.userId);
  if (userIds.length === 0) {
    return;
  }
  ElMessageBox.confirm(t('delUsersConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDelete(userIds).then(() => {
      ElMessage({
        message: t('delSuccessMsg'),
        type: "success",
        plain: true
      })
      getUserList(false)
    })
  });
}

function delOneUser(user: User) {
  ElMessageBox.confirm(t('delConfirm', {msg: user.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDelete([user.userId]).then(() => {
      ElMessage({
        message: t('delSuccessMsg'),
        type: "success",
        plain: true
      })
      getUserList(false)
    })
  });
}

function restore(user: User) {

  ElMessageBox.confirm(t('restoreConfirm', {msg: user.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userRestore(user.userId, userConst.restoreType.USER_ONLY).then(() => {
      user.isDel = isDel.NORMAL
      ElMessage({
        message: t('restoreSuccessMsg'),
        type: "success",
        plain: true
      })
    })
  });
}

function setStatus(user: User) {
  httpSetStatus(user);
}

function httpSetStatus(user: User) {
  const status = user.status === userConst.status.BAN ? userConst.status.NORMAL : userConst.status.BAN
  userSetStatus({status: status, userId: user.userId}).then(() => {
    user.status = status
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
  })
}

function setType() {
  if (settingLoading.value) return
  settingLoading.value = true
  userSetType({type: userForm.type, userId: userForm.userId}).then(() => {
    if (chooseUser) chooseUser.type = userForm.type
    setTypeShow.value = false
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })

  }).finally(() => {
    settingLoading.value = false
  })
}


function resetUserForm() {
  userForm.password = ''
  userForm.userId = 0
}

function search() {
  params.num = 1
  getUserList()
}

function updatePwd() {

  if (settingLoading.value) return

  if (!userForm.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (userForm.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  settingLoading.value = true
  userSetPwd({password: userForm.password, userId: userForm.userId}).then(() => {
    setPwdShow.value = false
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
  }).finally(() => {
    settingLoading.value = false
  })
}

function openSetType(user: User) {
  chooseUser = user
  userForm.userId = user.userId
  userForm.type = user.type
  setTypeShow.value = true
}

function openSetPwd(user: User) {
  userForm.userId = user.userId
  setPwdShow.value = true
}

function refresh() {
  params.email = ''
  params.num = 1
  params.status = statusFilter.ALL
  params.timeSort = timeSortConst.DESC
  getUserList();
  roleSelectUse().then(list => {
    roleList.length = 0
    roleList.push(...list)
  })
}

function changeTimeSort() {
  params.num = 1
  params.timeSort = params.timeSort === timeSortConst.ASC ? timeSortConst.DESC : timeSortConst.ASC
  getUserList()
}

function numChange(num: number) {
  params.num = num
  getUserList(false)
}

function sizeChange(size: number) {
  params.size = size
  getUserList(false)
}

function getUserList(loading = true) {

  tableLoading.value = loading
  const newParams: UserQuery = {...params}

  if (newParams.status === statusFilter.DELETED) {
    delete newParams.status
    newParams.isDel = isDel.DELETE
  }
  userList(newParams).then(data => {
    users.value = data.list.map(item => ({...item, checkedClass: ''}))
    total.value = data.total
    scrollbarRef.value?.setScrollTop(0);
  }).finally(() => {
    tableLoading.value = false
    setTimeout(() => {
      first.value = false
    }, 200)
  })
}

window.addEventListener('resize', adjustWidth)
onActivated(adjustWidth)
onBeforeUnmount(() => window.removeEventListener('resize', adjustWidth))

adjustWidth()

function adjustWidth() {
  const width = window.innerWidth
  statusShow.value = width > 1090
  createTimeShow.value = width > 1367
  accountNumShow.value = width > 650
  sendNumShow.value = width > 685
  typeShow.value = width > 767
  emailWidth.value = width > 480 ? 230 : undefined
  settingWidth.value = width < 480 ? (locale.value === 'en' ? 85 : 75) : undefined
  expandWidth.value = width < 480 ? 30 : 35
  pagerCount.value = width < 768 ? 7 : 11
  receiveWidth.value = width < 480 ? 90 : undefined
  layout.value = width < 768 ? 'pager' : 'prev, pager, next,sizes, total'
  phonePageShow.value = width < 768
  pageSize.value = width < 380 ? 'small' : ''
}

</script>

<style scoped lang="scss">

.admin-heading { padding: 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-shrink: 0; border-bottom: 1px solid var(--mail-border); background: var(--mail-surface); }
.heading-copy { min-width: 0; }
.admin-heading > .el-button { flex-shrink: 0; gap: 7px; }
.admin-heading h1 { font-size: 22px; line-height: 1.4; font-weight: 600; letter-spacing: -.5px; color: var(--mail-ink); }
.admin-heading p { margin-top: 5px; color: var(--mail-muted); font-size: 13px; line-height: 1.7; }
.header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 24px; border-bottom: 1px solid var(--mail-border); background: var(--mail-surface); flex-shrink: 0; }
.header-actions .search { flex: 1; min-width: 150px; max-width: 300px; }
.header-actions .el-button { margin-left: 0; min-height: 36px; gap: 7px; }
.header-actions .icon-button { width: 36px; padding: 0; color: var(--mail-muted); }
.header-actions .icon-button:hover { color: var(--mail-accent); }
.header-actions .danger-action:hover { color: var(--el-color-danger); background: var(--el-color-danger-light-9); }
.loading { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; display: flex; align-items: center; justify-content: center; background: var(--loadding-background); }
.loading-show { opacity: 1; transition: opacity 200ms; }
.loading-hide { opacity: 0; pointer-events: none; transition: opacity 200ms; }
@media (max-width: 767px) { .admin-heading { padding: 20px 16px; align-items: flex-start; flex-wrap: wrap; gap: 12px; } .admin-heading h1 { font-size: 20px; } .header-actions { padding: 12px 16px; gap: 8px; } .header-actions .search { max-width: none; } }

.user-box { display: flex; flex-direction: column; min-height: 0; height: 100%; overflow: hidden; background: var(--mail-surface); }
.scrollbar { width: 100%; flex: 1; min-height: 0; position: relative; }
.scrollbar :deep(.el-scrollbar__view) { position: relative; min-height: 100%; }
.status-select { width: 112px; }
.container { display: grid; gap: 16px; }
.type, .email-row { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.details { padding: 4px 0; display: grid; gap: 16px; overflow-wrap: anywhere; }
.details-item-title { color: var(--mail-muted); padding-right: 12px; font-size: 13px; }
.oauth-details { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding-bottom: 12px; border-bottom: 1px solid var(--mail-border); }
:deep(.oauth-avatar), :deep(.oauth-platform-icon) { flex-shrink: 0; }
.account-pagination { display: flex; justify-content: flex-end; padding-top: 18px; }
.pagination { display: flex; flex-direction: column; align-items: flex-end; gap: 12px; padding: 20px 24px; }
.dialog-box { display: grid; gap: 16px; }
.select { position: absolute; right: 30px; width: 100px; opacity: 0; pointer-events: none; }
.setting-icon { display: inline-block; vertical-align: middle; }
.right-dropdown-item { display: flex; align-items: center; gap: 12px; }
.btn { width: 100%; }
:deep(.el-dialog) { width: min(420px, calc(100% - 32px)) !important; }
:deep(.account-dialog) { width: min(540px, calc(100% - 32px)) !important; }
:deep(.el-input-group__append) { padding: 0 10px; background: var(--mail-canvas); }
:deep(.el-table .checked-row) { --el-table-tr-bg-color: var(--mail-accent-soft); background: var(--mail-accent-soft); }
:deep(.el-table th.el-table__cell > .cell.highlight) { color: var(--mail-muted); }
:deep(.cell) { white-space: normal; overflow: visible; text-overflow: clip; }
:deep(.receive .cell), :deep(.send .cell), :deep(.account .cell) { white-space: nowrap; }
:deep(.el-pagination .el-select) { width: 100px; }
@media (pointer: coarse) { :deep(.el-table) { user-select: none; } }
@media (max-width: 480px) {  .header-actions .search { min-width: 120px; } .status-select { width: 96px; } .pagination { padding: 18px 12px; } }

</style>
