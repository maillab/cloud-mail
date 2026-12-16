<template>
  <div class="group-page">
    <div class="loading" :class="firstLoading ? 'loading-show' : 'loading-hide'">
      <loading/>
    </div>
    <el-scrollbar class="scroll" v-if="!firstLoading">
      <div class="page-body">
        <div class="header-bar">
          <div>
            <div class="page-title">{{ t('groupEmailPageTitle') }} {{ domainBadge }}</div>
            <div class="page-desc">
              {{ t('groupEmailDesc') }}
            </div>
          </div>
          <div class="header-actions">
            <el-button @click="exportGroupJson">{{ t('exportJson') }}</el-button>
            <el-button @click="triggerImportJson">{{ t('importJson') }}</el-button>
            <input
                ref="importFileInput"
                type="file"
                accept=".json,application/json"
                style="display: none"
                @change="handleImportJson"
            />
            <el-button type="primary" @click="addGroupRow">{{ t('addGroupBtn') }}</el-button>
            <el-button type="success" :loading="saving" @click="saveGroupSetting">{{ t('saveGroupConfig') }}</el-button>
          </div>
        </div>

        <div v-if="groupList.length === 0" class="empty-box">
          <i18n-t keypath="emptyGroupTip" tag="span">
            <template #action>
              <b>{{ t('addGroupBtn') }}</b>
            </template>
          </i18n-t>
        </div>

        <div class="group-grid">
          <div v-for="(item, index) in groupList" :key="index" class="group-card">
            <div class="group-card-header">
              <el-select
                  v-model="item.groupEmail"
                  filterable
                  allow-create
                  default-first-option
                  :placeholder="t('groupEmailPlaceholder', { domain: primaryDomain })"
                  style="flex: 1"
              >
                <el-option
                    v-for="acc in activeStaffOptions"
                    :key="acc.email"
                    :label="acc.label"
                    :value="acc.email"
                />
              </el-select>
              <el-button type="danger" plain size="small" @click="removeGroupRow(index)">{{ t('removeGroupBtn') }}</el-button>
            </div>

            <!-- Thành viên nhận thư -->
            <div class="group-section">
              <div class="section-top">
                <span class="section-label">{{ t('groupMembersLabel') }}</span>
                <el-checkbox v-model="item.isAllMembers">{{ t('groupAllMembersCheck') }}</el-checkbox>
              </div>
              <el-select
                  v-if="!item.isAllMembers"
                  v-model="item.members"
                  multiple
                  filterable
                  allow-create
                  default-first-option
                  collapse-tags
                  collapse-tags-tooltip
                  :max-collapse-tags="5"
                  :placeholder="t('groupMembersPlaceholder')"
                  style="width: 100%"
                  @change="(vals) => normalizeEmailSelection(item, 'members', vals)"
              >
                <el-option
                    v-for="acc in activeStaffOptions"
                    :key="acc.email"
                    :label="acc.label"
                    :value="acc.email"
                />
              </el-select>
            </div>

            <!-- Người có quyền gửi -->
            <div class="group-section">
              <div class="section-top">
                <span class="section-label">{{ t('groupSendersLabel') }}</span>
                <el-checkbox v-model="item.isAllSenders">{{ t('groupAllSendersCheck') }}</el-checkbox>
              </div>
              <el-select
                  v-if="!item.isAllSenders"
                  v-model="item.senders"
                  multiple
                  filterable
                  allow-create
                  default-first-option
                  collapse-tags
                  collapse-tags-tooltip
                  :max-collapse-tags="5"
                  :placeholder="t('groupSendersPlaceholder', { domain: primaryDomain })"
                  style="width: 100%"
                  @change="(vals) => normalizeEmailSelection(item, 'senders', vals)"
              >
                <el-option
                    v-for="acc in activeStaffOptions"
                    :key="acc.email"
                    :label="acc.label"
                    :value="acc.email"
                />
              </el-select>
              <div v-if="!item.isAllSenders" class="perm-note">
                {{ t('groupSenderPermNote') }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </el-scrollbar>
  </div>
</template>

<script setup>
import { computed, defineOptions, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { settingQuery, settingSet } from '@/request/setting.js';
import { userList } from '@/request/user.js';
import { useUserStore } from '@/store/user.js';
import { isEmail } from '@/utils/verify-utils.js';
import loading from '@/components/loading/index.vue';

defineOptions({
  name: 'group-setting'
});

const { t } = useI18n();

const firstLoading = ref(true);
const saving = ref(false);
const groupList = ref([]);
const activeStaffOptions = ref([]);
const availableDomains = ref([]);
const importFileInput = ref(null);
const userStore = useUserStore();

const primaryDomain = computed(() => {
  if (availableDomains.value.length > 0) {
    return availableDomains.value[0];
  }
  const currentEmail = userStore.user?.email || '';
  return currentEmail.includes('@') ? '@' + currentEmail.split('@')[1] : '@domain.com';
});

const domainBadge = computed(() => {
  return availableDomains.value.length > 0 ? `(${availableDomains.value.join(', ')})` : '';
});

onMounted(() => {
  initData();
});

function parseRawConfigToList(parsed) {
  const arr = [];
  for (const [groupEmail, rule] of Object.entries(parsed)) {
    if (!isEmail(groupEmail)) continue;
    if (rule === '*') {
      arr.push({ groupEmail: groupEmail.toLowerCase(), isAllMembers: true, members: [], isAllSenders: true, senders: [] });
    } else if (Array.isArray(rule)) {
      arr.push({ groupEmail: groupEmail.toLowerCase(), isAllMembers: false, members: [...rule], isAllSenders: true, senders: [] });
    } else if (rule && typeof rule === 'object') {
      const mems = rule.members ?? [];
      const snds = rule.senders ?? '*';
      arr.push({
        groupEmail: groupEmail.toLowerCase(),
        isAllMembers: mems === '*',
        members: Array.isArray(mems) ? [...mems] : [],
        isAllSenders: snds === '*',
        senders: Array.isArray(snds) ? [...snds] : []
      });
    }
  }
  return arr;
}

function isInternalDomainEmail(emailStr, domains) {
  const lower = (emailStr || '').toLowerCase();
  if (!lower.includes('@')) return false;
  if (!domains || domains.length === 0) return true;
  return domains.some(d => lower.endsWith(d.toLowerCase()));
}

async function initData() {
  firstLoading.value = true;
  try {
    const [settingRes, usersRes] = await Promise.all([
      settingQuery(),
      userList({ num: 1, size: 500 }).catch(() => null)
    ]);

    const domains = Array.isArray(settingRes?.domainList) ? settingRes.domainList : [];
    availableDomains.value = domains;

    const raw = settingRes?.groupConfig;
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
    groupList.value = parseRawConfigToList(parsed);

    const rawUsers = usersRes?.list || usersRes?.records || (Array.isArray(usersRes) ? usersRes : []);
    const emailMap = new Map();

    rawUsers.forEach(u => {
      if (u.status === 1 || u.isDel === 1) return;

      if (u.email && isInternalDomainEmail(u.email, domains)) {
        const lower = u.email.toLowerCase();
        const displayName = u.name && u.name !== lower.split('@')[0] ? `${u.name} (${lower})` : lower;
        emailMap.set(lower, { email: lower, label: displayName });
      }

      const subAccounts = u.accountList || u.accounts || [];
      if (Array.isArray(subAccounts)) {
        subAccounts.forEach(acc => {
          if (acc.isDel === 1) return;
          if (acc.email && isInternalDomainEmail(acc.email, domains)) {
            const lower = acc.email.toLowerCase();
            if (!emailMap.has(lower)) {
              const displayName = acc.name && acc.name !== lower.split('@')[0] ? `${acc.name} (${lower})` : lower;
              emailMap.set(lower, { email: lower, label: displayName });
            }
          }
        });
      }
    });

    activeStaffOptions.value = Array.from(emailMap.values()).sort((a, b) => a.email.localeCompare(b.email));
  } catch (e) {
    console.error('Lỗi tải dữ liệu nhóm:', e);
  } finally {
    firstLoading.value = false;
  }
}

function addGroupRow() {
  const currentUserEmail = (userStore.user?.email || '').trim().toLowerCase();
  groupList.value.push({
    groupEmail: '',
    isAllMembers: false,
    members: [],
    isAllSenders: false,
    senders: currentUserEmail ? [currentUserEmail] : []
  });
}

function removeGroupRow(index) {
  groupList.value.splice(index, 1);
}

function normalizeEmailSelection(item, field, vals) {
  const validEmails = [];
  vals.forEach(val => {
    const parts = String(val).split(/[,，\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    parts.forEach(email => {
      if (isEmail(email) && !validEmails.includes(email)) {
        validEmails.push(email);
      }
    });
  });
  item[field] = validEmails;
}

function buildConfigObject() {
  const configObj = {};
  for (const item of groupList.value) {
    const gEmail = (item.groupEmail || '').trim().toLowerCase();
    if (!gEmail) continue;
    if (!isEmail(gEmail)) {
      ElMessage({
        message: t('invalidGroupEmailMsg', { email: gEmail }),
        type: 'warning',
        plain: true
      });
      return null;
    }
    configObj[gEmail] = {
      members: item.isAllMembers ? '*' : item.members,
      senders: item.isAllSenders ? '*' : item.senders
    };
  }
  return configObj;
}

function exportGroupJson() {
  const configObj = buildConfigObject();
  if (!configObj) return;

  const jsonStr = JSON.stringify(configObj, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const domainTag = primaryDomain.value.replace(/^@/, '') || 'internal';

  const link = document.createElement('a');
  link.href = url;
  link.download = `groups-${domainTag}-${dateStr}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function triggerImportJson() {
  importFileInput.value?.click();
}

function handleImportJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(t('invalidJsonStructureMsg'));
      }
      const importedList = parseRawConfigToList(parsed);
      if (importedList.length === 0) {
        ElMessage({
          message: t('emptyJsonGroupMsg'),
          type: 'warning',
          plain: true
        });
        return;
      }
      groupList.value = importedList;
      ElMessage({
        message: t('importJsonSuccessMsg', { count: importedList.length }),
        type: 'success',
        plain: true
      });
    } catch (err) {
      ElMessage({
        message: t('importJsonErrorMsg'),
        type: 'error',
        plain: true
      });
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

function saveGroupSetting() {
  if (saving.value) return;
  const configObj = buildConfigObject();
  if (!configObj) return;

  saving.value = true;
  settingSet({ groupConfig: JSON.stringify(configObj) }).then(() => {
    ElMessage({
      message: t('saveGroupSuccessMsg'),
      type: 'success',
      plain: true
    });
  }).finally(() => {
    saving.value = false;
  });
}
</script>

<style scoped lang="scss">
.group-page {
  height: 100%;
  overflow: hidden;
  background: var(--settings-page-background);
  position: relative;

  .loading {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    width: 100%;
    position: absolute;
    z-index: 2;
  }
  .loading-show { opacity: 1; }
  .loading-hide { opacity: 0; pointer-events: none; transition: opacity 200ms; }
}

.scroll {
  height: 100%;
  width: 100%;
}

.page-body {
  max-width: 900px;
  margin: 0 auto;
  padding: 24px 20px;
}

.header-bar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
  flex-wrap: wrap;

  .page-title {
    font-size: 18px;
    font-weight: bold;
    margin-bottom: 4px;
  }

  .page-desc {
    font-size: 13px;
    color: var(--regular-text-color);
  }

  .header-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
}

.empty-box {
  padding: 40px 20px;
  text-align: center;
  background: var(--el-bg-color);
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  color: var(--regular-text-color);
  font-size: 14px;
}

.group-grid {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.group-card {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  padding: 18px 20px;

  .group-card-header {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .group-section {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px dashed var(--el-border-color-lighter);

    .section-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;

      .section-label {
        font-size: 13px;
        font-weight: 600;
      }
    }

    .perm-note {
      margin-top: 6px;
      font-size: 12px;
      color: var(--el-color-info);
    }
  }
}
</style>
