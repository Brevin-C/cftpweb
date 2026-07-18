<script setup lang="ts">
import { ChevronRight, FileBadge, Loader2, RefreshCw, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { toast } from "vue-sonner"
import JsonPreview from "@/components/JsonPreview.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, getDisplayTitle, humanizeKey, isPrimitive, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { pickFirst } from "@/lib/status"

const PAGE_SIZE = 10

const requests = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailOpen = ref(false)
const page = ref(1)
const total = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const { t } = useAdminLanguage()
const copy = computed(() => t.value.pdfRequests)
const common = computed(() => t.value.common)

// P7：状态筛选 chips 化。列表接口无状态参数，纯前端 computed 过滤当前页数据；
// 再点一次已激活的 chip 取消筛选（回到全部）。
const statusFilter = ref<number | null>(null)
const statusChips = computed(() =>
  [1, 2, 3, 4].map((value) => ({
    value,
    label: statusLabel(value),
    count: requests.value.filter((request) => Number(request.status) === value).length,
  })),
)
const visibleRequests = computed(() =>
  statusFilter.value === null ? requests.value : requests.value.filter((request) => Number(request.status) === statusFilter.value),
)

function toggleStatusChip(value: number) {
  statusFilter.value = statusFilter.value === value ? null : value
}

const detailFields = computed(() => {
  if (!selected.value) return []
  return Object.entries(selected.value)
    .filter(([, value]) => isPrimitive(value))
    .map(([key, value]) => ({
      key,
      label: fieldLabel(key),
      value: formatFieldValue(key, value),
      // ID / Object Key / Hash 类字段 UlidChip 化（可复制、悬浮看全值）
      ulid: (/(_ulid|_id|_key|_hash)$/.test(key) || key === "id") && value !== null && value !== undefined && value !== "",
    }))
})

function fieldLabel(key: string) {
  return copy.value.fieldLabels[key as keyof typeof copy.value.fieldLabels] || humanizeKey(key)
}

function requestUlid(request: JsonRecord) {
  return String(pickFirst(request, ["request_ulid", "request_id", "id", "pdf_request_ulid"]) || "")
}

function statusLabel(value: unknown) {
  const status = Number(value)
  if (status === 1) return copy.value.statuses.pending
  if (status === 2) return copy.value.statuses.generating
  if (status === 3) return copy.value.statuses.success
  if (status === 4) return copy.value.statuses.failed
  return String(value || copy.value.statuses.unknown)
}

// Graphite 规范：状态徽章只返回配色三件套，形状由 .ui-badge 提供
function statusBadgeClass(value: unknown) {
  const status = Number(value)
  if (status === 1) return "border-amber-200 bg-amber-50 text-amber-700"
  if (status === 2) return "border-sky-200 bg-sky-50 text-sky-700"
  if (status === 3) return "border-emerald-200 bg-emerald-50 text-emerald-700"
  if (status === 4) return "border-red-200 bg-red-50 text-red-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

function formatFieldValue(key: string, value: unknown) {
  if (key === "status") return statusLabel(value)
  if (key.endsWith("_at") || key.endsWith("_date")) return formatDate(value)
  if (value === null || value === undefined || value === "") return "-"
  return String(value)
}

async function openRequest(request: JsonRecord | null, open = true) {
  selected.value = request
  detailOpen.value = !!request && open
  const id = request ? requestUlid(request) : ""
  if (!id) return
  try {
    const detail = await apiClient<JsonRecord>(`/api/pdf-requests/${encodeURIComponent(id)}/detail`)
    selected.value = { ...request, ...detail }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.loadFailed))
  }
}

function closeDetail() {
  detailOpen.value = false
}

async function load(nextPage = page.value) {
  loading.value = true
  try {
    const params = new URLSearchParams({ page_size: String(PAGE_SIZE) })

    let cursor = ""

    if (nextPage > lastPage.value) {

      cursor = nextCursor.value

    } else if (nextPage < lastPage.value) {

      cursor = prevCursor.value


    }

    

    if (cursor) params.set("cursor", cursor)


    const data = await apiClient<JsonRecord>(`/api/pdf-requests?${params}`)
    const list = Array.isArray(data.requests) ? data.requests : []
    const selectedId = selected.value ? requestUlid(selected.value) : ""

    page.value = nextPage
    total.value = Number(data.total || list.length)
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = nextPage

    requests.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    selected.value = requests.value.find((item) => requestUlid(item) === selectedId) || requests.value[0] || null
    if (!selected.value) detailOpen.value = false
  } catch (err) {
    console.error(err)
    requests.value = []
    selected.value = null
    detailOpen.value = false
    hasMore.value = false
    nextCursor.value = ""
    toast.error(apiErrorMessage(err, copy.value.toasts.loadFailed))
  } finally {
    loading.value = false
  }
}

function goPage(nextPage: number) {
  if (nextPage < 1 || nextPage === page.value) return
  if (nextPage > page.value && !hasMore.value) return
  if (Math.abs(nextPage - page.value) !== 1) return
  load(nextPage)
}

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
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="load()">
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
          <!-- P7：状态 chips（前端过滤当前页；再点一次取消筛选） -->
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <button
              v-for="chip in statusChips"
              :key="chip.value"
              type="button"
              :aria-pressed="statusFilter === chip.value"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
              :class="statusFilter === chip.value
                ? 'bg-accent-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
              :disabled="loading"
              @click="toggleStatusChip(chip.value)"
            >
              {{ chip.label }}
              <span class="tnum rounded-full px-1.5 text-[11px]" :class="statusFilter === chip.value ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'">{{ chip.count }}</span>
            </button>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="!requests.length" class="ui-empty">
            <div class="ui-empty-icon">
              <FileBadge class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          </div>
          <div v-else-if="!visibleRequests.length" class="ui-empty">
            <div class="ui-empty-icon">
              <FileBadge class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ common.noResults }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="request in visibleRequests"
              :key="requestUlid(request)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
              :class="detailOpen && requestUlid(selected || {}) === requestUlid(request) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="openRequest(request)"
              @keydown.enter.prevent="openRequest(request)"
              @keydown.space.prevent="openRequest(request)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ getDisplayTitle(request) }}</div>
                  <div class="mt-1"><UlidChip :value="requestUlid(request)" /></div>
                </div>
                <span class="ui-badge shrink-0" :class="statusBadgeClass(request.status)">{{ statusLabel(request.status) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.createdAt }}</span>
                  <span class="tnum break-all text-right text-slate-700">{{ formatDate(request.created_at) || copy.noCreatedAt }}</span>
                </div>
              </div>
              <div class="mt-2 flex items-center justify-end gap-1 text-[13px] font-medium text-accent-700">
                {{ copy.viewDetails }}
                <ChevronRight class="h-3.5 w-3.5" />
              </div>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[880px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th">{{ copy.columns.request }}</th>
                <th class="ui-th w-32 whitespace-nowrap">{{ copy.columns.status }}</th>
                <th class="ui-th w-44 whitespace-nowrap text-right">{{ copy.columns.createdAt }}</th>
                <th class="ui-th w-28 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="loading">
                <td colspan="4" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </td>
              </tr>
              <tr v-else-if="!requests.length">
                <td colspan="4">
                  <div class="ui-empty">
                    <div class="ui-empty-icon">
                      <FileBadge class="h-5 w-5" />
                    </div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
                  </div>
                </td>
              </tr>
              <tr v-else-if="!visibleRequests.length">
                <td colspan="4">
                  <div class="ui-empty">
                    <div class="ui-empty-icon">
                      <FileBadge class="h-5 w-5" />
                    </div>
                    <p class="text-sm font-medium text-slate-600">{{ common.noResults }}</p>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr
                  v-for="request in visibleRequests"
                  :key="requestUlid(request)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
                  :class="detailOpen && requestUlid(selected || {}) === requestUlid(request) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openRequest(request)"
                  @keydown.enter.prevent="openRequest(request)"
                  @keydown.space.prevent="openRequest(request)"
                >
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ getDisplayTitle(request) }}</div>
                    <div class="mt-1"><UlidChip :value="requestUlid(request)" /></div>
                  </td>
                  <td class="ui-td w-32 whitespace-nowrap">
                    <span class="ui-badge" :class="statusBadgeClass(request.status)">{{ statusLabel(request.status) }}</span>
                  </td>
                  <td class="ui-td tnum w-44 whitespace-nowrap text-right text-slate-600">{{ formatDate(request.created_at) || copy.noCreatedAt }}</td>
                  <td class="ui-td w-28 whitespace-nowrap text-right">
                    <span class="inline-flex items-center gap-1 text-sm font-medium text-accent-700">
                      {{ copy.viewDetails }}
                      <ChevronRight class="h-3.5 w-3.5" />
                    </span>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(page, Math.max(1, Math.ceil(total / PAGE_SIZE))) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="page <= 1 || loading" @click="goPage(page - 1)">
              {{ copy.prev }}
            </button>
            <button class="ui-page-btn" type="button" :disabled="!hasMore || loading" @click="goPage(page + 1)">
              {{ copy.next }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- 详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen && selected" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-4xl rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="flex min-w-0 items-center gap-3">
                  <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-600">
                    <FileBadge class="h-4.5 w-4.5" />
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
                    <div class="mt-1"><UlidChip :value="requestUlid(selected)" /></div>
                  </div>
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

              <div class="ui-modal-body space-y-4">
                <div class="rounded-lg bg-accent-50 p-4 ring-1 ring-slate-900/5">
                  <div class="flex items-center gap-2 text-sm font-medium text-accent-700">
                    <FileBadge class="h-4 w-4" />
                    {{ copy.currentRequest }}
                  </div>
                  <div class="mt-1.5"><UlidChip :value="requestUlid(selected)" :truncate="false" /></div>
                  <span class="ui-badge mt-2.5" :class="statusBadgeClass(selected.status)">
                    {{ statusLabel(selected.status) }}
                  </span>
                </div>

                <div class="grid gap-3 md:grid-cols-2">
                  <div v-for="field in detailFields" :key="field.key" class="rounded-lg bg-slate-50 p-3.5 ring-1 ring-slate-900/5">
                    <span class="ui-label">{{ field.label }}</span>
                    <div v-if="field.ulid" class="mt-1"><UlidChip :value="field.value === '-' ? '' : field.value" :truncate="false" /></div>
                    <div v-else class="tnum mt-1 break-words text-sm text-slate-700">{{ field.value }}</div>
                  </div>
                </div>

                <!-- 完整原始字段（含 template_params 等对象值）折叠展示 -->
                <JsonPreview
                  :title="copy.rawFields"
                  :value="selected"
                  :copy-label="copy.copyJson"
                  :copied-label="copy.copiedJson"
                  :copied-message="copy.toasts.jsonCopied"
                  :copy-error-message="copy.toasts.jsonCopyFailed"
                  max-height="360px"
                />
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
