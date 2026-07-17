<script setup lang="ts">
import { CheckCircle2, Download, Eye, FileText, Inbox, Loader2, RefreshCw, RotateCcw, X, XCircle } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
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
    { key: "overview" as const, title: copy.value.tabs.overview, count: selected.value ? 1 : 0 },
    { key: "files" as const, title: copy.value.tabs.files, count: selectedFiles.value.length },
  ]
  if (!isApprovedSelected.value) {
    tabs.push({ key: "audit" as const, title: copy.value.tabs.audit, count: 3 })
  }
  return tabs
})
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

function jsonText(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2)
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
  detailOpen.value = true
  auditRemark.value = ""
  activeTab.value = "overview"
  void loadApplicationDetail(app)
}

function closeDetail() {
  detailOpen.value = false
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
onMounted(() => load(1))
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
      <section class="ui-card overflow-hidden">
        <!-- 区块头 + 筛选区 -->
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(total) }}</span>
          </div>
          <div class="mt-4 grid gap-3 md:max-w-xs">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.columns.status }}</span>
              <select v-model="statusFilter" class="ui-input">
                <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
          </div>
        </div>

        <!-- 加载态 -->
        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <!-- 空状态 -->
        <div v-else-if="!applications.length" class="ui-empty">
          <div class="ui-empty-icon">
            <Inbox class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          <p class="text-xs text-slate-400">{{ copy.listDescription }}</p>
        </div>
        <template v-else>
          <!-- 桌面端表头 -->
          <div class="hidden grid-cols-[minmax(0,1fr)_150px_160px_120px] gap-4 border-b border-slate-200/70 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-500 md:grid">
            <span>{{ copy.columns.application }}</span>
            <span class="text-center">{{ copy.columns.status }}</span>
            <span class="text-right">{{ copy.columns.submittedAt }}</span>
            <span class="text-right">{{ copy.columns.action }}</span>
          </div>
          <!-- 列表行：桌面表格行 / 移动端卡片 双形态 -->
          <div class="divide-y divide-slate-100">
            <div
              v-for="app in applications"
              :key="appUlid(app)"
              class="flex w-full cursor-pointer flex-col gap-3 px-4 py-4 text-left transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 md:grid md:grid-cols-[minmax(0,1fr)_150px_160px_120px] md:items-center md:gap-4"
              :class="appUlid(selected) === appUlid(app) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="selectApplication(app)"
              @keydown.enter.prevent="selectApplication(app)"
              @keydown.space.prevent="selectApplication(app)"
            >
              <div class="min-w-0">
                <div class="break-words text-sm font-medium text-ink md:truncate">{{ credential(app) }}</div>
                <div class="mt-0.5 break-all text-xs text-slate-500">{{ copy.candidatePrefix }}{{ candidate(app) }}</div>
                <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ copy.appIdPrefix }}{{ appUlid(app) || "-" }}</div>
              </div>
              <span class="flex items-center justify-between gap-3 md:block md:self-center md:justify-self-center md:text-center">
                <span class="ui-label md:hidden">{{ copy.columns.status }}</span>
                <span class="ui-badge" :class="badgeClass(status(app))">
                  {{ applicationLabel(status(app)) }}
                </span>
              </span>
              <span class="flex items-center justify-between gap-3 md:block md:self-center md:justify-self-end">
                <span class="ui-label md:hidden">{{ copy.columns.submittedAt }}</span>
                <span class="tnum text-right text-sm text-slate-600">{{ formatDate(String(app.created_at || "")) }}</span>
              </span>
              <span class="flex md:block md:self-center md:justify-self-end">
                <button class="ui-btn ui-btn-secondary w-full md:w-auto" type="button" @click.stop="selectApplication(app)">
                  {{ copy.viewDetails }}
                </button>
              </span>
            </div>
          </div>
        </template>

        <!-- 分页条 -->
        <div class="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 md:px-5">
          <button class="ui-page-btn" type="button" :disabled="!canPrev" @click="load(page - 1)">{{ copy.prev }}</button>
          <button class="ui-page-btn" type="button" :disabled="!canNext" @click="load(page + 1)">{{ copy.next }}</button>
        </div>
      </section>
    </div>

    <!-- 申请详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <div class="ui-modal-panel h-full max-h-none w-full max-w-[1280px] rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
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
                    <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ appUlid(selected) }}</p>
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
                  <div v-if="activeTab === 'overview'" class="grid gap-4 md:grid-cols-2">
                    <div v-for="field in selectedFields" :key="field.key" class="grid content-start gap-1.5" :class="isStructuredValue(field.value) ? 'md:col-span-2' : ''">
                      <span class="ui-label">{{ field.label }}</span>
                      <pre
                        v-if="isStructuredValue(field.value)"
                        class="dark-scroll tnum max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-sidebar p-4 font-mono text-xs leading-5 text-slate-300"
                      >{{ jsonText(field.value) }}</pre>
                      <div v-else class="tnum min-h-9 break-words rounded-lg bg-slate-50 px-3 py-2 text-sm leading-5 text-slate-700 ring-1 ring-slate-900/5">
                        {{ field.displayValue }}
                      </div>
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
                            <div class="tnum mt-0.5 break-all text-xs leading-5 text-slate-500">{{ fileHash(file) }}</div>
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
                      <button class="ui-btn ui-btn-danger" type="button" :disabled="auditing" @click="audit('reject')">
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
