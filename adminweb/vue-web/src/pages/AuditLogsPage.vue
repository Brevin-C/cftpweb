<script setup lang="ts">
import { ChevronDown, ChevronRight, FileText, Filter, Inbox, Loader2, RefreshCw, Search, X } from "lucide-vue-next"
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import UlidChip from "@/components/UlidChip.vue"
import { apiClient } from "@/lib/apiClient"
import { formatDate, humanizeKey, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"

const pageSize = 20

const { t } = useAdminLanguage()
const copy = computed(() => t.value.auditLogs)
const common = computed(() => t.value.common)
const advancedFiltersOpen = ref(false)
const logs = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const detail = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailLoading = ref(false)
const detailOpen = ref(false)
const page = ref(1)
const total = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const filters = ref({
  keyword: "",
  source_service: "",
  action: "",
  status: "",
  operator_id: "",
  resource_type: "",
  resource_id: "",
  start_time: "",
  end_time: "",
})

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const canPrevious = computed(() => page.value > 1)
const canNext = computed(() => hasMore.value)

type DetailEntryKind = "json" | "ulid" | "text"

// 详情字段分类：JSON 值折叠展示、ID 值 UlidChip 化、其余按文本渲染（纯前端展示逻辑）
const detailEntries = computed(() =>
  Object.entries(detail.value || {}).map(([key, value]) => {
    let kind: DetailEntryKind = "text"
    const text = prettyValue(value)
    if (isJsonValue(value)) {
      kind = "json"
    } else if (/(_ulid|_id)$/.test(key) && typeof value === "string" && value.trim()) {
      kind = "ulid"
    }
    return { key, label: humanizeKey(key), kind, text, raw: value }
  }),
)

function isJsonValue(value: unknown) {
  if (value && typeof value === "object") return true
  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed.startsWith("{") || trimmed.startsWith("[")
  }
  return false
}

function asRecordList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)) : []
}

function fieldText(record: JsonRecord | null, keys: string[], fallback = "-") {
  if (!record) return fallback
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined && value !== null && String(value).trim()) {
      return String(value)
    }
  }
  return fallback
}

function auditId(record: JsonRecord | null) {
  return fieldText(record, ["audit_ulid", "auditUlid", "id"], "")
}

function toRFC3339Local(value: string) {
  if (!value) return ""
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString()
}

function prettyValue(value: unknown) {
  if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim()
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2)
      } catch {
        return value
      }
    }
  }
  if (value && typeof value === "object") return JSON.stringify(value, null, 2)
  return String(value ?? "-")
}

function summary(record: JsonRecord | null) {
  if (!record) return {}
  const value = record.summary
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : record
}

// Graphite 规范：状态徽章只返回配色三件套，形状由 .ui-badge 提供
function statusBadgeClass(value: string) {
  const status = value.trim().toUpperCase()
  if (status.includes("SUCCESS") || status.includes("COMPLETED") || status === "OK") return "border-emerald-200 bg-emerald-50 text-emerald-700"
  if (status.includes("FAIL") || status.includes("ERROR") || status.includes("DENIED") || status.includes("REJECT")) return "border-red-200 bg-red-50 text-red-700"
  if (status.includes("PENDING") || status.includes("WAIT")) return "border-amber-200 bg-amber-50 text-amber-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

async function load() {
  loading.value = true
  try {
    const params = new URLSearchParams()
    params.set("page_size", String(pageSize))

    let cursor = ""

    if (page.value > lastPage.value) {

      cursor = nextCursor.value

    } else if (page.value < lastPage.value) {

      cursor = prevCursor.value


    }

    

    if (cursor) params.set("cursor", cursor)


    for (const [key, value] of Object.entries(filters.value)) {
      const text = String(value || "").trim()
      if (!text) continue
      params.set(key, key === "start_time" || key === "end_time" ? toRFC3339Local(text) : text)
    }
    const data = await apiClient<JsonRecord>(`/api/audit/logs?${params}`)
    logs.value = asRecordList(data.items)
    total.value = Number(data.total || logs.value.length)
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = page.value
if (!logs.value.some((item) => auditId(item) === auditId(selected.value))) {
      selected.value = logs.value[0] || null
    }
  } catch (err) {
    console.error(err)
    logs.value = []
    total.value = 0
    hasMore.value = false
    nextCursor.value = ""
    selected.value = null
    toast.error(copy.value.toasts.loadFailed)
  } finally {
    loading.value = false
  }
}

function resetAndLoad() {
  page.value = 1
  lastPage.value = 1

  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
  void load()
}

// P7：关键词 250ms debounce 自动查询；回车/查询按钮立即执行并清掉待触发的定时器
let keywordTimer: number | undefined

function searchNow() {
  if (keywordTimer) {
    window.clearTimeout(keywordTimer)
    keywordTimer = undefined
  }
  resetAndLoad()
}

watch(
  () => filters.value.keyword,
  () => {
    if (keywordTimer) window.clearTimeout(keywordTimer)
    keywordTimer = window.setTimeout(() => {
      keywordTimer = undefined
      resetAndLoad()
    }, 250)
  },
)

onBeforeUnmount(() => {
  if (keywordTimer) window.clearTimeout(keywordTimer)
})

// 列表展示辅助：资源名 / 资源 ID / 操作人（ID 一律 UlidChip 化）
function resourceName(record: JsonRecord) {
  return fieldText(record, ["resource_display_name"], "")
}

function resourceIdValue(record: JsonRecord) {
  return fieldText(record, ["resource_id", "audit_ulid", "auditUlid", "id"], "")
}

function operatorName(record: JsonRecord) {
  return fieldText(record, ["operator_name"], "")
}

function operatorIdValue(record: JsonRecord) {
  return fieldText(record, ["operator_id"], "")
}

async function openDetail(record: JsonRecord) {
  const id = auditId(record)
  if (!id) return
  selected.value = record
  detailOpen.value = true
  detailLoading.value = true
  detail.value = null
  try {
    detail.value = await apiClient<JsonRecord>(`/api/audit/logs/${encodeURIComponent(id)}`)
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.detailLoadFailed)
  } finally {
    detailLoading.value = false
  }
}

function previousPage() {
  if (!canPrevious.value) return
  page.value -= 1
  void load()
}

function nextPage() {
  if (!canNext.value) return
  page.value += 1
  void load()
}

onMounted(load)
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" :disabled="loading" @click="load">
            <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
            <RefreshCw v-else class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(total) }}</span>
          </div>
          <!-- 筛选区：高频条件直陈，低频条件收进「更多筛选」折叠区 -->
          <div class="mt-4 space-y-3">
            <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.keyword }}</span>
                <div class="relative">
                  <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input v-model="filters.keyword" class="ui-input pl-9" :placeholder="copy.placeholders.keyword" @keydown.enter="searchNow" />
                </div>
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.sourceService }}</span>
                <input v-model="filters.source_service" class="ui-input" :placeholder="copy.placeholders.sourceService" @keydown.enter="searchNow" />
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.action }}</span>
                <input v-model="filters.action" class="ui-input" :placeholder="copy.placeholders.action" @keydown.enter="searchNow" />
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.status }}</span>
                <input v-model="filters.status" class="ui-input" :placeholder="copy.placeholders.status" @keydown.enter="searchNow" />
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                class="ui-btn ui-btn-ghost"
                type="button"
                :aria-expanded="advancedFiltersOpen"
                @click="advancedFiltersOpen = !advancedFiltersOpen"
              >
                <Filter class="h-4 w-4" />
                {{ common.advancedFilters }}
                <ChevronDown class="h-4 w-4 transition-transform duration-200" :class="advancedFiltersOpen ? 'rotate-180' : ''" />
              </button>
              <button class="ui-btn ui-btn-primary" type="button" @click="searchNow">
                <Search class="h-4 w-4" />
                {{ copy.search }}
              </button>
            </div>

            <div v-if="advancedFiltersOpen" class="grid gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5 md:grid-cols-2 xl:grid-cols-3">
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.operator }}</span>
                <input v-model="filters.operator_id" class="ui-input" :placeholder="copy.placeholders.operator" @keydown.enter="searchNow" />
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.resourceType }}</span>
                <input v-model="filters.resource_type" class="ui-input" :placeholder="copy.placeholders.resourceType" @keydown.enter="searchNow" />
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.resourceId }}</span>
                <input v-model="filters.resource_id" class="ui-input" :placeholder="copy.placeholders.resourceId" @keydown.enter="searchNow" />
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.startTime }}</span>
                <input v-model="filters.start_time" class="ui-input tnum" type="datetime-local" />
              </label>
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.endTime }}</span>
                <input v-model="filters.end_time" class="ui-input tnum" type="datetime-local" />
              </label>
            </div>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="!logs.length" class="ui-empty">
            <div class="ui-empty-icon">
              <Inbox class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="item in logs"
              :key="auditId(item)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="auditId(item) === auditId(selected) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="openDetail(item)"
              @keydown.enter.prevent="openDetail(item)"
              @keydown.space.prevent="openDetail(item)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ fieldText(item, ["summary_text", "action"]) }}</div>
                  <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                    <span v-if="resourceName(item)" class="break-words text-xs text-slate-500">{{ resourceName(item) }}</span>
                    <UlidChip :value="resourceIdValue(item)" />
                  </div>
                </div>
                <span class="ui-badge shrink-0" :class="statusBadgeClass(fieldText(item, ['status']))">{{ fieldText(item, ["status"]) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.time }}</span>
                  <span class="tnum break-all text-right text-slate-700">{{ formatDate(fieldText(item, ["created_at"])) }}</span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.service }}</span>
                  <span class="break-all text-right text-slate-700">{{ fieldText(item, ["source_service"]) }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.operator }}</span>
                  <span v-if="operatorName(item)" class="break-all text-right text-slate-700">{{ operatorName(item) }}</span>
                  <UlidChip v-else :value="operatorIdValue(item)" />
                </div>
              </div>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[1000px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th w-44 whitespace-nowrap">{{ copy.columns.time }}</th>
                <th class="ui-th w-32 whitespace-nowrap">{{ copy.columns.service }}</th>
                <th class="ui-th">{{ copy.columns.summary }}</th>
                <th class="ui-th w-44 whitespace-nowrap">{{ copy.columns.operator }}</th>
                <th class="ui-th w-28 whitespace-nowrap">{{ copy.columns.status }}</th>
                <th class="ui-th w-10"><span class="sr-only">{{ copy.detailTitle }}</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="loading">
                <td colspan="6" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </td>
              </tr>
              <tr v-else-if="!logs.length">
                <td colspan="6">
                  <div class="ui-empty">
                    <div class="ui-empty-icon">
                      <Inbox class="h-5 w-5" />
                    </div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr
                  v-for="item in logs"
                  :key="auditId(item)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="auditId(item) === auditId(selected) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openDetail(item)"
                  @keydown.enter.prevent="openDetail(item)"
                  @keydown.space.prevent="openDetail(item)"
                >
                  <td class="ui-td tnum w-44 whitespace-nowrap text-slate-600">{{ formatDate(fieldText(item, ["created_at"])) }}</td>
                  <td class="ui-td w-32 whitespace-nowrap text-slate-600">{{ fieldText(item, ["source_service"]) }}</td>
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ fieldText(item, ["summary_text", "action"]) }}</div>
                    <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                      <span v-if="resourceName(item)" class="break-words text-xs text-slate-500">{{ resourceName(item) }}</span>
                      <UlidChip :value="resourceIdValue(item)" />
                    </div>
                  </td>
                  <td class="ui-td w-44 break-all text-slate-600">
                    <span v-if="operatorName(item)">{{ operatorName(item) }}</span>
                    <UlidChip v-else :value="operatorIdValue(item)" />
                  </td>
                  <td class="ui-td w-28 whitespace-nowrap">
                    <span class="ui-badge" :class="statusBadgeClass(fieldText(item, ['status']))">{{ fieldText(item, ["status"]) }}</span>
                  </td>
                  <td class="ui-td w-10 text-right">
                    <ChevronRight class="ml-auto h-3.5 w-3.5 text-slate-300" />
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(page, totalPages) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="!canPrevious || loading" @click="previousPage">
              {{ copy.prev }}
            </button>
            <button class="ui-page-btn" type="button" :disabled="!canNext || loading" @click="nextPage">
              {{ copy.next }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- 详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-4xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="flex min-w-0 items-center gap-3">
                  <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-600">
                    <FileText class="h-4.5 w-4.5" />
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
                    <div class="mt-1"><UlidChip :value="auditId(selected)" /></div>
                  </div>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.close"
                  @click="detailOpen = false"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div v-if="detailLoading" class="ui-modal-body">
                <div class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.detailLoading }}
                </div>
              </div>
              <div v-else class="ui-modal-body space-y-4">
                <div class="grid gap-3 md:grid-cols-3">
                  <div class="rounded-lg bg-slate-50 p-3.5 ring-1 ring-slate-900/5">
                    <span class="ui-label">{{ copy.summaryCards.service }}</span>
                    <div class="mt-1 break-words text-sm font-medium text-ink">{{ fieldText(summary(detail), ["source_service"]) }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3.5 ring-1 ring-slate-900/5">
                    <span class="ui-label">{{ copy.summaryCards.action }}</span>
                    <div class="mt-1 break-words text-sm font-medium text-ink">{{ fieldText(summary(detail), ["action"]) }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3.5 ring-1 ring-slate-900/5">
                    <span class="ui-label">{{ copy.summaryCards.resource }}</span>
                    <div class="mt-1 break-words text-sm font-medium text-ink">{{ fieldText(summary(detail), ["resource_display_name", "resource_id"]) }}</div>
                  </div>
                </div>

                <div class="rounded-lg ring-1 ring-slate-900/5">
                  <div class="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-sm font-medium text-slate-700">
                    <FileText class="h-4 w-4 text-accent-600" />
                    {{ copy.detailFields }}
                  </div>
                  <div class="divide-y divide-slate-100 px-4">
                    <div v-for="entry in detailEntries" :key="entry.key" class="grid gap-2 py-3 text-sm md:grid-cols-[170px_1fr]">
                      <div class="ui-label pt-0.5">{{ entry.label }}</div>
                      <!-- JSON 值折叠展示，避免撑爆详情 -->
                      <details v-if="entry.kind === 'json'" class="min-w-0">
                        <summary class="cursor-pointer select-none text-sm font-medium text-slate-700 transition-colors duration-150 hover:text-ink">{{ entry.label }}</summary>
                        <pre class="dark-scroll tnum mt-2 max-h-80 overflow-auto rounded-lg bg-sidebar p-4 font-mono text-xs leading-6 text-slate-200">{{ entry.text }}</pre>
                      </details>
                      <div v-else-if="entry.kind === 'ulid'" class="min-w-0">
                        <UlidChip :value="String(entry.raw)" :truncate="false" />
                      </div>
                      <pre v-else class="tnum whitespace-pre-wrap break-words font-sans text-sm text-slate-700">{{ entry.text }}</pre>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
