<template>
  <div ref="searchRef" class="all-email-search">
    <button type="button" class="search-placeholder" :aria-label="t('searchMail')" :aria-expanded="visible" @click="openSearch">
      <Icon icon="bytesize:search" width="20" height="20"/>
      <span class="search-placeholder-text" :class="{ 'has-search-text': savedSearchSummary }" :title="savedSearchSummary">
        {{ savedSearchSummary || t('searchMail') }}
      </span>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>
    </button>
    <el-button
      class="mobile-search-button"
      size="default"
      :aria-label="t('searchMail')"
      :aria-expanded="visible"
      @click="openSearch"
    >
      <el-icon :size="20">
        <Icon icon="bytesize:search"/>
      </el-icon>
    </el-button>
    <Transition name="search-panel-fade" @after-enter="focusInputOnDesktop">
      <div v-if="visible" class="search-panel-shell" role="search" :aria-label="t('searchMail')" @click.stop>
        <el-card class="search-panel" shadow="always">
          <div class="search-input">
            <el-input
              ref="inputRef"
              v-model="searchText"
              autocomplete="off"
              :placeholder="searchPlaceholder"
              :aria-label="searchPlaceholder"
              @keyup.enter="handleSearch"
            />
          </div>
          <div class="search-content">
            <div class="search-content-title">{{ t('searchType') }}</div>
            <el-radio-group v-model="searchType" class="search-options" :aria-label="t('searchType')">
              <el-radio-button
                v-for="option in searchOptions"
                :key="option.type"
                :value="option.type"
              >
                {{ option.label }}
              </el-radio-button>
            </el-radio-group>
            <div class="search-content-title search-type-title">{{ t('mailStatus') }}</div>
            <el-radio-group v-model="mailStatus" class="search-options" :aria-label="t('mailStatus')">
              <el-radio-button
                v-for="option in statusOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </el-radio-button>
            </el-radio-group>
            <div class="search-date-range">
              <div class="search-date-field">
                <div class="search-date-label">{{ t('searchDateFrom') }}</div>
                <el-date-picker
                  v-model="startDate"
                  type="date"
                  :editable="false"
                  value-format="YYYY-MM-DD"
                  :placeholder="t('searchStartDate')"
                />
              </div>
              <div class="search-date-field">
                <div class="search-date-label">{{ t('searchDateTo') }}</div>
                <el-date-picker
                  v-model="endDate"
                  type="date"
                  :editable="false"
                  value-format="YYYY-MM-DD"
                  :placeholder="t('searchEndDate')"
                  :disabled-date="disableEndDate"
                />
              </div>
            </div>
          </div>
          <div class="search-actions">
            <el-button @click="handleReset">{{ t('reset') }}</el-button>
            <el-button type="primary" @click="handleSearch">{{ t('search') }}</el-button>
          </div>
        </el-card>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { MailStatus } from '@/types/email'
import {trimMailSearch} from '@/utils/mail-search'
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {Icon} from '@iconify/vue'
import {useI18n} from 'vue-i18n'
import {useAllEmailStore} from '@/store/all-email'

const {t} = useI18n()
const emit = defineEmits(['search', 'reset'])
const allEmailStore = useAllEmailStore()

const searchOptions = computed(() => [
  {label: t('subject'), type: 'subject'},
  {label: t('sender'), type: 'sender'},
  {label: t('searchSenderAddress'), type: 'senderAddress'},
  {label: t('user'), type: 'user'},
  {label: t('selectEmail'), type: 'account'},
])

const statusOptions = computed(() => [
  {label: t('all'), value: 'all'},
  {label: t('received'), value: 'receive'},
  {label: t('sent'), value: 'send'},
  {label: t('selectDeleted'), value: 'delete'},
  {label: t('noRecipientTitle'), value: 'noone'},
])

const searchRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const searchText = ref('')
const searchType = ref('subject')
const mailStatus = ref<MailStatus>('all')
const startDate = ref('')
const endDate = ref('')
const visible = ref(false)
const selectedSearchOption = computed(() =>
  searchOptions.value.find(option => option.type === searchType.value)
)
const savedSearchSummary = computed(() => {
  const params = allEmailStore.searchParams
  const parts = []
  const text = params.text?.trim()
  const fieldKeys: Record<string, string> = {
    subject: 'searchSummarySubject',
    sender: 'searchSummarySender',
    senderAddress: 'searchSummarySenderAddress',
    user: 'searchSummaryUser',
    account: 'searchSummaryAccount',
  }

  if (text) {
    parts.push(`${t(fieldKeys[params.type] || fieldKeys.subject)}:${text}`)
  }
  if (params.status && params.status !== 'all') {
    parts.push(statusOptions.value.find(option => option.value === params.status)?.label || '')
  }
  if (params.startDate && params.endDate) {
    parts.push(`${formatSummaryDate(params.startDate)} ${t('searchSummaryRange')} ${formatSummaryDate(params.endDate)}`)
  } else if (params.startDate) {
    parts.push(`${t('searchSummaryAfter')}:${formatSummaryDate(params.startDate)}`)
  } else if (params.endDate) {
    parts.push(`${t('searchSummaryBefore')}:${formatSummaryDate(params.endDate)}`)
  }
  return parts.filter(Boolean).join('\u00a0\u00a0')
})
const searchPlaceholder = computed(() =>
  t('searchMailBy', {field: selectedSearchOption.value?.label || t('subject')})
)

watch(startDate, value => {
  if (value && endDate.value && endDate.value < value) {
    endDate.value = ''
  }
})

function openSearch() {
  if (visible.value) {
    closeSearch()
    return
  }

  restoreSavedSearch()
  visible.value = true
}

function focusInput() {
  inputRef.value?.focus()
}

function focusInputOnDesktop() {
  if (!window.matchMedia('(max-width: 1024px)').matches) {
    focusInput()
  }
}

function disableEndDate(date: Date) {
  if (!startDate.value) return false

  const start = new Date(`${startDate.value}T00:00:00`)
  return date < start
}

function closeSearch() {
  visible.value = false
  restoreSavedSearch()
}

function restoreSavedSearch() {
  const params = allEmailStore.searchParams
  searchText.value = params.text || ''
  searchType.value = searchOptions.value.some(option => option.type === params.type)
    ? params.type
    : 'subject'
  mailStatus.value = statusOptions.value.some(option => option.value === params.status)
    ? params.status
    : 'all'
  startDate.value = toLocalSearchDate(params.startDate)
  endDate.value = toLocalSearchDate(params.endDate)
}

function toLocalSearchDate(dateValue: string) {
  if (!dateValue) return ''

  const date = new Date(`${dateValue.replace(' ', 'T')}Z`)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatSummaryDate(dateValue: string) {
  return toLocalSearchDate(dateValue)
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && visible.value) {
    closeSearch()
  }
}

function handleDocumentClick(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Element)) return
  const isDatePickerPopup = target?.closest?.(
    '.el-picker__popper, .el-picker-panel'
  )

  if (
    !visible.value
    || searchRef.value?.contains(target)
    || isDatePickerPopup
  ) {
    return
  }

  event.preventDefault()
  event.stopPropagation()
  closeSearch()
}

function formatSearchDate(dateValue: string, endOfDay = false) {
  if (!dateValue) return ''

  const [year, month, day] = dateValue.split('-').map(Number)
  const localDate = new Date(
    year,
    month - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
  )

  return localDate.toISOString().slice(0, 19).replace('T', ' ')
}

function handleSearch() {
  searchText.value = trimMailSearch(searchText.value)
  allEmailStore.setSearchParams({
    text: searchText.value,
    type: searchType.value,
    status: mailStatus.value,
    startDate: formatSearchDate(startDate.value),
    endDate: formatSearchDate(endDate.value, true),
  })
  emit('search')
  closeSearch()
}

function handleReset() {
  searchText.value = ''
  searchType.value = 'subject'
  mailStatus.value = 'all'
  startDate.value = ''
  endDate.value = ''
  allEmailStore.setSearchParams({
    text: '',
    type: 'subject',
    status: 'all',
    startDate: '',
    endDate: '',
  })
  emit('reset')
  closeSearch()
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick, true)
  document.addEventListener('keydown', handleDocumentKeydown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick, true)
  document.removeEventListener('keydown', handleDocumentKeydown, true)
})
</script>

<style lang="scss" scoped>
@use "@/components/email-search/search-panel.scss";
</style>
