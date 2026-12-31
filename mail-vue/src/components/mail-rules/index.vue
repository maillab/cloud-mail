<template>
  <div class="mail-rules">
    <div class="mail-rules-toolbar">
      <div class="mail-rules-description">{{ t('mailRulesDesc') }}</div>
      <el-button type="primary" @click="openCreate">{{ t('mailRuleAdd') }}</el-button>
    </div>

    <div v-loading="loading" class="mail-rules-list">
      <div v-if="!loading && rules.length === 0" class="mail-rules-empty">
        <div class="empty-title">{{ t('mailRuleEmpty') }}</div>
        <div class="empty-desc">{{ t('mailRuleEmptyDesc') }}</div>
      </div>
      <div v-for="(rule, index) in rules" :key="rule.ruleId" class="rule-card">
        <div class="rule-main">
          <div class="rule-head">
            <el-switch
                :model-value="rule.enabled"
                :aria-label="t('mailRuleEnabled')"
                @change="value => toggleRule(rule, value)"
            />
            <span class="rule-title">{{ rule.name || summaryText(rule) }}</span>
          </div>
          <div v-if="rule.name" class="rule-summary">{{ summaryText(rule) }}</div>
          <div class="rule-meta">
            <span>{{ rule.notify ? t('mailRuleNotifyOn') : t('mailRuleNotifyOff') }}</span>
            <span v-if="!rule.enabled" class="disabled-text">{{ t('mailRuleDisabled') }}</span>
          </div>
        </div>
        <div class="rule-actions">
          <el-button link type="primary" @click="openEdit(rule)">{{ t('mailRuleModify') }}</el-button>
          <el-button link type="danger" @click="removeRule(rule)">{{ t('mailRuleDelete') }}</el-button>
          <el-button link :disabled="index === 0" :aria-label="t('mailRuleMoveUp')" @click="moveRule(rule, 'up')">↑</el-button>
          <el-button link :disabled="index === rules.length - 1" :aria-label="t('mailRuleMoveDown')" @click="moveRule(rule, 'down')">↓</el-button>
        </div>
      </div>
    </div>

    <el-dialog
        v-model="dialogVisible"
        width="min(800px, calc(100vw - 32px))"
        class="mail-rule-dialog"
        :close-on-click-modal="false"
        append-to-body
    >
      <template #header>
        <div class="rule-dialog-title">{{ editingId ? t('mailRuleEdit') : t('mailRuleNew') }}</div>
      </template>

      <div class="rule-form">
        <section class="rule-section">
          <div class="section-title"><span class="required">*</span>{{ t('mailRuleWhenIf') }}</div>
          <div class="condition-toolbar">
            <el-select v-model="form.matchMode" class="match-mode">
              <el-option :label="t('mailRuleAllConditions')" value="all"/>
              <el-option :label="t('mailRuleAnyConditions')" value="any"/>
            </el-select>
          </div>

          <div v-for="(condition, index) in form.conditions" :key="index" class="editor-row condition-row">
            <el-select v-model="condition.field" class="field-select" @change="onFieldChange(condition)">
              <el-option-group v-for="group in fieldGroups" :key="group.labelKey" :label="t(group.labelKey)">
                <el-option
                    v-for="field in group.fields"
                    :key="field"
                    :label="fieldLabel(field)"
                    :value="field"
                />
              </el-option-group>
            </el-select>
            <el-select v-model="condition.operator" class="operator-select">
              <el-option
                  v-for="operator in operatorsFor(condition.field)"
                  :key="operator"
                  :label="operatorLabel(operator)"
                  :value="operator"
              />
            </el-select>
            <div class="condition-value">
              <el-input-tag
                  v-if="fieldDef(condition.field).kind === 'text'"
                  v-model="condition.values"
                  :placeholder="t('mailRuleValuesPlaceholder')"
              />
              <div v-else-if="fieldDef(condition.field).kind === 'size'" class="value-pair">
                <el-input-number v-model="condition.value" :min="0.01" :precision="2" :step="1" controls-position="right"/>
                <el-select v-model="condition.unit" class="unit-select">
                  <el-option label="KB" value="KB"/>
                  <el-option label="MB" value="MB"/>
                </el-select>
              </div>
              <div v-else-if="fieldDef(condition.field).kind === 'time'" class="value-pair">
                <input v-model="condition.values[0]" class="native-time" type="time" :aria-label="t('mailRuleTimeStart')">
                <span class="time-separator">~</span>
                <input v-model="condition.values[1]" class="native-time" type="time" :aria-label="t('mailRuleTimeEnd')">
              </div>
              <span v-else class="attribute-value">{{ operatorLabel(condition.operator) }}</span>
            </div>
            <el-button
                circle
                text
                :disabled="form.conditions.length <= 1"
                :aria-label="t('mailRuleRemoveCondition')"
                @click="removeCondition(index)"
            >−</el-button>
            <el-button
                circle
                text
                :disabled="form.conditions.length >= maxConditions"
                :aria-label="t('mailRuleAddCondition')"
                @click="addCondition(index)"
            >+</el-button>
          </div>
        </section>

        <section class="rule-section">
          <div class="section-title"><span class="required">*</span>{{ t('mailRuleThen') }}</div>
          <div v-for="(action, index) in form.actions" :key="index" class="editor-row action-row">
            <el-select v-model="action.type" class="action-select" @change="onActionTypeChange(action)">
              <el-option
                  v-for="type in actionTypes"
                  :key="type"
                  :label="actionLabel(type)"
                  :value="type"
              />
            </el-select>
            <div class="action-params">
              <el-select v-if="action.type === 'move'" v-model="action.folderId" :placeholder="t('mailRuleSelectFolder')">
                <el-option :label="t('mailRuleInbox')" :value="0"/>
                <el-option v-for="folder in folders" :key="folder.folderId" :label="folder.name" :value="folder.folderId"/>
              </el-select>
              <el-select v-else-if="action.type === 'mark'" v-model="action.state">
                <el-option v-for="state in markStates" :key="state" :label="markLabel(state)" :value="state"/>
              </el-select>
              <el-input v-else-if="action.type === 'forward'" v-model="action.to" :placeholder="t('mailRuleForwardPlaceholder')" clearable/>
              <div v-else-if="action.type === 'auto_reply'" class="reply-inputs">
                <el-input v-model="action.subject" :placeholder="t('mailRuleReplySubjectPlaceholder')" maxlength="200"/>
                <el-input
                    v-model="action.body"
                    type="textarea"
                    :rows="2"
                    :placeholder="t('mailRuleReplyBodyPlaceholder')"
                    maxlength="2000"
                    show-word-limit
                    resize="none"
                />
              </div>
              <div v-else-if="action.type === 'delete'" class="action-warning">{{ t('mailRuleDeleteWarning') }}</div>
              <div v-else-if="action.type === 'trash_after'" class="action-hint">{{ t('mailRuleTrashAfterHint') }}</div>
            </div>
            <el-button
                circle
                text
                :disabled="form.actions.length <= 1"
                :aria-label="t('mailRuleRemoveAction')"
                @click="removeAction(index)"
            >−</el-button>
            <el-button
                circle
                text
                :disabled="form.actions.length >= maxActions || isDeleteOnly"
                :aria-label="t('mailRuleAddAction')"
                @click="addAction(index)"
            >+</el-button>
          </div>
        </section>

        <section class="rule-section notify-section">
          <div class="notify-label">{{ t('mailRuleNotify') }}</div>
          <el-switch v-model="form.notify" :disabled="isDeleteOnly"/>
          <div class="notify-hint">{{ isDeleteOnly ? t('mailRuleNotifyDeleteHint') : t('mailRuleNotifyHint') }}</div>
        </section>

        <section class="rule-section">
          <div class="rule-name-label">{{ t('mailRuleRuleName') }}</div>
          <el-input v-model="form.name" maxlength="50" :placeholder="summaryText(form)"/>
        </section>
      </div>

      <template #footer>
        <div class="rule-dialog-footer">
          <el-button :loading="saving" @click="saveRule(false)">{{ t('mailRuleSaveOnly') }}</el-button>
          <el-button type="primary" :loading="saving" @click="saveRule(true)">{{ t('mailRuleSaveEnable') }}</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import {computed, onMounted, reactive, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {ElMessage, ElMessageBox} from 'element-plus'
import {folderList} from '@/request/folder.js'
import {
  mailRuleAdd,
  mailRuleDelete,
  mailRuleList,
  mailRuleSort,
  mailRuleUpdate
} from '@/request/mail-rule.js'

defineOptions({
  name: 'mail-rules'
})

const {t} = useI18n()
const maxConditions = 10
const maxActions = 8

const FIELD_DEFS = {
  sender: {labelKey: 'mailRuleFieldSender', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  senderDomain: {labelKey: 'mailRuleFieldSenderDomain', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  recipient: {labelKey: 'mailRuleFieldRecipient', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  cc: {labelKey: 'mailRuleFieldCc', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  recipientOrCc: {labelKey: 'mailRuleFieldRecipientOrCc', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  subject: {labelKey: 'mailRuleFieldSubject', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  body: {labelKey: 'mailRuleFieldBody', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  attachmentName: {labelKey: 'mailRuleFieldAttachmentName', kind: 'text', operators: ['contains_any', 'not_contains_any']},
  hasAttachment: {labelKey: 'mailRuleFieldHasAttachment', kind: 'attachment', operators: ['is_true', 'is_false']},
  size: {labelKey: 'mailRuleFieldSize', kind: 'size', operators: ['gt', 'gte', 'lt', 'lte', 'eq']},
  receivedAt: {labelKey: 'mailRuleFieldReceivedAt', kind: 'time', operators: ['between', 'not_between']}
}

const fieldGroups = [
  {labelKey: 'mailRuleFieldGroupPeople', fields: ['sender', 'senderDomain', 'recipient', 'cc', 'recipientOrCc']},
  {labelKey: 'mailRuleFieldGroupContent', fields: ['subject', 'body', 'attachmentName']},
  {labelKey: 'mailRuleFieldGroupAttributes', fields: ['hasAttachment', 'size', 'receivedAt']}
]

const OPERATOR_LABELS = {
  contains_any: 'mailRuleOpContainsAny',
  not_contains_any: 'mailRuleOpNotContainsAny',
  is_true: 'mailRuleOpIsTrue',
  is_false: 'mailRuleOpIsFalse',
  gt: 'mailRuleOpGt',
  gte: 'mailRuleOpGte',
  lt: 'mailRuleOpLt',
  lte: 'mailRuleOpLte',
  eq: 'mailRuleOpEq',
  between: 'mailRuleOpBetween',
  not_between: 'mailRuleOpNotBetween'
}

const ACTION_LABELS = {
  move: 'mailRuleActionMove',
  mark: 'mailRuleActionMark',
  forward: 'mailRuleActionForward',
  auto_reply: 'mailRuleActionAutoReply',
  delete: 'mailRuleActionDelete',
  trash_after: 'mailRuleActionTrashAfter'
}

const MARK_LABELS = {
  read: 'mailRuleMarkRead',
  unread: 'mailRuleMarkUnread',
  star: 'mailRuleMarkStar',
  unstar: 'mailRuleMarkUnstar'
}

const actionTypes = Object.keys(ACTION_LABELS)
const markStates = Object.keys(MARK_LABELS)

const loading = ref(false)
const saving = ref(false)
const dialogVisible = ref(false)
const editingId = ref(null)
const rules = ref([])
const folders = ref([])

const form = reactive({
  name: '',
  matchMode: 'all',
  conditions: [],
  actions: [],
  notify: true
})

const isDeleteOnly = computed(() => form.actions.some(action => action.type === 'delete'))

function fieldDef(field) {
  return FIELD_DEFS[field] || FIELD_DEFS.sender
}

function fieldLabel(field) {
  return t(fieldDef(field).labelKey)
}

function operatorsFor(field) {
  return fieldDef(field).operators
}

function operatorLabel(operator) {
  return t(OPERATOR_LABELS[operator] || operator)
}

function actionLabel(type) {
  return t(ACTION_LABELS[type] || type)
}

function markLabel(state) {
  return t(MARK_LABELS[state] || state)
}

function folderName(folderId) {
  if (!folderId) return t('mailRuleInbox')
  return folders.value.find(folder => Number(folder.folderId) === Number(folderId))?.name || t('mailRuleDeletedFolder')
}

function newCondition(field = 'sender') {
  const def = fieldDef(field)
  const condition = {field, operator: def.operators[0]}
  if (def.kind === 'text') condition.values = []
  if (def.kind === 'size') {
    condition.value = 1
    condition.unit = 'KB'
  }
  if (def.kind === 'time') {
    condition.values = ['00:00', '23:59']
    condition.offset = new Date().getTimezoneOffset()
  }
  return condition
}

function newAction(type = 'move') {
  if (type === 'move') return {type, folderId: 0}
  if (type === 'mark') return {type, state: 'read'}
  if (type === 'forward') return {type, to: ''}
  if (type === 'auto_reply') return {type, subject: '', body: ''}
  if (type === 'delete') return {type}
  return {type: 'trash_after', days: 30}
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function normalizeLoadedCondition(condition) {
  const def = fieldDef(condition.field)
  const result = {...condition}
  if (def.kind === 'text') result.values = Array.isArray(condition.values) ? [...condition.values] : []
  if (def.kind === 'time') {
    result.values = Array.isArray(condition.values) && condition.values.length === 2 ? [...condition.values] : ['00:00', '23:59']
    result.offset = Number.isInteger(condition.offset) ? condition.offset : new Date().getTimezoneOffset()
  }
  if (def.kind === 'size') {
    result.value = Number(condition.value) || 1
    result.unit = condition.unit === 'MB' ? 'MB' : 'KB'
  }
  return result
}

function onFieldChange(condition) {
  const fresh = newCondition(condition.field)
  for (const key of Object.keys(condition)) delete condition[key]
  Object.assign(condition, fresh)
}

function addCondition(index) {
  if (form.conditions.length >= maxConditions) return
  form.conditions.splice(index + 1, 0, newCondition('sender'))
}

function removeCondition(index) {
  if (form.conditions.length <= 1) return
  form.conditions.splice(index, 1)
}

function onActionTypeChange(action) {
  if (action.type === 'delete') {
    form.actions.splice(0, form.actions.length, {type: 'delete'})
    form.notify = false
    return
  }
  const fresh = newAction(action.type)
  for (const key of Object.keys(action)) delete action[key]
  Object.assign(action, fresh)
  if (!form.actions.some(item => item.type === 'delete')) form.notify = true
}

function addAction(index) {
  if (form.actions.length >= maxActions || isDeleteOnly.value) return
  form.actions.splice(index + 1, 0, newAction('move'))
}

function removeAction(index) {
  if (form.actions.length <= 1) return
  const [removed] = form.actions.splice(index, 1)
  if (removed?.type === 'delete') form.notify = true
}

function conditionSummary(condition) {
  const def = fieldDef(condition.field)
  const operator = operatorLabel(condition.operator)
  if (def.kind === 'attachment') return `${fieldLabel(condition.field)} ${operator}`
  if (def.kind === 'size') return `${fieldLabel(condition.field)} ${operator} ${condition.value ?? ''}${condition.unit || 'KB'}`
  if (def.kind === 'time') return `${fieldLabel(condition.field)} ${operator} ${(condition.values || []).join(' ~ ')}`
  const values = (condition.values || []).filter(Boolean).join(' / ')
  return `${fieldLabel(condition.field)} ${operator}${values ? `「${values}」` : ''}`
}

function actionSummary(action) {
  if (action.type === 'move') return `${actionLabel('move')}「${folderName(action.folderId)}」`
  if (action.type === 'mark') return `${actionLabel('mark')}「${markLabel(action.state)}」`
  if (action.type === 'forward') return `${actionLabel('forward')} ${action.to || ''}`.trim()
  return actionLabel(action.type)
}

function summaryText(rule) {
  const conditions = (rule.conditions || []).map(conditionSummary)
  const actions = (rule.actions || []).map(actionSummary)
  const joinedConditions = conditions.join(rule.matchMode === 'any' ? ` ${t('mailRuleOr')} ` : ` ${t('mailRuleAnd')} `)
  const joinedActions = actions.join(` ${t('mailRuleAnd')} `)
  return `${joinedConditions}${joinedConditions && joinedActions ? ` ${t('mailRuleThenSummary')} ` : ''}${joinedActions}`
}

function openCreate() {
  editingId.value = null
  form.name = ''
  form.matchMode = 'all'
  form.conditions = [newCondition('sender')]
  form.actions = [newAction('move')]
  form.notify = true
  dialogVisible.value = true
}

function openEdit(rule) {
  editingId.value = rule.ruleId
  form.name = rule.name || ''
  form.matchMode = rule.matchMode === 'any' ? 'any' : 'all'
  form.conditions = (rule.conditions || []).map(condition => normalizeLoadedCondition(clone(condition)))
  if (!form.conditions.length) form.conditions = [newCondition('sender')]
  form.actions = (rule.actions || []).map(action => ({...clone(action)}))
  if (!form.actions.length) form.actions = [newAction('move')]
  form.notify = rule.notify !== false
  dialogVisible.value = true
}

function validateForm() {
  if (!form.conditions.length) return t('mailRuleConditionsRequired')
  for (const condition of form.conditions) {
    const def = fieldDef(condition.field)
    if (def.kind === 'text') {
      const values = (condition.values || []).map(value => String(value || '').trim()).filter(Boolean)
      if (!values.length) return t('mailRuleConditionValueRequired')
    }
    if (def.kind === 'size' && (!Number.isFinite(Number(condition.value)) || Number(condition.value) <= 0)) {
      return t('mailRuleSizeInvalid')
    }
    if (def.kind === 'time') {
      const values = condition.values || []
      if (values.length !== 2 || !values[0] || !values[1]) return t('mailRuleTimeInvalid')
    }
  }
  if (!form.actions.length) return t('mailRuleActionRequired')
  for (const action of form.actions) {
    if (action.type === 'forward' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(action.to || '').trim())) {
      return t('mailRuleForwardInvalid')
    }
    if (action.type === 'auto_reply' && !String(action.body || '').trim()) {
      return t('mailRuleAutoReplyBodyInvalid')
    }
  }
  return ''
}

function payloadFromForm(enabled) {
  const conditions = form.conditions.map(condition => {
    const def = fieldDef(condition.field)
    if (def.kind === 'text') {
      return {
        field: condition.field,
        operator: condition.operator,
        values: [...new Set((condition.values || []).map(value => String(value || '').trim()).filter(Boolean))]
      }
    }
    if (def.kind === 'attachment') return {field: condition.field, operator: condition.operator}
    if (def.kind === 'size') return {
      field: condition.field,
      operator: condition.operator,
      value: Number(condition.value),
      unit: condition.unit
    }
    return {
      field: condition.field,
      operator: condition.operator,
      values: [...(condition.values || [])],
      offset: Number.isInteger(condition.offset) ? condition.offset : new Date().getTimezoneOffset()
    }
  })
  const actions = form.actions.map(action => {
    if (action.type === 'forward') return {...action, to: String(action.to || '').trim()}
    if (action.type === 'auto_reply') return {...action, subject: String(action.subject || '').trim(), body: String(action.body || '').trim()}
    return {...action}
  })
  return {
    ruleId: editingId.value || undefined,
    name: String(form.name || '').trim(),
    enabled,
    matchMode: form.matchMode,
    conditions,
    actions,
    notify: isDeleteOnly.value ? false : form.notify
  }
}

async function loadRules() {
  loading.value = true
  try {
    rules.value = await mailRuleList() || []
  } catch {
    // Request interceptor displays the error.
  } finally {
    loading.value = false
  }
}

async function loadFolders() {
  try {
    folders.value = await folderList() || []
  } catch {
    folders.value = []
  }
}

async function saveRule(enabled) {
  if (saving.value) return
  const error = validateForm()
  if (error) {
    ElMessage({message: error, type: 'warning', plain: true})
    return
  }
  saving.value = true
  try {
    const payload = payloadFromForm(enabled)
    if (editingId.value) {
      await mailRuleUpdate(payload)
    } else {
      await mailRuleAdd(payload)
    }
    ElMessage({message: t('mailRuleSaveSuccess'), type: 'success', plain: true})
    dialogVisible.value = false
    await loadRules()
  } catch {
    // Request interceptor displays the server error.
  } finally {
    saving.value = false
  }
}

async function toggleRule(rule, enabled) {
  try {
    await mailRuleUpdate({...payloadFromRule(rule), enabled})
    await loadRules()
  } catch {
    await loadRules()
  }
}

function payloadFromRule(rule) {
  return {
    ruleId: rule.ruleId,
    name: rule.name || '',
    enabled: rule.enabled,
    matchMode: rule.matchMode,
    conditions: clone(rule.conditions || []),
    actions: clone(rule.actions || []),
    notify: rule.notify !== false
  }
}

async function moveRule(rule, direction) {
  try {
    await mailRuleSort(rule.ruleId, direction)
    await loadRules()
  } catch {
    // Request interceptor displays the error.
  }
}

async function removeRule(rule) {
  try {
    await ElMessageBox.confirm(t('mailRuleDeleteConfirm'), t('mailRuleDelete'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    })
  } catch {
    return
  }
  try {
    await mailRuleDelete(rule.ruleId)
    ElMessage({message: t('mailRuleDeleteSuccess'), type: 'success', plain: true})
    await loadRules()
  } catch {
    // Request interceptor displays the error.
  }
}

onMounted(() => {
  loadRules()
  loadFolders()
})
</script>

<style scoped lang="scss">
.mail-rules {
  width: 100%;
  max-width: 920px;
  font-size: 14px;
}

.mail-rules-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}

.mail-rules-description {
  color: var(--regular-text-color);
  line-height: 1.6;
}

.mail-rules-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 48px;
}

.mail-rules-empty {
  padding: 24px;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  text-align: center;
}

.empty-title {
  font-weight: 600;
  margin-bottom: 6px;
}

.empty-desc {
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}

.rule-card {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.rule-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.rule-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rule-title {
  font-weight: 600;
  word-break: break-word;
}

.rule-summary {
  color: var(--regular-text-color);
  line-height: 1.55;
  word-break: break-word;
}

.rule-meta {
  display: flex;
  gap: 12px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.disabled-text {
  color: var(--el-color-warning);
}

.rule-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.rule-dialog-title {
  font-size: 18px;
  font-weight: 600;
}

.rule-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.rule-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-title {
  font-weight: 600;
  line-height: 1.5;
}

.required {
  color: var(--el-color-danger);
  margin-right: 3px;
}

.condition-toolbar {
  padding-left: 4px;
}

.match-mode {
  width: 130px;
}

.editor-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
}

.field-select {
  width: 130px;
  flex: none;
}

.operator-select {
  width: 125px;
  flex: none;
}

.condition-value {
  flex: 1;
  min-width: 0;
}

.value-pair {
  display: flex;
  align-items: center;
  gap: 8px;
}

.unit-select {
  width: 82px;
  flex: none;
}

.native-time {
  height: 32px;
  flex: 1;
  min-width: 0;
  padding: 0 8px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  background: var(--el-fill-color-blank);
  color: var(--el-text-color-regular);
  outline: none;
}

.time-separator {
  color: var(--el-text-color-secondary);
}

.attribute-value {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  color: var(--el-text-color-regular);
}

.action-select {
  width: 180px;
  flex: none;
}

.action-params {
  flex: 1;
  min-width: 0;
}

.action-params > .el-select,
.action-params > .el-input {
  width: 100%;
}

.reply-inputs {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.action-warning {
  color: var(--el-color-danger);
  line-height: 1.6;
  padding: 5px 0;
}

.action-hint {
  color: var(--el-text-color-secondary);
  line-height: 1.6;
  padding: 5px 0;
}

.editor-row > .el-button {
  flex: none;
  margin-left: 0;
}

.notify-section {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  column-gap: 10px;
  row-gap: 4px;
}

.notify-label,
.rule-name-label {
  font-weight: 600;
}

.notify-hint {
  flex-basis: 100%;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.rule-name-label {
  margin-bottom: 2px;
}

.rule-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

@media (max-width: 767px) {
  .mail-rules-toolbar,
  .rule-card {
    align-items: stretch;
    flex-direction: column;
  }

  .rule-actions {
    justify-content: flex-start;
  }

  .editor-row {
    flex-wrap: wrap;
  }

  .field-select,
  .operator-select,
  .action-select {
    width: calc(50% - 5px);
  }

  .action-select {
    width: 100%;
  }

  .condition-value,
  .action-params {
    flex-basis: 100%;
    order: 4;
  }
}
</style>
