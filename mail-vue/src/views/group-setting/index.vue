<template>
  <div class="group-page">
    <div class="loading" :class="firstLoading ? 'loading-show' : 'loading-hide'">
      <loading/>
    </div>
    <el-scrollbar class="scroll" v-if="!firstLoading">
      <div class="page-body">
        <div class="header-bar">
          <div>
            <div class="page-title">Nhóm Email Nội Bộ (@tdcgroup.vn)</div>
            <div class="page-desc">
              Cấu hình danh sách nhóm phòng ban, thành viên nhận thư và danh sách người có quyền gửi cho cả nhóm.
            </div>
          </div>
          <div class="header-actions">
            <el-button type="primary" @click="addGroupRow">+ Thêm nhóm</el-button>
            <el-button type="success" :loading="saving" @click="saveGroupSetting">Lưu cấu hình</el-button>
          </div>
        </div>

        <div v-if="groupList.length === 0" class="empty-box">
          Chưa có nhóm email nào được cấu hình. Bấm <b>+ Thêm nhóm</b> để tạo mới.
        </div>

        <div class="group-grid">
          <div v-for="(item, index) in groupList" :key="index" class="group-card">
            <div class="group-card-header">
              <el-input
                  v-model="item.groupEmail"
                  placeholder="Địa chỉ email nhóm (vd: allstaff@tdcgroup.vn, ketoan@tdcgroup.vn)"
                  style="flex: 1"
              />
              <el-button type="danger" plain size="small" @click="removeGroupRow(index)">Xóa nhóm</el-button>
            </div>

            <!-- Thành viên nhận thư -->
            <div class="group-section">
              <div class="section-top">
                <span class="section-label">Thành viên nhận thư:</span>
                <el-checkbox v-model="item.isAllMembers">Tất cả nhân viên (*)</el-checkbox>
              </div>
              <el-input-tag
                  v-if="!item.isAllMembers"
                  tag-type="primary"
                  v-model="item.members"
                  placeholder="Nhập email thành viên nhận rồi nhấn Enter (có thể dán nhiều email cách nhau bằng dấu phẩy)"
                  @add-tag="(val) => groupTagAdd(item.members, val)"
              />
            </div>

            <!-- Người có quyền gửi -->
            <div class="group-section">
              <div class="section-top">
                <span class="section-label">Người được quyền gửi cho cả nhóm:</span>
                <el-checkbox v-model="item.isAllSenders">Tất cả nội bộ (*)</el-checkbox>
              </div>
              <el-input-tag
                  v-if="!item.isAllSenders"
                  tag-type="warning"
                  v-model="item.senders"
                  placeholder="Nhập email người có quyền gửi rồi nhấn Enter (vd: admin@tdcgroup.vn)"
                  @add-tag="(val) => groupTagAdd(item.senders, val)"
              />
              <div v-if="!item.isAllSenders" class="perm-note">
                * Nhân viên ngoài danh sách này gửi tới nhóm sẽ bị hệ thống từ chối và báo lỗi trả về.
              </div>
            </div>
          </div>
        </div>
      </div>
    </el-scrollbar>
  </div>
</template>

<script setup>
import { defineOptions, onMounted, ref } from 'vue';
import { settingQuery, settingSet } from '@/request/setting.js';
import { isEmail } from '@/utils/verify-utils.js';
import loading from '@/components/loading/index.vue';

defineOptions({
  name: 'group-setting'
});

const firstLoading = ref(true);
const saving = ref(false);
const groupList = ref([]);

onMounted(() => {
  loadGroups();
});

function loadGroups() {
  firstLoading.value = true;
  settingQuery().then(data => {
    const arr = [];
    try {
      const raw = data?.groupConfig;
      const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
      for (const [groupEmail, rule] of Object.entries(parsed)) {
        if (rule === '*') {
          arr.push({ groupEmail, isAllMembers: true, members: [], isAllSenders: true, senders: [] });
        } else if (Array.isArray(rule)) {
          arr.push({ groupEmail, isAllMembers: false, members: [...rule], isAllSenders: true, senders: [] });
        } else if (rule && typeof rule === 'object') {
          const mems = rule.members ?? [];
          const snds = rule.senders ?? '*';
          arr.push({
            groupEmail,
            isAllMembers: mems === '*',
            members: Array.isArray(mems) ? [...mems] : [],
            isAllSenders: snds === '*',
            senders: Array.isArray(snds) ? [...snds] : []
          });
        }
      }
    } catch (e) {
      console.error('Lỗi parse groupConfig:', e);
    }
    groupList.value = arr;
  }).finally(() => {
    firstLoading.value = false;
  });
}

function addGroupRow() {
  groupList.value.push({
    groupEmail: '',
    isAllMembers: false,
    members: [],
    isAllSenders: false,
    senders: ['admin@tdcgroup.vn']
  });
}

function removeGroupRow(index) {
  groupList.value.splice(index, 1);
}

function groupTagAdd(targetList, val) {
  const emails = Array.from(new Set(
      val.split(/[,，\s]+/).map(item => item.trim().toLowerCase()).filter(Boolean)
  ));
  targetList.splice(targetList.length - 1, 1);
  emails.forEach(email => {
    if (isEmail(email) && !targetList.includes(email)) {
      targetList.push(email);
    }
  });
}

function saveGroupSetting() {
  if (saving.value) return;
  const configObj = {};
  for (const item of groupList.value) {
    const gEmail = (item.groupEmail || '').trim().toLowerCase();
    if (!gEmail) continue;
    if (!isEmail(gEmail)) {
      ElMessage({
        message: `Địa chỉ nhóm không hợp lệ: ${gEmail}`,
        type: 'warning',
        plain: true
      });
      return;
    }
    configObj[gEmail] = {
      members: item.isAllMembers ? '*' : item.members,
      senders: item.isAllSenders ? '*' : item.senders
    };
  }

  saving.value = true;
  settingSet({ groupConfig: JSON.stringify(configObj) }).then(() => {
    ElMessage({
      message: 'Đã lưu cấu hình nhóm email thành công!',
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
