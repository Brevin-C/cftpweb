<script setup lang="ts">
import { ChevronRight, FileText, List, Loader2, MessageSquare, Plus, RefreshCw, Search, Send, Users, X } from "lucide-vue-next"
import { computed, nextTick, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import ReadonlyField from "@/components/ReadonlyField.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { pickFirst } from "@/lib/status"

type TabKey = "send" | "sent" | "templates"

const pageSize = 20
const templatePageSize = 10

const activeTab = ref<TabKey>("send")
const users = ref<JsonRecord[]>([])
const templates = ref<JsonRecord[]>([])
const selectedTemplate = ref<JsonRecord | null>(null)
const selectedUserIds = ref<string[]>([])
const userSearch = ref("")
const templatePath = ref("")
const payload = ref("{\n}")
const msgType = ref(1)
const sending = ref(false)

const messages = ref<JsonRecord[]>([])
const messagesLoading = ref(false)
const messagePage = ref(1)
const statusFilter = ref("")
const total = ref(0)
const selectedMessage = ref<JsonRecord | null>(null)
const messageDetailOpen = ref(false)
const templateDetailOpen = ref(false)
const templateEditOpen = ref(false)

const usersLoading = ref(false)
const templatesLoading = ref(false)
const templateSaving = ref(false)
const templatePage = ref(1)
const totalTemplates = ref(0)
const editingTemplatePath = ref("")

const messageCursorStack = ref<string[]>([""])
const messageNextCursor = ref("")
const messageHasMore = ref(false)

const templateCursorStack = ref<string[]>([""])
const templateNextCursor = ref("")
const templateHasMore = ref(false)
const formPath = ref("")
const formTitle = ref("")
const formContent = ref("")
const formDescription = ref("")
const formParameterSchema = ref("{}")
const formVersion = ref(0)
const templateTitleInputRef = ref<HTMLInputElement | null>(null)
const { t } = useAdminLanguage()
const copy = computed(() => t.value.messagesAdmin)
const common = computed(() => t.value.common)

const tabs = computed(() => [
  { key: "send" as const, label: copy.value.tabs.send, icon: Send, count: selectedUserIds.value.length },
  { key: "sent" as const, label: copy.value.tabs.sent, icon: List, count: total.value },
  { key: "templates" as const, label: copy.value.tabs.templates, icon: FileText, count: totalTemplates.value || templates.value.length },
])

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const templateTotalPages = computed(() => Math.max(1, Math.ceil((totalTemplates.value || templates.value.length) / templatePageSize)))
const selectedTemplateFields = computed(() => selectedTemplate.value || {})
const selectedMessageFields = computed(() => selectedMessage.value || {})

function messageFieldLabel(key: string) {
  const labels = copy.value.sent.fieldLabels as Record<string, string>
  return labels[key] || key
}

function templateFieldLabel(key: string) {
  const labels = copy.value.templates.fieldLabels as Record<string, string>
  return labels[key] || key
}

function templateFieldValue(key: string, value: unknown) {
  if (key.endsWith("_at")) return formatDate(value) || String(value ?? "-")
  return value
}

function userId(user: JsonRecord) {
  return String(pickFirst(user, ["id", "user_id", "candidate_ulid", "ulid"]) || "")
}

function userLabel(user: JsonRecord) {
  return String(pickFirst(user, ["name", "nickname", "email", "phone", "id"]) || userId(user) || copy.value.defaults.user)
}

// 收件人本地搜索：只过滤已加载列表，不发请求
const filteredUsers = computed(() => {
  const keyword = userSearch.value.trim().toLowerCase()
  if (!keyword) return users.value
  return users.value.filter((user) =>
    [userLabel(user), userId(user), String(user.email || ""), String(user.phone || "")]
      .some((text) => text.toLowerCase().includes(keyword)),
  )
})

function isUserSelected(user: JsonRecord) {
  return selectedUserIds.value.includes(userId(user))
}

function userInitial(user: JsonRecord) {
  return userLabel(user).trim().charAt(0).toUpperCase()
}

// 全选 = 并入当前过滤结果，不丢已选
function selectAllFiltered() {
  const ids = new Set(selectedUserIds.value)
  for (const user of filteredUsers.value) {
    const id = userId(user)
    if (id) ids.add(id)
  }
  selectedUserIds.value = [...ids]
}

function pathOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(template || {}, ["path", "template_path", "template_id"]) || "")
}

function titleOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(template || {}, ["title_tpl", "title", "name", "template_name", "path"]) || pathOf(template) || copy.value.defaults.template)
}

function messageId(message: JsonRecord | null | undefined) {
  return String(pickFirst(message || {}, ["message_id", "msg_id", "id"]) || "")
}

function messageStatus(message: JsonRecord | null | undefined) {
  return String(pickFirst(message || {}, ["status", "raw_status"]) || "")
}

function messageStatusLabel(status: string) {
  if (status === "1") return copy.value.sent.unread
  if (status === "2") return copy.value.sent.read
  return status || "-"
}

// Graphite 规范：徽章只返回配色三件套，形状交给 .ui-badge
function messageBadgeClass(status: string) {
  if (status === "2") return "border-emerald-200 bg-emerald-50 text-emerald-700"
  if (status === "1") return "border-amber-200 bg-amber-50 text-amber-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

// 高频状态筛选 chips 化：点击即查（watch statusFilter 触发查询）
const sentStatusChips = computed(() => [
  { value: "", label: copy.value.sent.allStatus },
  { value: "1", label: copy.value.sent.unread },
  { value: "2", label: copy.value.sent.read },
])

function extractPayloadTemplate(...texts: unknown[]) {
  const vars = new Set<string>()
  const regex = /\{\{([^}]+)\}\}/g
  for (const text of texts) {
    if (typeof text !== "string") continue
    let match: RegExpExecArray | null
    while ((match = regex.exec(text))) {
      vars.add(match[1].trim().replace(/^\./, ""))
    }
  }
  if (!vars.size) return "{\n}"
  const result: Record<string, string> = {}
  for (const key of vars) result[key] = ""
  return JSON.stringify(result, null, 2)
}

function normalizeParameterSchema(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return "{}"
  JSON.parse(trimmed)
  return trimmed
}

function validatePayload() {
  if (!payload.value.trim()) return true
  try {
    const parsed = JSON.parse(payload.value)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      toast.error(copy.value.toasts.payloadObjectRequired)
      return false
    }
    return true
  } catch (err) {
    toast.error(copy.value.toasts.payloadInvalid(err instanceof Error ? err.message : String(err)))
    return false
  }
}

async function loadUsers() {
  usersLoading.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/user/list")
    const list = Array.isArray(data.users) ? data.users : []
    users.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.usersLoadFailed))
  } finally {
    usersLoading.value = false
  }
}

async function loadTemplates() {
  templatesLoading.value = true
  try {
    const params = new URLSearchParams({
      page_size: String(templatePageSize),
    })
    const cursor = templateCursorStack.value[templatePage.value - 1] || ""
    if (cursor) params.set("cursor", cursor)
    const data = await apiClient<JsonRecord>(`/api/messages/templates?${params}`)
    const list = Array.isArray(data.templates) ? data.templates : []
    templates.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    totalTemplates.value = Number(data.total || data.total_count || templates.value.length)
    templateHasMore.value = Boolean(data.has_more)
    templateNextCursor.value = String(data.next_cursor || "")
    templateCursorStack.value = templateCursorStack.value.slice(0, templatePage.value)
    templateCursorStack.value[templatePage.value] = templateNextCursor.value
    if (!selectedTemplate.value || !templates.value.some((item) => pathOf(item) === pathOf(selectedTemplate.value))) {
      selectedTemplate.value = templates.value[0] || null
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.templatesLoadFailed))
  } finally {
    templatesLoading.value = false
  }
}

async function loadTemplateDetail(path: string) {
  if (!path) return null
  return apiClient<JsonRecord>(`/api/messages/templates/detail?path=${encodeURIComponent(path)}`)
}

async function selectTemplate(template: JsonRecord) {
  selectedTemplate.value = template
  const path = pathOf(template)
  try {
    const detail = await loadTemplateDetail(path)
    if (detail) selectedTemplate.value = { ...template, ...detail }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.templateDetailLoadFailed))
  }
}

async function loadSentMessages() {
  messagesLoading.value = true
  try {
    const params = new URLSearchParams({
      page_size: String(pageSize),
    })
    const cursor = messageCursorStack.value[messagePage.value - 1] || ""
    if (cursor) params.set("cursor", cursor)
    if (statusFilter.value) params.set("status", statusFilter.value)
    const data = await apiClient<JsonRecord>(`/api/messages/sent?${params}`)
    const list = Array.isArray(data.messages) ? data.messages : []
    messages.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total || messages.value.length)
    messageHasMore.value = Boolean(data.has_more)
    messageNextCursor.value = String(data.next_cursor || "")
    messageCursorStack.value = messageCursorStack.value.slice(0, messagePage.value)
    messageCursorStack.value[messagePage.value] = messageNextCursor.value
    if (!selectedMessage.value || !messages.value.some((item) => messageId(item) === messageId(selectedMessage.value))) {
      openMessage(messages.value[0] || null, messageDetailOpen.value)
    }
    if (!messages.value.length) messageDetailOpen.value = false
  } catch (err) {
    console.error(err)
    messages.value = []
    selectedMessage.value = null
    messageDetailOpen.value = false
    toast.error(apiErrorMessage(err, copy.value.toasts.sentLoadFailed))
  } finally {
    messagesLoading.value = false
  }
}

function openMessage(message: JsonRecord | null, open = true) {
  selectedMessage.value = message
  messageDetailOpen.value = open && !!message
}

function closeMessageDetail() {
  messageDetailOpen.value = false
}

async function openTemplateDetail(template: JsonRecord) {
  await selectTemplate(template)
  templateDetailOpen.value = !!selectedTemplate.value
}

function closeTemplateDetail() {
  templateDetailOpen.value = false
}

function startTemplateCreate() {
  resetTemplateForm()
  templateEditOpen.value = true
  void nextTick(() => {
    templateTitleInputRef.value?.focus()
  })
}

async function startTemplateEdit(template: JsonRecord | null = selectedTemplate.value) {
  await editTemplate(template)
  templateEditOpen.value = !!template
  await nextTick()
  templateTitleInputRef.value?.focus()
}

function closeTemplateEdit() {
  templateEditOpen.value = false
  resetTemplateForm()
}

async function sendMessage() {
  if (!selectedUserIds.value.length) {
    toast.error(copy.value.toasts.recipientsRequired)
    return
  }
  if (!templatePath.value) {
    toast.error(copy.value.toasts.templateRequired)
    return
  }
  if (!validatePayload()) return

  sending.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/messages/send", {
      method: "POST",
      body: JSON.stringify({
        user_ids: selectedUserIds.value,
        template_path: templatePath.value,
        payload: payload.value,
        msg_type: msgType.value,
      }),
    })
    toast.success(copy.value.toasts.sendSuccess(data.count))
    selectedUserIds.value = []
    templatePath.value = ""
    payload.value = "{\n}"
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.sendFailed))
  } finally {
    sending.value = false
  }
}

async function editTemplate(template: JsonRecord | null = selectedTemplate.value) {
  if (!template) {
    resetTemplateForm()
    return
  }
  const path = pathOf(template)
  editingTemplatePath.value = path
  formPath.value = path
  formTitle.value = titleOf(template)
  formDescription.value = String(template.description || "")
  formParameterSchema.value = String(template.parameter_schema || "{}")
  formVersion.value = Number(template.version || 0)
  formContent.value = ""

  try {
    const detail = await loadTemplateDetail(path)
    if (detail) {
      selectedTemplate.value = { ...template, ...detail }
      formTitle.value = String(detail.title_tpl || formTitle.value)
      formContent.value = String(detail.content_tpl || "")
      formDescription.value = String(detail.description || formDescription.value)
      formParameterSchema.value = String(detail.parameter_schema || "{}")
      formVersion.value = Number(detail.version || formVersion.value)
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.templateDetailLoadFailed))
  }
}

function resetTemplateForm() {
  editingTemplatePath.value = ""
  formPath.value = ""
  formTitle.value = ""
  formContent.value = ""
  formDescription.value = ""
  formParameterSchema.value = "{}"
  formVersion.value = 0
}

async function saveTemplate() {
  const path = editingTemplatePath.value || formPath.value.trim()
  if (!path || !formTitle.value.trim() || !formContent.value.trim()) {
    toast.error(copy.value.toasts.templateFieldsRequired)
    return
  }
  let parameterSchema = "{}"
  try {
    parameterSchema = normalizeParameterSchema(formParameterSchema.value)
  } catch {
    toast.error(copy.value.toasts.parameterSchemaInvalid)
    return
  }

  templateSaving.value = true
  try {
    await apiClient("/api/messages/templates", {
      method: editingTemplatePath.value ? "PUT" : "POST",
      body: JSON.stringify({
        path,
        title_tpl: formTitle.value,
        content_tpl: formContent.value,
        description: formDescription.value,
        parameter_schema: parameterSchema,
        current_version: formVersion.value,
      }),
    })
    toast.success(editingTemplatePath.value ? copy.value.toasts.templateUpdated : copy.value.toasts.templateCreated)
    const savedPath = path
    templateEditOpen.value = false
    resetTemplateForm()
    await loadTemplates()
    const savedTemplate = templates.value.find((item) => pathOf(item) === savedPath)
    if (savedTemplate) await selectTemplate(savedTemplate)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.templateSaveFailed))
  } finally {
    templateSaving.value = false
  }
}

watch(templatePath, async (path) => {
  if (!path) {
    payload.value = "{\n}"
    return
  }
  const template = templates.value.find((item) => pathOf(item) === path)
  payload.value = extractPayloadTemplate(template?.title_tpl, template?.content_tpl)
  try {
    const detail = await loadTemplateDetail(path)
    payload.value = extractPayloadTemplate(detail?.title_tpl, detail?.content_tpl)
  } catch {
    // Keep the best-effort payload generated from the list response.
  }
})

watch(statusFilter, () => {
  messagePage.value = 1
  messageCursorStack.value = [""]
  messageNextCursor.value = ""
  messageHasMore.value = false
})

watch([activeTab, messagePage, statusFilter], () => {
  if (activeTab.value === "sent") void loadSentMessages()
})

watch(templatePage, () => {
  if (activeTab.value === "templates") void loadTemplates()
})

onMounted(async () => {
  await Promise.all([loadUsers(), loadTemplates()])
})
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="loadUsers">
            <RefreshCw class="h-4 w-4" :class="usersLoading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refreshUsers }}</span>
          </button>
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="loadTemplates">
            <RefreshCw class="h-4 w-4" :class="templatesLoading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refreshTemplates }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- Tabs 分段控件 -->
      <div class="ui-tabs mb-4 max-w-full flex-wrap" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="ui-tab"
          :class="activeTab === tab.key ? 'ui-tab-active' : ''"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          @click="activeTab = tab.key"
        >
          <component :is="tab.icon" class="h-4 w-4" />
          {{ tab.label }}
          <span v-if="tab.count" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ tab.count }}</span>
        </button>
      </div>

      <!-- 发送站内信 -->
      <section v-if="activeTab === 'send'" class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <h2 class="text-[15px] font-semibold text-ink">{{ copy.send.title }}</h2>
        </div>
        <div class="grid gap-6 p-4 md:p-5 lg:grid-cols-2">
          <!-- 左栏：收件人选择 -->
          <div class="min-w-0">
            <div class="mb-1.5 flex items-center justify-between gap-3">
              <span class="ui-label">{{ copy.send.recipients }}</span>
              <div class="flex items-center gap-3">
                <button class="text-xs font-medium text-accent-700 transition-colors duration-150 hover:text-accent-600" type="button" @click="selectAllFiltered">{{ copy.send.selectAll }}</button>
                <button class="text-xs font-medium text-slate-500 transition-colors duration-150 hover:text-slate-700" type="button" @click="selectedUserIds = []">{{ copy.send.clear }}</button>
              </div>
            </div>
            <div class="overflow-hidden rounded-lg ring-1 ring-slate-200 ring-inset">
              <!-- 吸顶工具行：本地搜索过滤 + 已选 N 徽章 -->
              <div class="flex items-center gap-2 border-b border-slate-100 bg-white p-2">
                <div class="relative min-w-0 flex-1">
                  <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input v-model="userSearch" class="ui-input pl-9 pr-9" :placeholder="common.searchCandidate" />
                  <button
                    v-if="userSearch"
                    class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                    type="button"
                    :aria-label="common.clearSelection"
                    @click="userSearch = ''"
                  >
                    <X class="h-3.5 w-3.5" />
                  </button>
                </div>
                <span
                  class="tnum shrink-0 rounded-md px-2 py-0.5 text-xs font-medium"
                  :class="selectedUserIds.length ? 'bg-accent-50 text-accent-700' : 'bg-slate-100 text-slate-500'"
                >
                  {{ common.selectedCount }} {{ selectedUserIds.length }}
                </span>
              </div>
              <div class="max-h-[320px] overflow-y-auto p-1.5 md:max-h-[480px]">
                <label
                  v-for="user in filteredUsers"
                  :key="userId(user)"
                  class="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 transition-colors duration-150"
                  :class="isUserSelected(user) ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                >
                  <input v-model="selectedUserIds" class="h-4 w-4 shrink-0 accent-accent-600" type="checkbox" :value="userId(user)" />
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                    :class="isUserSelected(user) ? 'bg-accent-100 text-accent-700' : 'bg-slate-100 text-slate-500'"
                    aria-hidden="true"
                  >{{ userInitial(user) }}</span>
                  <span class="min-w-0 flex-1 truncate text-sm font-medium text-ink">{{ userLabel(user) }}</span>
                  <UlidChip :value="userId(user)" />
                </label>
                <div v-if="!users.length" class="ui-empty">
                  <div class="ui-empty-icon"><Users class="h-5 w-5" /></div>
                  <p class="text-sm font-medium text-slate-600">{{ copy.send.noUsers }}</p>
                </div>
                <div v-else-if="!filteredUsers.length" class="ui-empty">
                  <div class="ui-empty-icon"><Search class="h-5 w-5" /></div>
                  <p class="text-sm font-medium text-slate-600">{{ common.noResults }}</p>
                </div>
              </div>
            </div>
            <p class="tnum mt-2 text-xs text-slate-400">{{ copy.send.selectedUsers(selectedUserIds.length) }}</p>
          </div>

          <!-- 右栏：模板 / 消息类型 / Payload / 发送 -->
          <div class="space-y-4">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.send.template }}</span>
              <select v-model="templatePath" class="ui-input">
                <option value="">{{ copy.send.selectTemplate }}</option>
                <option v-for="template in templates" :key="pathOf(template)" :value="pathOf(template)">
                  {{ titleOf(template) }} ({{ pathOf(template) }})
                </option>
              </select>
            </label>

            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.send.messageType }}</span>
              <select v-model.number="msgType" class="ui-input">
                <option :value="1">{{ copy.send.messageTypes.system }}</option>
                <option :value="2">{{ copy.send.messageTypes.announcement }}</option>
                <option :value="3">{{ copy.send.messageTypes.marketing }}</option>
                <option :value="4">{{ copy.send.messageTypes.payment }}</option>
                <option :value="5">{{ copy.send.messageTypes.other }}</option>
              </select>
            </label>

            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.send.payload }}</span>
              <textarea v-model="payload" class="ui-textarea min-h-52 font-mono" :placeholder="copy.toasts.payloadObjectRequired" />
            </label>

            <!-- 未选收件人时禁用；原因通过外层 title 提示（禁用按钮不响应 hover） -->
            <div class="inline-flex w-full sm:w-auto" :title="selectedUserIds.length ? undefined : copy.toasts.recipientsRequired">
              <button class="ui-btn ui-btn-primary w-full" :disabled="sending || !selectedUserIds.length" type="button" @click="sendMessage">
                <Loader2 v-if="sending" class="h-4 w-4 animate-spin" />
                <Send v-else class="h-4 w-4" />
                {{ sending ? copy.send.sending : copy.send.sendButton }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 发送记录 -->
      <section v-else-if="activeTab === 'sent'" class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.sent.title }}</h2>
              <p class="tnum mt-0.5 text-xs text-slate-400">{{ copy.sent.summary(pageSize, total) }}</p>
            </div>
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.sent.totalText(total) }}</span>
          </div>
          <!-- 高频状态筛选 chips：点击即查 -->
          <div class="mt-4 flex flex-wrap items-center gap-2" role="tablist">
            <button
              v-for="chip in sentStatusChips"
              :key="chip.value || 'all'"
              type="button"
              role="tab"
              :aria-selected="statusFilter === chip.value"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
              :class="statusFilter === chip.value
                ? 'bg-accent-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
              @click="statusFilter = chip.value"
            >
              {{ chip.label }}
            </button>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="messagesLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.sent.loading }}
          </div>
          <div v-else-if="!messages.length" class="ui-empty">
            <div class="ui-empty-icon"><MessageSquare class="h-5 w-5" /></div>
            <p class="text-sm font-medium text-slate-600">{{ copy.sent.empty }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="message in messages"
              :key="messageId(message)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="messageId(selectedMessage) === messageId(message) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="openMessage(message)"
              @keydown.enter.prevent="openMessage(message)"
              @keydown.space.prevent="openMessage(message)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ pickFirst(message, ["title", "subject", "template_path", "message_id"]) || copy.defaults.message }}</div>
                  <div class="mt-1"><UlidChip :value="messageId(message)" /></div>
                </div>
                <span v-if="messageStatus(message)" class="ui-badge shrink-0" :class="messageBadgeClass(messageStatus(message))">{{ messageStatusLabel(messageStatus(message)) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.sent.columns.user }}</span>
                  <UlidChip :value="String(pickFirst(message, ['user_id', 'user_ulid']) || '')" />
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.sent.columns.time }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(pickFirst(message, ["created_at", "sent_at", "updated_at"]) || "")) }}</span>
                </div>
              </div>
              <button class="ui-btn ui-btn-secondary mt-3 w-full" type="button" @click.stop="openMessage(message)">
                {{ copy.sent.viewDetails }}
              </button>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[840px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th">{{ copy.sent.columns.message }}</th>
                <th class="ui-th w-40 whitespace-nowrap">{{ copy.sent.columns.user }}</th>
                <th class="ui-th w-28 whitespace-nowrap">{{ copy.sent.columns.status }}</th>
                <th class="ui-th tnum w-44 whitespace-nowrap">{{ copy.sent.columns.time }}</th>
                <th class="ui-th w-12"><span class="sr-only">{{ copy.sent.columns.action }}</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="messagesLoading">
                <td colspan="5" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.sent.loading }}
                </td>
              </tr>
              <tr v-else-if="!messages.length">
                <td colspan="5">
                  <div class="ui-empty">
                    <div class="ui-empty-icon"><MessageSquare class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.sent.empty }}</p>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr
                  v-for="message in messages"
                  :key="messageId(message)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="messageId(selectedMessage) === messageId(message) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openMessage(message)"
                  @keydown.enter.prevent="openMessage(message)"
                  @keydown.space.prevent="openMessage(message)"
                >
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ pickFirst(message, ["title", "subject", "template_path", "message_id"]) || copy.defaults.message }}</div>
                    <div class="mt-1"><UlidChip :value="messageId(message)" /></div>
                  </td>
                  <td class="ui-td whitespace-nowrap">
                    <UlidChip :value="String(pickFirst(message, ['user_id', 'user_ulid']) || '')" />
                  </td>
                  <td class="ui-td whitespace-nowrap">
                    <span v-if="messageStatus(message)" class="ui-badge" :class="messageBadgeClass(messageStatus(message))">{{ messageStatusLabel(messageStatus(message)) }}</span>
                    <span v-else class="text-slate-400">-</span>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-slate-600">{{ formatDate(String(pickFirst(message, ["created_at", "sent_at", "updated_at"]) || "")) }}</td>
                  <td class="ui-td">
                    <ChevronRight class="ml-auto h-4 w-4 text-slate-300" aria-hidden="true" />
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.sent.pageText(messagePage, totalPages) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="messagePage <= 1" @click="messagePage--">{{ copy.sent.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!messageHasMore" @click="messagePage++">{{ copy.sent.next }}</button>
          </div>
        </div>
      </section>

      <!-- 模板管理 -->
      <section v-else class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.templates.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.templates.listDescription }}</p>
            </div>
            <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.templates.totalText(totalTemplates || templates.length) }}</span>
              <button class="ui-btn ui-btn-primary flex-1 sm:flex-none" type="button" @click="startTemplateCreate">
                <Plus class="h-4 w-4" />
                {{ copy.templates.createTitle }}
              </button>
            </div>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="templatesLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.templates.loading }}
          </div>
          <div v-else-if="!templates.length" class="ui-empty">
            <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
            <p class="text-sm font-medium text-slate-600">{{ copy.templates.empty }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="template in templates"
              :key="pathOf(template)"
              class="px-4 py-4 transition-colors duration-150"
              :class="pathOf(selectedTemplate) === pathOf(template) ? 'bg-accent-50/60' : ''"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ titleOf(template) }}</div>
                  <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pathOf(template) }}</div>
                  <div v-if="template.description" class="mt-0.5 break-words text-xs text-slate-400">{{ template.description }}</div>
                </div>
                <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">v{{ String(template.version || "-") }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.templates.columns.updatedAt }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(pickFirst(template, ["updated_at", "created_at"]) || "")) }}</span>
                </div>
              </div>
              <div class="mt-3 grid grid-cols-2 gap-2">
                <button class="ui-btn ui-btn-secondary w-full" type="button" @click="openTemplateDetail(template)">{{ copy.templates.viewDetails }}</button>
                <button class="ui-btn ui-btn-secondary w-full" type="button" @click="startTemplateEdit(template)">{{ copy.templates.edit }}</button>
              </div>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[880px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th">{{ copy.templates.columns.template }}</th>
                <th class="ui-th w-24 whitespace-nowrap">{{ copy.templates.columns.version }}</th>
                <th class="ui-th tnum w-44 whitespace-nowrap">{{ copy.templates.columns.updatedAt }}</th>
                <th class="ui-th w-52 whitespace-nowrap text-right">{{ copy.templates.columns.action }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="templatesLoading">
                <td colspan="4" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.templates.loading }}
                </td>
              </tr>
              <tr v-else-if="!templates.length">
                <td colspan="4">
                  <div class="ui-empty">
                    <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.templates.empty }}</p>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr
                  v-for="template in templates"
                  :key="pathOf(template)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="pathOf(selectedTemplate) === pathOf(template) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openTemplateDetail(template)"
                  @keydown.enter.prevent="openTemplateDetail(template)"
                  @keydown.space.prevent="openTemplateDetail(template)"
                >
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ titleOf(template) }}</div>
                    <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pathOf(template) }}</div>
                    <div v-if="template.description" class="mt-0.5 break-words text-xs text-slate-400">{{ template.description }}</div>
                  </td>
                  <td class="ui-td whitespace-nowrap">
                    <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">v{{ String(template.version || "-") }}</span>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-slate-600">{{ formatDate(String(pickFirst(template, ["updated_at", "created_at"]) || "")) }}</td>
                  <td class="ui-td text-right">
                    <div class="flex items-center justify-end gap-2">
                      <button class="ui-btn ui-btn-secondary" type="button" @click.stop="startTemplateEdit(template)">{{ copy.templates.edit }}</button>
                      <ChevronRight class="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.sent.pageText(templatePage, templateTotalPages) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="templatePage <= 1 || templatesLoading" @click="templatePage--">{{ copy.sent.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!templateHasMore || templatesLoading" @click="templatePage++">{{ copy.sent.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 站内信详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="messageDetailOpen && selectedMessage" class="ui-modal-mask p-0 md:p-6" @click.self="closeMessageDetail">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-4xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">{{ copy.sent.detailTitle }}</h3>
                  <div class="mt-1 flex min-w-0 items-center gap-1.5">
                    <span class="shrink-0 text-xs text-slate-400">{{ copy.sent.idPrefix }}</span>
                    <UlidChip :value="messageId(selectedMessage)" />
                  </div>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.sent.close"
                  @click="closeMessageDetail"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body">
                <div class="grid gap-4 md:grid-cols-2">
                  <ReadonlyField
                    v-for="(value, key) in selectedMessageFields"
                    :key="key"
                    :label="messageFieldLabel(String(key))"
                    :value="value"
                    :mono="Array.isArray(value) || (!!value && typeof value === 'object')"
                    :max-height="Array.isArray(value) || (!!value && typeof value === 'object') ? '180px' : undefined"
                  />
                </div>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <!-- 模板详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="templateDetailOpen && selectedTemplate" class="ui-modal-mask p-0 md:p-6" @click.self="closeTemplateDetail">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-4xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">{{ copy.templates.detailTitle }}</h3>
                  <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pathOf(selectedTemplate) }}</p>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.sent.close"
                  @click="closeTemplateDetail"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body">
                <div class="grid gap-4 md:grid-cols-2">
                  <ReadonlyField
                    v-for="(value, key) in selectedTemplateFields"
                    :key="key"
                    :label="templateFieldLabel(String(key))"
                    :value="templateFieldValue(String(key), value)"
                    :mono="Array.isArray(value) || (!!value && typeof value === 'object')"
                    :max-height="Array.isArray(value) || (!!value && typeof value === 'object') ? '180px' : undefined"
                  />
                </div>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <!-- 模板编辑弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="templateEditOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <form class="ui-modal-panel h-full max-h-none w-full max-w-2xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true" @submit.prevent="saveTemplate">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">{{ editingTemplatePath ? copy.templates.editTitle : copy.templates.createTitle }}</h3>
                  <p v-if="editingTemplatePath" class="tnum mt-0.5 break-all text-xs text-slate-400">{{ formPath }}</p>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.sent.close"
                  @click="closeTemplateEdit"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body space-y-4">
                <label class="grid gap-1.5">
                  <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.templates.path }}</span>
                  <input v-model="formPath" class="ui-input" :disabled="!!editingTemplatePath" />
                </label>
                <label class="grid gap-1.5">
                  <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.templates.titleTemplate }}</span>
                  <input ref="templateTitleInputRef" v-model="formTitle" class="ui-input" />
                </label>
                <label class="grid gap-1.5">
                  <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.templates.contentTemplate }}</span>
                  <textarea v-model="formContent" class="ui-textarea min-h-56" />
                </label>
                <label class="grid gap-1.5">
                  <span class="ui-label">{{ copy.templates.description }}</span>
                  <textarea v-model="formDescription" class="ui-textarea min-h-24" />
                </label>
                <label class="grid gap-1.5">
                  <span class="ui-label">{{ copy.templates.parameterSchema }}</span>
                  <textarea v-model="formParameterSchema" class="ui-textarea min-h-32 font-mono" />
                </label>
              </div>

              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" @click="closeTemplateEdit">{{ copy.templates.cancel }}</button>
                <button class="ui-btn ui-btn-primary" :disabled="templateSaving" type="submit">
                  <Loader2 v-if="templateSaving" class="h-4 w-4 animate-spin" />
                  {{ templateSaving ? copy.templates.saving : copy.templates.save }}
                </button>
              </div>
            </form>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
