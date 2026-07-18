<script setup lang="ts">
import { ChevronRight, Loader2, RefreshCw, RotateCcw, Webhook, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { toast } from "vue-sonner"
import JsonPreview from "@/components/JsonPreview.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, humanizeKey, isPrimitive, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

const PAGE_SIZE = 10

const messages = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const detail = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailLoading = ref(false)
const detailOpen = ref(false)
const reprocessing = ref("")
const page = ref(1)
const total = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const status = ref("")
const { t } = useAdminLanguage()
const copy = computed(() => t.value.webhooks)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const activeDetail = computed(() => detail.value || selected.value)
const activeRecord = computed(() => activeDetail.value || selected.value || {})
const summaryFields = computed(() => {
  const record = activeRecord.value
  if (!record || !Object.keys(record).length) return []
  return [
    { label: copy.value.summaryLabels.meaning, value: eventTitle(record) },
    { label: copy.value.summaryLabels.status, value: statusText(messageStatus(record)) },
    { label: copy.value.summaryLabels.confirmationNumber, value: fieldText(record, ["confirmation_number"]), ulid: true },
    { label: copy.value.summaryLabels.examId, value: fieldText(record, ["exam_ulid", "exam_id"]), ulid: true },
    { label: copy.value.summaryLabels.eventTime, value: formatDate(fieldText(record, ["event_timestamp"])) || "-" },
    { label: copy.value.summaryLabels.processedTime, value: formatDate(fieldText(record, ["processed_at"])) || "-" },
    { label: copy.value.summaryLabels.webhookMessageId, value: fieldText(record, ["webhook_msg_id", "id"]), ulid: true },
  ]
})

// P7：状态筛选 chips 化，点击即查（复用已有 status 字段与 search 函数）
const statusChips = computed(() => [
  { value: "", label: copy.value.allStatus },
  { value: "PROCESSED", label: copy.value.statusOptions.processed },
  { value: "SKIPPED", label: copy.value.statusOptions.skipped },
  { value: "FAILED", label: copy.value.statusOptions.failed },
  { value: "PENDING", label: copy.value.statusOptions.pending },
])

function selectStatusChip(value: string) {
  status.value = value
  search()
}
const detailFields = computed(() => {
  if (!activeDetail.value) return []
  return Object.entries(activeDetail.value)
    .filter(([, value]) => isPrimitive(value))
    .filter(([key]) => !["payload_json", "msg_fp", "message_fp"].includes(key))
    .map(([key, value]) => ({
      key,
      label: fieldLabel(key),
      value: formatFieldValue(key, value),
    }))
})

function fieldLabel(key: string) {
  return copy.value.fieldLabels[key as keyof typeof copy.value.fieldLabels] || humanizeKey(key)
}

function msgKey(message: JsonRecord) {
  return String(pickFirst(message, ["msg_fp", "message_fp", "id", "webhook_msg_id"]) || "")
}

function webhookMsgId(message: JsonRecord) {
  return pickFirst(message, ["webhook_msg_id", "id"])
}

function messageStatus(message: JsonRecord) {
  return pickFirst(message, ["processed_status", "status"]) || "-"
}

function messageTitle(message: JsonRecord) {
  return eventTitle(message)
}

function fieldText(record: JsonRecord | null | undefined, keys: string[]) {
  const value = pickFirst(record || {}, keys)
  if (value === null || value === undefined || value === "") return "-"
  return String(value)
}

function eventType(message: JsonRecord | null | undefined) {
  return String(pickFirst(message || {}, ["event_type", "type", "provider"]) || "")
}

function eventTitle(message: JsonRecord | null | undefined) {
  const type = eventType(message).toLowerCase()
  const labels: Record<string, string> = {
    result_created: copy.value.eventTitles.resultCreated,
    appointment_scheduled: copy.value.eventTitles.appointmentScheduled,
    appointment_rescheduled: copy.value.eventTitles.appointmentRescheduled,
    appointment_cancelled: copy.value.eventTitles.appointmentCancelled,
    payment_intent_succeeded: copy.value.eventTitles.paymentSucceeded,
    payment_intent_payment_failed: copy.value.eventTitles.paymentFailed,
    invoice_created: copy.value.eventTitles.invoiceCreated,
  }
  return labels[type] || eventType(message) || copy.value.eventTitles.fallback
}

function eventDescription(message: JsonRecord | null | undefined) {
  const type = eventType(message).toLowerCase()
  if (type === "result_created") return copy.value.eventDescriptions.resultCreated
  if (type === "appointment_scheduled") return copy.value.eventDescriptions.appointmentScheduled
  if (type === "appointment_rescheduled") return copy.value.eventDescriptions.appointmentRescheduled
  if (type === "appointment_cancelled") return copy.value.eventDescriptions.appointmentCancelled
  if (type.includes("payment")) return copy.value.eventDescriptions.payment
  if (type.includes("invoice")) return copy.value.eventDescriptions.invoice
  return copy.value.eventDescriptions.fallback
}

// 副行改为「前缀标签 + UlidChip」结构，长编号可复制
function subtitleParts(message: JsonRecord) {
  const confirmation = fieldText(message, ["confirmation_number"])
  if (confirmation !== "-") return { label: copy.value.subtitlePrefix.confirmation, value: confirmation }
  const examId = fieldText(message, ["exam_ulid", "exam_id"])
  if (examId !== "-") return { label: copy.value.subtitlePrefix.exam, value: examId }
  const messageId = fieldText(message, ["webhook_msg_id", "id"])
  return { label: copy.value.subtitlePrefix.message, value: messageId === "-" ? "" : messageId }
}

function statusText(value: unknown) {
  const statusValue = String(value || "").toUpperCase()
  const labels: Record<string, string> = {
    PROCESSED: copy.value.statuses.processed,
    SKIPPED: copy.value.statuses.skipped,
    FAILED: copy.value.statuses.failed,
    PENDING: copy.value.statuses.pending,
    SUCCESS: copy.value.statuses.success,
    IGNORED: copy.value.statuses.ignored,
  }
  return labels[statusValue] || String(value || "-")
}

function formatFieldValue(key: string, value: unknown) {
  if (key.endsWith("_at")) return formatDate(value)
  if (key === "event_type") return eventTitle({ event_type: value })
  if (key === "processed_status" || key === "status") return statusText(value)
  if (value === null || value === undefined || value === "") return "-"
  return String(value)
}

async function load(targetPage = page.value) {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page_size: String(PAGE_SIZE),
    })

    let cursor = ""

    if (targetPage > lastPage.value) {

      cursor = nextCursor.value

    } else if (targetPage < lastPage.value) {

      cursor = prevCursor.value


    }

    

    if (cursor) params.set("cursor", cursor)


    if (status.value) params.set("status", status.value)

    const data = await apiClient<JsonRecord>(`/api/audit/webhooks?${params}`)
    const rawList = data.webhook_messages || data.messages || data.items
    const list = Array.isArray(rawList) ? rawList : []
    const selectedKey = selected.value ? msgKey(selected.value) : ""



    messages.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total || messages.value.length) || 0
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = targetPage
    page.value = targetPage
    const nextSelected = messages.value.find((item) => msgKey(item) === selectedKey) || messages.value[0] || null
    if (nextSelected) {
      await loadDetail(nextSelected, false, detailOpen.value)
    } else {
      selected.value = null
      detail.value = null
      detailOpen.value = false
    }
  } catch (err) {
    console.error(err)
    messages.value = []
    selected.value = null
    detail.value = null
    detailOpen.value = false
    hasMore.value = false
    nextCursor.value = ""
    toast.error(copy.value.toasts.loadFailed)
  } finally {
    loading.value = false
  }
}

async function loadDetail(message: JsonRecord, showLoading = true, open = true) {
  selected.value = message
  detail.value = null
  detailOpen.value = open
  const fp = msgKey(message)
  if (!fp) return
  if (showLoading) detailLoading.value = true
  try {
    detail.value = await apiClient<JsonRecord>(`/api/audit/webhooks/detail?msg_fp=${encodeURIComponent(fp)}`)
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.detailLoadFailed)
  } finally {
    detailLoading.value = false
  }
}

function closeDetail() {
  detailOpen.value = false
}

async function reprocess(message: JsonRecord) {
  const id = webhookMsgId(message)
  if (!id) {
    toast.error(copy.value.toasts.missingWebhookId)
    return
  }
  reprocessing.value = String(id)
  try {
    await apiClient("/api/audit/webhooks/reprocess", {
      method: "POST",
      body: JSON.stringify({ webhook_msg_id: Number(id) }),
    })
    toast.success(copy.value.toasts.reprocessSubmitted)
    await load(page.value)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.reprocessFailed))
  } finally {
    reprocessing.value = ""
  }
}

function search() {
  page.value = 1
  lastPage.value = 1

  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
  load(1)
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
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="load(page)">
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
          <!-- 筛选区：处理状态 chips 化，点击即查 -->
          <div class="mt-4 flex flex-wrap items-center gap-2" role="tablist" :aria-label="copy.allStatus">
            <button
              v-for="chip in statusChips"
              :key="chip.value || 'all'"
              type="button"
              role="tab"
              :aria-selected="status === chip.value"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
              :class="status === chip.value
                ? 'bg-accent-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
              :disabled="loading"
              @click="selectStatusChip(chip.value)"
            >
              {{ chip.label }}
            </button>
          </div>
        </div>

        <!-- 移动端卡片列表 -->
        <div class="md:hidden">
          <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loading }}
          </div>
          <div v-else-if="!messages.length" class="ui-empty">
            <div class="ui-empty-icon">
              <Webhook class="h-5 w-5" />
            </div>
            <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          </div>
          <div v-else class="divide-y divide-slate-100">
            <article
              v-for="message in messages"
              :key="msgKey(message)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="msgKey(selected || {}) === msgKey(message) ? 'bg-accent-50/60' : ''"
              role="button"
              tabindex="0"
              @click="loadDetail(message)"
              @keydown.enter.prevent="loadDetail(message)"
              @keydown.space.prevent="loadDetail(message)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ messageTitle(message) }}</div>
                  <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                    <span class="text-xs text-slate-400">{{ subtitleParts(message).label }}</span>
                    <UlidChip :value="subtitleParts(message).value" />
                  </div>
                </div>
                <span class="ui-badge shrink-0" :class="badgeClass(messageStatus(message))">{{ statusText(messageStatus(message)) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.createdAt }}</span>
                  <span class="tnum break-all text-right text-slate-700">{{ formatDate(message.created_at) || copy.noCreatedAt }}</span>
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
                <th class="ui-th">{{ copy.columns.webhook }}</th>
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
              <tr v-else-if="!messages.length">
                <td colspan="4">
                  <div class="ui-empty">
                    <div class="ui-empty-icon">
                      <Webhook class="h-5 w-5" />
                    </div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
                  </div>
                </td>
              </tr>
              <template v-else>
                <tr
                  v-for="message in messages"
                  :key="msgKey(message)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="msgKey(selected || {}) === msgKey(message) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="loadDetail(message)"
                  @keydown.enter.prevent="loadDetail(message)"
                  @keydown.space.prevent="loadDetail(message)"
                >
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ messageTitle(message) }}</div>
                    <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                      <span class="text-xs text-slate-400">{{ subtitleParts(message).label }}</span>
                      <UlidChip :value="subtitleParts(message).value" />
                    </div>
                  </td>
                  <td class="ui-td w-32 whitespace-nowrap">
                    <span class="ui-badge" :class="badgeClass(messageStatus(message))">{{ statusText(messageStatus(message)) }}</span>
                  </td>
                  <td class="ui-td tnum w-44 whitespace-nowrap text-right text-slate-600">{{ formatDate(message.created_at) || copy.noCreatedAt }}</td>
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
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(page, totalPages) }}</span>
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
                    <Webhook class="h-4.5 w-4.5" />
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
                    <p class="mt-0.5 truncate text-xs text-slate-400">{{ copy.detailDescription }}</p>
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <button
                    class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5"
                    type="button"
                    :disabled="reprocessing === String(webhookMsgId(selected))"
                    @click="reprocess(selected)"
                  >
                    <Loader2 v-if="reprocessing === String(webhookMsgId(selected))" class="h-4 w-4 animate-spin" />
                    <RotateCcw v-else class="h-4 w-4" />
                    <span class="hidden sm:inline">{{ copy.reprocess }}</span>
                  </button>
                  <button
                    class="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    type="button"
                    :aria-label="copy.close"
                    @click="closeDetail"
                  >
                    <X class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div v-if="detailLoading" class="ui-modal-body">
                <div class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.detailLoading }}
                </div>
              </div>
              <div v-else class="ui-modal-body space-y-4">
                <div class="rounded-lg bg-accent-50 p-4 ring-1 ring-slate-900/5">
                  <div class="flex items-center gap-2 text-sm font-medium text-accent-700">
                    <Webhook class="h-4 w-4" />
                    {{ copy.currentWebhook }}
                  </div>
                  <div class="mt-1.5 break-all text-[15px] font-semibold text-ink">{{ eventTitle(activeRecord) }}</div>
                  <p class="mt-1 text-sm leading-6 text-slate-600">{{ eventDescription(activeRecord) }}</p>
                  <span class="ui-badge mt-2.5" :class="badgeClass(messageStatus(activeDetail || selected))">
                    {{ statusText(messageStatus(activeDetail || selected)) }}
                  </span>
                </div>

                <div class="grid gap-3 md:grid-cols-2">
                  <div v-for="field in summaryFields" :key="field.label" class="rounded-lg bg-slate-50 p-3.5 ring-1 ring-slate-900/5">
                    <span class="ui-label">{{ field.label }}</span>
                    <div v-if="field.ulid" class="mt-1"><UlidChip :value="field.value === '-' ? '' : field.value" :truncate="false" /></div>
                    <div v-else class="tnum mt-1 break-words text-sm text-slate-700">{{ field.value }}</div>
                  </div>
                </div>

                <details class="rounded-lg ring-1 ring-slate-900/5">
                  <summary class="cursor-pointer select-none px-4 py-3 text-sm font-medium text-slate-700 transition-colors duration-150 hover:text-ink">{{ copy.technicalFields }}</summary>
                  <div class="border-t border-slate-100 p-4">
                    <div class="grid gap-3 md:grid-cols-2">
                      <div v-for="field in detailFields" :key="field.key" class="rounded-lg bg-slate-50 p-3.5 ring-1 ring-slate-900/5">
                        <span class="ui-label">{{ field.label }}</span>
                        <div class="tnum mt-1 break-words text-sm text-slate-700">{{ field.value }}</div>
                      </div>
                    </div>
                  </div>
                  <div class="border-t border-slate-100 p-4">
                    <JsonPreview
                      :title="copy.rawJson"
                      :value="activeDetail || selected || {}"
                      :copy-label="copy.copyJson"
                      :copied-label="copy.copiedJson"
                      :copied-message="copy.toasts.jsonCopied"
                      :copy-error-message="copy.toasts.jsonCopyFailed"
                      max-height="460px"
                    />
                  </div>
                </details>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
