<script setup lang="ts">
import { CheckCircle2, ChevronRight, Download, Eye, FileText, Inbox, Loader2, RefreshCw, RotateCcw, X, XCircle } from "lucide-vue-next"
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import JsonPreview from "@/components/JsonPreview.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

type DetailTab = "overview" | "files" | "audit"

const applications = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailLoading = ref(false)
const detailOpen = ref(false)
const auditing = ref(false)
const page = ref(1)
const total = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const statusFilter = ref("Pending")
const auditRemark = ref("")
const activeTab = ref<DetailTab>("overview")
const pageSize = 20
let detailRequestId = 0
const { t } = useAdminLanguage()
const copy = computed(() => t.value.applications)

// lg 以上为 split-view 审核工作台，小屏保持列表 + 弹窗形态
const isSplitView = ref(false)
let splitViewMql: MediaQueryList | null = null

function handleSplitViewChange(event: MediaQueryListEvent) {
  isSplitView.value = event.matches
  if (event.matches) detailOpen.value = false
}

const canPrev = computed(() => page.value > 1)
const canNext = computed(() => hasMore.value)
const applicationFieldLabels = computed<Record<string, string>>(() => copy.value.fieldLabels || {})
const applicationIdKeys = new Set(["app_ulid", "app_id", "application_ulid", "application_id"])
const hiddenOverviewFieldKeys = new Set([
  "files",
  "application_files",
  "application_materials",
  "supporting_documents",
  "attachments",
])
const selectedFields = computed(() => {
  const current = selected.value || {}
  let hasApplicationId = false
  const hasDuplicateCredentialName =
    "cred_def_name" in current &&
    "credential_name" in current &&
    String(current.cred_def_name ?? "") === String(current.credential_name ?? "")

  return Object.entries(current)
    .filter(([key, value]) => {
      if (hiddenOverviewFieldKeys.has(key)) return false
      if (hasDuplicateCredentialName && key === "credential_name") return false
      if (!applicationIdKeys.has(key)) return true
      const currentValue = String(value ?? "")
      if (!currentValue) return true
      if (!hasApplicationId) {
        hasApplicationId = true
        return true
      }
      return currentValue !== appUlid(current)
    })
    .map(([key, value]) => ({
      key,
      label: applicationFieldLabels.value[key] || key.replace(/_/g, " "),
      value,
      displayValue: key === "status" || key === "application_status" ? applicationLabel(value) : key.endsWith("_at") || key.endsWith("_time") ? formatDate(String(value || "")) : String(value ?? "-"),
    }))
})
const selectedFiles = computed(() => files(selected.value || {}))
const isApprovedSelected = computed(() => isApprovedApplication(selected.value))
const detailTabs = computed(() => {
  const tabs: Array<{ key: DetailTab; title: string; count: number }> = [
    { key: "overview" as const, title: copy.value.tabs.overview, count: 0 },
    { key: "files" as const, title: copy.value.tabs.files, count: selectedFiles.value.length },
  ]
  if (!isApprovedSelected.value) {
    tabs.push({ key: "audit" as const, title: copy.value.tabs.audit, count: 0 })
  }
  return tabs
})
// split-view 面板只保留详情 / 材料两个 Tab，审核操作固定在吸底操作条
const panelTabs = computed(() => [
  { key: "overview" as const, title: copy.value.tabs.overview, count: 0 },
  { key: "files" as const, title: copy.value.tabs.files, count: selectedFiles.value.length },
])
const statusOptions = computed(() => [
  { value: "", label: copy.value.statusOptions.all },
  { value: "Pending", label: copy.value.statusOptions.pending },
  { value: "Approved", label: copy.value.statusOptions.approved },
  { value: "Rejected", label: copy.value.statusOptions.rejected },
  { value: "Reupload", label: copy.value.statusOptions.resubmit },
])

function appUlid(app: JsonRecord | null | undefined) {
  return String(pickFirst(app || {}, ["app_ulid", "app_id", "application_ulid", "application_id"]) || "")
}

function candidate(app: JsonRecord | null | undefined) {
  return String(pickFirst(app || {}, ["candidate_name", "candidate_email", "candidate_ulid", "candidate_id"]) || "-")
}

function credential(app: JsonRecord | null | undefined) {
  return String(pickFirst(app || {}, ["cred_def_name", "credential_name", "cred_def_ulid", "cred_def_id"]) || "-")
}

function status(app: JsonRecord | null | undefined) {
  return pickFirst(app || {}, ["status", "application_status"])
}

function files(app: JsonRecord) {
  const value = app.files
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)) : []
}

function fileName(file: JsonRecord) {
  return String(pickFirst(file, ["file_name", "name", "filename", "file_hash"]) || copy.value.defaults.file)
}

function fileUrl(file: JsonRecord) {
  return String(pickFirst(file, ["view_url", "download_url", "url"]) || "")
}

function previewUrl(file: JsonRecord) {
  const url = fileUrl(file)
  if (!url) return ""

  const ext = String(file.file_ext || "").toLowerCase()
  if ([".xlsx", ".xls", ".docx", ".doc", ".pptx", ".ppt"].includes(ext)) {
    return `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`
  }
  return url
}

function fileUsage(file: JsonRecord) {
  return String(pickFirst(file, ["file_usage", "usage"]) || copy.value.defaults.usage)
}

function applicationLabel(value: unknown) {
  const normalized = String(value || "").trim().toUpperCase()
  if (normalized.includes("APPROVED") || normalized === "2") return copy.value.statusOptions.approved
  if (normalized.includes("REJECTED") || normalized === "3") return copy.value.statusOptions.rejected
  if (normalized.includes("RESUBMIT") || normalized.includes("REUPLOAD") || normalized === "4") return copy.value.statusOptions.resubmit
  if (normalized.includes("PENDING") || normalized === "1") return copy.value.statusOptions.pending
  return normalized || "-"
}

function isApprovedApplication(app: JsonRecord | null | undefined) {
  return applicationLabel(status(app)) === copy.value.statusOptions.approved
}

function fileHash(file: JsonRecord) {
  return String(file.file_hash || "")
}

function fileSize(file: JsonRecord) {
  const size = Number(file.file_size || 0)
  if (!Number.isFinite(size) || size <= 0) return ""
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function isStructuredValue(value: unknown) {
  return Array.isArray(value) || (!!value && typeof value === "object")
}

function isIdField(key: string) {
  return key === "id" || applicationIdKeys.has(key) || /_(ulid|id)$/.test(key)
}

function mergeApplicationDetail(appID: string, detail: JsonRecord) {
  const index = applications.value.findIndex((app) => appUlid(app) === appID)
  const base = index >= 0 ? applications.value[index] : selected.value || {}
  const merged = { ...base, ...detail }
  for (const key of ["audit_remark", "auditor_ulid", "audit_at"]) {
    if (Object.prototype.hasOwnProperty.call(base, key)) {
      merged[key] = base[key]
    }
  }
  if (index >= 0) {
    applications.value.splice(index, 1, merged)
  }
  if (selected.value && appUlid(selected.value) === appID) {
    selected.value = merged
    if (isApprovedApplication(merged) && activeTab.value === "audit") {
      activeTab.value = "overview"
    }
  }
}

async function loadApplicationDetail(app: JsonRecord | null) {
  if (!app) return
  const appID = appUlid(app)
  if (!appID) return

  const requestId = ++detailRequestId
  detailLoading.value = true
  try {
    const detail = await apiClient<JsonRecord>(`/api/applications/${encodeURIComponent(appID)}`)
    if (requestId !== detailRequestId) return
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      mergeApplicationDetail(appID, detail)
    }
  } catch (err) {
    console.error(err)
    if (requestId === detailRequestId) {
      toast.error(copy.value.toasts.detailLoadFailed)
    }
  } finally {
    if (requestId === detailRequestId) {
      detailLoading.value = false
    }
  }
}

function selectApplication(app: JsonRecord) {
  selected.value = app
  auditRemark.value = ""
  activeTab.value = "overview"
  if (!isSplitView.value) {
    detailOpen.value = true
  }
  void loadApplicationDetail(app)
}

function closeDetail() {
  detailOpen.value = false
}

function selectStatusChip(value: string) {
  if (statusFilter.value === value) return
  statusFilter.value = value
}

async function load(targetPage = page.value) {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page_size: String(pageSize),
      status: statusFilter.value,
    })

    let cursor = ""
    if (targetPage > lastPage.value) {
      cursor = nextCursor.value
    } else if (targetPage < lastPage.value) {
      cursor = prevCursor.value
    }
    if (cursor) params.set("cursor", cursor)

    const data = await apiClient<JsonRecord>(`/api/applications?${params}`)
    const list = Array.isArray(data.applications) ? data.applications : []

    applications.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total || applications.value.length) || 0
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
    nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")
    lastPage.value = targetPage
    selected.value = applications.value[0] || null
    activeTab.value = "overview"
    page.value = targetPage
    void loadApplicationDetail(selected.value)
  } catch (err) {
    console.error(err)
    applications.value = []
    selected.value = null
    total.value = 0
    hasMore.value = false
    nextCursor.value = ""
    toast.error(copy.value.toasts.listLoadFailed)
  } finally {
    loading.value = false
  }
}

async function audit(action: "approve" | "reject" | "resubmit") {
  if (!selected.value) return
  if ((action === "reject" || action === "resubmit") && !auditRemark.value.trim()) {
    toast.error(copy.value.toasts.remarkRequired)
    return
  }

  auditing.value = true
  try {
    await apiClient("/api/applications/audit", {
      method: "POST",
      body: JSON.stringify({
        application_id: appUlid(selected.value),
        approved: action === "approve",
        reject_reason: auditRemark.value,
        require_resubmit: action === "resubmit",
      }),
    })
    toast.success(copy.value.toasts.auditSubmitted)
    auditRemark.value = ""
    await load(page.value)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.auditSubmitFailed))
  } finally {
    auditing.value = false
  }
}

function resetCursorPagination() {
  page.value = 1
  lastPage.value = 1

  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
}

const downloadingFile = ref<string | null>(null)

async function handleDownload(file: JsonRecord) {
  const url = fileUrl(file)
  if (!url) return
  const name = fileName(file)
  const hash = String(file.file_hash || file.file_name || file.name)

  downloadingFile.value = hash
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = blobUrl
    a.download = name
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
  } catch (err) {
    console.error("Fetch download failed (likely CORS or network error), falling back to window.open:", err)
    window.open(url, "_blank")
  } finally {
    downloadingFile.value = null
  }
}

watch(statusFilter, () => {
  resetCursorPagination()
  void load(1)
})

onMounted(() => {
  splitViewMql = window.matchMedia("(min-width: 1024px)")
  isSplitView.value = splitViewMql.matches
  splitViewMql.addEventListener("change", handleSplitViewChange)
  void load(1)
})

onBeforeUnmount(() => {
  splitViewMql?.removeEventListener("change", handleSplitViewChange)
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
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="load(page)">
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- lg 以上左右分栏：左队列 / 右详情面板；lg 以下单栏（列表 + 弹窗） -->
      <div class="items-start gap-4 lg:grid lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
        <!-- 左侧：审核队列 -->
        <section class="ui-card overflow-hidden">
          <div class="border-b border-slate-100 px-4 py-4 md:px-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0">
                <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
                <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
              </div>
              <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(total) }}</span>
            </div>
            <!-- 状态 chips：点击即查 -->
            <div class="mt-4 flex flex-wrap items-center gap-2" role="tablist" :aria-label="copy.columns.status">
              <button
                v-for="option in statusOptions"
                :key="option.value"
                type="button"
                role="tab"
                :aria-selected="statusFilter === option.value"
                class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
                :class="statusFilter === option.value
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
                @click="selectStatusChip(option.value)"
              >
                {{ option.label }}
              </button>
            </div>
          </div>

          <!-- 加载态 -->
          <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <!-- 空状态：待审核队列清空为正向空状态 -->
          <div v-else-if="!applications.length" class="ui-empty">
            <div class="ui-empty-icon" :class="statusFilter === 'Pending' ? 'bg-accent-50 text-accent-600' : ''">
              <CheckCircle2 v-if="statusFilter === 'Pending'" class="h-5 w-5" />
              <Inbox v-else class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          </div>
          <!-- 申请卡片队列：整行可点，选中项在右侧面板展示（小屏打开弹窗） -->
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="app in applications"
              :key="appUlid(app)"
              class="flex cursor-pointer items-start gap-3 px-4 py-4 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
              :class="appUlid(selected) === appUlid(app) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              :title="copy.viewDetails"
              @click="selectApplication(app)"
              @keydown.enter.prevent="selectApplication(app)"
              @keydown.space.prevent="selectApplication(app)"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-start justify-between gap-2">
                  <span class="min-w-0 break-words text-sm font-medium text-ink">{{ credential(app) }}</span>
                  <span class="ui-badge shrink-0" :class="badgeClass(status(app))">
                    {{ applicationLabel(status(app)) }}
                  </span>
                </div>
                <div class="mt-1 break-words text-xs text-slate-500">{{ copy.candidatePrefix }}{{ candidate(app) }}</div>
                <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <UlidChip :value="appUlid(app)" />
                  <span class="tnum text-xs text-slate-400">{{ formatDate(String(app.created_at || "")) }}</span>
                </div>
              </div>
              <ChevronRight class="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
            </article>
          </div>

          <!-- 分页条 -->
          <div class="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 md:px-5">
            <button class="ui-page-btn" type="button" :disabled="!canPrev" @click="load(page - 1)">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!canNext" @click="load(page + 1)">{{ copy.next }}</button>
          </div>
        </section>

        <!-- 右侧：详情面板（lg 以上） -->
        <section class="ui-card hidden overflow-hidden lg:sticky lg:top-[72px] lg:flex lg:max-h-[calc(100vh-88px)] lg:min-h-[480px] lg:flex-col">
          <div v-if="!selected" class="flex flex-1 items-center justify-center">
            <div class="ui-empty">
              <div class="ui-empty-icon">
                <Inbox class="h-5 w-5" />
              </div>
              <p class="text-sm font-medium text-slate-600">{{ copy.detailTitle }}</p>
              <p class="text-xs text-slate-400">{{ copy.selectApplication }}</p>
            </div>
          </div>
          <template v-else>
            <!-- 面板头：申请名 + 考生 + 状态 + 申请 ID -->
            <div class="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div class="min-w-0">
                <h2 class="truncate text-[15px] font-semibold text-ink" :title="credential(selected)">{{ credential(selected) }}</h2>
                <div class="mt-0.5 break-words text-xs text-slate-500">{{ copy.candidatePrefix }}{{ candidate(selected) }}</div>
                <div class="mt-1.5 flex flex-wrap items-center gap-2">
                  <span class="ui-badge" :class="badgeClass(status(selected))">
                    {{ applicationLabel(status(selected)) }}
                  </span>
                  <UlidChip :value="appUlid(selected)" />
                </div>
              </div>
              <Loader2 v-if="detailLoading" class="mt-1 h-4 w-4 shrink-0 animate-spin text-accent-500" />
            </div>

            <!-- Tabs：详情 / 申请材料 -->
            <div class="shrink-0 border-b border-slate-100 px-5 py-3">
              <div class="ui-tabs" role="tablist">
                <button
                  v-for="tab in panelTabs"
                  :key="tab.key"
                  class="ui-tab shrink-0"
                  :class="activeTab === tab.key ? 'ui-tab-active' : ''"
                  type="button"
                  role="tab"
                  :aria-selected="activeTab === tab.key"
                  @click="activeTab = tab.key"
                >
                  {{ tab.title }}
                  <span v-if="tab.count" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ tab.count }}</span>
                </button>
              </div>
            </div>

            <!-- 面板主体 -->
            <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <!-- 材料清单与预览链接 -->
              <div v-if="activeTab === 'files'" class="space-y-3">
                <div v-if="detailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.filesLoading }}
                </div>
                <div v-else-if="!selectedFiles.length" class="ui-empty">
                  <div class="ui-empty-icon">
                    <FileText class="h-5 w-5" />
                  </div>
                  <p class="text-sm font-medium text-slate-600">{{ copy.noFiles }}</p>
                </div>
                <div v-for="file in selectedFiles" v-else :key="String(file.file_hash || file.file_name || file.name)" class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 text-sm font-medium text-ink">
                        <FileText class="h-4 w-4 shrink-0 text-accent-600" />
                        <span class="truncate">{{ fileName(file) }}</span>
                      </div>
                      <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span class="min-w-0 break-all">{{ copy.fileMeta.usage }}{{ fileUsage(file) }}</span>
                        <span v-if="fileSize(file)" class="tnum min-w-0 break-all">{{ copy.fileMeta.size }}{{ fileSize(file) }}</span>
                        <span v-if="file.file_ext" class="min-w-0 break-all">{{ copy.fileMeta.ext }}{{ file.file_ext }}</span>
                      </div>
                      <div v-if="fileHash(file)" class="mt-2">
                        <div class="ui-label">{{ copy.fileMeta.sha256 }}</div>
                        <div class="tnum mt-0.5 break-all font-mono text-xs leading-5 text-slate-500">{{ fileHash(file) }}</div>
                      </div>
                    </div>
                    <div class="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                      <a
                        v-if="previewUrl(file)"
                        class="ui-btn ui-btn-secondary w-full sm:w-auto"
                        :href="previewUrl(file)"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Eye class="h-4 w-4" />
                        {{ copy.preview }}
                      </a>
                      <button
                        v-if="fileUrl(file)"
                        class="ui-btn ui-btn-secondary w-full sm:w-auto"
                        type="button"
                        :disabled="downloadingFile === String(file.file_hash || file.file_name || file.name)"
                        @click="handleDownload(file)"
                      >
                        <Loader2 v-if="downloadingFile === String(file.file_hash || file.file_name || file.name)" class="h-4 w-4 animate-spin" />
                        <Download v-else class="h-4 w-4" />
                        {{ copy.download }}
                      </button>
                      <span v-else class="ui-badge w-full justify-center border-amber-200 bg-amber-50 text-amber-700 sm:w-auto">{{ copy.missingLink }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 考生信息 / 历史意见：定义列表瓦片 -->
              <div v-else class="grid content-start gap-4 xl:grid-cols-2">
                <div
                  v-for="field in selectedFields"
                  :key="field.key"
                  class="grid content-start gap-1.5"
                  :class="isStructuredValue(field.value) ? 'xl:col-span-2' : ''"
                >
                  <JsonPreview
                    v-if="isStructuredValue(field.value)"
                    :title="field.label"
                    :value="field.value"
                    :copy-label="copy.copyJson"
                    :copied-label="copy.copiedJson"
                    :copied-message="copy.toasts.jsonCopied"
                    :copy-error-message="copy.toasts.jsonCopyFailed"
                  />
                  <template v-else>
                    <span class="ui-label">{{ field.label }}</span>
                    <div v-if="isIdField(field.key)">
                      <UlidChip :value="String(field.value ?? '')" />
                    </div>
                    <div v-else-if="field.key === 'status' || field.key === 'application_status'">
                      <span class="ui-badge" :class="badgeClass(field.value)">{{ field.displayValue }}</span>
                    </div>
                    <div v-else class="break-words text-sm leading-5 text-slate-700">{{ field.displayValue || "-" }}</div>
                  </template>
                </div>
              </div>
            </div>

            <!-- 吸底操作条：审核意见 + 通过 / 要求重传 / 驳回 -->
            <div v-if="!isApprovedSelected" class="shrink-0 border-t border-slate-200/70 bg-white/90 px-5 py-3 backdrop-blur">
              <p class="text-xs text-slate-400">{{ copy.auditHint }}</p>
              <textarea
                v-model="auditRemark"
                class="ui-textarea mt-2"
                rows="2"
                :placeholder="copy.auditRemarkPlaceholder"
              />
              <div class="mt-2.5 flex flex-wrap items-center gap-2 pb-[env(safe-area-inset-bottom)]">
                <button class="ui-btn ui-btn-primary" type="button" :disabled="auditing" @click="audit('approve')">
                  <Loader2 v-if="auditing" class="h-4 w-4 animate-spin" />
                  <CheckCircle2 v-else class="h-4 w-4" />
                  {{ copy.approve }}
                </button>
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="auditing" @click="audit('resubmit')">
                  <RotateCcw class="h-4 w-4" />
                  {{ copy.resubmit }}
                </button>
                <button class="ui-btn ui-btn-secondary ml-auto !text-red-600 !ring-red-200 hover:!bg-red-50" type="button" :disabled="auditing" @click="audit('reject')">
                  <XCircle class="h-4 w-4" />
                  {{ copy.reject }}
                </button>
              </div>
            </div>
          </template>
        </section>
      </div>
    </div>

    <!-- 申请详情弹窗（小屏形态） -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen" class="ui-modal-mask p-0 md:p-6" @click.self="closeDetail">
          <Transition name="pop" appear>
            <div class="ui-modal-panel h-full max-h-none w-full max-w-[1280px] rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true" @keydown.escape="closeDetail">
              <div v-if="!selected" class="ui-modal-head">
                <div class="min-w-0">
                  <h2 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h2>
                  <p class="mt-0.5 text-xs text-slate-400">{{ copy.selectApplication }}</p>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.close"
                  @click="closeDetail"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>
              <template v-else>
                <div class="ui-modal-head">
                  <div class="min-w-0">
                    <h2 class="break-words text-[15px] font-semibold text-ink md:truncate">{{ credential(selected) }}</h2>
                    <div class="mt-1"><UlidChip :value="appUlid(selected)" /></div>
                  </div>
                  <div class="flex shrink-0 items-center gap-2">
                    <Loader2 v-if="detailLoading" class="h-4 w-4 animate-spin text-accent-500" />
                    <button
                      class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      type="button"
                      :aria-label="copy.close"
                      @click="closeDetail"
                    >
                      <X class="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <!-- Tabs：胶囊分段控件 -->
                <div class="shrink-0 border-b border-slate-200/70 px-5 py-3">
                  <div class="overflow-x-auto">
                    <div class="ui-tabs" role="tablist">
                      <button
                        v-for="tab in detailTabs"
                        :key="tab.key"
                        class="ui-tab shrink-0"
                        :class="activeTab === tab.key ? 'ui-tab-active' : ''"
                        type="button"
                        role="tab"
                        :aria-selected="activeTab === tab.key"
                        @click="activeTab = tab.key"
                      >
                        {{ tab.title }}
                        <span v-if="tab.count" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ tab.count }}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div class="ui-modal-body md:h-[60vh] md:max-h-[620px] md:min-h-[360px]">
                  <!-- 详情：定义列表瓦片 -->
                  <div v-if="activeTab === 'overview'" class="grid content-start gap-4 md:grid-cols-2">
                    <div
                      v-for="field in selectedFields"
                      :key="field.key"
                      class="grid content-start gap-1.5"
                      :class="isStructuredValue(field.value) ? 'md:col-span-2' : ''"
                    >
                      <JsonPreview
                        v-if="isStructuredValue(field.value)"
                        :title="field.label"
                        :value="field.value"
                        :copy-label="copy.copyJson"
                        :copied-label="copy.copiedJson"
                        :copied-message="copy.toasts.jsonCopied"
                        :copy-error-message="copy.toasts.jsonCopyFailed"
                      />
                      <template v-else>
                        <span class="ui-label">{{ field.label }}</span>
                        <div v-if="isIdField(field.key)">
                          <UlidChip :value="String(field.value ?? '')" />
                        </div>
                        <div v-else-if="field.key === 'status' || field.key === 'application_status'">
                          <span class="ui-badge" :class="badgeClass(field.value)">{{ field.displayValue }}</span>
                        </div>
                        <div v-else class="break-words text-sm leading-5 text-slate-700">{{ field.displayValue || "-" }}</div>
                      </template>
                    </div>
                  </div>

                  <div v-else-if="activeTab === 'files'" class="space-y-3">
                    <div v-if="detailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.filesLoading }}
                    </div>
                    <div v-else-if="!selectedFiles.length" class="ui-empty">
                      <div class="ui-empty-icon">
                        <FileText class="h-5 w-5" />
                      </div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.noFiles }}</p>
                    </div>
                    <div v-for="file in selectedFiles" v-else :key="String(file.file_hash || file.file_name || file.name)" class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div class="min-w-0">
                          <div class="flex items-center gap-2 text-sm font-medium text-ink">
                            <FileText class="h-4 w-4 shrink-0 text-accent-600" />
                            <span class="truncate">{{ fileName(file) }}</span>
                          </div>
                          <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span class="min-w-0 break-all">{{ copy.fileMeta.usage }}{{ fileUsage(file) }}</span>
                            <span v-if="fileSize(file)" class="tnum min-w-0 break-all">{{ copy.fileMeta.size }}{{ fileSize(file) }}</span>
                            <span v-if="file.file_ext" class="min-w-0 break-all">{{ copy.fileMeta.ext }}{{ file.file_ext }}</span>
                          </div>
                          <div v-if="fileHash(file)" class="mt-2">
                            <div class="ui-label">{{ copy.fileMeta.sha256 }}</div>
                            <div class="tnum mt-0.5 break-all font-mono text-xs leading-5 text-slate-500">{{ fileHash(file) }}</div>
                          </div>
                        </div>
                        <div class="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                          <a
                            v-if="previewUrl(file)"
                            class="ui-btn ui-btn-secondary w-full sm:w-auto"
                            :href="previewUrl(file)"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Eye class="h-4 w-4" />
                            {{ copy.preview }}
                          </a>
                          <button
                            v-if="fileUrl(file)"
                            class="ui-btn ui-btn-secondary w-full sm:w-auto"
                            type="button"
                            :disabled="downloadingFile === String(file.file_hash || file.file_name || file.name)"
                            @click="handleDownload(file)"
                          >
                            <Loader2 v-if="downloadingFile === String(file.file_hash || file.file_name || file.name)" class="h-4 w-4 animate-spin" />
                            <Download v-else class="h-4 w-4" />
                            {{ copy.download }}
                          </button>
                          <span v-else class="ui-badge w-full justify-center border-amber-200 bg-amber-50 text-amber-700 sm:w-auto">{{ copy.missingLink }}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div v-else-if="activeTab === 'audit'" class="space-y-4">
                    <div class="rounded-lg bg-slate-50 p-4 text-sm text-slate-600 ring-1 ring-slate-900/5">
                      {{ copy.auditHint }}
                    </div>
                    <textarea
                      v-model="auditRemark"
                      class="ui-textarea min-h-32"
                      :placeholder="copy.auditRemarkPlaceholder"
                    />
                    <div class="grid gap-2 md:grid-cols-3">
                      <button class="ui-btn ui-btn-primary" type="button" :disabled="auditing" @click="audit('approve')">
                        <CheckCircle2 class="h-4 w-4" />
                        {{ copy.approve }}
                      </button>
                      <button class="ui-btn ui-btn-secondary" type="button" :disabled="auditing" @click="audit('resubmit')">
                        <RotateCcw class="h-4 w-4" />
                        {{ copy.resubmit }}
                      </button>
                      <button class="ui-btn ui-btn-secondary !text-red-600 !ring-red-200 hover:!bg-red-50" type="button" :disabled="auditing" @click="audit('reject')">
                        <XCircle class="h-4 w-4" />
                        {{ copy.reject }}
                      </button>
                    </div>
                  </div>
                </div>
              </template>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
