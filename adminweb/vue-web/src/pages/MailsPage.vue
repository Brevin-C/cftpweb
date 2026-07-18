<script setup lang="ts">
import { ChevronRight, FileText, List, Loader2, Mail, Plus, RefreshCw, Search, Send, Users, X, XCircle } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import JsonPreview from "@/components/JsonPreview.vue"
import ReadonlyField from "@/components/ReadonlyField.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { pickFirst } from "@/lib/status"

type TabKey = "send" | "sent" | "templates"
type TemplateMode = "detail" | "create" | "edit"

const pageSize = 20
const templatePageSize = 10
const activeTab = ref<TabKey>("send")
const templateMode = ref<TemplateMode>("detail")
const users = ref<JsonRecord[]>([])
const templates = ref<JsonRecord[]>([])
const selectedTemplate = ref<JsonRecord | null>(null)
const templateDialogOpen = ref(false)
const selectedUserIds = ref<string[]>([])
const userSearch = ref("")
const templatePath = ref("")
const subject = ref("")
const payload = ref("{\n}")
const sending = ref(false)

const mails = ref<JsonRecord[]>([])
const mailsLoading = ref(false)
const mailPage = ref(1)
const statusFilter = ref("")
const total = ref(0)
const selectedMail = ref<JsonRecord | null>(null)
const mailDetail = ref<JsonRecord | null>(null)
const mailStatusDetail = ref<JsonRecord | null>(null)
const mailDetailLoading = ref(false)
const mailDetailOpen = ref(false)
const canceling = ref(false)
const cancelConfirmOpen = ref(false)
const stats = ref<JsonRecord | null>(null)

const usersLoading = ref(false)
const templatesLoading = ref(false)
const templateSaving = ref(false)
const templatePage = ref(1)
const totalTemplates = ref(0)
const editingTemplatePath = ref("")

const mailCursorStack = ref<string[]>([""])
const mailNextCursor = ref("")
const mailHasMore = ref(false)

const templateCursorStack = ref<string[]>([""])
const templateNextCursor = ref("")
const templateHasMore = ref(false)
const formPath = ref("")
const formName = ref("")
const formSubject = ref("")
const formContent = ref("")
const formDescription = ref("")
const formParameterSchema = ref("{}")
const { t } = useAdminLanguage()
const copy = computed(() => t.value.mailsAdmin)
const common = computed(() => t.value.common)

const tabs = computed(() => [
  { key: "send" as const, label: copy.value.tabs.send, icon: Send, count: selectedUserIds.value.length },
  { key: "sent" as const, label: copy.value.tabs.sent, icon: List, count: total.value },
  { key: "templates" as const, label: copy.value.tabs.templates, icon: FileText, count: totalTemplates.value || templates.value.length },
])
const statusOptions = computed(() => [
  { value: "", label: copy.value.statusOptions.all },
  { value: "SCHEDULING", label: copy.value.statusOptions.scheduling },
  { value: "SENT", label: copy.value.statusOptions.sent },
  { value: "FAILED", label: copy.value.statusOptions.failed },
  { value: "CANCELLED", label: copy.value.statusOptions.cancelled },
])

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const templateTotalPages = computed(() => Math.max(1, Math.ceil((totalTemplates.value || templates.value.length) / templatePageSize)))
const selectedUsers = computed(() => users.value.filter((user) => selectedUserIds.value.includes(userId(user))))
const selectedMailHtml = computed(() => String(mailDetail.value?.html_body || mailDetail.value?.plain_body || selectedMail.value?.html_body || selectedMail.value?.plain_body || ""))
const selectedMailRecord = computed(() => mailDetail.value || selectedMail.value || {})
const selectedMailCanCancel = computed(() => isSchedulingMail(mailStatusDetail.value) || isSchedulingMail(mailDetail.value) || isSchedulingMail(selectedMail.value))
const selectedTemplateFields = computed(() => selectedTemplate.value || {})
const statsCards = computed(() => {
  const counts = stats.value?.status_counts
  if (!counts || typeof counts !== "object" || Array.isArray(counts)) return []

  const entries = Object.entries(counts)
    .map(([key, value]) => ({
      key,
      label: mailStatusLabel(key),
      value: Number(value || 0),
    }))
    .filter((item) => Number.isFinite(item.value))
    .sort((a, b) => a.label.localeCompare(b.label, "zh-CN"))

  const totalCount = entries.reduce((sum, item) => sum + item.value, 0)
  return [{ key: "TOTAL", label: copy.value.totalEmails, value: totalCount }, ...entries]
})

function userId(user: JsonRecord) {
  return String(pickFirst(user, ["id", "user_id", "candidate_ulid", "ulid"]) || "")
}

function userEmail(user: JsonRecord) {
  return String(user.email || "")
}

function userName(user: JsonRecord) {
  return String(pickFirst(user, ["name", "nickname", "email", "id"]) || userEmail(user) || copy.value.defaults.user)
}

// 收件人本地搜索：只过滤已加载列表，不发请求
const filteredUsers = computed(() => {
  const keyword = userSearch.value.trim().toLowerCase()
  if (!keyword) return users.value
  return users.value.filter((user) =>
    [userName(user), userEmail(user), userId(user)]
      .some((text) => text.toLowerCase().includes(keyword)),
  )
})

function isUserSelected(user: JsonRecord) {
  return selectedUserIds.value.includes(userId(user))
}

function userInitial(user: JsonRecord) {
  return userName(user).trim().charAt(0).toUpperCase()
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

function resolvedTemplate(template: JsonRecord | null | undefined) {
  if (!template || typeof template !== "object" || Array.isArray(template)) return {}
  const nested = template.template
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return { ...template, ...(nested as JsonRecord) }
  }
  return template
}

function pathOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(resolvedTemplate(template), ["path", "template_path", "template_id"]) || "")
}

function nameOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(resolvedTemplate(template), ["name", "template_name", "templateName", "subject_template", "subjectTemplate", "path"]) || pathOf(template) || copy.value.defaults.template)
}

function subjectOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(resolvedTemplate(template), ["subject_template", "subjectTemplate"]) || "")
}

function bodyOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(resolvedTemplate(template), ["html_body", "htmlBody", "template_body", "templateBody", "plain_body", "plainBody"]) || "")
}

function descriptionOf(template: JsonRecord | null | undefined) {
  return String(pickFirst(resolvedTemplate(template), ["description"]) || "")
}

function templateFieldValue(key: string, value: unknown) {
  if (key.endsWith("_at")) return formatDate(value) || String(value ?? "-")
  return value
}

function templateFieldLabel(key: string) {
  return copy.value.templateFieldLabels[key as keyof typeof copy.value.templateFieldLabels] || key
}

function mailId(mail: JsonRecord | null | undefined) {
  return String(pickFirst(mail || {}, ["mail_id", "mail_ulid", "id"]) || "")
}

function mailStatus(mail: JsonRecord | null | undefined) {
  return pickFirst(mail || {}, ["status", "raw_status"]) || "-"
}

function isSchedulingMail(mail: JsonRecord | null | undefined) {
  return String(mailStatus(mail)).toUpperCase() === "SCHEDULING"
}

function mailStatusLabel(status: unknown) {
  const value = String(status || "").toUpperCase()
  if (value === "SENT") return copy.value.statusLabels.sent
  if (value === "FAILED") return copy.value.statusLabels.failed
  if (value === "CANCELLED") return copy.value.statusLabels.cancelled
  if (value === "SCHEDULING") return copy.value.statusLabels.scheduling
  if (value === "PENDING") return copy.value.statusLabels.pending
  return value || "-"
}

// Graphite 规范：徽章只提供配色三件套，形状由 .ui-badge 承担
function mailBadgeClass(status: unknown) {
  const value = String(status || "").toUpperCase()
  if (value === "SENT") return "border-emerald-200 bg-emerald-50 text-emerald-700"
  if (value === "SCHEDULING" || value === "PENDING") return "border-amber-200 bg-amber-50 text-amber-700"
  if (value === "FAILED" || value === "CANCELLED") return "border-red-200 bg-red-50 text-red-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/g, "")
}

function extractPayloadTemplate(...texts: unknown[]) {
  const vars = new Set<string>()
  const regex = /\{\{([^}]+)\}\}/g
  for (const text of texts) {
    if (typeof text !== "string") continue
    let match: RegExpExecArray | null
    while ((match = regex.exec(text))) vars.add(match[1].trim().replace(/^\./, ""))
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

function validateTemplatePayload() {
  if (!templatePath.value || !payload.value.trim()) return true
  try {
    const parsed = JSON.parse(payload.value)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      toast.error(copy.value.toasts.payloadObjectRequired)
      return false
    }
    return true
  } catch (err) {
    toast.error(copy.value.toasts.payloadJsonInvalid(err instanceof Error ? err.message : String(err)))
    return false
  }
}

async function loadUsers() {
  usersLoading.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/user/list")
    const list = Array.isArray(data.users) ? data.users : []
    users.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item) && !!item.email)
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
    const data = await apiClient<JsonRecord>(`/api/mails/templates?${params}`)
    const list = Array.isArray(data.templates) ? data.templates : []
    templates.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    totalTemplates.value = Number(data.total || templates.value.length)
    templateHasMore.value = Boolean(data.has_more)
    templateNextCursor.value = String(data.next_cursor || "")
    templateCursorStack.value = templateCursorStack.value.slice(0, templatePage.value)
    templateCursorStack.value[templatePage.value] = templateNextCursor.value
    if (!selectedTemplate.value || !templates.value.some((item) => pathOf(item) === pathOf(selectedTemplate.value))) {
      selectedTemplate.value = templates.value[0] || null
      templateMode.value = selectedTemplate.value ? "detail" : "create"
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
  return apiClient<JsonRecord>(`/api/mails/templates/detail?path=${encodeURIComponent(path)}`)
}

async function selectTemplate(template: JsonRecord) {
  selectedTemplate.value = template
  templateMode.value = "detail"
  try {
    const detail = await loadTemplateDetail(pathOf(template))
    if (detail) selectedTemplate.value = { ...template, ...detail }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.templateDetailLoadFailed))
  }
}

async function openTemplateDetail(template: JsonRecord) {
  await selectTemplate(template)
  templateDialogOpen.value = !!selectedTemplate.value
}

async function openTemplateEdit(template: JsonRecord | null = selectedTemplate.value) {
  await editTemplate(template)
  templateDialogOpen.value = !!template
}

function closeTemplateDialog() {
  templateDialogOpen.value = false
  if (templateMode.value !== "detail") {
    templateMode.value = "detail"
    resetTemplateForm()
  }
}

async function loadStats() {
  try {
    stats.value = await apiClient<JsonRecord>("/api/mails/stats")
  } catch {
    stats.value = null
  }
}

async function loadSentMails() {
  mailsLoading.value = true
  try {
    const params = new URLSearchParams({ page_size: String(pageSize) })
    const cursor = mailCursorStack.value[mailPage.value - 1] || ""
    if (cursor) params.set("cursor", cursor)
    if (statusFilter.value) params.set("status", statusFilter.value)
    const data = await apiClient<JsonRecord>(`/api/mails/sent?${params}`)
    const list = Array.isArray(data.mails) ? data.mails : []
    mails.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total || mails.value.length)
    mailHasMore.value = Boolean(data.has_more)
    mailNextCursor.value = String(data.next_cursor || "")
    mailCursorStack.value = mailCursorStack.value.slice(0, mailPage.value)
    mailCursorStack.value[mailPage.value] = mailNextCursor.value
    if (!selectedMail.value || !mails.value.some((item) => mailId(item) === mailId(selectedMail.value))) {
      await openMail(mails.value[0] || null, mailDetailOpen.value)
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.sentLoadFailed))
  } finally {
    mailsLoading.value = false
  }
}

async function sendMail() {
  if (!selectedUsers.value.length) {
    toast.error(copy.value.toasts.recipientsRequired)
    return
  }
  if (!templatePath.value && !subject.value.trim()) {
    toast.error(copy.value.toasts.subjectRequired)
    return
  }
  if (!templatePath.value && !payload.value.trim()) {
    toast.error(copy.value.toasts.bodyRequired)
    return
  }
  if (!validateTemplatePayload()) return

  sending.value = true
  let count = 0
  try {
    for (const user of selectedUsers.value) {
      await apiClient("/api/mails/send", {
        method: "POST",
        body: JSON.stringify({
          to_email: userEmail(user),
          to_name: userName(user),
          subject: subject.value,
          template_path: templatePath.value,
          payload: payload.value,
          html_body: templatePath.value ? "" : payload.value,
          plain_body: templatePath.value ? "" : stripHtml(payload.value),
        }),
      })
      count += 1
    }
    toast.success(copy.value.toasts.sendSuccess(count))
    selectedUserIds.value = []
    templatePath.value = ""
    subject.value = ""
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
    startCreateTemplate()
    return
  }
  templateMode.value = "edit"
  const path = pathOf(template)
  editingTemplatePath.value = path
  formPath.value = path
  formName.value = nameOf(template)
  formSubject.value = subjectOf(template)
  formContent.value = bodyOf(template)
  formDescription.value = descriptionOf(template)
  formParameterSchema.value = String(template.parameter_schema || "{}")

  try {
    const detail = await loadTemplateDetail(path)
    if (detail) {
      const merged = resolvedTemplate({ ...template, ...detail })
      selectedTemplate.value = merged
      formName.value = nameOf(merged)
      formSubject.value = subjectOf(merged)
      formContent.value = bodyOf(merged)
      formDescription.value = descriptionOf(merged)
      formParameterSchema.value = String(merged.parameter_schema || "{}")
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.templateDetailLoadFailed))
  }
}

function resetTemplateForm() {
  editingTemplatePath.value = ""
  formPath.value = ""
  formName.value = ""
  formSubject.value = ""
  formContent.value = ""
  formDescription.value = ""
  formParameterSchema.value = "{}"
}

function startCreateTemplate() {
  selectedTemplate.value = null
  templateMode.value = "create"
  resetTemplateForm()
  templateDialogOpen.value = true
}

async function saveTemplate() {
  const path = editingTemplatePath.value || formPath.value.trim()
  if (!path || !formName.value.trim() || !formSubject.value.trim() || !formContent.value.trim()) {
    toast.error(copy.value.toasts.templateRequired)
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
    await apiClient("/api/mails/templates", {
      method: editingTemplatePath.value ? "PUT" : "POST",
      body: JSON.stringify({
        path,
        name: formName.value,
        subject_template: formSubject.value,
        html_body: formContent.value,
        plain_body: stripHtml(formContent.value),
        description: formDescription.value,
        parameter_schema: parameterSchema,
      }),
    })
    toast.success(editingTemplatePath.value ? copy.value.toasts.templateUpdated : copy.value.toasts.templateCreated)
    const savedPath = path
    resetTemplateForm()
    templateMode.value = "detail"
    templateDialogOpen.value = false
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

async function openMail(mail: JsonRecord | null, open = true) {
  selectedMail.value = mail
  mailDetailOpen.value = open && !!mail
  mailDetail.value = null
  mailStatusDetail.value = null
  const id = mailId(mail)
  if (!id) return

  mailDetailLoading.value = true
  try {
    mailDetail.value = await apiClient<JsonRecord>(`/api/mails?mail_id=${encodeURIComponent(id)}`)
    mailStatusDetail.value = await apiClient<JsonRecord>(`/api/mails/status?mail_id=${encodeURIComponent(id)}`)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.mailDetailLoadFailed))
  } finally {
    mailDetailLoading.value = false
  }
}

function closeMailDetail() {
  mailDetailOpen.value = false
}

// 危险操作规范：取消邮件先弹确认框，确认后才执行
function requestCancelMail() {
  if (!mailId(selectedMail.value)) return
  if (!selectedMailCanCancel.value) {
    toast.error(copy.value.toasts.cancelNotAllowed)
    return
  }
  cancelConfirmOpen.value = true
}

async function cancelMail() {
  const id = mailId(selectedMail.value)
  if (!id) return
  if (!selectedMailCanCancel.value) {
    toast.error(copy.value.toasts.cancelNotAllowed)
    return
  }
  canceling.value = true
  try {
    await apiClient("/api/mails/cancel", { method: "POST", body: JSON.stringify({ mail_id: id }) })
    toast.success(copy.value.toasts.mailCancelled)
    cancelConfirmOpen.value = false
    await loadSentMails()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.cancelFailed))
  } finally {
    canceling.value = false
  }
}

watch(templatePath, async (path) => {
  if (!path) {
    payload.value = "{\n}"
    return
  }
  const template = templates.value.find((item) => pathOf(item) === path)
  payload.value = extractPayloadTemplate(subjectOf(template), bodyOf(template || {}))
  try {
    const detail = await loadTemplateDetail(path)
    payload.value = extractPayloadTemplate(subjectOf(detail), bodyOf(detail))
  } catch {
    // Keep the best-effort payload generated from the list response.
  }
})

watch(statusFilter, () => {
  mailPage.value = 1
  mailCursorStack.value = [""]
  mailNextCursor.value = ""
  mailHasMore.value = false
})

watch([activeTab, mailPage, statusFilter], () => {
  if (activeTab.value === "sent") void loadSentMails()
})

watch(templatePage, () => {
  if (activeTab.value === "templates") void loadTemplates()
})

onMounted(async () => {
  await Promise.all([loadUsers(), loadTemplates(), loadStats()])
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
      <!-- 邮件统计 -->
      <section v-if="statsCards.length" class="ui-card mb-4 p-4 md:p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <h2 class="text-[15px] font-semibold text-ink">{{ copy.statsTitle }}</h2>
            <p class="mt-0.5 text-xs text-slate-400">{{ copy.statsDescription }}</p>
          </div>
          <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.statsBadge }}</span>
        </div>
        <div class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-5">
          <div v-for="card in statsCards" :key="card.key" class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5" :title="card.key">
            <p class="truncate text-[13px] font-medium text-slate-500">{{ card.label }}</p>
            <p class="tnum mt-2 text-[28px] font-semibold tracking-tight" :class="card.key === 'TOTAL' ? 'text-accent-700' : 'text-ink'">{{ card.value }}</p>
          </div>
        </div>
      </section>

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

      <!-- 发送邮件 -->
      <section v-if="activeTab === 'send'" class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <h2 class="text-[15px] font-semibold text-ink">{{ copy.sendTitle }}</h2>
        </div>
        <div class="grid gap-6 p-4 md:p-5 lg:grid-cols-2">
          <!-- 左栏：收件人选择 -->
          <div class="min-w-0">
            <div class="mb-1.5 flex items-center justify-between gap-3">
              <span class="ui-label">{{ copy.recipients }}</span>
              <div class="flex items-center gap-3">
                <button class="text-xs font-medium text-accent-700 transition-colors duration-150 hover:text-accent-600" type="button" @click="selectAllFiltered">{{ copy.selectAll }}</button>
                <button class="text-xs font-medium text-slate-500 transition-colors duration-150 hover:text-slate-700" type="button" @click="selectedUserIds = []">{{ copy.clear }}</button>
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
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium text-ink">{{ userName(user) }}</span>
                    <span class="block truncate text-xs text-slate-400">{{ userEmail(user) }}</span>
                  </span>
                  <UlidChip :value="userId(user)" />
                </label>
                <div v-if="!users.length" class="ui-empty">
                  <div class="ui-empty-icon"><Users class="h-5 w-5" /></div>
                  <p class="text-sm font-medium text-slate-600">{{ copy.noUsers }}</p>
                </div>
                <div v-else-if="!filteredUsers.length" class="ui-empty">
                  <div class="ui-empty-icon"><Search class="h-5 w-5" /></div>
                  <p class="text-sm font-medium text-slate-600">{{ common.noResults }}</p>
                </div>
              </div>
            </div>
            <p class="tnum mt-2 text-xs text-slate-400">{{ copy.selectedUsers(selectedUserIds.length) }}</p>
          </div>

          <!-- 右栏：模板 / 主题 / Payload / 发送 -->
          <div class="space-y-4">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.template }}</span>
              <select v-model="templatePath" class="ui-input">
                <option value="">{{ copy.noTemplateOption }}</option>
                <option v-for="template in templates" :key="pathOf(template)" :value="pathOf(template)">
                  {{ nameOf(template) }} ({{ pathOf(template) }})
                </option>
              </select>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.subject }}</span>
              <input v-model="subject" class="ui-input" :placeholder="copy.subjectPlaceholder" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ templatePath ? copy.payloadLabel : copy.bodyLabel }}</span>
              <textarea v-model="payload" class="ui-textarea min-h-52 font-mono" :placeholder="templatePath ? copy.toasts.payloadObjectRequired : copy.toasts.bodyRequired" />
            </label>
            <!-- 未选收件人时禁用；原因通过外层 title 提示（禁用按钮不响应 hover） -->
            <div class="inline-flex w-full sm:w-auto" :title="selectedUserIds.length ? undefined : copy.toasts.recipientsRequired">
              <button class="ui-btn ui-btn-primary w-full" :disabled="sending || !selectedUserIds.length" type="button" @click="sendMail">
                <Loader2 v-if="sending" class="h-4 w-4 animate-spin" />
                <Mail v-else class="h-4 w-4" />
                {{ sending ? copy.sending : copy.sendMail }}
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
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.sentTitle }}</h2>
              <p class="tnum mt-0.5 text-xs text-slate-400">{{ copy.sentDescription(pageSize, total) }}</p>
            </div>
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(total) }}</span>
          </div>
          <!-- 高频状态筛选 chips：点击即查 -->
          <div class="mt-4 flex flex-wrap items-center gap-2" role="tablist">
            <button
              v-for="option in statusOptions"
              :key="option.value || 'all'"
              type="button"
              role="tab"
              :aria-selected="statusFilter === option.value"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
              :class="statusFilter === option.value
                ? 'bg-accent-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
              @click="statusFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="mailsLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="!mails.length" class="ui-empty">
            <div class="ui-empty-icon"><Mail class="h-5 w-5" /></div>
            <p class="text-sm font-medium text-slate-600">{{ copy.emptySent }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="mail in mails"
              :key="mailId(mail)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="mailId(selectedMail) === mailId(mail) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="openMail(mail)"
              @keydown.enter.prevent="openMail(mail)"
              @keydown.space.prevent="openMail(mail)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ pickFirst(mail, ["subject", "template_path", "mail_id"]) || copy.defaults.mail }}</div>
                  <div class="mt-1"><UlidChip :value="mailId(mail)" /></div>
                </div>
                <span class="ui-badge shrink-0" :class="mailBadgeClass(mailStatus(mail))">{{ mailStatusLabel(mailStatus(mail)) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.recipient }}</span>
                  <span class="break-all text-right text-slate-700">{{ pickFirst(mail, ["to_email", "recipient_email", "user_email"]) || "-" }}</span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.time }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(pickFirst(mail, ["created_at", "sent_at", "updated_at"]) || "")) }}</span>
                </div>
              </div>
              <button class="ui-btn ui-btn-secondary mt-3 w-full" type="button" @click.stop="openMail(mail)">
                {{ copy.viewDetails }}
              </button>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[960px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th">{{ copy.columns.mail }}</th>
                <th class="ui-th w-56 whitespace-nowrap">{{ copy.columns.recipient }}</th>
                <th class="ui-th w-28 whitespace-nowrap">{{ copy.columns.status }}</th>
                <th class="ui-th tnum w-44 whitespace-nowrap">{{ copy.columns.time }}</th>
                <th class="ui-th w-12"><span class="sr-only">{{ copy.columns.action }}</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="mailsLoading">
                <td colspan="5" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </td>
              </tr>
              <tr v-else-if="!mails.length">
                <td colspan="5">
                  <div class="ui-empty">
                    <div class="ui-empty-icon"><Mail class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.emptySent }}</p>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr
                  v-for="mail in mails"
                  :key="mailId(mail)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="mailId(selectedMail) === mailId(mail) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openMail(mail)"
                  @keydown.enter.prevent="openMail(mail)"
                  @keydown.space.prevent="openMail(mail)"
                >
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ pickFirst(mail, ["subject", "template_path", "mail_id"]) || copy.defaults.mail }}</div>
                    <div class="mt-1"><UlidChip :value="mailId(mail)" /></div>
                  </td>
                  <td class="ui-td break-all text-slate-600">{{ pickFirst(mail, ["to_email", "recipient_email", "user_email"]) || "-" }}</td>
                  <td class="ui-td whitespace-nowrap">
                    <span class="ui-badge" :class="mailBadgeClass(mailStatus(mail))">{{ mailStatusLabel(mailStatus(mail)) }}</span>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-slate-600">{{ formatDate(String(pickFirst(mail, ["created_at", "sent_at", "updated_at"]) || "")) }}</td>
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
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(mailPage, totalPages) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="mailPage <= 1" @click="mailPage--">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!mailHasMore" @click="mailPage++">{{ copy.next }}</button>
          </div>
        </div>
      </section>

      <!-- 模板管理 -->
      <section v-else class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.templateListTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.templateListDescription }}</p>
            </div>
            <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(totalTemplates || templates.length) }}</span>
              <button class="ui-btn ui-btn-primary flex-1 sm:flex-none" type="button" @click="startCreateTemplate">
                <Plus class="h-4 w-4" />
                {{ copy.createTemplate }}
              </button>
            </div>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="templatesLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="!templates.length" class="ui-empty">
            <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
            <p class="text-sm font-medium text-slate-600">{{ copy.emptyTemplates }}</p>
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
                  <div class="break-words text-sm font-medium text-ink">{{ nameOf(template) }}</div>
                  <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pathOf(template) }}</div>
                  <div v-if="template.description" class="mt-0.5 break-words text-xs text-slate-400">{{ template.description }}</div>
                </div>
                <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">v{{ String(template.version || "-") }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.templateColumns.updatedAt }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(pickFirst(template, ["updated_at", "created_at"]) || "")) }}</span>
                </div>
              </div>
              <div class="mt-3 grid grid-cols-2 gap-2">
                <button class="ui-btn ui-btn-secondary w-full" type="button" @click="openTemplateDetail(template)">{{ copy.viewDetails }}</button>
                <button class="ui-btn ui-btn-secondary w-full" type="button" @click="openTemplateEdit(template)">{{ copy.editTemplate }}</button>
              </div>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[880px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th">{{ copy.template }}</th>
                <th class="ui-th w-24 whitespace-nowrap">{{ copy.templateColumns.version }}</th>
                <th class="ui-th tnum w-44 whitespace-nowrap">{{ copy.templateColumns.updatedAt }}</th>
                <th class="ui-th w-52 whitespace-nowrap text-right">{{ copy.templateColumns.action }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="templatesLoading">
                <td colspan="4" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </td>
              </tr>
              <tr v-else-if="!templates.length">
                <td colspan="4">
                  <div class="ui-empty">
                    <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.emptyTemplates }}</p>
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
                    <div class="break-words font-medium text-ink">{{ nameOf(template) }}</div>
                    <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pathOf(template) }}</div>
                    <div v-if="template.description" class="mt-0.5 break-words text-xs text-slate-400">{{ template.description }}</div>
                  </td>
                  <td class="ui-td whitespace-nowrap">
                    <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">v{{ String(template.version || "-") }}</span>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-slate-600">{{ formatDate(String(pickFirst(template, ["updated_at", "created_at"]) || "")) }}</td>
                  <td class="ui-td text-right">
                    <div class="flex items-center justify-end gap-2">
                      <button class="ui-btn ui-btn-secondary" type="button" @click.stop="openTemplateEdit(template)">{{ copy.editTemplate }}</button>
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
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(templatePage, templateTotalPages) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="templatePage <= 1 || templatesLoading" @click="templatePage--">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!templateHasMore || templatesLoading" @click="templatePage++">{{ copy.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 模板详情 / 编辑弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="templateDialogOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-4xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">
                    {{ templateMode === "detail" ? copy.templateDetails : editingTemplatePath ? copy.editTemplate : copy.createTemplate }}
                  </h3>
                  <p v-if="templateMode === 'detail' && selectedTemplate" class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pathOf(selectedTemplate) }}</p>
                  <p v-else-if="editingTemplatePath" class="tnum mt-0.5 break-all text-xs text-slate-400">{{ formPath }}</p>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.close"
                  @click="closeTemplateDialog"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body">
                <template v-if="templateMode === 'detail'">
                  <div v-if="!selectedTemplate" class="ui-empty">
                    <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.selectTemplate }}</p>
                  </div>
                  <div v-else class="grid gap-4 md:grid-cols-2">
                    <ReadonlyField
                      v-for="(value, key) in selectedTemplateFields"
                      :key="key"
                      :label="templateFieldLabel(String(key))"
                      :value="templateFieldValue(String(key), value)"
                      :mono="Array.isArray(value) || (!!value && typeof value === 'object')"
                      :max-height="Array.isArray(value) || (!!value && typeof value === 'object') ? '180px' : undefined"
                    />
                  </div>
                </template>

                <form v-else id="mail-template-form" class="space-y-4" @submit.prevent="saveTemplate">
                  <label class="grid gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.fields.path }}</span>
                    <input v-model="formPath" class="ui-input" :disabled="!!editingTemplatePath" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.fields.name }}</span>
                    <input v-model="formName" class="ui-input" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.fields.subjectTemplate }}</span>
                    <input v-model="formSubject" class="ui-input" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-red-600" aria-hidden="true">*</span>{{ copy.fields.htmlBody }}</span>
                    <textarea v-model="formContent" class="ui-textarea min-h-56" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label">{{ copy.fields.description }}</span>
                    <textarea v-model="formDescription" class="ui-textarea min-h-24" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label">{{ copy.fields.parameterSchema }}</span>
                    <textarea v-model="formParameterSchema" class="ui-textarea min-h-32 font-mono" />
                  </label>
                </form>
              </div>

              <div v-if="templateMode !== 'detail'" class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" @click="closeTemplateDialog">{{ copy.reset }}</button>
                <button class="ui-btn ui-btn-primary" :disabled="templateSaving" type="submit" form="mail-template-form">
                  <Loader2 v-if="templateSaving" class="h-4 w-4 animate-spin" />
                  {{ templateSaving ? copy.saving : copy.saveTemplate }}
                </button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <!-- 邮件详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="mailDetailOpen && selectedMail" class="ui-modal-mask p-0 md:p-6" @click.self="closeMailDetail">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-4xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
                  <div class="mt-1 flex min-w-0 items-center gap-1.5">
                    <span class="shrink-0 text-xs text-slate-400">{{ copy.mailIdPrefix }}</span>
                    <UlidChip :value="mailId(selectedMail)" />
                  </div>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.close"
                  @click="closeMailDetail"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body space-y-4">
                <div v-if="mailDetailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </div>
                <template v-else>
                  <JsonPreview
                    v-if="mailStatusDetail"
                    :title="copy.statusDetail"
                    :value="mailStatusDetail"
                    :copy-label="copy.copyJson"
                    :copied-label="copy.copiedJson"
                    :copied-message="copy.toasts.jsonCopied"
                    :copy-error-message="copy.toasts.jsonCopyFailed"
                    max-height="144px"
                  />
                  <iframe v-if="selectedMailHtml" class="h-[320px] w-full rounded-lg bg-white ring-1 ring-slate-200 md:h-[440px]" sandbox="allow-same-origin" :srcdoc="selectedMailHtml" />
                  <JsonPreview
                    :title="copy.rawJson"
                    :value="selectedMailRecord"
                    :copy-label="copy.copyJson"
                    :copied-label="copy.copiedJson"
                    :copied-message="copy.toasts.jsonCopied"
                    :copy-error-message="copy.toasts.jsonCopyFailed"
                  />
                </template>
              </div>

              <div class="ui-modal-foot">
                <button
                  v-if="selectedMailCanCancel"
                  class="ui-btn ui-btn-danger"
                  type="button"
                  :disabled="!selectedMail || canceling"
                  @click="requestCancelMail"
                >
                  <Loader2 v-if="canceling" class="h-4 w-4 animate-spin" />
                  <XCircle v-else class="h-4 w-4" />
                  {{ copy.cancelMail }}
                </button>
                <button class="ui-btn ui-btn-secondary" type="button" @click="closeMailDetail">{{ copy.close }}</button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <!-- 取消邮件确认弹窗（危险操作先确认） -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="cancelConfirmOpen && selectedMail" class="ui-modal-mask" @click.self="cancelConfirmOpen = false">
          <Transition name="pop" appear>
            <section class="ui-modal-panel max-w-md" role="dialog" aria-modal="true" @keydown.esc="cancelConfirmOpen = false">
              <div class="ui-modal-head">
                <h3 class="text-[15px] font-semibold text-ink">{{ copy.cancelMail }}</h3>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.close"
                  @click="cancelConfirmOpen = false"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>
              <div class="ui-modal-body">
                <div class="flex items-start gap-3">
                  <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <XCircle class="h-5 w-5" />
                  </div>
                  <div class="min-w-0 text-sm text-slate-600">
                    <p class="break-words font-medium text-ink">{{ pickFirst(selectedMail, ["subject", "template_path", "mail_id"]) || copy.defaults.mail }}</p>
                    <div class="mt-1"><UlidChip :value="mailId(selectedMail)" /></div>
                    <p class="mt-2 text-xs text-slate-500">{{ copy.toasts.cancelNotAllowed }}</p>
                  </div>
                </div>
              </div>
              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" @click="cancelConfirmOpen = false">{{ copy.close }}</button>
                <button class="ui-btn ui-btn-danger" type="button" :disabled="canceling" @click="cancelMail">
                  <Loader2 v-if="canceling" class="h-4 w-4 animate-spin" />
                  <XCircle v-else class="h-4 w-4" />
                  {{ copy.cancelMail }}
                </button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
