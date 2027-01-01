<template>
  <div class="perm-box">
    <header class="admin-heading"><div class="heading-copy"><h1>{{ $t('permissions') }}</h1><p>{{ locale === 'zh' ? '配置身份、权限和资源配额。' : 'Configure roles, permissions, and resource limits.' }}</p></div><el-button type="primary" @click="openAddRole"><Icon icon="mail-ui:plus" width="18" height="18"/>{{ $t('addRoleTitle') }}</el-button><div class="heading-secondary"><el-button class="icon-button" text circle :aria-label="locale === 'zh' ? '刷新' : 'Refresh'" :title="locale === 'zh' ? '刷新' : 'Refresh'" @click="refresh"><Icon icon="mail-ui:arrow-clockwise" width="20" height="20"/></el-button></div></header>
    <el-scrollbar class="perm-scrollbar">
      <div class="loading" :class="tableLoading ? 'loading-show' : 'loading-hide'"
           :style="first ? 'background: transparent' : ''">
        <loading/>
      </div>
      <el-table
          :data="roles"
          style="height: 100%;"
          :empty-text="tableLoading ? '' : undefined"
      >
        <el-table-column width="10"/>
        <el-table-column :label="$t('role')" prop="name" :min-width="roleWidth">
          <template #default="props">
            <div class="role-name">
              <span>{{ props.row.name }}</span>
              <span v-if="props.row.isDefault === roleConst.isDefault.OPEN"><el-tag class="def-tag">{{ $t('default') }}</el-tag></span>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="$t('order')" :width="sortWidth" prop="sort"/>
        <el-table-column v-if="desShow" :label="$t('description')" min-width="200" prop="description">
          <template #default="props">
            <div class="description">
              <span>{{ props.row.description }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="$t('tabSetting')" :width="settingWidth">
          <template #default="props">
            <el-dropdown trigger="click">
              <el-button size="small" type="primary">{{ $t('action') }}</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item @click="openRoleSet(props.row)">{{ $t('change') }}</el-dropdown-item>
                  <el-dropdown-item @click="setDef(props.row)">{{ $t('default') }}</el-dropdown-item>
                  <el-dropdown-item @click="delRole(props.row)">{{ $t('delete') }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>
    </el-scrollbar>
    <el-dialog top="5vh" class="dialog" v-model="roleFormShow" @closed="resetForm">
      <template #header>
        <span style="font-size: 18px">{{ dialogType.title }}</span>
        <el-popover
            width="340"
            :title="t('featDesc')"
            placement="bottom"
        >
          <template #reference>
            <Icon class="warning" icon="fe:warning" width="18" height="18"/>
          </template>
          <div style="font-weight: bold;;margin-bottom: 2px;">{{ t('emailInterception') }}</div>
          <div>{{ t('emailInterceptionDesc') }}</div>
          <div style="font-weight: bold;;margin-top: 10px;margin-bottom: 2px;">{{ t('availableDomains') }}</div>
          <div>
            {{ t('availableDomainsDesc') }}
          </div>
        </el-popover>
      </template>
      <div class="dialog-box">
        <el-input :aria-label="$t('roleName')" class="dialog-input" v-model="form.name" type="text" :maxlength="12" :placeholder="$t('roleName')"
                  autocomplete="off" @keyup.enter="roleFormClick"/>
        <el-input :aria-label="$t('description')" class="dialog-input" v-model="form.description" :maxlength="30" type="text"
                  :placeholder="$t('description')" autocomplete="off" @keyup.enter="roleFormClick"/>
        <el-input-tag :aria-label="$t('emailInterception')" class="dialog-input" tag-type="warning" v-model="form.banEmail"
                      @add-tag="banEmailAddTag" type="text" :placeholder="$t('emailInterception')" autocomplete="off"/>
        <el-select
            class="dialog-input"
            v-model="form.availDomain"
            multiple
            filterable
            allow-create
            default-first-option
            :reserve-keyword="false"
            tag-type="success"
            :placeholder="$t('availableDomains')"
            @change="availDomainChange"
        >
          <el-option
              v-for="item in domainOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
          />
        </el-select>
        <div class="dialog-input role-sort">
          <label for="role-sort">{{ $t('order') }}</label>
          <el-input-number id="role-sort" :min="0" :max="9999" v-model.number="form.sort"
                           controls-position="right" autocomplete="off"/>
        </div>
        <el-radio-group v-model="expand" size="small" @change="expandChange" class="perm-expand">
          <el-radio-button :label="$t('expand')" :value="true"/>
          <el-radio-button :label="$t('collapse')" :value="false"/>
        </el-radio-group>
        <el-tree
            :expand-on-click-node="false"
            :check-on-click-node="false"
            ref="tree"
            :data="treeList"
            show-checkbox
            node-key="permId"
            :default-expand-all="expand"
            :props="{
              label: 'name'
            }"
        >
          <template #default="{ node, data }">
            <div>
              <span>{{ node.label }}</span>
              <span class="send-num" v-if="data.permKey === 'email:send'" @click.stop>
                <el-input-number :aria-label="$t('total')" v-if="form.sendType === roleConst.sendType.DAY || form.sendType === roleConst.sendType.COUNT" v-model="form.sendCount" controls-position="right" :min="0" :max="99999" size="small"
                                 :placeholder="$t('total')">
                </el-input-number>
                  <el-select v-model="form.sendType" placeholder="Select" size="small"
                             :style="`width: ${ locale === 'zh' ? 65 : 85 }px;margin-left: 5px;`">
                    <el-option :label="$t('total')" :value="roleConst.sendType.COUNT"/>
                    <el-option :label="$t('daily')" :value="roleConst.sendType.DAY"/>
                    <el-option :label="$t('internal')" :value="roleConst.sendType.INTERNAL"/>
                    <el-option v-if="form.sendType === roleConst.sendType.BAN" :label="$t('btnBan')" :value="roleConst.sendType.BAN" disabled/>
                  </el-select>
              </span>
              <span class="send-num" v-if="data.permKey === 'account:add'" @click.stop>
                <el-input-number :aria-label="$t('total')" v-model="form.accountCount" controls-position="right" :min="0" :max="99999"
                                 size="small" :placeholder="$t('total')">
                </el-input-number>
              </span>
              <span class="send-num" v-if="data.permKey === 'folder:add'" @click.stop>
                <el-input-number v-model="form.folderCount" controls-position="right" :min="0" :max="99999"
                                 :precision="0" :value-on-clear="0" size="small" :aria-label="node.label"
                                 :placeholder="$t('total')"/>
              </span>
            </div>
          </template>
        </el-tree>
        <el-button class="btn" type="primary" :loading="permLoading" @click="roleFormClick"
        >{{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import '@/icons/mail-ui'
import { roleConst } from '@entity-const'
import type { TreeInstance } from 'element-plus'
import type { RoleVo, PermVo } from '@entity/vo/role'
import type {RoleForm} from '@/types/role'
import {Icon} from "@iconify/vue";
import {onActivated, onBeforeUnmount, defineOptions, nextTick, reactive, ref} from "vue";
import {roleAdd, roleDelete, rolePermTree, roleRoleList, roleSet, roleSetDef} from "@/request/role";
import loading from '@/components/loading/index.vue';
import {useRoleStore} from "@/store/role";
import {useUserStore} from "@/store/user";
import {useSettingStore} from "@/store/setting";
import {isEmail, isDomain} from "@/utils/verify-utils";
import {useI18n} from "vue-i18n";

defineOptions({
  name: 'role'
})

const {domainList} = useSettingStore();
const {t, locale} = useI18n();
const userStore = useUserStore();
const roleStore = useRoleStore();
const roleFormShow = ref(false)
const treeList = reactive<PermVo[]>([])
const roles = ref<RoleVo[]>([])
const tree = ref<TreeInstance | null>(null)
const permLoading = ref(false)
const tableLoading = ref(false)
const desShow = ref(true)
const settingWidth = ref<number>()
const sortWidth = ref<number>()
const roleWidth = ref(200)
const first = ref(true)

const dialogType = reactive({
  title: '',
  type: ''
})

const form = reactive<RoleForm>({
  name: '',
  description: null,
  banEmail: [],
  sendType: roleConst.sendType.COUNT,
  sendCount: 0,
  accountCount: 0,
  folderCount: 0,
  sort: 0,
  isDefault: roleConst.isDefault.CLOSE,
  availDomain: []
})


const expand = ref(false)

let chooseRole: RoleVo | undefined

refresh()

rolePermTree().then(tree => {
  treeList.push(...tree)
})

const domainOptions = domainList.map(domain => {
  const cleanDomain = domain.replace(/^@/, '');
  return {label: cleanDomain, value: cleanDomain};
});


function availDomainChange() {
  const index = form.availDomain.findIndex(domain => {
    return !domainOptions.map(option => option.value).includes(domain)
  })
  if (index > -1) {
    form.availDomain.splice(index, 1)
  }
}

function banEmailAddTag(val: string | string[]) {
  const emails = Array.from(new Set(
      String(val).split(/[,，]/).map(item => item.trim()).filter(item => item)
  ));

  form.banEmail.splice(form.banEmail.length - 1, 1)

  emails.forEach(email => {
    if ((isEmail(email) || isDomain(email) || email === '*') && !form.banEmail.includes(email)) {
      form.banEmail.push(email)
    }
  })
}


function roleFormClick() {
  if (permLoading.value) return
  if (dialogType.type === 'add') {
    addRole()
  } else {
    setRole()
  }
}

function setDef(role: RoleVo) {
  roleSetDef(role.roleId).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
    getRoleList()
  })
}

function delRole(role: RoleVo) {
  ElMessageBox.confirm(t('delConfirm', {msg: role.name}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('confirm'),
    type: 'warning'
  }).then(() => {
    roleDelete(role.roleId).then(() => {
      ElMessage({
        message: t('copySuccessMsg'),
        type: "success",
        plain: true
      })
      getRoleList()
      userStore.refreshUserList()
      roleStore.refreshSelect()
    })
  });
}

function expandChange(e?: boolean | string | number) {
  if (e) {
    const nodes = tree.value?.store.nodesMap;
    for (const key in nodes) {
      nodes[key].expanded = true;
    }
  } else {
    const nodes = tree.value?.store.nodesMap;
    for (const key in nodes) {
      nodes[key].expanded = false;
    }
  }

}

function setRole() {

  if (!form.name) {
    ElMessage({
      message: t('emptyRoleNameMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!chooseRole || !tree.value) return
  const checkedId = tree.value.getCheckedKeys()
  const halfId = tree.value.getHalfCheckedKeys()
  const params = {...form, roleId: chooseRole.roleId, permIds: [...checkedId, ...halfId].map(Number)}

  permLoading.value = true
  roleSet(params).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })

    const names = roles.value.map(role => role.name)

    if (!names.includes(params.name)) {
      roleStore.refreshSelect()
    }

    roleFormShow.value = false
    getRoleList()
  }).finally(() => {
    permLoading.value = false
  })
}

function resetForm() {
  form.name = ''
  form.description = null
  form.sort = 0
  form.sendType = roleConst.sendType.COUNT
  form.sendCount = 0
  form.accountCount = 0
  form.folderCount = 0
  form.banEmail = []
  form.availDomain = []
  tree.value?.setCheckedKeys([])
}

function openRoleSet(role: RoleVo) {
  chooseRole = role
  dialogType.title = t('changeRoleTitle')
  dialogType.type = 'set'
  roleFormShow.value = true
  form.sort = role.sort
  form.name = role.name
  form.description = role.description
  form.sendType = role.sendType
  form.sendCount = role.sendCount
  form.accountCount = role.accountCount
  form.folderCount = role.folderCount ?? 0
  form.banEmail = role.banEmail
  form.availDomain = role.availDomain
  nextTick(() => {
    tree.value?.setCheckedKeys(role.permIds)
  })
}


function openAddRole() {
  dialogType.title = t('addRoleTitle')
  dialogType.type = 'add'
  roleFormShow.value = true
}

function addRole() {
  if (!tree.value) return
  const checkedId = tree.value.getCheckedKeys()
  const halfId = tree.value.getHalfCheckedKeys()
  const params = {...form, permIds: [...checkedId, ...halfId].map(Number)}

  permLoading.value = true
  roleAdd(params).then(() => {
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    roleFormShow.value = false
    getRoleList()
    roleStore.refreshSelect()
  }).finally(() => {
    permLoading.value = false
  })
}


function refresh() {
  tableLoading.value = true
  roles.value.length = 0
  getRoleList()
}

function getRoleList() {
  roleRoleList().then(list => {
    roles.value = list
  }).finally(() => {
    tableLoading.value = false
    setTimeout(() => {
      first.value = false
    }, 200)
  })
}

function adjustWidth() {
  desShow.value = window.innerWidth > 767
  settingWidth.value = window.innerWidth < 480 ? (locale.value === 'en' ? 85 : 75) : undefined
  sortWidth.value = window.innerWidth < 480 ? 75 : undefined
  roleWidth.value = window.innerWidth < 480 ? 180 : 200
}

adjustWidth()

window.addEventListener('resize', adjustWidth)
onActivated(adjustWidth)
onBeforeUnmount(() => window.removeEventListener('resize', adjustWidth))


</script>
<style scoped lang="scss">

.admin-heading { padding: 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-shrink: 0; border-bottom: 1px solid var(--mail-border); background: var(--mail-surface); }
.heading-copy { min-width: 0; }
.admin-heading > .el-button { flex-shrink: 0; gap: 7px; margin-left: auto; }
.heading-secondary .el-button { width: 36px; padding: 0; color: var(--mail-muted); }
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

.perm-box { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; background: var(--mail-surface); }
.perm-scrollbar { flex: 1; min-height: 0; position: relative; }
.perm-scrollbar :deep(.el-scrollbar__view) { min-height: 100%; }
.send-num { margin-left: 10px; }
.send-num .el-input-number { width: 95px; }
.def-tag { margin-left: 10px; height: 22px; }
.warning { margin-left: 8px; color: var(--mail-muted); vertical-align: middle; cursor: pointer; }
.role-name, .description { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dialog-box .dialog-input { margin-bottom: 16px; }
.role-sort { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.perm-expand { margin: 2px 0 16px; }
.dialog-box :deep(.el-tree) { padding: 12px; border: 1px solid var(--mail-border); border-radius: 12px; background: var(--mail-canvas); overflow-x: auto; }
.dialog-box :deep(.el-tree-node__content) { min-height: 36px; }
:deep(.el-dialog) { width: min(500px, calc(100% - 32px)) !important; margin-bottom: 24px; }
.btn { width: 100%; margin-top: 20px; }

</style>
