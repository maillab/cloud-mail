<template>
  <div class="reg-key">
    <header class="admin-heading"><div class="heading-copy"><h1>{{ $t('inviteCode') }}</h1><p>{{ settingStore.lang === 'zh' ? '创建和管理邀请密钥，轻松掌握注册与使用情况。' : 'Create invitation codes and keep track of registrations.' }}</p></div><el-button type="primary" @click="openAdd"><Icon icon="mail-ui:plus" width="18" height="18"/>{{ $t('addRegKey') }}</el-button></header>
    <div class="header-actions">

      <div class="search"><el-input v-model="params.code" :placeholder="$t('searchRegKeyDesc')" :aria-label="$t('searchRegKeyDesc')" clearable @keyup.enter="search"/></div>
      <el-button class="icon-button" text circle :aria-label="$t('searchRegKeyDesc')" :title="$t('searchRegKeyDesc')" @click="search"><Icon icon="mail-ui:magnifying-glass" width="20" height="20"/></el-button>
      <el-button class="icon-button" text circle :aria-label="settingStore.lang === 'zh' ? '刷新' : 'Refresh'" :title="settingStore.lang === 'zh' ? '刷新' : 'Refresh'" @click="refresh"><Icon icon="mail-ui:arrow-clockwise" width="20" height="20"/></el-button>
      <el-button class="icon-button danger-action" text circle :aria-label="$t('clear')" :title="$t('clear')" @click="clearNotUse"><Icon icon="mail-ui:broom" width="20" height="20"/></el-button>
    </div>
    <el-scrollbar class="scrollbar">
      <div  class="loading" :class="regKeyLoading ? 'loading-show' : 'loading-hide'" :style="regKeyFirst ? 'background: transparent' : ''">
        <loading/>
      </div>
      <el-table class="code-table" :data="regKeyData" :empty-text="regKeyFirst ? ' ' : $t('noCodeFound')">
        <el-table-column :label="$t('regKey')" min-width="240">
          <template #default="{row}"><button type="button" class="code" :aria-label="$t('copy') + ' ' + row.code" @click="copyCode(row.code)">{{ row.code }}</button></template>
        </el-table-column>
        <el-table-column :label="$t('remainingUses')" min-width="130">
          <template #default="{row}"><span v-if="row.count">{{ row.count }}</span><el-tag v-else type="info">{{ $t('exhausted') }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="$t('roleDesc')" min-width="140" prop="roleName"/>
        <el-table-column :label="$t('validUntil')" min-width="180">
          <template #default="{row}"><span v-if="row.expireTime">{{ formatExpireTime(row.expireTime) }}</span><el-tag v-else type="info">{{ $t('expired') }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="$t('tabSetting')" width="100" fixed="right">
          <template #default="{row}"><el-dropdown trigger="click"><el-button size="small">{{ $t('action') }}</el-button><template #dropdown><el-dropdown-menu>
            <el-dropdown-item @click="copyCode(row.code)">{{ $t('copy') }}</el-dropdown-item><el-dropdown-item @click="openHistory(row)">{{ $t('history') }}</el-dropdown-item><el-dropdown-item @click="deleteRegKey(row)">{{ $t('delete') }}</el-dropdown-item>
          </el-dropdown-menu></template></el-dropdown></template>
        </el-table-column>
      </el-table>
    </el-scrollbar>
    <el-dialog v-model="showAdd" :title="$t('addRegKey')">
      <div class="container">
        <el-input :aria-label="$t('regKey')" v-model="addForm.code" :placeholder="$t('regKey')" @keyup.enter="submit">
          <template #suffix>
            <Icon @click.stop="genCode" class="gen-code" icon="bitcoin-icons:refresh-filled" width="24" height="24"/>
          </template>
        </el-input>
        <el-select v-model="addForm.roleId" :placeholder="$t('roleDesc')">
          <el-option v-for="item in roleList" :label="item.name" :value="item.roleId" :key="item.roleId"/>
        </el-select>
        <el-date-picker
            v-model="addForm.expireTime"
            type="date"
            :placeholder="$t('validUntil')"
        />
        <el-input-number v-model="addForm.count" :min="1" :max="99999" @keyup.enter="submit"/>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading"
        >{{ $t('add') }}
        </el-button>
      </div>
    </el-dialog>
    <el-dialog class="history-list" v-model="showRegKeyHistory" :title="$t('useHistory')">
      <div class="loading" :class="historyLoading ? 'loading-show' : 'loading-hide'">
        <loading/>
      </div>
      <el-table v-if="!historyLoading" :data="historyList" :fit="true" style="height: 100%">
        <el-table-column :min-width="emailColumnWidth" property="email" :label="$t('user')"
                         :show-overflow-tooltip="true"/>
        <el-table-column :width="createTimeColumnWidth" :formatter="formatUserCreateTime" property="createTime"
                         :label="$t('date')" fixed="right" :show-overflow-tooltip="true"/>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import '@/icons/mail-ui'
import type { RegKeyVo } from '@entity/vo/reg-key'
import type { RegHistory } from '@/types/user'
import type { RoleOption } from '@/types/role'
import {defineOptions, nextTick, reactive, ref, watch} from "vue"
import {Icon} from "@iconify/vue";
import loading from "@/components/loading/index.vue";
import {useSettingStore} from "@/store/setting";
import {roleSelectUse} from "@/request/role";
import {useRoleStore} from "@/store/role";
import {regKeyAdd, regKeyList, regKeyClearNotUse, regKeyDelete, regKeyHistory} from "@/request/reg-key";
import {getTextWidth} from "@/utils/text";
import dayjs from "dayjs";
import {tzDayjs} from "@/utils/day";
import {useI18n} from "vue-i18n";

defineOptions({
  name: 'reg-key'
})

const roleStore = useRoleStore();
const settingStore = useSettingStore();
const params = reactive({
  code: '',
})

const {t} = useI18n()
const roleList = reactive<RoleOption[]>([])
const addLoading = ref(false)
const showAdd = ref(false)
const regKeyLoading = ref(true)
const regKeyFirst = ref(true)
const showRegKeyHistory = ref(false)
const historyList = reactive<RegHistory[]>([])
const emailColumnWidth = ref(0)
const createTimeColumnWidth = ref(0)
const historyLoading = ref(false)
const isMobile = window.innerWidth < 1025

const addForm = reactive({
  code: '',
  count: 1,
  roleId: null as number | null,
  expireTime: null as Date | null
})

const regKeyData = reactive<RegKeyVo[]>([])

getList(true)

roleSelectUse().then(list => {
  roleList.length = 0
  roleList.push(...list)
})

watch(() => roleStore.refresh, () => {
  roleSelectUse().then(list => {
    roleList.length = 0
    roleList.push(...list)
  })
})

function openHistory(regKey: RegKeyVo) {

  historyList.length = 0
  historyLoading.value = true
  regKeyHistory(regKey.regKeyId).then(list => {

    historyList.push(...list)
    if (list.length > 0) {

      const email = list.reduce((a, b) =>
          compareByLengthAndUpperCase(a, b, 'email')
      ).email;

      emailColumnWidth.value = getTextWidth(email) + 30
      emailColumnWidth.value = emailColumnWidth.value < 300 ? emailColumnWidth.value : 300
      const createTime = list.reduce((a, b) =>
          compareByLengthAndUpperCase(a, b, 'createTime')
      ).createTime;
      createTimeColumnWidth.value = getTextWidth(createTime ?? '')
    }

  }).finally(() => {
    historyLoading.value = false
  })

  showRegKeyHistory.value = true
}

const compareByLengthAndUpperCase = (a: RegHistory, b: RegHistory, key: keyof RegHistory) => {
  const getUpperCaseCount = (str: string) => (str.match(/[A-Z]/g) || []).length;
  const left = a[key] ?? ''
  const right = b[key] ?? ''
  if (left.length === right.length) {
    return getUpperCaseCount(left) > getUpperCaseCount(right) ? a : b;
  }
  return left.length > right.length ? a : b;
};

function formatUserCreateTime(regKey: RegHistory) {
  if (!regKey.createTime) return ''
  const createTime = tzDayjs(regKey.createTime);
  const currentYear = dayjs().year();
  const expireYear = createTime.year();

  if (settingStore.lang === 'en') {

    if (expireYear === currentYear) {
      return createTime.format('MMM D, HH:mm');
    } else {
      return createTime.format('MMM D, YYYY HH:mm');
    }

  } else {

    if (expireYear === currentYear) {
      return createTime.format('M月D日 HH:mm');
    } else {
      return createTime.format('YYYY年M月D日 HH:mm');
    }

  }

}

function toExpireUtc(expireTime: string | Date) {
  return dayjs(expireTime).add(1, 'day').startOf('day').utc().format('YYYY-MM-DD HH:mm:ss')
}

function formatExpireTime(expireTime: string) {
  const expireDate = tzDayjs(expireTime).subtract(1, 'second');
  const currentYear = dayjs().year();
  const expireYear = expireDate.year();

  if (settingStore.lang === 'en') {

    return expireYear === currentYear
        ? expireDate.format('MMM D')
        : expireDate.format('MMM D, YYYY');

  } else {

    return expireYear === currentYear
        ? expireDate.format('M月D日')
        : expireDate.format('YYYY年M月D日');

  }
}

function refresh() {
  params.code = ''
  getList(true)
}

function search() {
  getList(true)
}

function getList(showLoading = false) {
  if (showLoading) {
    regKeyLoading.value = true
  }
  regKeyList(params).then(list => {
    regKeyData.length = 0
    regKeyData.push(...list)
    regKeyLoading.value = false
    setTimeout(() => {
      regKeyFirst.value = false
    },200)
  })
}

async function copyCode(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    console.error('复制失败:', err);
    ElMessage({
      message: '复制失败',
      type: 'error',
      plain: true,
    })
  }
}

function genCode() {
  addForm.code = generateRandomCode()
}

function generateRandomCode(length = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function clearNotUse() {
  ElMessageBox.confirm(t('clearRegKey'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    regKeyClearNotUse().then(() => {
      ElMessage({
        message: t('clearSuccess'),
        type: 'success',
        plain: true,
      })
      getList()
    })
  });
}

function submit() {

  if (addLoading.value) return

  if (!addForm.code) {
    ElMessage({
      message: t('emptyRegKeyMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!addForm.roleId) {
    ElMessage({
      message: t('emptyRole'),
      type: "error",
      plain: true
    })
    return
  }

  if (!addForm.expireTime) {
    ElMessage({
      message: t('emptyTimeMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!addForm.count) {
    ElMessage({
      message: t('emptyCountMsg'),
      type: "error",
      plain: true
    })
    return
  }

  addLoading.value = true
  regKeyAdd({...addForm, roleId: addForm.roleId, expireTime: toExpireUtc(addForm.expireTime)}).then(() => {
    showAdd.value = false
    resetForm()
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    getList()
  }).finally(() => {
    addLoading.value = false
  })
}

function deleteRegKey(regKey: RegKeyVo) {
  ElMessageBox.confirm(t('delConfirm', {msg: regKey.code}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    regKeyDelete([regKey.regKeyId]).then(() => {
      getList()
      ElMessage({
        message: t('delSuccessMsg'),
        type: "success",
        plain: true
      })
    })
  });
}

function resetForm() {
  addForm.code = ''
}

function openAdd() {
  genCode()
  showAdd.value = true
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

.reg-key { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; background: var(--mail-surface); }
.scrollbar { flex: 1; min-height: 0; position: relative; }
.scrollbar :deep(.el-scrollbar__view) { min-height: 100%; }
.code-box { padding: 24px; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 20px; }
.code-item { min-width: 0; padding: 22px; background: var(--mail-surface); border: 1px solid var(--mail-border); border-radius: 12px; transition: border-color 160ms, box-shadow 160ms; }
.code-item:hover { border-color: var(--mail-accent); box-shadow: var(--mail-shadow); }
.code-info { display: flex; justify-content: space-between; gap: 8px; }
.info-left { flex: 1; min-width: 0; }
.info-left-item { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding-top: 14px; font-size: 13px; }
.info-left-item > div:first-child { color: var(--mail-muted); }
.info-left-item:first-child { padding-top: 0; padding-bottom: 8px; }
.code { max-width: 100%; color: var(--mail-accent); font-size: 13px; font-weight: 550; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; text-align: left; }
.code:hover { text-decoration: underline; }
.info-right { flex-shrink: 0; }
.empty { display: flex; justify-content: center; align-items: center; min-height: 260px; }
:deep(.history-list.el-dialog) { width: min(540px, calc(100% - 32px)) !important; min-height: 300px; }
.history-list .loading { background: transparent; }
.container { display: grid; gap: 16px; }
.container > * { width: 100%; }
:deep(.el-dialog) { width: min(420px, calc(100% - 32px)) !important; }
.setting { cursor: pointer; }
.gen-code { color: var(--mail-muted); cursor: pointer; }
@media (max-width: 767px) { .code-box { padding: 16px; gap: 16px; } .code-item { padding: 20px; } }
@media (max-width: 480px) {  .header-actions .search { min-width: 120px; } }

</style>
