<script setup lang="ts">
import { CheckCircle2, History, Inbox, Loader2, PlayCircle, RefreshCw, Search, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { toast } from "vue-sonner"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient, ApiError } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

const pageSize = 10

const exams = ref<JsonRecord[]>([])
const selectedSummary = ref<JsonRecord | null>(null)
const detail = ref<JsonRecord | null>(null)
const result = ref<JsonRecord | null>(null)
const transitions = ref<JsonRecord[]>([])
const loading = ref(false)
const detailLoading = ref(false)
const actionLoading = ref(false)
const detailDialogOpen = ref(false)
const page = ref(1)
const total = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)

const statusFilter = ref("")
const resultStatusFilter = ref("")
const candidateFilter = ref("")
const confirmationFilter = ref("")
const courseUnitFilter = ref("")
const appliedCandidateFilter = ref("")
const appliedConfirmationFilter = ref("")
const appliedCourseUnitFilter = ref("")
const { t } = useAdminLanguage()
const copy = computed(() => t.value.exams)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const canPrev = computed(() => page.value > 1)
const canNext = computed(() => hasMore.value)
const selectedExamUlid = computed(() => examUlid(detail.value || selectedSummary.value))
const candidateName = computed(() => {
  const source = detail.value || selectedSummary.value || {}
  return [source.candidate_first_name, source.candidate_middle_name, source.candidate_last_name].filter(Boolean).join(" ") || "-"
})

const statusOptions = computed(() => [
  { value: "", label: copy.value.statusOptions.allFlow },
  { value: "OPEN", label: copy.value.statusOptions.open },
  { value: "SCHEDULED", label: copy.value.statusOptions.scheduled },
  { value: "DONE", label: copy.value.statusOptions.done },
  { value: "CANCELLED", label: copy.value.statusOptions.cancelled },
])

const resultOptions = computed(() => [
  { value: "", label: copy.value.statusOptions.allResult },
  { value: "NONE", label: copy.value.statusOptions.none },
  { value: "AVAILABLE", label: copy.value.statusOptions.available },
  { value: "FETCHED", label: copy.value.statusOptions.fetched },
  { value: "CANCELLED", label: copy.value.statusOptions.cancelled },
  { value: "NO_SHOW", label: copy.value.statusOptions.noShow },
  { value: "BYPASSED", label: copy.value.statusOptions.bypassed },
])

function asArray(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    : []
}

function examUlid(item: JsonRecord | null | undefined) {
  return String(pickFirst(item || {}, ["exam_ulid", "exam_id"]) || "")
}

function label(value: unknown) {
  return value === undefined || value === null || value === "" ? "-" : String(value)
}

function normalizedStatus(value: unknown) {
  return String(value || "").trim().toUpperCase()
}

function normalizedResultStatus(value: unknown) {
  return normalizedStatus(value).replace(/^RESULT_STATUS_/, "")
}

function examStatusLabel(value: unknown) {
  const status = normalizedStatus(value)
  if (["OPEN", "CREATED", "EXAM_STATUS_OPEN"].includes(status)) return copy.value.statusOptions.open
  if (["SCHEDULED", "EXAM_STATUS_SCHEDULED"].includes(status)) return copy.value.statusOptions.scheduled
  if (["DONE", "COMPLETED", "EXAM_STATUS_DONE", "EXAM_STATUS_COMPLETED"].includes(status)) return copy.value.statusOptions.done
  if (["CANCELLED", "CANCELED", "EXAM_STATUS_CANCELLED", "EXAM_STATUS_CANCELED"].includes(status)) return copy.value.statusOptions.cancelled
  return status || "-"
}

function resultStatusLabel(value: unknown, passed?: unknown) {
  const status = normalizedResultStatus(value)
  if (status === "NONE") return copy.value.statusOptions.none
  if (status === "AVAILABLE") return copy.value.statusOptions.available
  if (status === "FETCHED") return copy.value.statusOptions.fetched
  if (status === "CANCELLED" || status === "CANCELED") return copy.value.statusOptions.cancelled
  if (status === "NO_SHOW") return copy.value.statusOptions.noShow
  if (status === "BYPASSED") return copy.value.statusOptions.bypassed
  if (!status && passed === true) return copy.value.statusOptions.fetched
  if (!status && passed === false) return copy.value.statusOptions.available
  return status || "-"
}

function transitionStatusTypeLabel(value: unknown) {
  const type = normalizedStatus(value)
  if (type.includes("EXAM")) return copy.value.transitionStatusTypes.exam
  if (type.includes("RESULT")) return copy.value.transitionStatusTypes.result
  return label(value)
}

function transitionEventLabel(value: unknown) {
  const event = String(value || "").trim().toLowerCase()
  const labels: Record<string, string> = {
    appointment_scheduled: copy.value.transitionEvents.appointmentScheduled,
    appointment_rescheduled: copy.value.transitionEvents.appointmentRescheduled,
    appointment_cancelled: copy.value.transitionEvents.appointmentCancelled,
    result_created: copy.value.transitionEvents.resultCreated,
    result_fetched: copy.value.transitionEvents.resultFetched,
  }
  return labels[event] || label(value)
}

function transitionStatusLabel(transition: JsonRecord, value: unknown) {
  const type = normalizedStatus(transition.status_type)
  if (type.includes("EXAM")) return examStatusLabel(value)
  if (type.includes("RESULT")) return resultStatusLabel(value)
  return label(value)
}

function candidateDisplay(item: JsonRecord) {
  const name = [item.candidate_first_name, item.candidate_middle_name, item.candidate_last_name].filter(Boolean).join(" ")
  return name || String(item.candidate_email || item.candidate_ulid || copy.value.defaults.candidate)
}

function candidateIdentifier(item: JsonRecord) {
  return String(pickFirst(item, ["candidate_ulid", "candidate_id"]) || "")
}

async function loadExams(targetPage = page.value) {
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


    if (statusFilter.value) params.set("status", statusFilter.value)
    if (resultStatusFilter.value) params.set("result_status", resultStatusFilter.value)
    if (appliedCandidateFilter.value) params.set("candidate_ulid", appliedCandidateFilter.value)
    if (appliedConfirmationFilter.value) params.set("confirmation_number", appliedConfirmationFilter.value)
    if (appliedCourseUnitFilter.value) params.set("course_unit_ulid", appliedCourseUnitFilter.value)

    const isValidUlid = (id: string) => /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(id)
    let invalidUlidMessage = ""
    if (candidateFilter.value.trim() && !isValidUlid(candidateFilter.value.trim())) {
      invalidUlidMessage = copy.value.filters.invalidCandidateUlid
    } else if (courseUnitFilter.value.trim() && !isValidUlid(courseUnitFilter.value.trim())) {
      invalidUlidMessage = copy.value.filters.invalidCourseUnitUlid
    }
    if (invalidUlidMessage) {
      toast.error(invalidUlidMessage)
      exams.value = []
      total.value = 0
      hasMore.value = false
      nextCursor.value = ""
      prevCursor.value = ""
      return
    }

    const data = await apiClient<JsonRecord>(`/api/exams?${params}`)
    total.value = Number(data.total) || 0
    exams.value = asArray(data.exams)
    total.value = Number(data.total || exams.value.length || 0)
    const isBackward = page.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = page.value
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = targetPage
    page.value = targetPage
    if (selectedExamUlid.value && !exams.value.some((item) => examUlid(item) === selectedExamUlid.value)) {
      clearSelection()
    }
  } catch (err) {
    console.error(err)
    exams.value = []
    total.value = 0
    hasMore.value = false
    nextCursor.value = ""
    toast.error(copy.value.toasts.listLoadFailed)
  } finally {
    loading.value = false
  }
}

async function openExam(item: JsonRecord) {
  selectedSummary.value = item
  detail.value = null
  result.value = null
  transitions.value = []
  detailDialogOpen.value = true
  await loadExamDetail(examUlid(item))
}

async function loadExamDetail(id: string) {
  if (!id) return
  detailLoading.value = true
  try {
    const [detailData, resultData, transitionsData] = await Promise.all([
      apiClient<JsonRecord>(`/api/exams/${encodeURIComponent(id)}`),
      loadExamResult(id),
      apiClient<JsonRecord>(`/api/exams/${encodeURIComponent(id)}/transitions`),
    ])
    detail.value = detailData
    result.value = resultData
    transitions.value = asArray(transitionsData.transitions)
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.detailLoadFailed)
  } finally {
    detailLoading.value = false
  }
}

async function loadExamResult(id: string) {
  try {
    return await apiClient<JsonRecord>(`/api/exams/${encodeURIComponent(id)}/result`)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    console.error(err)
    return null
  }
}

async function syncExamResult() {
  if (!selectedExamUlid.value) return
  actionLoading.value = true
  try {
    result.value = await apiClient<JsonRecord>(`/api/exams/${encodeURIComponent(selectedExamUlid.value)}/sync-result`, { method: "POST" })
    toast.success(copy.value.toasts.syncSuccess)
    await loadExamDetail(selectedExamUlid.value)
    await loadExams(page.value)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.syncFailed))
  } finally {
    actionLoading.value = false
  }
}

async function executeSearch() {
  clearSelection()
  resetCursorPagination()
  await loadExams(1)
}

async function search() {
  appliedCandidateFilter.value = candidateFilter.value.trim()
  appliedConfirmationFilter.value = confirmationFilter.value.trim()
  appliedCourseUnitFilter.value = courseUnitFilter.value.trim()
  await executeSearch()
}

async function clearCandidateSearch() {
  const shouldSearch = Boolean(appliedCandidateFilter.value)
  candidateFilter.value = ""
  if (!shouldSearch) return
  appliedCandidateFilter.value = ""
  await executeSearch()
}

async function clearConfirmationSearch() {
  const shouldSearch = Boolean(appliedConfirmationFilter.value)
  confirmationFilter.value = ""
  if (!shouldSearch) return
  appliedConfirmationFilter.value = ""
  await executeSearch()
}

async function clearCourseUnitSearch() {
  const shouldSearch = Boolean(appliedCourseUnitFilter.value)
  courseUnitFilter.value = ""
  if (!shouldSearch) return
  appliedCourseUnitFilter.value = ""
  await executeSearch()
}

async function refreshAll() {
  await loadExams(page.value)
  if (selectedExamUlid.value) await loadExamDetail(selectedExamUlid.value)
}

function clearSelection() {
  detailDialogOpen.value = false
  selectedSummary.value = null
  detail.value = null
  result.value = null
  transitions.value = []
}

function closeDetailDialog() {
  clearSelection()
}

function resetCursorPagination() {
  page.value = 1
  lastPage.value = 1

  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
}

function changePage(nextPage: number) {
  if (nextPage < 1 || nextPage === page.value) return
  if (nextPage > page.value && !hasMore.value) return
  if (Math.abs(nextPage - page.value) !== 1) return
  loadExams(nextPage)
}

function field(source: JsonRecord | null, keys: string[]) {
  return label(pickFirst(source || {}, keys))
}

onMounted(() => loadExams(1))
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="refreshAll">
            <RefreshCw class="h-4 w-4" :class="loading || detailLoading ? 'animate-spin' : ''" />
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
          <div class="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.2fr_1.2fr_1.2fr_auto]">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.flowStatus }}</span>
              <select v-model="statusFilter" class="ui-input" @change="search">
                <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.resultStatus }}</span>
              <select v-model="resultStatusFilter" class="ui-input" @change="search">
                <option v-for="option in resultOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.candidateUlid }}</span>
              <div class="relative">
                <input v-model="candidateFilter" class="ui-input pr-9" :placeholder="copy.filters.candidatePlaceholder" @keyup.enter="search" />
                <button
                  v-if="candidateFilter"
                  class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.filters.clearInput"
                  :title="copy.filters.clearInput"
                  @click="clearCandidateSearch"
                >
                  <X class="h-3.5 w-3.5" />
                </button>
              </div>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.confirmationNumber }}</span>
              <div class="relative">
                <input v-model="confirmationFilter" class="ui-input pr-9" :placeholder="copy.filters.confirmationPlaceholder" @keyup.enter="search" />
                <button
                  v-if="confirmationFilter"
                  class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.filters.clearInput"
                  :title="copy.filters.clearInput"
                  @click="clearConfirmationSearch"
                >
                  <X class="h-3.5 w-3.5" />
                </button>
              </div>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.courseUnitUlid }}</span>
              <div class="relative">
                <input v-model="courseUnitFilter" class="ui-input pr-9" :placeholder="copy.filters.courseUnitPlaceholder" @keyup.enter="search" />
                <button
                  v-if="courseUnitFilter"
                  class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.filters.clearInput"
                  :title="copy.filters.clearInput"
                  @click="clearCourseUnitSearch"
                >
                  <X class="h-3.5 w-3.5" />
                </button>
              </div>
            </label>
            <button class="ui-btn ui-btn-primary md:self-end" type="button" @click="search">
              <Search class="h-4 w-4" />
              {{ copy.filters.search }}
            </button>
          </div>
        </div>

        <!-- 加载态 -->
        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loadingList }}
        </div>
        <!-- 空状态 -->
        <div v-else-if="!exams.length" class="ui-empty">
          <div class="ui-empty-icon">
            <Inbox class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-slate-600">{{ copy.emptyList }}</p>
          <p class="text-xs text-slate-400">{{ copy.listDescription }}</p>
        </div>
        <div v-else>
          <!-- 移动端卡片列表 -->
          <div class="divide-y divide-slate-100 md:hidden">
            <article
              v-for="exam in exams"
              :key="examUlid(exam)"
              class="px-4 py-4"
              :class="examUlid(exam) === selectedExamUlid ? 'bg-accent-50/60' : ''"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ field(exam, ["exam_code", "program_code", "exam_ulid"]) }}</div>
                  <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ examUlid(exam) }}</div>
                </div>
                <span class="ui-badge shrink-0" :class="badgeClass(exam.exam_status)">{{ examStatusLabel(exam.exam_status) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.candidate }}</span>
                  <span class="min-w-0 text-right">
                    <span class="block break-words text-slate-700">{{ candidateDisplay(exam) }}</span>
                    <span v-if="candidateIdentifier(exam)" class="tnum block break-all text-xs text-slate-400">{{ candidateIdentifier(exam) }}</span>
                  </span>
                </div>
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.result }}</span>
                  <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ resultStatusLabel(exam.result_status, exam.is_passed) }}</span>
                </div>
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.confirmation }}</span>
                  <span class="tnum break-all text-right text-slate-700">{{ label(exam.confirmation_number) }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.appointment }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(exam.appointment_start_time || "")) || "-" }}</span>
                </div>
              </div>
              <button class="ui-btn ui-btn-secondary mt-3 w-full" type="button" @click="openExam(exam)">
                {{ copy.viewDetails }}
              </button>
            </article>
          </div>

          <!-- 桌面端表格 -->
          <div class="hidden overflow-x-auto md:block">
            <table class="w-full min-w-[1120px] text-left text-sm">
              <thead class="ui-table-head">
                <tr>
                  <th class="ui-th">{{ copy.columns.exam }}</th>
                  <th class="ui-th">{{ copy.columns.candidate }}</th>
                  <th class="ui-th w-32 whitespace-nowrap">{{ copy.columns.result }}</th>
                  <th class="ui-th">{{ copy.columns.confirmation }}</th>
                  <th class="ui-th w-36 whitespace-nowrap">{{ copy.columns.appointment }}</th>
                  <th class="ui-th w-28 whitespace-nowrap">{{ copy.columns.status }}</th>
                  <th class="ui-th w-28 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="exam in exams"
                  :key="examUlid(exam)"
                  class="transition-colors duration-150 hover:bg-slate-50"
                  :class="examUlid(exam) === selectedExamUlid ? 'bg-accent-50/60' : ''"
                >
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ field(exam, ["exam_code", "program_code", "exam_ulid"]) }}</div>
                    <div class="tnum max-w-[220px] truncate text-xs text-slate-400">{{ examUlid(exam) }}</div>
                  </td>
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ candidateDisplay(exam) }}</div>
                    <div v-if="candidateIdentifier(exam)" class="tnum max-w-[220px] truncate text-xs text-slate-400">{{ candidateIdentifier(exam) }}</div>
                  </td>
                  <td class="ui-td w-32 whitespace-nowrap">
                    <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ resultStatusLabel(exam.result_status, exam.is_passed) }}</span>
                  </td>
                  <td class="ui-td">
                    <span class="tnum break-all text-xs text-slate-600">{{ label(exam.confirmation_number) }}</span>
                  </td>
                  <td class="ui-td tnum w-36 whitespace-nowrap text-slate-600">{{ formatDate(String(exam.appointment_start_time || "")) || "-" }}</td>
                  <td class="ui-td w-28 whitespace-nowrap">
                    <span class="ui-badge" :class="badgeClass(exam.exam_status)">{{ examStatusLabel(exam.exam_status) }}</span>
                  </td>
                  <td class="ui-td w-28 whitespace-nowrap text-right">
                    <button class="ui-btn ui-btn-secondary" type="button" @click="openExam(exam)">
                      {{ copy.viewDetails }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(page, totalPages) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="!canPrev" @click="changePage(page - 1)">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!canNext" @click="changePage(page + 1)">{{ copy.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 考试详情弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailDialogOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <div class="ui-modal-panel h-full max-h-none w-full max-w-[1180px] rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h2 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h2>
                  <p class="mt-0.5 text-xs text-slate-400">{{ copy.detailDescription }}</p>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.close"
                  @click="closeDetailDialog"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body">
                <div v-if="detailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loadingDetail }}
                </div>
                <div v-else-if="selectedSummary" class="space-y-4">
                  <!-- 当前考试概要 -->
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0">
                        <p class="text-xs font-medium text-accent-700">{{ copy.currentExam }}</p>
                        <h3 class="mt-1 break-all text-lg font-semibold tracking-tight text-ink">{{ field(detail || selectedSummary, ["exam_code", "exam_ulid"]) }}</h3>
                        <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ selectedExamUlid }}</p>
                      </div>
                      <span class="ui-badge shrink-0" :class="badgeClass((detail || selectedSummary)?.exam_status)">
                        {{ examStatusLabel((detail || selectedSummary)?.exam_status) }}
                      </span>
                    </div>
                  </div>

                  <div class="grid gap-4 2xl:grid-cols-2">
                    <article>
                      <h4 class="mb-3 text-[15px] font-semibold text-ink">{{ copy.sections.ownership }}</h4>
                      <div class="grid gap-3">
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.pipeline }}</div>
                          <div class="tnum mt-1 break-all text-sm text-slate-700">{{ field(detail, ["pipeline_ulid"]) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.courseUnit }}</div>
                          <div class="tnum mt-1 break-all text-sm text-slate-700">{{ field(detail, ["course_unit_ulid"]) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.certification }}</div>
                          <div class="mt-1 break-words text-sm font-medium text-ink">{{ field(detail, ["certification_name"]) }}</div>
                        </div>
                      </div>
                    </article>

                    <article>
                      <h4 class="mb-3 text-[15px] font-semibold text-ink">{{ copy.sections.candidate }}</h4>
                      <div class="grid gap-3 sm:grid-cols-2">
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.name }}</div>
                          <div class="mt-1 break-words text-sm font-medium text-ink">{{ candidateName }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.email }}</div>
                          <div class="mt-1 break-all text-sm text-slate-700">{{ field(detail || selectedSummary, ["candidate_email"]) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5 sm:col-span-2">
                          <div class="ui-label">{{ copy.labels.candidateUlid }}</div>
                          <div class="tnum mt-1 break-all text-sm text-slate-700">{{ field(detail || selectedSummary, ["candidate_ulid"]) }}</div>
                        </div>
                      </div>
                    </article>
                  </div>

                  <div class="grid gap-4 2xl:grid-cols-2">
                    <article>
                      <h4 class="mb-3 text-[15px] font-semibold text-ink">{{ copy.sections.appointment }}</h4>
                      <div class="grid gap-3 sm:grid-cols-2">
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.confirmationNumber }}</div>
                          <div class="tnum mt-1 break-all text-sm text-slate-700">{{ field(detail || selectedSummary, ["confirmation_number"]) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.site }}</div>
                          <div class="mt-1 break-words text-sm text-slate-700">{{ field(detail || selectedSummary, ["site_name"]) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.startTime }}</div>
                          <div class="tnum mt-1 text-sm text-slate-700">{{ formatDate(String((detail || selectedSummary)?.appointment_start_time || "")) || "-" }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.endTime }}</div>
                          <div class="tnum mt-1 text-sm text-slate-700">{{ formatDate(String((detail || selectedSummary)?.appointment_end_time || "")) || "-" }}</div>
                        </div>
                      </div>
                    </article>

                    <article>
                      <h4 class="mb-3 flex items-center gap-2 text-[15px] font-semibold text-ink">
                        {{ copy.sections.result }}
                        <CheckCircle2 v-if="(result || detail)?.is_passed === true" class="h-4 w-4 text-accent-600" />
                      </h4>
                      <div class="grid gap-3 sm:grid-cols-3">
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.resultStatus }}</div>
                          <div class="mt-1 text-sm font-medium text-ink">{{ resultStatusLabel((result || detail || selectedSummary)?.result_status, (result || detail || selectedSummary)?.is_passed) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.totalScore }}</div>
                          <div class="tnum mt-1 text-sm font-medium text-ink">{{ field(result || detail, ["total_score"]) }}</div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.passed }}</div>
                          <div class="mt-1 text-sm font-medium" :class="(result || detail)?.is_passed === true ? 'text-accent-700' : 'text-ink'">
                            {{ (result || detail)?.is_passed === true ? copy.yes : (result || detail)?.is_passed === false ? copy.no : "-" }}
                          </div>
                        </div>
                      </div>
                    </article>
                  </div>

                  <!-- 状态流转 -->
                  <article>
                    <div class="mb-3">
                      <h4 class="text-[15px] font-semibold text-ink">{{ copy.sections.transitions }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.transitionsDescription }}</p>
                    </div>
                    <div v-if="!transitions.length" class="ui-empty">
                      <div class="ui-empty-icon">
                        <History class="h-5 w-5" />
                      </div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.emptyTransitions }}</p>
                    </div>
                    <div v-else class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
                      <div class="divide-y divide-slate-100">
                        <div
                          v-for="transition in transitions"
                          :key="String(transition.msg_fp || transition.transitioned_at)"
                          class="grid gap-3 px-4 py-4 lg:grid-cols-[160px_minmax(0,1fr)_180px]"
                        >
                          <div>
                            <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ transitionStatusTypeLabel(transition.status_type) }}</span>
                            <p class="mt-2 text-sm font-medium text-ink">{{ transitionEventLabel(transition.event_type) }}</p>
                          </div>
                          <div class="min-w-0">
                            <p class="text-sm font-medium text-slate-700">{{ transitionStatusLabel(transition, transition.from_status) }} → {{ transitionStatusLabel(transition, transition.to_status) }}</p>
                            <p class="tnum mt-1 break-all text-xs text-slate-400">{{ label(transition.msg_fp) }}</p>
                          </div>
                          <div class="tnum text-sm text-slate-500">{{ formatDate(String(transition.transitioned_at || transition.created_at || "")) || "-" }}</div>
                        </div>
                      </div>
                    </div>
                  </article>
                </div>
              </div>

              <div v-if="selectedExamUlid" class="ui-modal-foot">
                <button
                  class="ui-btn ui-btn-primary w-full sm:w-auto"
                  type="button"
                  :disabled="actionLoading"
                  @click="syncExamResult"
                >
                  <Loader2 v-if="actionLoading" class="h-4 w-4 animate-spin" />
                  <PlayCircle v-else class="h-4 w-4" />
                  {{ copy.syncResult }}
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
