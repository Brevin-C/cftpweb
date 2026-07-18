<script setup lang="ts">
import { ArrowUpRight, ChevronRight, Inbox, Loader2, RefreshCw, Search, Trash2, TriangleAlert, X } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import CandidatePicker from "@/components/CandidatePicker.vue"
import JsonPreview from "@/components/JsonPreview.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import {
  badgeClass,
  bizTypeOptions,
  type LabelOption,
  labelFor,
  normalizeStatus,
  orderStatusOptions,
  paymentStatusOptions,
  pickFirst,
} from "@/lib/status"

type DetailTab = "summary" | "business-detail" | "actions"
type SummaryField = {
  label: string
  value: string
  kind?: "ulid" | "candidate"
}

const { t } = useAdminLanguage()
const copy = computed(() => t.value.orders)
const common = computed(() => t.value.common)

const orders = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const businessDetail = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailLoading = ref(false)
const detailOpen = ref(false)
const purging = ref("")
const showPurgeConfirm = ref(false)
const page = ref(1)
const total = ref(0)
const pageSize = 20
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const activeTab = ref<DetailTab>("summary")

const candidateUlid = ref("")
const bizType = ref("")
const orderStatus = ref("")

const canPrev = computed(() => page.value > 1)
const canNext = computed(() => hasMore.value)
const isBundlePurchase = computed(() => normalizeStatus(biz(selected.value || {})) === "BUNDLE_PURCHASE")

const localizedBizTypeOptions = computed(() => localizeOptions(bizTypeOptions, "bizTypes"))
const localizedOrderStatusOptions = computed(() => localizeOptions(orderStatusOptions, "orderStatuses"))
const orderStatusChips = computed(() => [
  { value: "", label: copy.value.allStatuses },
  ...localizedOrderStatusOptions.value,
])
const detailTabs = computed(() => [
  { key: "summary" as const, title: copy.value.tabs.summary, count: selected.value ? 1 : 0 },
  { key: "business-detail" as const, title: copy.value.tabs.bundleDetail, count: businessDetail.value ? 1 : 0 },
  { key: "actions" as const, title: copy.value.tabs.actions, count: isBundlePurchase.value ? 1 : 0 },
])
const orderSummaryFields = computed<SummaryField[]>(() => {
  const order = selected.value
  if (!order) return []
  return [
    { label: copy.value.fields.productName, value: productName(order) },
    { label: copy.value.fields.orderAmount, value: amountText(order) },
    { label: copy.value.fields.orderStatus, value: localizedLabelFor("orderStatuses", status(order), orderStatusOptions) },
    { label: copy.value.fields.paymentStatus, value: localizedLabelFor("paymentStatuses", payStatus(order), paymentStatusOptions) },
    { label: copy.value.fields.bizType, value: localizedLabelFor("bizTypes", biz(order), bizTypeOptions) },
    { label: copy.value.fields.bizTypeCode, value: stringValue(biz(order)) },
    { label: copy.value.fields.currency, value: stringValue(pickFirst(order, ["currency_code", "currencyCode", "currency"])) },
    { label: copy.value.fields.rawAmount, value: stringValue(pickFirst(order, ["amount_minor"])) },
    { label: copy.value.fields.candidate, value: candidate(order), kind: "candidate" as const },
    { label: copy.value.fields.orderId, value: orderUlid(order), kind: "ulid" as const },
    { label: copy.value.fields.payOrderId, value: String(pickFirst(order, ["pay_order_ulid", "payOrderUlid"]) || ""), kind: "ulid" as const },
    { label: copy.value.fields.bizRefId, value: bizRef(order), kind: "ulid" as const },
    { label: copy.value.fields.createdAt, value: createdAt(order) },
  ]
})
const businessSummaryFields = computed<SummaryField[]>(() => {
  const detail = businessDetail.value
  if (!detail) return []
  const source = businessDetailSource(detail)
  const summary = recordValue(source.summary)
  const values = {
    ...(summary || {}),
    ...Object.fromEntries(Object.entries(source).filter(([key]) => key !== "summary")),
  }
  return Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => ({ label: businessFieldLabel(key), value: displayBusinessValue(key, value) }))
})

function localizeOptions(options: LabelOption[], group: "bizTypes" | "orderStatuses" | "paymentStatuses") {
  return options.map((option) => ({
    ...option,
    label: copy.value[group][option.value as keyof typeof copy.value[typeof group]] || option.label,
  }))
}

function localizedLabelFor(group: "bizTypes" | "orderStatuses" | "paymentStatuses", value: unknown, fallbackOptions: LabelOption[]) {
  const normalized = normalizeStatus(value)
  if (!normalized) return "-"
  const translated = copy.value[group][normalized as keyof typeof copy.value[typeof group]]
  return translated || labelFor(fallbackOptions, normalized)
}

const ULID_TEXT_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/i

function isUlidText(value: unknown): value is string {
  return typeof value === "string" && ULID_TEXT_RE.test(value.trim())
}

function orderUlid(order: JsonRecord | null | undefined) {
  return String(pickFirst(order || {}, ["order_ulid", "logical_order_ulid", "biz_order_ulid", "order_id"]) || "")
}

function candidateUlidOf(order: JsonRecord | null | undefined) {
  return String(pickFirst(order || {}, ["candidate_ulid", "candidateUlid", "candidate_id"]) || "")
}

function candidate(order: JsonRecord | null | undefined) {
  return String(pickFirst(order || {}, ["candidate_name", "candidate_email", "candidate_ulid", "candidate_id"]) || "-")
}

function productName(order: JsonRecord | null | undefined) {
  return String(pickFirst(order || {}, ["product_name", "productName", "name", "title"]) || localizedLabelFor("bizTypes", biz(order || {}), bizTypeOptions))
}

function biz(order: JsonRecord | null | undefined) {
  return pickFirst(order || {}, ["biz_type", "bizType"])
}

function bizRef(order: JsonRecord | null | undefined) {
  return String(pickFirst(order || {}, ["biz_ref_ulid", "bizRefUlid", "bundle_order_ulid"]) || "")
}

function status(order: JsonRecord | null | undefined) {
  return pickFirst(order || {}, ["order_status", "orderStatus", "status"])
}

function payStatus(order: JsonRecord | null | undefined) {
  return pickFirst(order || {}, ["payment_status", "paymentStatus"])
}

function amountText(order: JsonRecord | null | undefined) {
  const minor = pickFirst(order || {}, ["amount_minor"])
  const currency = String(pickFirst(order || {}, ["currency_code", "currencyCode", "currency"]) || "")
  if (minor === undefined || minor === null || minor === "") return "-"
  const amount = Number(minor)
  if (!Number.isFinite(amount)) return "-"
  return `${currency ? `${currency} ` : ""}${(amount / 100).toFixed(2)}`
}

function createdAt(order: JsonRecord | null | undefined) {
  const value = pickFirst(order || {}, ["created_at", "createdAt"])
  if (typeof value === "number") {
    const ms = value > 1_000_000_000_000 ? value : value * 1000
    return formatDate(new Date(ms).toISOString())
  }
  return formatDate(String(value || ""))
}

function stringValue(value: unknown) {
  if (value === undefined || value === null || value === "") return "-"
  return String(value)
}

function isTimeField(key: string) {
  return /(^|_)(created|updated|paid|expired|completed)_at$|At$/i.test(key)
}

function businessFieldLabel(key: string) {
  return copy.value.businessFields?.[key as keyof typeof copy.value.businessFields] || key.replaceAll("_", " ")
}

function dateValue(value: unknown) {
  if (typeof value === "number") {
    const ms = value > 1_000_000_000_000 ? value : value * 1000
    return formatDate(new Date(ms).toISOString())
  }
  return formatDate(String(value || ""))
}

function recordValue(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null
}

function displayBusinessValue(key: string, value: unknown) {
  if (isTimeField(key)) return dateValue(value)
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function businessDetailSource(detail: JsonRecord) {
  const nestedDetail = detail.detail
  if (nestedDetail && typeof nestedDetail === "object" && !Array.isArray(nestedDetail)) {
    const summary = (nestedDetail as JsonRecord).summary
    if (summary && typeof summary === "object" && !Array.isArray(summary)) return summary as JsonRecord
    return nestedDetail as JsonRecord
  }
  const summary = detail.summary
  if (summary && typeof summary === "object" && !Array.isArray(summary)) return summary as JsonRecord
  return detail
}

async function loadBusinessDetail(order: JsonRecord | null) {
  businessDetail.value = null
  if (!order || !orderUlid(order)) return
  detailLoading.value = true
  try {
    const response = await apiClient<JsonRecord>(`/api/mall/orders/${encodeURIComponent(orderUlid(order))}`)
    businessDetail.value = recordValue(response.business_detail)
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.bundleLoadFailed)
  } finally {
    detailLoading.value = false
  }
}

async function selectOrder(order: JsonRecord, open = true) {
  selected.value = order
  activeTab.value = "summary"
  showPurgeConfirm.value = false
  detailOpen.value = open
  await loadBusinessDetail(order)
}

function closeDetail() {
  detailOpen.value = false
}

async function load(targetPage = page.value) {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page_size: String(pageSize),
    })

    let cursor = ""
    if (targetPage > lastPage.value) {
      cursor = nextCursor.value
    } else if (targetPage < lastPage.value) {
      cursor = prevCursor.value
    }
    if (cursor) params.set("cursor", cursor)

    if (candidateUlid.value.trim()) params.set("candidate_ulid", candidateUlid.value.trim())
    if (bizType.value) params.set("biz_type", bizType.value)
    if (orderStatus.value) params.set("order_status", orderStatus.value)

    const isValidUlid = (id: string) => /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(id)
    if (candidateUlid.value.trim() && !isValidUlid(candidateUlid.value.trim())) {
      toast.error(copy.value.invalidCandidateUlid)
      orders.value = []
      selected.value = null
      businessDetail.value = null
      detailOpen.value = false
      total.value = 0
      hasMore.value = false
      nextCursor.value = ""
      prevCursor.value = ""
      return
    }

    const data = await apiClient<JsonRecord>(`/api/mall/orders?${params}`)
    const list = Array.isArray(data.items) ? data.items : Array.isArray(data.orders) ? data.orders : []

    orders.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total ?? data.total_count ?? data.totalCount ?? orders.value.length) || 0
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
    nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = targetPage
    page.value = targetPage
    if (orders.value.length) {
      await selectOrder(orders.value[0], detailOpen.value)
    } else {
      selected.value = null
      businessDetail.value = null
      detailOpen.value = false
    }
  } catch (err) {
    console.error(err)
    orders.value = []
    selected.value = null
    businessDetail.value = null
    detailOpen.value = false
    total.value = 0
    hasMore.value = false
    nextCursor.value = ""
    toast.error(copy.value.toasts.ordersLoadFailed)
  } finally {
    loading.value = false
  }
}

async function purgeSelected() {
  if (!selected.value) return
  const candidateUlidValue = String(pickFirst(selected.value, ["candidate_ulid", "candidateUlid", "candidate_id"]) || "")
  const bundleOrderUlid = bizRef(selected.value)
  if (!candidateUlidValue || !bundleOrderUlid) {
    toast.error(copy.value.toasts.purgeMissing)
    return
  }

  purging.value = bundleOrderUlid
  try {
    await apiClient("/api/mall/bundle-orders/purge", {
      method: "POST",
      body: JSON.stringify({
        candidate_ulid: candidateUlidValue,
        bundle_order_ulid: bundleOrderUlid,
      }),
    })
    toast.success(copy.value.toasts.purgeSuccess)
    showPurgeConfirm.value = false
    await load(page.value)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.purgeFailed))
  } finally {
    purging.value = ""
  }
}

function search() {
  page.value = 1
  lastPage.value = 1

  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
  void load(1)
}

function selectStatusChip(value: string) {
  orderStatus.value = value
  search()
}

watch(candidateUlid, () => {
  search()
})

onMounted(() => load(1))
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.pageDescription">{{ copy.pageTitle }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.pageDescription }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" :disabled="loading" @click="load(page)">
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
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalPrefix }} {{ total }} {{ copy.totalSuffix }}</span>
          </div>

          <!-- 状态 chips：点击即查 -->
          <div class="mt-4 flex flex-wrap items-center gap-2" role="tablist" :aria-label="copy.fields.orderStatus">
            <button
              v-for="chip in orderStatusChips"
              :key="chip.value"
              type="button"
              role="tab"
              :aria-selected="orderStatus === chip.value"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50"
              :class="orderStatus === chip.value
                ? 'bg-accent-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
              :disabled="loading"
              @click="selectStatusChip(chip.value)"
            >
              {{ chip.label }}
            </button>
          </div>

          <!-- 筛选区 -->
          <form class="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_1fr_auto]" @submit.prevent="search">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.columns.candidate }}</span>
              <CandidatePicker v-model="candidateUlid" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.fields.bizType }}</span>
              <select v-model="bizType" class="ui-input">
                <option value="">{{ copy.allTypes }}</option>
                <option v-for="option in localizedBizTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <button class="ui-btn ui-btn-primary self-end md:col-span-2 xl:col-span-1" type="submit">
              <Search class="h-4 w-4" />
              {{ copy.search }}
            </button>
          </form>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="orders.length === 0" class="ui-empty">
            <div class="ui-empty-icon">
              <Inbox class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="order in orders"
              :key="orderUlid(order)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="orderUlid(selected) === orderUlid(order) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="selectOrder(order)"
              @keydown.enter.prevent="selectOrder(order)"
              @keydown.space.prevent="selectOrder(order)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ productName(order) }}</div>
                  <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                    <span>{{ copy.orderPrefix }}</span>
                    <UlidChip :value="orderUlid(order)" />
                  </div>
                </div>
                <span class="ui-badge shrink-0" :class="badgeClass(status(order))">
                  {{ localizedLabelFor("orderStatuses", status(order), orderStatusOptions) }}
                </span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.fields.bizType }}</span>
                  <span class="break-words text-right text-slate-700">{{ localizedLabelFor("bizTypes", biz(order), bizTypeOptions) }}</span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.candidate }}</span>
                  <span class="break-all text-right text-slate-700">
                    <UlidChip v-if="isUlidText(candidate(order))" :value="candidate(order)" />
                    <template v-else>{{ candidate(order) }}</template>
                  </span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.amount }}</span>
                  <span class="tnum text-right font-medium text-ink">{{ amountText(order) }}</span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.createdAt }}</span>
                  <span class="tnum text-right text-slate-700">{{ createdAt(order) }}</span>
                </div>
              </div>
              <button class="ui-btn ui-btn-secondary mt-3 w-full" type="button" @click.stop="selectOrder(order)">
                {{ copy.viewDetails }}
              </button>
            </article>
          </div>
        </div>

        <!-- 桌面端表格 -->
        <div class="hidden overflow-x-auto md:block">
          <table class="w-full min-w-[1120px] text-left text-sm">
            <thead class="ui-table-head">
              <tr>
                <th class="ui-th">{{ copy.columns.order }}</th>
                <th class="ui-th w-44">{{ copy.columns.candidate }}</th>
                <th class="ui-th tnum w-32 whitespace-nowrap text-right">{{ copy.columns.amount }}</th>
                <th class="ui-th w-36 whitespace-nowrap">{{ copy.columns.status }}</th>
                <th class="ui-th w-40 whitespace-nowrap">{{ copy.columns.createdAt }}</th>
                <th class="ui-th w-28 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="loading">
                <td colspan="6" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </td>
              </tr>
              <tr v-else-if="orders.length === 0">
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
                  v-for="order in orders"
                  :key="orderUlid(order)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="orderUlid(selected) === orderUlid(order) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="selectOrder(order)"
                  @keydown.enter.prevent="selectOrder(order)"
                  @keydown.space.prevent="selectOrder(order)"
                >
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ productName(order) }}</div>
                    <div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                      <span>{{ localizedLabelFor("bizTypes", biz(order), bizTypeOptions) }}</span>
                      <UlidChip :value="orderUlid(order)" />
                    </div>
                  </td>
                  <td class="ui-td break-all text-slate-600">
                    <UlidChip v-if="isUlidText(candidate(order))" :value="candidate(order)" />
                    <template v-else>{{ candidate(order) }}</template>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-right font-medium text-ink">{{ amountText(order) }}</td>
                  <td class="ui-td whitespace-nowrap">
                    <span class="ui-badge" :class="badgeClass(status(order))">
                      {{ localizedLabelFor("orderStatuses", status(order), orderStatusOptions) }}
                    </span>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-slate-600">{{ createdAt(order) }}</td>
                  <td class="ui-td whitespace-nowrap text-right" :title="copy.viewDetails">
                    <ChevronRight class="inline h-4 w-4 text-slate-300" aria-hidden="true" />
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.pagePrefix }} {{ page }} {{ copy.pageSuffix }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="loading || !canPrev" @click="load(page - 1)">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="loading || !canNext" @click="load(page + 1)">{{ copy.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 订单详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen && selected" class="ui-modal-mask" @click.self="closeDetail">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-4xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">{{ productName(selected) }}</h3>
                  <div class="mt-1"><UlidChip :value="orderUlid(selected)" /></div>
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

              <!-- Tabs：分段控件 -->
              <div class="shrink-0 overflow-x-auto border-b border-slate-100 px-5 py-3">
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

              <div class="ui-modal-body">
                <div v-if="activeTab === 'summary'" class="space-y-4">
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="flex flex-wrap items-start justify-between gap-4">
                      <div class="min-w-0">
                        <div class="ui-label">{{ copy.currentOrder }}</div>
                        <div class="mt-1 break-words text-[15px] font-semibold text-ink">{{ productName(selected) }}</div>
                        <div class="mt-2 flex flex-wrap items-center gap-2">
                          <span class="ui-badge" :class="badgeClass(status(selected))">
                            {{ localizedLabelFor("orderStatuses", status(selected), orderStatusOptions) }}
                          </span>
                          <span class="ui-badge" :class="badgeClass(payStatus(selected))">
                            {{ localizedLabelFor("paymentStatuses", payStatus(selected), paymentStatusOptions) }}
                          </span>
                        </div>
                      </div>
                      <div class="w-full text-left sm:w-auto sm:text-right">
                        <div class="ui-label">{{ copy.orderAmount }}</div>
                        <div class="tnum mt-1 text-[28px] font-semibold tracking-tight text-accent-700">{{ amountText(selected) }}</div>
                      </div>
                    </div>
                  </div>
                  <div class="grid gap-3 md:grid-cols-2">
                    <div
                      v-for="field in orderSummaryFields"
                      :key="field.label"
                      class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5"
                    >
                      <div class="ui-label">{{ field.label }}</div>
                      <div v-if="field.kind === 'ulid'" class="mt-1.5"><UlidChip :value="field.value" /></div>
                      <template v-else-if="field.kind === 'candidate'">
                        <div class="mt-1.5">
                          <UlidChip v-if="isUlidText(field.value)" :value="field.value" />
                          <span v-else class="break-all text-sm text-slate-700">{{ field.value }}</span>
                        </div>
                        <div v-if="isUlidText(candidateUlidOf(selected))" class="mt-1.5">
                          <RouterLink
                            :to="{ path: '/prog', query: { candidate: candidateUlidOf(selected) } }"
                            class="inline-flex items-center gap-1 text-xs text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                            @click.stop
                          >
                            {{ common.openLink }}
                            <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                          </RouterLink>
                        </div>
                      </template>
                      <div v-else class="tnum mt-1.5 break-all text-sm text-slate-700">{{ field.value }}</div>
                    </div>
                  </div>
                  <JsonPreview
                    :title="copy.rawJson"
                    :value="selected"
                    :copy-label="copy.copyJson"
                    :copied-label="copy.copiedJson"
                    :copied-message="copy.toasts.jsonCopied"
                    :copy-error-message="copy.toasts.jsonCopyFailed"
                  />
                </div>

                <div v-else-if="activeTab === 'business-detail'" class="space-y-4">
                  <div v-if="detailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                    <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                    {{ copy.bundleLoading }}
                  </div>
                  <template v-else-if="businessDetail">
                    <div class="grid gap-3 md:grid-cols-2">
                      <div
                        v-for="field in businessSummaryFields"
                        :key="field.label"
                        class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5"
                      >
                        <div class="ui-label">{{ field.label }}</div>
                        <div v-if="isUlidText(field.value)" class="mt-1.5"><UlidChip :value="field.value" /></div>
                        <div v-else class="tnum mt-1.5 break-all text-sm text-slate-700">{{ field.value }}</div>
                      </div>
                    </div>
                    <JsonPreview
                      :title="copy.bundleRaw"
                      :value="businessDetail"
                      :copy-label="copy.copyJson"
                      :copied-label="copy.copiedJson"
                      :copied-message="copy.toasts.jsonCopied"
                      :copy-error-message="copy.toasts.jsonCopyFailed"
                    />
                  </template>
                  <div v-else class="ui-empty">
                    <div class="ui-empty-icon">
                      <Inbox class="h-5 w-5" />
                    </div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.bundleEmpty }}</p>
                  </div>
                </div>

                <div v-else-if="activeTab === 'actions'" class="space-y-4">
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="text-sm font-semibold text-ink">{{ copy.actionsTitle }}</div>
                    <p class="mt-1.5 text-sm text-slate-600">{{ copy.actionsDescription }}</p>
                  </div>
                  <!-- 危险操作区 -->
                  <section class="rounded-xl bg-white p-4 shadow-card ring-1 ring-red-200 md:p-5">
                    <h4 class="flex items-center gap-2 text-[15px] font-semibold text-red-700">
                      <TriangleAlert class="h-4 w-4" />
                      {{ common.dangerZone }}
                    </h4>
                    <div
                      class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50/60 px-3.5 py-2.5"
                      :title="!isBundlePurchase ? common.reasonUnavailable : undefined"
                    >
                      <div class="min-w-0">
                        <p class="text-sm font-medium text-ink">{{ copy.purgeAction }}</p>
                        <p class="mt-0.5 text-xs text-slate-500">{{ copy.confirmDescription }}</p>
                      </div>
                      <button
                        class="ui-btn ui-btn-danger shrink-0"
                        type="button"
                        :disabled="!isBundlePurchase || Boolean(purging)"
                        @click="showPurgeConfirm = true"
                      >
                        <Trash2 class="h-4 w-4" />
                        {{ copy.purgeAction }}
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <!-- 清理确认框 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="showPurgeConfirm" class="ui-modal-mask" @click.self="!purging && (showPurgeConfirm = false)">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
              <div class="ui-modal-body">
                <div class="flex items-start gap-4">
                  <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <Trash2 class="h-5 w-5" />
                  </div>
                  <div class="min-w-0">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.confirmTitle }}</h3>
                    <p class="mt-1.5 text-sm text-slate-600">{{ copy.confirmDescription }}</p>
                  </div>
                </div>
                <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <div class="text-sm font-medium text-ink">{{ productName(selected) }}</div>
                  <div class="mt-1"><UlidChip :value="bizRef(selected)" /></div>
                </div>
              </div>
              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="Boolean(purging)" @click="showPurgeConfirm = false">{{ copy.cancel }}</button>
                <button class="ui-btn ui-btn-danger" type="button" :disabled="Boolean(purging)" @click="purgeSelected">
                  <Loader2 v-if="purging" class="h-4 w-4 animate-spin" />
                  {{ purging ? copy.purging : copy.confirmPurge }}
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
