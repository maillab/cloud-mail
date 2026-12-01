<template>
  <el-scrollbar class="sidebar-scroll">
    <div class="sidebar" :class="{'overflow-nav': overflowOnly}">
      <div v-if="!overflowOnly" class="brand">
        <img :src="logoUrl" alt="" width="32" height="32"/>
        <span :title="brandName">{{ brandName }}</span>
      </div>
      <button v-if="hasPerm('email:send') && !mobile" class="compose-bar" type="button" @click="uiStore.writerRef.open()">
        <Icon icon="lucide:square-pen" width="19" height="19"/>
        {{ $t('compose') }}
      </button>
      <nav :aria-label="$t('mailNavigation')">
        <div class="nav-group">
          <RouterLink v-for="item in mailboxItems" :key="item.name" class="nav-item"
                      :to="{name: item.name}" :aria-current="activeRoute === item.name ? 'page' : null">
            <Icon :icon="item.icon" width="18" height="18" aria-hidden="true"/>
            <span>{{ $t(item.label) }}</span>
          </RouterLink>
        </div>
        <div v-if="managementItems.length" class="nav-group management">
          <p>{{ $t('manage') }}</p>
          <RouterLink v-for="item in managementItems" :key="item.name" class="nav-item"
                      :to="{name: item.name}" :aria-current="activeRoute === item.name ? 'page' : null">
            <Icon :icon="item.icon" width="18" height="18" aria-hidden="true"/>
            <span>{{ $t(item.label) }}</span>
          </RouterLink>
        </div>
      </nav>
    </div>
  </el-scrollbar>
</template>

<script setup>
import {computed} from 'vue'
import {useRoute} from 'vue-router'
import {Icon} from '@iconify/vue'
import {hasPerm} from '@/perm/perm.js'
import {useSettingStore} from '@/store/setting.js'
import {useUiStore} from '@/store/ui.js'

const props = defineProps({
  mobile: Boolean,
  overflowOnly: Boolean,
  primaryNames: {type: Array, default: () => []},
})

const settingStore = useSettingStore()
const uiStore = useUiStore()
const route = useRoute()
const logoUrl = `${import.meta.env.BASE_URL}mail.png`
const brandName = computed(() => settingStore.settings.title || 'Cloud Mail')
const detailFolder = {inbox: 'email', sent: 'send', starred: 'star', 'all-mail': 'all-email'}
const activeRoute = computed(() => route.name === 'content' ? detailFolder[route.params.mailbox] : route.name)

const mailboxItems = computed(() => [
  {name: 'email', label: 'inbox', icon: 'lucide:inbox'},
  {name: 'send', label: 'sent', icon: 'lucide:send', permission: 'email:send'},
  {name: 'draft', label: 'drafts', icon: 'lucide:file-text', permission: 'email:send'},
  {name: 'star', label: 'starred', icon: 'lucide:star'},
  {name: 'setting', label: 'settings', icon: 'lucide:settings'},
].filter(item => (!item.permission || hasPerm(item.permission))
    && (!props.overflowOnly || !props.primaryNames.includes(item.name))))

const managementItems = computed(() => [
  {name: 'analysis', label: 'analytics', icon: 'lucide:pie-chart', permission: 'analysis:query'},
  {name: 'user', label: 'allUsers', icon: 'lucide:users', permission: 'user:query'},
  {name: 'all-email', label: 'allMail', icon: 'lucide:mails', permission: 'all-email:query'},
  {name: 'role', label: 'permissions', icon: 'lucide:lock-keyhole', permission: 'role:query'},
  {name: 'reg-key', label: 'inviteCode', icon: 'lucide:key-round', permission: 'reg-key:query'},
  {name: 'sys-setting', label: 'SystemSettings', icon: 'lucide:settings-2', permission: 'setting:query'},
].filter(item => hasPerm(item.permission)))
</script>

<style scoped>
.sidebar { padding: 10px 12px 24px; }
.sidebar-scroll { height: 100%; }
.overflow-nav { padding: 10px 12px 20px; }
.overflow-nav .nav-item { min-height: 48px; }

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 42px;
  padding-inline: 8px;
  margin-bottom: 12px;
  font-size: 17px;
  font-weight: 650;
}

.brand img { flex: none; object-fit: contain; }
.brand span, .nav-item span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.compose-bar {
  display: flex;
  width: 100%;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-bottom: 16px;
  padding: 4px 12px;
  border-radius: var(--ag-radius-pill);
  background: var(--ag-accent-fill);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--ag-duration-control), transform var(--ag-duration-control);
}

.compose-bar:hover { background: var(--ag-accent-hover); }
.compose-bar:active { transform: scale(.96); }
.nav-group { display: grid; gap: 4px; }
.management { margin-top: 20px; padding-top: 12px; border-top: 1px solid var(--ag-border); }
.management p { padding: 2px 10px 4px; color: var(--ag-text-muted); font-size: 12px; font-weight: 600; }

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 4px 10px;
  border-radius: 8px;
  color: var(--ag-text);
  text-decoration: none;
  transition: background-color var(--ag-duration-control);
}

.nav-item svg { flex: none; color: var(--ag-text-muted); }
.nav-item:hover { background: var(--ag-fill); }
.nav-item[aria-current="page"] { background: var(--ag-accent-soft); color: var(--ag-accent-text); font-weight: 600; }
.nav-item[aria-current="page"] svg { color: inherit; }

@media (max-width: 1024px) {
  .nav-item { min-height: 44px; }
  .sidebar { padding-bottom: max(24px, env(safe-area-inset-bottom)); }
}
</style>
