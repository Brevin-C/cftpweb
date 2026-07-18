<script setup lang="ts">
import { ArrowUpRight, CheckCircle2, ChevronDown, ChevronRight, Filter, History, Inbox, Loader2, PlayCircle, RefreshCw, Search, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { useRoute } from "vue-router"
import { toast } from "vue-sonner"
import CandidatePicker from "@/components/CandidatePicker.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient, ApiError } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

const pageSize = 10

const route = useRoute()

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
const advancedFiltersOpen = ref(false)
const { t } = useAdminLanguage()
const copy = computed(() => t.value.exams)
const common = computed(() => t.value.common)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const canPrev = computed(() => page.value > 1)
const canNext = computed(() => hasMore.value)
const selectedExamUlid = computed(() => examUlid(detail.value || selectedSummary.value))
const candidateName = computed(() => {
  const source = detail.value || selectedSummary.value || {}
  return [source.candidate_first_name, source.candidate_middle_name, source.candidate_last_name].filter(Boolean).join(" ") || "-"
})
const detailCandidateUlid = computed(() => String(pickFirst(detail.value || selectedSummary.value || {}, ["candidate_ulid", "candidate_id"]) || ""))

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

const sortedTransitions = computed(() => {
  const time = (item: JsonRecord) => {
    const raw = String(item.transitioned_at || item.created_at || "")
    const parsed = Date.parse(raw)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return [...transitions.value].sort((a, b) => time(b) - time(a))
})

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

function rawField(source: JsonRecord | null | undefined, keys: string[]) {
  return String(pickFirst(source || {}, keys) || "")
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

function selectStatusChip(value: string) {
  statusFilter.value = value
  void search()
}

function selectResultChip(value: string) {
  resultStatusFilter.value = value
  void search()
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

onMounted(() => {
  const deepLinkCandidate = typeof route.query.candidate === "string" ? route.query.candidate.trim() : ""
  if (deepLinkCandidate) {
    candidateFilter.value = deepLinkCandidate
    appliedCandidateFilter.value = deepLinkCandidate
  }
  void loadExams(1)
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

          <div class="mt-4 space-y-3">
            <!-- 流程状态 chips（点击即查） -->
            <div class="flex flex-wrap items-center gap-2" role="tablist" :aria-label="copy.filters.flowStatus">
              <span class="ui-label w-full sm:w-auto sm:shrink-0">{{ copy.filters.flowStatus }}</span>
              <button
                v-for="chip in statusOptions"
                :key="chip.value || 'all'"
                type="button"
                role="tab"
                :aria-selected="statusFilter === chip.value"
                class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
                :class="statusFilter === chip.value
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
                @click="selectStatusChip(chip.value)"
              >
                {{ chip.label }}
              </button>
            </div>

            <!-- 成绩状态 chips（点击即查） -->
            <div class="flex flex-wrap items-center gap-2" role="tablist" :aria-label="copy.filters.resultStatus">
              <span class="ui-label w-full sm:w-auto sm:shrink-0">{{ copy.filters.resultStatus }}</span>
              <button
                v-for="chip in resultOptions"
                :key="chip.value || 'all'"
                type="button"
                role="tab"
                :aria-selected="resultStatusFilter === chip.value"
                class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
                :class="resultStatusFilter === chip.value
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
                @click="selectResultChip(chip.value)"
              >
                {{ chip.label }}
              </button>
            </div>

            <!-- 考生选择 + 更多筛选 + 查询 -->
            <div class="grid gap-3 md:grid-cols-[minmax(0,420px)_auto_auto] md:items-end">
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.candidateUlid }}</span>
                <CandidatePicker v-model="candidateFilter" @update:model-value="() => search()" />
              </label>
              <button
                class="ui-btn ui-btn-ghost md:self-end"
                type="button"
                :aria-expanded="advancedFiltersOpen"
                @click="advancedFiltersOpen = !advancedFiltersOpen"
              >
                <Filter class="h-4 w-4" />
                {{ common.advancedFilters }}
                <ChevronDown class="h-4 w-4 transition-transform duration-200" :class="advancedFiltersOpen ? 'rotate-180' : ''" />
              </button>
              <button class="ui-btn ui-btn-primary md:self-end" type="button" @click="search">
                <Search class="h-4 w-4" />
                {{ copy.filters.search }}
              </button>
            </div>

            <!-- 更多筛选折叠区：确认号 / 课程单元 ULID -->
            <div v-if="advancedFiltersOpen" class="grid gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5 md:grid-cols-2">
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
            </div>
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
          <!-- 移动端卡片列表（整卡可点） -->
          <div class="divide-y divide-slate-100 md:hidden">
            <article
              v-for="exam in exams"
              :key="examUlid(exam)"
              class="cursor-pointer px-4 py-4 transition-colors duration-150"
              :class="examUlid(exam) === selectedExamUlid ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
              role="button"
              tabindex="0"
              @click="openExam(exam)"
              @keydown.enter.prevent="openExam(exam)"
              @keydown.space.prevent="openExam(exam)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="break-words text-sm font-medium text-ink">{{ field(exam, ["exam_code", "program_code", "exam_ulid"]) }}</div>
                  <div class="mt-0.5"><UlidChip :value="examUlid(exam)" /></div>
                </div>
                <span class="ui-badge shrink-0" :class="badgeClass(exam.exam_status)">{{ examStatusLabel(exam.exam_status) }}</span>
              </div>
              <div class="mt-3 divide-y divide-slate-100 text-sm">
                <div class="flex items-start justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.candidate }}</span>
                  <span class="flex min-w-0 flex-col items-end gap-0.5 text-right">
                    <span class="break-words text-slate-700">{{ candidateDisplay(exam) }}</span>
                    <UlidChip :value="candidateIdentifier(exam)" />
                  </span>
                </div>
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.result }}</span>
                  <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ resultStatusLabel(exam.result_status, exam.is_passed) }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.confirmation }}</span>
                  <UlidChip :value="String(exam.confirmation_number || '')" />
                </div>
                <div class="flex items-center justify-between gap-3 py-2">
                  <span class="ui-label shrink-0">{{ copy.columns.appointment }}</span>
                  <span class="tnum text-right text-slate-700">{{ formatDate(String(exam.appointment_start_time || "")) || "-" }}</span>
                </div>
              </div>
              <div class="mt-2 flex items-center justify-end gap-1.5 text-sm font-medium text-accent-700">
                {{ copy.viewDetails }}
                <ChevronRight class="h-4 w-4" />
              </div>
            </article>
          </div>

          <!-- 桌面端表格（整行可点） -->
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
                  <th class="ui-th w-16 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="exam in exams"
                  :key="examUlid(exam)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="examUlid(exam) === selectedExamUlid ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  :aria-label="copy.viewDetails"
                  @click="openExam(exam)"
                  @keydown.enter.prevent="openExam(exam)"
                  @keydown.space.prevent="openExam(exam)"
                >
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ field(exam, ["exam_code", "program_code", "exam_ulid"]) }}</div>
                    <div class="mt-0.5"><UlidChip :value="examUlid(exam)" /></div>
                  </td>
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ candidateDisplay(exam) }}</div>
                    <div class="mt-0.5"><UlidChip :value="candidateIdentifier(exam)" /></div>
                  </td>
                  <td class="ui-td w-32 whitespace-nowrap">
                    <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ resultStatusLabel(exam.result_status, exam.is_passed) }}</span>
                  </td>
                  <td class="ui-td">
                    <UlidChip :value="String(exam.confirmation_number || '')" />
                  </td>
                  <td class="ui-td tnum w-36 whitespace-nowrap text-slate-600">{{ formatDate(String(exam.appointment_start_time || "")) || "-" }}</td>
                  <td class="ui-td w-28 whitespace-nowrap">
                    <span class="ui-badge" :class="badgeClass(exam.exam_status)">{{ examStatusLabel(exam.exam_status) }}</span>
                  </td>
                  <td class="ui-td w-16 whitespace-nowrap text-right">
                    <ChevronRight class="ml-auto h-4 w-4 text-slate-300" />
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
                <!-- 头部操作区：同步考试结果 + 关闭 -->
                <div class="ml-auto flex shrink-0 items-center gap-2">
                  <button
                    v-if="selectedExamUlid"
                    class="ui-btn ui-btn-primary px-2.5 sm:px-3.5"
                    type="button"
                    :disabled="actionLoading"
                    @click="syncExamResult"
                  >
                    <Loader2 v-if="actionLoading" class="h-4 w-4 animate-spin" />
                    <PlayCircle v-else class="h-4 w-4" />
                    <span class="hidden sm:inline">{{ copy.syncResult }}</span>
                  </button>
                  <button
                    class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    type="button"
                    :aria-label="copy.close"
                    @click="closeDetailDialog"
                  >
                    <X class="h-4 w-4" />
                  </button>
                </div>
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
                        <div class="mt-1"><UlidChip :value="selectedExamUlid" /></div>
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
                          <div class="mt-1 flex flex-wrap items-center gap-2">
                            <UlidChip :value="rawField(detail, ['pipeline_ulid'])" />
                            <RouterLink
                              v-if="detailCandidateUlid"
                              :to="{ path: '/prog', query: { candidate: detailCandidateUlid } }"
                              class="inline-flex items-center gap-1 text-sm text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                              :title="t.progAdmin.title"
                              @click.stop
                            >
                              {{ common.openLink }}
                              <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                            </RouterLink>
                          </div>
                        </div>
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ copy.labels.courseUnit }}</div>
                          <div class="mt-1"><UlidChip :value="rawField(detail, ['course_unit_ulid'])" /></div>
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
                          <div class="mt-1"><UlidChip :value="detailCandidateUlid" /></div>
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
                          <div class="mt-1"><UlidChip :value="rawField(detail || selectedSummary, ['confirmation_number'])" /></div>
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

                  <!-- 状态流转：竖向时间线 -->
                  <article>
                    <div class="mb-3">
                      <h4 class="text-[15px] font-semibold text-ink">{{ copy.sections.transitions }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.transitionsDescription }}</p>
                    </div>
                    <div v-if="!sortedTransitions.length" class="ui-empty">
                      <div class="ui-empty-icon">
                        <History class="h-5 w-5" />
                      </div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.emptyTransitions }}</p>
                    </div>
                    <ol v-else class="relative ml-1.5 border-l border-slate-200 pl-5">
                      <li
                        v-for="(transition, index) in sortedTransitions"
                        :key="String(transition.msg_fp || transition.transitioned_at || index)"
                        class="relative pb-5 last:pb-0"
                      >
                        <span
                          class="absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white"
                          :class="index === 0 ? 'bg-accent-500 shadow-[0_0_0_3px_var(--color-accent-50)]' : 'bg-slate-300'"
                        />
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="text-sm font-medium" :class="index === 0 ? 'text-ink' : 'text-slate-600'">{{ transitionEventLabel(transition.event_type) }}</span>
                          <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ transitionStatusTypeLabel(transition.status_type) }}</span>
                        </div>
                        <p class="mt-1 text-sm text-slate-700">{{ transitionStatusLabel(transition, transition.from_status) }} → {{ transitionStatusLabel(transition, transition.to_status) }}</p>
                        <p class="tnum mt-0.5 text-xs text-slate-400">{{ formatDate(String(transition.transitioned_at || transition.created_at || "")) || "-" }}</p>
                        <div v-if="transition.msg_fp" class="mt-1"><UlidChip :value="String(transition.msg_fp)" /></div>
                      </li>
                    </ol>
                  </article>
                </div>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
