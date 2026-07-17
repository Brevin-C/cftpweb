<script setup lang="ts">
import { Inbox, Loader2, RefreshCw, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { toast } from "vue-sonner"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, labelFor, normalizeStatus, orderStatusOptions, pickFirst } from "@/lib/status"

const invoices = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailOpen = ref(false)
const page = ref(1)
const total = ref(0)
const pageSize = 20
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const { t } = useAdminLanguage()
const copy = computed(() => t.value.invoices)
const summaryFieldKeys = new Set(["order_id", "order_ulid", "status"])

const canPrev = computed(() => page.value > 1)
const canNext = computed(() => hasMore.value)
const selectedFields = computed(() =>
  Object.entries(selected.value || {})
    .filter(([key]) => !summaryFieldKeys.has(key))
    .map(([key, value]) => ({
      key,
      label: copy.value.fieldLabels[key as keyof typeof copy.value.fieldLabels] || key.replace(/_/g, " "),
      value,
      displayValue: key.endsWith("_at") ? formatDate(value) : String(value ?? "-"),
    })),
)

function invoiceId(invoice: JsonRecord | null | undefined) {
  return String(pickFirst(invoice || {}, ["id", "invoice_id", "invoice_ulid"]) || "")
}

function orderId(invoice: JsonRecord | null | undefined) {
  return String(pickFirst(invoice || {}, ["order_id", "order_ulid"]) || "-")
}

function amountText(invoice: JsonRecord | null | undefined) {
  const amount = Number(invoice?.amount || 0)
  return `${Number.isFinite(amount) ? amount.toFixed(2) : "0.00"} ${invoice?.currency || ""}`.trim()
}

function normalizedInvoiceStatus(value: unknown) {
  return normalizeStatus(value)
    .replace(/^ORDER_STATUS_/, "")
    .replace(/^INVOICE_STATUS_/, "")
    .replace(/^PAYMENT_STATUS_/, "")
}

function invoiceStatusLabel(value: unknown) {
  const normalized = normalizedInvoiceStatus(value)
  if (!normalized) return "-"
  return copy.value.statuses[normalized as keyof typeof copy.value.statuses] || labelFor(orderStatusOptions, normalized)
}

function isStructuredValue(value: unknown) {
  return Array.isArray(value) || (!!value && typeof value === "object")
}

function jsonText(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2)
}

function detailFieldText(value: unknown) {
  const text = String(value ?? "").trim()
  return text || "-"
}

function openInvoice(invoice: JsonRecord | null, open = true) {
  selected.value = invoice
  detailOpen.value = open
}

function closeDetail() {
  detailOpen.value = false
}

async function load(targetPage = page.value) {
  loading.value = true
  try {
    const params = new URLSearchParams({ page_size: String(pageSize) })

    let cursor = ""

    if (targetPage > lastPage.value) {

      cursor = nextCursor.value

    } else if (targetPage < lastPage.value) {

      cursor = prevCursor.value


    }



    if (cursor) params.set("cursor", cursor)


    const data = await apiClient<JsonRecord>(`/api/mall/invoices?${params}`)
    const list = Array.isArray(data.invoices) ? data.invoices : []

    invoices.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total || invoices.value.length) || 0
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = targetPage
    page.value = targetPage
    if (!selected.value || !invoices.value.some((item) => invoiceId(item) === invoiceId(selected.value))) {
      openInvoice(invoices.value[0] || null, false)
    }
    if (!invoices.value.length) detailOpen.value = false
  } catch (err) {
    console.error(err)
    invoices.value = []
    selected.value = null
    detailOpen.value = false
    hasMore.value = false
    nextCursor.value = ""
    toast.error(apiErrorMessage(err, copy.value.toasts.loadFailed))
  } finally {
    loading.value = false
  }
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
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(total) }}</span>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="invoices.length === 0" class="ui-empty">
            <div class="ui-empty-icon">
              <Inbox class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="invoice in invoices"
              :key="invoiceId(invoice)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="invoiceId(selected) === invoiceId(invoice) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="openInvoice(invoice)"
              @keydown.enter.prevent="openInvoice(invoice)"
              @keydown.space.prevent="openInvoice(invoice)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="tnum break-all text-sm font-medium text-ink">{{ invoiceId(invoice) || "-" }}</div>
                  <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ copy.orderPrefix }}{{ orderId(invoice) }}</div>
                </div>
                <span class="ui-badge shrink-0" :class="badgeClass(normalizedInvoiceStatus(invoice.status))">{{ invoiceStatusLabel(invoice.status) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.amount }}</span>
                  <span class="tnum text-right font-medium text-ink">{{ amountText(invoice) }}</span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.createdAt }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(invoice.created_at || "")) }}</span>
                </div>
              </div>
              <button class="ui-btn ui-btn-secondary mt-3 w-full" type="button" @click.stop="openInvoice(invoice)">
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
                <th class="ui-th">{{ copy.columns.invoice }}</th>
                <th class="ui-th tnum w-32 whitespace-nowrap text-right">{{ copy.columns.amount }}</th>
                <th class="ui-th w-44 whitespace-nowrap">{{ copy.columns.status }}</th>
                <th class="ui-th w-40 whitespace-nowrap">{{ copy.columns.createdAt }}</th>
                <th class="ui-th w-28 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="loading">
                <td colspan="5" class="px-4 py-12 text-center text-sm text-slate-400">
                  <Loader2 class="mr-2 inline h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loading }}
                </td>
              </tr>
              <tr v-else-if="invoices.length === 0">
                <td colspan="5">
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
                  v-for="invoice in invoices"
                  :key="invoiceId(invoice)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="invoiceId(selected) === invoiceId(invoice) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openInvoice(invoice)"
                  @keydown.enter.prevent="openInvoice(invoice)"
                  @keydown.space.prevent="openInvoice(invoice)"
                >
                  <td class="ui-td">
                    <div class="tnum break-all font-medium text-ink">{{ invoiceId(invoice) || "-" }}</div>
                    <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ copy.orderPrefix }}{{ orderId(invoice) }}</div>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-right font-medium text-ink">{{ amountText(invoice) }}</td>
                  <td class="ui-td whitespace-nowrap">
                    <span class="ui-badge" :class="badgeClass(normalizedInvoiceStatus(invoice.status))">{{ invoiceStatusLabel(invoice.status) }}</span>
                  </td>
                  <td class="ui-td tnum whitespace-nowrap text-slate-600">{{ formatDate(String(invoice.created_at || "")) }}</td>
                  <td class="ui-td whitespace-nowrap text-right">
                    <button class="ui-btn ui-btn-ghost" type="button" @click.stop="openInvoice(invoice)">
                      {{ copy.viewDetails }}
                    </button>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(page) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="loading || !canPrev" @click="load(page - 1)">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="loading || !canNext" @click="load(page + 1)">{{ copy.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 发票详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen && selected" class="ui-modal-mask" @click.self="closeDetail">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-4xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
                  <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ invoiceId(selected) || "-" }}</p>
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
              <div class="ui-modal-body">
                <div class="grid gap-3 md:grid-cols-3">
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.labels.order }}</div>
                    <div class="tnum mt-1.5 break-all text-sm text-slate-700">{{ orderId(selected) }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.labels.amount }}</div>
                    <div class="tnum mt-1.5 text-[15px] font-semibold tracking-tight text-accent-700">{{ amountText(selected) }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.labels.status }}</div>
                    <div class="mt-1.5">
                      <span class="ui-badge" :class="badgeClass(normalizedInvoiceStatus(selected.status))">{{ invoiceStatusLabel(selected.status) }}</span>
                    </div>
                  </div>
                </div>
                <div class="mt-4 grid gap-3 md:grid-cols-2">
                  <div
                    v-for="field in selectedFields"
                    :key="field.key"
                    class="grid content-start gap-1.5"
                    :class="isStructuredValue(field.value) ? 'md:col-span-2' : ''"
                  >
                    <span class="ui-label">{{ field.label }}</span>
                    <pre
                      v-if="isStructuredValue(field.value)"
                      class="dark-scroll max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-sidebar px-4 py-3 font-mono text-xs leading-5 text-slate-300"
                    >{{ jsonText(field.value) }}</pre>
                    <div v-else class="tnum break-words rounded-lg bg-slate-50 px-3 py-2.5 text-sm leading-5 text-slate-700 ring-1 ring-slate-900/5">
                      {{ detailFieldText(field.displayValue) }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
