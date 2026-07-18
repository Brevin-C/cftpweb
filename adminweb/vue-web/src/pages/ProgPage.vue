<script setup lang="ts">
import { ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronRight, Eye, FileBadge, History, Inbox, Layers, Loader2, RefreshCw, RotateCcw, Search, ShieldX, StepForward, TriangleAlert, X } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import { toast } from "vue-sonner"
import CandidatePicker from "@/components/CandidatePicker.vue"
import JsonPreview from "@/components/JsonPreview.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

type ActionKind = "trigger-next-stage" | "terminate-pipeline" | "force-completed" | "force-signup-exam"
type DetailTab = "overview" | "stages" | "units" | "certificateTasks" | "logs"
type DetailTabItem = { key: DetailTab; title: string; desc: string; count: number }

type PendingAction = {
  kind: ActionKind
  pipelineUlid: string
  courseUnitUlid?: string
}

type UnitListItem = {
  key: string
  stageIndex: number
  unitIndex: number
  stage: JsonRecord
  unit: JsonRecord
}

const pageSize = 20
const logPageSize = 20
const route = useRoute()
const { t } = useAdminLanguage()
const copy = computed(() => t.value.progAdmin)
const common = computed(() => t.value.common)

const pipelines = ref<JsonRecord[]>([])
const pipelineNameByCc = ref<Record<string, string>>({})
const selectedSummary = ref<JsonRecord | null>(null)
const detail = ref<JsonRecord | null>(null)
const logs = ref<JsonRecord[]>([])
const selectedLog = ref<JsonRecord | null>(null)
const logDetail = ref<JsonRecord | null>(null)
const certificateTasks = ref<JsonRecord[]>([])
const selectedCertificateTask = ref<JsonRecord | null>(null)
const certificateTaskDetail = ref<JsonRecord | null>(null)

const total = ref(0)
const loading = ref(false)
const detailLoading = ref(false)
const logsLoading = ref(false)
const logDetailLoading = ref(false)
const certificateTasksLoading = ref(false)
const certificateTaskDetailLoading = ref(false)
const actionLoading = ref(false)
const certificateLoading = ref(false)
const retryingCertificateTask = ref("")

const candidateFilter = ref("")
const statusFilter = ref("all")
const appliedCandidateFilter = ref("")
const appliedStatusFilter = ref("all")
const offset = ref(0)
const logOffset = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)
const logsHasMore = ref(false)
const logsTotal = ref(0)
const logsNextCursor = ref("")
const logsCursorStack = ref<string[]>([""])
const activeTab = ref<DetailTab>("overview")
const selectedStageIndex = ref(0)
const selectedUnitKey = ref("")
const pendingAction = ref<PendingAction | null>(null)
const actionReason = ref("")

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {}
}

function asArray(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    : []
}

const detailPipelineRecord = computed(() => asRecord(detail.value?.pipeline))
const selectedPipelineUlid = computed(() => String(detailPipelineRecord.value.pipeline_ulid || selectedSummary.value?.pipeline_ulid || ""))
const selectedCandidateUlid = computed(() => String(detailPipelineRecord.value.candidate_ulid || selectedSummary.value?.candidate_ulid || ""))
const selectedPipelineCcUlid = computed(() => String(detailPipelineRecord.value.pipeline_cc_ulid || selectedSummary.value?.pipeline_cc_ulid || ""))
const selectedCurrentStageUlid = computed(() => String(detailPipelineRecord.value.current_stage_ulid || selectedSummary.value?.current_stage_ulid || ""))
const selectedStatus = computed(() => detailPipelineRecord.value.status ?? selectedSummary.value?.status)
const selectedCandidateName = computed(() => String(detailPipelineRecord.value.candidate_name || selectedSummary.value?.candidate_name || ""))
const stages = computed(() => asArray(detail.value?.stages))
const units = computed<UnitListItem[]>(() => {
  const list: UnitListItem[] = []
  stages.value.forEach((stage, stageIndex) => {
    courseUnits(stage).forEach((unit, unitIndex) => {
      list.push({
        key: `${stageIndex}:${unitIndex}:${courseUnitUlid(unit)}`,
        stageIndex,
        unitIndex,
        stage,
        unit,
      })
    })
  })
  return list
})
const selectedStage = computed(() => stages.value[selectedStageIndex.value] || null)
const selectedUnit = computed(() => units.value.find((item) => item.key === selectedUnitKey.value) || units.value[0] || null)
const totalUnits = computed(() => units.value.length)
const canPrev = computed(() => offset.value > 0)
const canNext = computed(() => hasMore.value)
const canPrevLogs = computed(() => logOffset.value > 0)
const canNextLogs = computed(() => logsHasMore.value)
const canViewCertificate = computed(() => Boolean(selectedPipelineUlid.value && selectedCandidateUlid.value && isCompletedPipelineStatus(selectedStatus.value)))
const canShowCertificateTasks = computed(() => isCertificateTaskPipelineStatus(selectedStatus.value))
const canTerminatePipeline = computed(() => Boolean(selectedPipelineUlid.value && !isCompletedPipelineStatus(selectedStatus.value) && !isCancelledPipelineStatus(selectedStatus.value)))
const canTriggerNextStage = computed(() => {
  const currentStageUlid = String(detailPipelineRecord.value.current_stage_ulid || "")
  const currentStage = stages.value.find((stage) => stageUlid(stage) === currentStageUlid) || stages.value[0]
  return String(selectedStatus.value ?? "") === "1" && String(stageRecord(currentStage).status ?? "") === "3"
})
// 横向 Stepper 的当前节点（阶段进度，纯前端 computed）
const currentStageIndex = computed(() => {
  if (!stages.value.length) return 0
  if (isCompletedPipelineStatus(selectedStatus.value)) return stages.value.length
  const cur = selectedCurrentStageUlid.value
  const byUlid = stages.value.findIndex((stage) => stageUlid(stage) === cur)
  if (byUlid >= 0) return byUlid
  const firstOpen = stages.value.findIndex((stage) => String(stageStatus(stage) ?? "") !== "3")
  return firstOpen >= 0 ? firstOpen : stages.value.length
})
const completedStageCount = computed(() => stages.value.filter((stage) => String(stageStatus(stage) ?? "") === "3").length)
const stageProgressPct = computed(() => (stages.value.length ? Math.round((completedStageCount.value / stages.value.length) * 100) : 0))
const heroStageCurrent = computed(() => Math.min(currentStageIndex.value + 1, stages.value.length))
const detailTabs = computed<DetailTabItem[]>(() => {
  const tabs: DetailTabItem[] = [
    { key: "overview", title: copy.value.tabs.overview.title, desc: copy.value.tabs.overview.desc, count: selectedSummary.value ? 1 : 0 },
    { key: "stages", title: copy.value.tabs.stages.title, desc: copy.value.tabs.stages.desc, count: stages.value.length },
    { key: "units", title: copy.value.tabs.units.title, desc: copy.value.tabs.units.desc, count: units.value.length },
  ]
  if (canShowCertificateTasks.value) {
    tabs.push({ key: "certificateTasks", title: copy.value.tabs.certificateTasks.title, desc: copy.value.tabs.certificateTasks.desc, count: certificateTasks.value.length })
  }
  tabs.push({ key: "logs", title: copy.value.tabs.logs.title, desc: copy.value.tabs.logs.desc, count: logs.value.length })
  return tabs
})

const statusOptions = computed(() => [
  { value: "all", label: copy.value.status.all },
  { value: "1", label: copy.value.status.pipeline.running },
  { value: "2", label: copy.value.status.pipeline.waitingFinalQualification },
  { value: "3", label: copy.value.status.pipeline.completed },
  { value: "4", label: copy.value.status.pipeline.issuingCertificate },
  { value: "5", label: copy.value.status.pipeline.cancelled },
])

// 总览瓦片：course_selection_json 改用 JsonPreview 折叠展示
const overviewEntries = computed(() => detailEntries("overview", detailPipelineRecord.value).filter((entry) => entry.key !== "course_selection_json"))
const courseSelectionText = computed(() => {
  const raw = detailPipelineRecord.value.course_selection_json
  if (raw === undefined || raw === null || raw === "") return ""
  if (typeof raw === "string") {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      return raw
    }
  }
  return JSON.stringify(raw, null, 2)
})

function pipelineUlid(pipeline: JsonRecord | null | undefined) {
  return String(pickFirst(pipeline || {}, ["pipeline_ulid", "pipeline_id"]) || "")
}

function pipelineCcUlid(pipeline: JsonRecord | null | undefined) {
  return String(pickFirst(pipeline || {}, ["pipeline_cc_ulid", "pipeline_config_ulid"]) || "")
}

function certificateTaskUlid(task: JsonRecord | null | undefined) {
  return String(pickFirst(task || {}, ["task_ulid", "task_id", "id"]) || "")
}

function pipelineDisplayName(pipeline: JsonRecord | null | undefined) {
  const cc = pipelineCcUlid(pipeline)
  return pipelineNameByCc.value[cc] || String(pickFirst(pipeline || {}, ["name", "pipeline_name"]) || pipelineUlid(pipeline) || "Pipeline")
}

function candidateRowName(pipeline: JsonRecord | null | undefined) {
  return String(pipeline?.candidate_name || "") || "-"
}

function normalizedPipelineStatus(value: unknown) {
  return String(value ?? "").trim().toUpperCase().replace(/^PIPELINE_STATUS_/, "")
}

function isCancelledPipelineStatus(value: unknown) {
  return ["5", "CANCELLED"].includes(normalizedPipelineStatus(value))
}

function isCompletedPipelineStatus(value: unknown) {
  return ["3", "COMPLETED"].includes(normalizedPipelineStatus(value))
}

function isCertificateTaskPipelineStatus(value: unknown) {
  return ["3", "4", "COMPLETED", "ISSUING_CERT"].includes(normalizedPipelineStatus(value))
}

function statusLabel(value: unknown, scope: "pipeline" | "stage" | "unit" = "pipeline") {
  const normalized = scope === "pipeline" ? normalizedPipelineStatus(value) : String(value ?? "")
  if (scope === "pipeline") {
    if (normalized === "1" || normalized === "RUNNING") return copy.value.status.pipeline.running
    if (normalized === "2" || normalized === "WAIT_FINAL_ELIG") return copy.value.status.pipeline.waitingFinalQualification
    if (normalized === "3" || normalized === "COMPLETED") return copy.value.status.pipeline.completed
    if (normalized === "4" || normalized === "ISSUING_CERT") return copy.value.status.pipeline.issuingCertificate
    if (normalized === "5" || normalized === "CANCELLED") return copy.value.status.pipeline.cancelled
  }
  if (scope === "stage") {
    if (normalized === "1") return copy.value.status.stage.waitingCandidate
    if (normalized === "2") return copy.value.status.stage.running
    if (normalized === "3") return copy.value.status.stage.completed
    if (normalized === "4") return copy.value.status.stage.terminated
  }
  if (scope === "unit") {
    if (normalized === "1") return copy.value.status.unit.notStarted
    if (normalized === "2") return copy.value.status.unit.readyForExamSignup
    if (normalized === "3") return copy.value.status.unit.studying
    if (normalized === "4") return copy.value.status.unit.examScheduled
    if (normalized === "5") return copy.value.status.unit.examFailed
    if (normalized === "6") return copy.value.status.unit.completed
  }
  return String(value || "-")
}

function actionLabel(kind: ActionKind) {
  return copy.value.actions[kind]
}

// Graphite 徽章配色（仅返回配色三件套字符串，形状由 .ui-badge 提供）
const badgeTones = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  waiting: "border-amber-200 bg-amber-50 text-amber-700",
  danger: "border-red-200 bg-red-50 text-red-700",
  neutral: "border-slate-200 bg-slate-50 text-slate-600",
  info: "border-sky-200 bg-sky-50 text-sky-700",
}

function pipelineBadgeClass(value: unknown) {
  const normalized = normalizedPipelineStatus(value)
  if (normalized === "3" || normalized === "COMPLETED") return badgeTones.success
  if (normalized === "2" || normalized === "WAIT_FINAL_ELIG" || normalized === "4" || normalized === "ISSUING_CERT") return badgeTones.waiting
  if (normalized === "5" || normalized === "CANCELLED") return badgeTones.danger
  if (normalized === "1" || normalized === "RUNNING") return badgeTones.info
  return badgeTones.neutral
}

function stageBadgeClass(value: unknown) {
  const normalized = String(value ?? "")
  if (normalized === "3") return badgeTones.success
  if (normalized === "2") return badgeTones.info
  if (normalized === "1") return badgeTones.waiting
  if (normalized === "4") return badgeTones.danger
  return badgeTones.neutral
}

function unitBadgeClass(value: unknown) {
  const normalized = String(value ?? "")
  if (normalized === "6") return badgeTones.success
  if (normalized === "3") return badgeTones.info
  if (normalized === "2" || normalized === "4") return badgeTones.waiting
  if (normalized === "5") return badgeTones.danger
  return badgeTones.neutral
}

function entityStatusLabel(entityType: unknown, value: unknown) {
  const normalizedType = String(entityType || "").toUpperCase()
  if (normalizedType === "STAGE") return statusLabel(value, "stage")
  if (normalizedType === "COURSE_UNIT") return statusLabel(value, "unit")
  return statusLabel(value, "pipeline")
}

function certificateTaskStatusLabel(value: unknown) {
  const raw = String(value || "").trim()
  const normalized = raw.toUpperCase()
  const labels = copy.value.certificateTasks.statusLabels as Record<string, string>
  return labels[normalized] || labels[raw] || raw || copy.value.certificateTasks.unknownStatus
}

function entityTypeLabel(value: unknown) {
  const normalizedType = String(value || "").toUpperCase()
  const labels = copy.value.entityTypes as Record<string, string>
  return labels[normalizedType] || String(value || "-")
}

function isDateField(key: string) {
  return key.endsWith("_at") || key.endsWith("_time") || key === "created_at" || key === "updated_at"
}

// 定义列表瓦片里应渲染为 UlidChip 的字段
function isChipKey(key: string) {
  const normalized = key.toLowerCase()
  return normalized.endsWith("_ulid") || normalized.endsWith("_id") || normalized === "msg_fp"
}

// 审计类长串（Object Key / 哈希）：UlidChip 不截断
function isFullChipKey(key: string) {
  const normalized = key.toLowerCase()
  return normalized.endsWith("object_key") || normalized.endsWith("hash")
}

function chipValue(value: string) {
  return value === "-" ? "" : value
}

function fieldLabel(group: "overview" | "stage" | "unit" | "log", key: string) {
  const labels: Record<string, string> = copy.value.fieldLabels
  const groupLabels = {
    overview: copy.value.overviewFieldLabels,
    stage: copy.value.stageFieldLabels,
    unit: copy.value.unitFieldLabels,
    log: copy.value.logFieldLabels,
  }[group] as Record<string, string>
  return groupLabels[key] || labels[key] || key
}

function readableValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "-"
  if (typeof value === "boolean") return value ? copy.value.yes : copy.value.no
  if (typeof value === "object") return JSON.stringify(value, null, 2)
  return String(value)
}

function detailFieldValue(group: "overview" | "stage" | "unit" | "log", key: string, value: unknown, record?: JsonRecord) {
  if (key === "status") {
    if (group === "stage") return statusLabel(value, "stage")
    if (group === "unit") return statusLabel(value, "unit")
    return statusLabel(value, "pipeline")
  }
  if (key === "from_status" || key === "to_status") return entityStatusLabel(record?.entity_type, value)
  if (key === "entity_type") return entityTypeLabel(value)
  if (isDateField(key)) return formatDate(value) || readableValue(value)
  return readableValue(value)
}

function certificateTaskFieldLabel(key: string) {
  const labels = copy.value.certificateTasks.fieldLabels as Record<string, string>
  const normalized = key.toLowerCase()
  return labels[key] || labels[normalized] || fieldLabel("overview", normalized)
}

function certificateTaskFieldValue(key: string, value: unknown) {
  const normalized = key.toLowerCase()
  if (normalized === "status") return certificateTaskStatusLabel(value)
  if (isDateField(normalized)) return formatDate(value) || readableValue(value)
  return readableValue(value)
}

function certificateTaskEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: certificateTaskFieldLabel(key),
    value: certificateTaskFieldValue(key, value),
  }))
}

function detailEntries(group: "overview" | "stage" | "unit" | "log", record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: fieldLabel(group, key),
    value: detailFieldValue(group, key, value, record),
  }))
}

function stageRecord(stage: JsonRecord | null | undefined) {
  return asRecord(stage?.stage)
}

function stageUlid(stage: JsonRecord | null | undefined) {
  return String(stageRecord(stage).stage_ulid || stage?.stage_ulid || "")
}

function stageStatus(stage: JsonRecord | null | undefined) {
  return stageRecord(stage).status ?? stage?.status
}

function stageName(stage: JsonRecord | null | undefined) {
  const record = stageRecord(stage)
  const name = record.name
  if (name) return String(name)
  const seqNo = record.seq_no || record.sort_order
  return seqNo ? copy.value.stageNameWithSeq(String(seqNo)) : copy.value.stageFallback
}

function courseUnits(stage: JsonRecord | null | undefined) {
  return asArray(stage?.course_units)
}

function courseUnitUlid(unit: JsonRecord | null | undefined) {
  return String(unit?.course_unit_ulid || "")
}

function courseUnitStatus(unit: JsonRecord | null | undefined) {
  return unit?.status
}

function unitTitle(item: UnitListItem) {
  return String(item.unit.course_unit_cc_ulid || item.unit.course_unit_ulid || "")
}

function ensureSelections() {
  if (selectedStageIndex.value >= stages.value.length) selectedStageIndex.value = Math.max(0, stages.value.length - 1)
  if (!selectedUnitKey.value || !units.value.some((item) => item.key === selectedUnitKey.value)) selectedUnitKey.value = units.value[0]?.key || ""
  if (!selectedLog.value && logs.value.length) selectedLog.value = logs.value[0]
}

async function loadPipelineCatalog() {
  try {
    const data = await apiClient<JsonRecord>("/api/pipelines?page_size=100")
    total.value = Number(data.total) || 0
    const list = Array.isArray(data.pipelines) ? data.pipelines : []
    const next: Record<string, string> = {}
    for (const item of list) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue
      const id = String(item.pipeline_ulid || item.pipeline_id || "")
      if (id) next[id] = String(item.name || item.category_tips || id)
    }
    pipelineNameByCc.value = next
  } catch {
    pipelineNameByCc.value = {}
  }
}

async function loadPipelines() {
  loading.value = true
  try {
    const currentPage = Math.floor(offset.value / pageSize) + 1
    const params = new URLSearchParams({
      page_size: String(pageSize),
    })

    let cursor = ""

    if (currentPage > lastPage.value) {

      cursor = nextCursor.value

    } else if (currentPage < lastPage.value) {

      cursor = prevCursor.value


    }



    if (cursor) params.set("cursor", cursor)


    if (candidateFilter.value.trim()) params.set("candidate_ulid", candidateFilter.value.trim())
    if (statusFilter.value !== "all") params.set("status", statusFilter.value)

    const isValidUlid = (id: string) => /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(id)
    if (candidateFilter.value.trim() && !isValidUlid(candidateFilter.value.trim())) {
      toast.error(copy.value.filters.invalidCandidateUlid)
      pipelines.value = []
      hasMore.value = false
      nextCursor.value = ""
      prevCursor.value = ""
      return
    }

    const data = await apiClient<JsonRecord>(`/api/prog/pipelines?${params}`)
    const list = Array.isArray(data.pipelines) ? data.pipelines : []

    pipelines.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    const isBackward = currentPage < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = currentPage
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = currentPage
  } catch (err) {
    console.error(err)
    pipelines.value = []
    hasMore.value = false
    nextCursor.value = ""
    toast.error(copy.value.toasts.listLoadFailed)
  } finally {
    loading.value = false
  }
}

async function openPipeline(pipeline: JsonRecord) {
  selectedSummary.value = pipeline
  detail.value = null
  logs.value = []
  selectedLog.value = null
  logDetail.value = null
  certificateTasks.value = []
  selectedCertificateTask.value = null
  certificateTaskDetail.value = null
  logsCursorStack.value = [""]
  logsNextCursor.value = ""
  logsHasMore.value = false
  activeTab.value = "overview"
  selectedStageIndex.value = 0
  selectedUnitKey.value = ""
  await loadDetail(pipelineUlid(pipeline))
  await Promise.all([loadLogs(pipelineUlid(pipeline), 0), loadCertificateTasks()])
}

async function loadDetail(pipelineId: string) {
  if (!pipelineId) return
  detailLoading.value = true
  try {
    detail.value = await apiClient<JsonRecord>(`/api/prog/pipelines/${encodeURIComponent(pipelineId)}`)
    ensureSelections()
  } catch (err) {
    console.error(err)
    detail.value = null
    toast.error(copy.value.toasts.detailLoadFailed)
  } finally {
    detailLoading.value = false
  }
}

async function loadLogs(pipelineId = selectedPipelineUlid.value, targetOffset = logOffset.value) {
  if (!pipelineId) return
  logsLoading.value = true
  try {
    const currentPage = Math.floor(targetOffset / logPageSize) + 1
    const params = new URLSearchParams({
      page_size: String(logPageSize),
    })
    const cursor = logsCursorStack.value[currentPage - 1] || ""
    if (cursor) params.set("cursor", cursor)
    const data = await apiClient<JsonRecord>(`/api/prog/pipelines/${encodeURIComponent(pipelineId)}/logs?${params}`)
    const list = Array.isArray(data.logs) ? data.logs : []

    logs.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    logsHasMore.value = Boolean(data.has_more)
    logsTotal.value = Number(data.total) || 0
    logsNextCursor.value = String(data.next_cursor || "")
    logsCursorStack.value = logsCursorStack.value.slice(0, currentPage)
    logsCursorStack.value[currentPage] = logsNextCursor.value
    logOffset.value = targetOffset
    selectedLog.value = logs.value[0] || null
    if (selectedLog.value) await loadLogDetail(String(selectedLog.value.transition_ulid || ""))
  } catch (err) {
    console.error(err)
    logs.value = []
    selectedLog.value = null
    logDetail.value = null
    logsHasMore.value = false
    logsNextCursor.value = ""
    toast.error(copy.value.toasts.logsLoadFailed)
  } finally {
    logsLoading.value = false
  }
}

async function loadLogDetail(transitionUlid: string) {
  if (!transitionUlid) {
    logDetail.value = null
    return
  }
  logDetailLoading.value = true
  try {
    logDetail.value = await apiClient<JsonRecord>(`/api/prog/pipelines/logs/${encodeURIComponent(transitionUlid)}`)
  } catch (err) {
    console.error(err)
    logDetail.value = null
  } finally {
    logDetailLoading.value = false
  }
}

async function loadCertificateTasks() {
  if (!selectedCandidateUlid.value || !canShowCertificateTasks.value) {
    certificateTasks.value = []
    selectedCertificateTask.value = null
    certificateTaskDetail.value = null
    certificateTasksLoading.value = false
    return
  }
  certificateTasksLoading.value = true
  try {
    const params = new URLSearchParams({
      candidate_ulid: selectedCandidateUlid.value,
      limit: "20",
      offset: "0",
    })
    if (selectedPipelineUlid.value) params.set("pipeline_ulid", selectedPipelineUlid.value)
    const data = await apiClient<JsonRecord>(`/api/prog/certificate-tasks?${params}`)
    const list = Array.isArray(data.tasks) ? data.tasks : []

    certificateTasks.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    selectedCertificateTask.value = certificateTasks.value[0] || null
    if (selectedCertificateTask.value) await loadCertificateTaskDetail(certificateTaskUlid(selectedCertificateTask.value))
  } catch (err) {
    console.error(err)
    certificateTasks.value = []
    selectedCertificateTask.value = null
    certificateTaskDetail.value = null
    toast.error(copy.value.toasts.certificateTasksLoadFailed)
  } finally {
    certificateTasksLoading.value = false
  }
}

async function loadCertificateTaskDetail(taskUlid: string) {
  if (!taskUlid) {
    certificateTaskDetail.value = null
    return
  }
  certificateTaskDetailLoading.value = true
  try {
    certificateTaskDetail.value = await apiClient<JsonRecord>(`/api/prog/certificate-tasks/${encodeURIComponent(taskUlid)}`)
  } catch (err) {
    console.error(err)
    certificateTaskDetail.value = null
    toast.error(copy.value.toasts.certificateTaskDetailLoadFailed)
  } finally {
    certificateTaskDetailLoading.value = false
  }
}

async function retryCertificateTask(task: JsonRecord) {
  const taskUlid = certificateTaskUlid(task)
  if (!taskUlid) return
  retryingCertificateTask.value = taskUlid
  try {
    const data = await apiClient<JsonRecord>(`/api/prog/certificate-tasks/${encodeURIComponent(taskUlid)}/retry`, { method: "POST" })
    toast.success(String(data.message || copy.value.toasts.certificateTaskRetried))
    await reloadSelected()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.certificateTaskRetryFailed))
  } finally {
    retryingCertificateTask.value = ""
  }
}

async function reloadSelected() {
  await loadPipelines()
  if (selectedPipelineUlid.value) {
    await loadDetail(selectedPipelineUlid.value)
    await Promise.all([loadLogs(selectedPipelineUlid.value, logOffset.value), loadCertificateTasks()])
  }
}

function openAction(action: PendingAction) {
  pendingAction.value = action
  actionReason.value = ""
}

async function submitAction() {
  if (!pendingAction.value) return
  const action = pendingAction.value
  const body = JSON.stringify({ reason_message: actionReason.value.trim() })
  actionLoading.value = true
  try {
    if (action.kind === "trigger-next-stage") {
      await apiClient(`/api/prog/pipelines/${encodeURIComponent(action.pipelineUlid)}/trigger-next-stage`, { method: "POST", body })
      toast.success(copy.value.toasts.nextStageTriggered)
    } else if (action.kind === "terminate-pipeline") {
      await apiClient(`/api/prog/pipelines/${encodeURIComponent(action.pipelineUlid)}/terminate`, { method: "POST", body })
      toast.success(copy.value.toasts.pipelineTerminated)
    } else if (action.kind === "force-completed" && action.courseUnitUlid) {
      await apiClient(`/api/prog/course-units/${encodeURIComponent(action.courseUnitUlid)}/force-completed`, { method: "POST", body })
      toast.success(copy.value.toasts.unitForcedCompleted)
    } else if (action.kind === "force-signup-exam" && action.courseUnitUlid) {
      await apiClient(`/api/prog/course-units/${encodeURIComponent(action.courseUnitUlid)}/force-signup-exam`, { method: "POST", body })
      toast.success(copy.value.toasts.unitResetToExamSignup)
    }
    pendingAction.value = null
    actionReason.value = ""
    await reloadSelected()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.actionFailed))
  } finally {
    actionLoading.value = false
  }
}

async function viewCertificate() {
  if (!selectedPipelineUlid.value || !selectedCandidateUlid.value) {
    toast.error(copy.value.toasts.missingCertificateIds)
    return
  }
  certificateLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(
      `/api/prog/pipelines/${encodeURIComponent(selectedPipelineUlid.value)}/certificate-url?candidate_ulid=${encodeURIComponent(selectedCandidateUlid.value)}`,
    )
    const url = String(data.view_url || "")
    if (!url) {
      toast.error(copy.value.toasts.noCertificate)
      return
    }
    window.open(url, "_blank", "noopener,noreferrer")
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.certificateUrlFailed))
  } finally {
    certificateLoading.value = false
  }
}

function backToList() {
  selectedSummary.value = null
  detail.value = null
  logs.value = []
  selectedLog.value = null
  logDetail.value = null
  certificateTasks.value = []
  selectedCertificateTask.value = null
  certificateTaskDetail.value = null
  activeTab.value = "overview"
}

function resetPipelineSearchState() {
  selectedSummary.value = null
  lastPage.value = 1
  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
}

function searchPipelines() {
  appliedCandidateFilter.value = candidateFilter.value.trim()
  appliedStatusFilter.value = statusFilter.value
  resetPipelineSearchState()
  if (offset.value !== 0) {
    offset.value = 0
    return
  }
  void loadPipelines()
}

function selectStatusChip(value: string) {
  statusFilter.value = value
}

function selectStage(index: number) {
  selectedStageIndex.value = index
}

function selectUnit(key: string) {
  selectedUnitKey.value = key
}

function selectCertificateTask(task: JsonRecord) {
  selectedCertificateTask.value = task
  void loadCertificateTaskDetail(certificateTaskUlid(task))
}

function selectLog(log: JsonRecord) {
  selectedLog.value = log
  void loadLogDetail(String(log.transition_ulid || ""))
}

watch(statusFilter, () => searchPipelines())
watch(offset, () => loadPipelines())

watch(canShowCertificateTasks, (visible) => {
  if (visible) return
  certificateTasks.value = []
  selectedCertificateTask.value = null
  certificateTaskDetail.value = null
  if (activeTab.value === "certificateTasks") activeTab.value = "overview"
})

onMounted(async () => {
  // deep-link 接收：/prog?candidate=<考生ULID> 预填已有筛选并走已有查询
  const deepLinkCandidate = typeof route.query.candidate === "string" ? route.query.candidate.trim() : ""
  if (deepLinkCandidate) {
    candidateFilter.value = deepLinkCandidate
    appliedCandidateFilter.value = deepLinkCandidate
  }
  await Promise.all([loadPipelineCatalog(), loadPipelines()])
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
          <button v-if="selectedSummary" class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="backToList">
            <ArrowLeft class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.backToList }}</span>
          </button>
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="reloadSelected">
            <Loader2 v-if="loading || detailLoading" class="h-4 w-4 animate-spin" />
            <RefreshCw v-else class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 列表区块（含筛选） -->
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
          </div>
          <div class="mt-4 space-y-3">
            <!-- 状态 chips（点击即查） -->
            <div class="flex flex-wrap items-center gap-2" role="tablist" :aria-label="copy.filters.status">
              <span class="ui-label w-full sm:w-auto sm:shrink-0">{{ copy.filters.status }}</span>
              <button
                v-for="chip in statusOptions"
                :key="chip.value"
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
            <!-- 考生选择器 + 查询 -->
            <div class="grid gap-3 md:grid-cols-[minmax(0,420px)_auto] md:items-end">
              <label class="grid gap-1.5">
                <span class="ui-label">{{ copy.filters.candidate }}</span>
                <CandidatePicker v-model="candidateFilter" @update:model-value="() => searchPipelines()" />
              </label>
              <button class="ui-btn ui-btn-primary md:self-end" type="button" @click="searchPipelines">
                <Search class="h-4 w-4" />
                {{ copy.filters.search }}
              </button>
            </div>
          </div>
        </div>

        <!-- 加载态 -->
        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>

        <!-- 空状态 -->
        <div v-else-if="!pipelines.length" class="ui-empty">
          <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
        </div>

        <template v-else>
          <!-- 移动端卡片列表（整卡可点） -->
          <div class="md:hidden">
            <div class="divide-y divide-slate-100">
              <article
                v-for="pipeline in pipelines"
                :key="pipelineUlid(pipeline)"
                class="w-full cursor-pointer px-4 py-4 text-left transition-colors duration-150"
                :class="pipelineUlid(pipeline) === selectedPipelineUlid ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                role="button"
                tabindex="0"
                :aria-label="copy.viewDetails"
                @click="openPipeline(pipeline)"
                @keydown.enter.prevent="openPipeline(pipeline)"
                @keydown.space.prevent="openPipeline(pipeline)"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="break-words text-sm font-medium text-ink">{{ candidateRowName(pipeline) }}</div>
                    <div class="mt-0.5 break-words text-xs text-slate-500">{{ pipelineDisplayName(pipeline) }}</div>
                  </div>
                  <span class="ui-badge shrink-0" :class="pipelineBadgeClass(pipeline.status)">{{ statusLabel(pipeline.status) }}</span>
                </div>
                <div class="mt-3 divide-y divide-slate-100 text-sm">
                  <div class="flex items-center justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.columns.pipeline }}</span>
                    <UlidChip :value="pipelineUlid(pipeline)" />
                  </div>
                  <div class="flex items-center justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.summary.candidate }}</span>
                    <UlidChip :value="String(pipeline.candidate_ulid || pipeline.candidate_id || '')" />
                  </div>
                  <div class="flex items-center justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.summary.currentStage }}</span>
                    <UlidChip :value="String(pipeline.current_stage_ulid || '')" />
                  </div>
                  <div class="flex items-center justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.columns.startedAt }}</span>
                    <span class="tnum text-right text-slate-700">{{ formatDate(String(pipeline.started_at || pipeline.created_at || "")) }}</span>
                  </div>
                </div>
                <div class="mt-2 flex items-center justify-end gap-1.5 text-sm font-medium text-accent-700">
                  <Eye class="h-4 w-4" />
                  {{ copy.viewDetails }}
                  <ChevronRight class="h-4 w-4" />
                </div>
              </article>
            </div>
          </div>

          <!-- 桌面端表格（整行可点） -->
          <div class="hidden overflow-x-auto md:block">
            <table class="w-full min-w-[960px] text-left text-sm">
              <thead class="ui-table-head">
                <tr>
                  <th class="ui-th">{{ copy.columns.pipeline }}</th>
                  <th class="ui-th w-44 whitespace-nowrap">{{ copy.columns.status }}</th>
                  <th class="ui-th w-40 whitespace-nowrap">{{ copy.columns.startedAt }}</th>
                  <th class="ui-th w-16 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="pipeline in pipelines"
                  :key="pipelineUlid(pipeline)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="pipelineUlid(pipeline) === selectedPipelineUlid ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  :aria-label="copy.viewDetails"
                  @click="openPipeline(pipeline)"
                  @keydown.enter.prevent="openPipeline(pipeline)"
                  @keydown.space.prevent="openPipeline(pipeline)"
                >
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ candidateRowName(pipeline) }}</div>
                    <div class="mt-0.5 text-xs text-slate-500">{{ pipelineDisplayName(pipeline) }}</div>
                    <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span class="inline-flex items-center gap-1.5 text-xs text-slate-400">
                        {{ copy.columns.pipeline }}
                        <UlidChip :value="pipelineUlid(pipeline)" />
                      </span>
                      <span class="inline-flex items-center gap-1.5 text-xs text-slate-400">
                        {{ copy.summary.candidate }}
                        <UlidChip :value="String(pipeline.candidate_ulid || pipeline.candidate_id || '')" />
                      </span>
                      <span class="inline-flex items-center gap-1.5 text-xs text-slate-400">
                        {{ copy.summary.currentStage }}
                        <UlidChip :value="String(pipeline.current_stage_ulid || '')" />
                      </span>
                    </div>
                  </td>
                  <td class="ui-td w-44 whitespace-nowrap">
                    <span class="ui-badge" :class="pipelineBadgeClass(pipeline.status)">{{ statusLabel(pipeline.status) }}</span>
                  </td>
                  <td class="ui-td tnum w-40 whitespace-nowrap text-slate-600">{{ formatDate(String(pipeline.started_at || pipeline.created_at || "")) }}</td>
                  <td class="ui-td w-16 whitespace-nowrap text-right">
                    <ChevronRight class="ml-auto h-4 w-4 text-slate-300" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 分页条 -->
        <div class="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 md:px-5">
          <button class="ui-page-btn" type="button" :disabled="!canPrev" @click="offset = Math.max(0, offset - pageSize)">{{ copy.prev }}</button>
          <button class="ui-page-btn" type="button" :disabled="!canNext" @click="offset += pageSize">{{ copy.next }}</button>
        </div>
      </section>
    </div>

    <!-- 详情弹窗 -->
    <Transition name="fade">
      <div v-if="selectedSummary" class="ui-modal-mask">
        <Transition name="pop" appear>
          <div class="ui-modal-panel max-w-4xl" role="dialog" aria-modal="true">
            <div class="ui-modal-head">
              <div class="min-w-0">
                <h3 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
                <div class="mt-0.5"><UlidChip :value="selectedPipelineUlid" /></div>
              </div>
              <button
                class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                type="button"
                :aria-label="copy.close"
                @click="backToList"
              >
                <X class="h-4 w-4" />
              </button>
            </div>
            <div class="ui-modal-body space-y-5">
              <!-- 简化 hero：考生 + pipeline + 状态 + 实体链接 + 迷你进度 -->
              <section>
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <h4 class="break-words text-[15px] font-semibold text-ink">{{ selectedCandidateName || pipelineDisplayName(selectedSummary) }}</h4>
                    <p v-if="selectedCandidateName" class="mt-0.5 break-words text-xs text-slate-500">{{ pipelineDisplayName(selectedSummary) }}</p>
                  </div>
                  <div class="flex shrink-0 flex-wrap items-center gap-2">
                    <span class="ui-badge" :class="pipelineBadgeClass(selectedStatus)">{{ statusLabel(selectedStatus) }}</span>
                    <RouterLink
                      v-if="selectedCandidateUlid"
                      class="ui-btn ui-btn-secondary"
                      :to="{ path: '/exams', query: { candidate: selectedCandidateUlid } }"
                      :title="t.exams.title"
                    >
                      <ArrowUpRight class="h-4 w-4" />
                      {{ common.openLink }}
                    </RouterLink>
                  </div>
                </div>
                <!-- 迷你进度：当前阶段序号 / 总数 -->
                <div v-if="stages.length" class="mt-3">
                  <div class="flex items-center justify-between gap-3">
                    <span class="ui-label">{{ common.progress }}</span>
                    <span class="tnum text-xs text-slate-500">{{ heroStageCurrent }}/{{ stages.length }}</span>
                  </div>
                  <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div class="h-full rounded-full bg-accent-500 transition-all duration-300" :style="{ width: stageProgressPct + '%' }" />
                  </div>
                </div>
                <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.candidate }}</div>
                    <div class="mt-1"><UlidChip :value="selectedCandidateUlid" /></div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.pipelineCc }}</div>
                    <div class="mt-1"><UlidChip :value="selectedPipelineCcUlid" /></div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.currentStage }}</div>
                    <div class="mt-1"><UlidChip :value="selectedCurrentStageUlid" /></div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.count }}</div>
                    <div class="tnum mt-1 text-sm text-slate-700">{{ copy.summary.countText(stages.length, totalUnits) }}</div>
                  </div>
                </div>
              </section>

              <!-- 层级 Tabs -->
              <section>
                <h4 class="text-[15px] font-semibold text-ink">{{ copy.levelTitle }}</h4>
                <p class="mt-0.5 text-xs text-slate-400">{{ copy.levelDescription }}</p>
                <div class="mt-3 overflow-x-auto pb-1">
                  <div class="ui-tabs" role="tablist">
                    <button
                      v-for="tab in detailTabs"
                      :key="tab.key"
                      class="ui-tab shrink-0"
                      :class="activeTab === tab.key ? 'ui-tab-active' : ''"
                      type="button"
                      role="tab"
                      :aria-selected="activeTab === tab.key"
                      :title="tab.desc"
                      @click="activeTab = tab.key"
                    >
                      {{ tab.title }}
                      <span class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ tab.count }}</span>
                    </button>
                  </div>
                </div>
              </section>

              <!-- Tab 内容 -->
              <section class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
                <div v-if="detailLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loadingDetails }}
                </div>

                <!-- 总览：定义列表瓦片 + JSON 折叠 -->
                <div v-else-if="activeTab === 'overview'" class="space-y-4 p-4 md:p-5">
                  <div class="grid gap-3 md:grid-cols-2">
                    <div v-for="entry in overviewEntries" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                      <div class="ui-label">{{ entry.label }}</div>
                      <div class="mt-1">
                        <UlidChip v-if="isChipKey(entry.key)" :value="chipValue(entry.value)" />
                        <div v-else class="tnum whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                      </div>
                    </div>
                  </div>
                  <JsonPreview
                    v-if="courseSelectionText"
                    :title="copy.fieldLabels.course_selection_json"
                    :text="courseSelectionText"
                    :copy-label="copy.copyJson"
                    :copied-label="copy.copiedJson"
                    :copied-message="copy.toasts.jsonCopied"
                    :copy-error-message="copy.toasts.jsonCopyFailed"
                    max-height="260px"
                  />
                </div>

                <!-- 阶段：横向 Stepper + 选中阶段详情 -->
                <div v-else-if="activeTab === 'stages'" class="p-4 md:p-5">
                  <div v-if="!stages.length" class="ui-empty">
                    <div class="ui-empty-icon"><Layers class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.noStages }}</p>
                  </div>
                  <template v-else>
                    <ol class="flex items-start overflow-x-auto pb-1">
                      <li v-for="(stage, index) in stages" :key="stageUlid(stage) || index" class="min-w-24 flex-1">
                        <button
                          type="button"
                          class="flex w-full flex-col items-center"
                          :aria-current="index === currentStageIndex ? 'step' : undefined"
                          :title="stageName(stage)"
                          @click="selectStage(index)"
                        >
                          <span class="flex w-full items-center">
                            <span class="h-0.5 flex-1 rounded-full" :class="index === 0 ? 'bg-transparent' : (index <= currentStageIndex ? 'bg-accent-500' : 'bg-slate-200')" />
                            <span
                              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-colors duration-150"
                              :class="index < currentStageIndex
                                ? 'bg-accent-600 text-white'
                                : index === currentStageIndex
                                  ? 'bg-accent-50 text-accent-700 ring-2 ring-accent-500'
                                  : 'bg-white text-slate-400 ring-1 ring-slate-200'"
                            >
                              <Check v-if="index < currentStageIndex" class="h-3.5 w-3.5" />
                              <span v-else class="tnum">{{ index + 1 }}</span>
                            </span>
                            <span class="h-0.5 flex-1 rounded-full" :class="index === stages.length - 1 ? 'bg-transparent' : (index < currentStageIndex ? 'bg-accent-500' : 'bg-slate-200')" />
                          </span>
                          <span
                            class="mt-1.5 block max-w-28 truncate px-1 text-center text-xs"
                            :class="selectedStageIndex === index
                              ? 'font-semibold text-ink'
                              : index === currentStageIndex
                                ? 'font-medium text-accent-700'
                                : index < currentStageIndex ? 'text-slate-600' : 'text-slate-400'"
                          >
                            {{ stageName(stage) }}
                          </span>
                        </button>
                      </li>
                    </ol>
                    <div v-if="selectedStage" class="mt-5">
                      <div class="flex flex-wrap items-center gap-2">
                        <h5 class="text-sm font-semibold text-ink">{{ stageName(selectedStage) }}</h5>
                        <span class="ui-badge" :class="stageBadgeClass(stageStatus(selectedStage))">{{ statusLabel(stageStatus(selectedStage), "stage") }}</span>
                        <span class="text-xs text-slate-400">{{ copy.courseUnitCount(courseUnits(selectedStage).length) }}</span>
                      </div>
                      <div class="mt-3 grid gap-3 md:grid-cols-2">
                        <div v-for="entry in detailEntries('stage', stageRecord(selectedStage))" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ entry.label }}</div>
                          <div class="mt-1">
                            <UlidChip v-if="isChipKey(entry.key)" :value="chipValue(entry.value)" />
                            <div v-else class="tnum whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div v-else class="ui-empty">
                      <div class="ui-empty-icon"><Layers class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.selectStage }}</p>
                    </div>
                  </template>
                </div>

                <!-- 课程单元 -->
                <div v-else-if="activeTab === 'units'" class="grid lg:grid-cols-[320px_minmax(0,1fr)]">
                  <div class="min-w-0 border-b border-slate-100 lg:border-b-0 lg:border-r">
                    <div class="border-b border-slate-100 px-4 py-3">
                      <div class="text-sm font-semibold text-ink">{{ copy.unitListTitle }}</div>
                      <div class="mt-0.5 text-xs text-slate-400">{{ copy.unitListDescription }}</div>
                    </div>
                    <div
                      v-for="item in units"
                      :key="item.key"
                      class="w-full cursor-pointer border-b border-slate-100 px-4 py-3 text-left transition-colors duration-150 last:border-b-0"
                      :class="selectedUnitKey === item.key ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                      role="button"
                      tabindex="0"
                      @click="selectUnit(item.key)"
                      @keydown.enter.prevent="selectUnit(item.key)"
                      @keydown.space.prevent="selectUnit(item.key)"
                    >
                      <div class="text-sm font-medium text-ink">
                        <UlidChip v-if="unitTitle(item)" :value="unitTitle(item)" />
                        <template v-else>{{ copy.unitFallback(item.unitIndex + 1) }}</template>
                      </div>
                      <div class="mt-0.5 text-xs text-slate-500">{{ copy.parentStagePrefix }}{{ stageName(item.stage) }}</div>
                      <div class="mt-1"><UlidChip :value="courseUnitUlid(item.unit)" /></div>
                      <span class="ui-badge mt-2" :class="unitBadgeClass(courseUnitStatus(item.unit))">{{ statusLabel(courseUnitStatus(item.unit), "unit") }}</span>
                    </div>
                    <div v-if="!units.length" class="ui-empty">
                      <div class="ui-empty-icon"><BookOpen class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.noUnits }}</p>
                    </div>
                  </div>
                  <div class="min-w-0 space-y-4 p-4 md:p-5">
                    <template v-if="selectedUnit">
                      <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ copy.parentStage }}</div>
                        <div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                          {{ stageName(selectedUnit.stage) }}
                          <UlidChip :value="stageUlid(selectedUnit.stage)" />
                        </div>
                      </div>
                      <div class="grid gap-3 md:grid-cols-2">
                        <div v-for="entry in detailEntries('unit', selectedUnit.unit)" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ entry.label }}</div>
                          <div class="mt-1">
                            <UlidChip v-if="isChipKey(entry.key)" :value="chipValue(entry.value)" />
                            <div v-else class="tnum whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                          </div>
                        </div>
                      </div>
                      <div class="flex flex-wrap gap-2">
                        <button
                          class="ui-btn ui-btn-secondary w-full sm:w-auto"
                          type="button"
                          :disabled="!courseUnitUlid(selectedUnit.unit)"
                          @click="openAction({ kind: 'force-completed', pipelineUlid: selectedPipelineUlid, courseUnitUlid: courseUnitUlid(selectedUnit.unit) })"
                        >
                          {{ copy.forceCompleted }}
                        </button>
                        <button
                          class="ui-btn ui-btn-secondary w-full sm:w-auto"
                          type="button"
                          :disabled="!courseUnitUlid(selectedUnit.unit)"
                          @click="openAction({ kind: 'force-signup-exam', pipelineUlid: selectedPipelineUlid, courseUnitUlid: courseUnitUlid(selectedUnit.unit) })"
                        >
                          {{ copy.resetExamSignup }}
                        </button>
                      </div>
                    </template>
                    <div v-else class="ui-empty">
                      <div class="ui-empty-icon"><BookOpen class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.selectUnit }}</p>
                    </div>
                  </div>
                </div>

                <!-- 证书任务 -->
                <div v-else-if="activeTab === 'certificateTasks'" class="grid lg:grid-cols-[340px_minmax(0,1fr)]">
                  <div class="min-w-0 border-b border-slate-100 lg:border-b-0 lg:border-r">
                    <div class="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                      <div class="min-w-0">
                        <div class="text-sm font-semibold text-ink">{{ copy.certificateTasks.listTitle }}</div>
                        <div class="mt-0.5 text-xs text-slate-400">{{ copy.certificateTasks.listDescription }}</div>
                      </div>
                      <button class="ui-btn ui-btn-secondary shrink-0" type="button" @click="loadCertificateTasks">{{ copy.load }}</button>
                    </div>
                    <div v-if="certificateTasksLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loading }}
                    </div>
                    <template v-else>
                      <div
                        v-for="task in certificateTasks"
                        :key="certificateTaskUlid(task)"
                        class="w-full cursor-pointer border-b border-slate-100 px-4 py-3 text-left transition-colors duration-150 last:border-b-0"
                        :class="certificateTaskUlid(selectedCertificateTask) === certificateTaskUlid(task) ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                        role="button"
                        tabindex="0"
                        @click="selectCertificateTask(task)"
                        @keydown.enter.prevent="selectCertificateTask(task)"
                        @keydown.space.prevent="selectCertificateTask(task)"
                      >
                        <div class="text-sm font-medium text-ink">
                          <span v-if="task.degree_no" class="tnum break-all">{{ task.degree_no }}</span>
                          <UlidChip v-else-if="certificateTaskUlid(task)" :value="certificateTaskUlid(task)" />
                          <template v-else>{{ copy.certificateTasks.taskFallback }}</template>
                        </div>
                        <div class="mt-0.5"><UlidChip :value="certificateTaskUlid(task)" /></div>
                        <div class="mt-2 flex flex-wrap items-center gap-2">
                          <span class="ui-badge" :class="badgeClass(task.status)">{{ certificateTaskStatusLabel(task.status) }}</span>
                          <span class="tnum text-xs text-slate-400">{{ formatDate(String(task.created_at || "")) }}</span>
                        </div>
                      </div>
                      <div v-if="!certificateTasks.length" class="ui-empty">
                        <div class="ui-empty-icon"><FileBadge class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.certificateTasks.empty }}</p>
                      </div>
                    </template>
                  </div>
                  <div class="min-w-0 space-y-4 p-4 md:p-5">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0">
                        <h5 class="text-[15px] font-semibold text-ink">{{ copy.certificateTasks.detailTitle }}</h5>
                        <div class="mt-0.5"><UlidChip :value="certificateTaskUlid(selectedCertificateTask)" /></div>
                      </div>
                      <button
                        class="ui-btn ui-btn-primary w-full sm:w-auto"
                        type="button"
                        :disabled="!selectedCertificateTask || retryingCertificateTask === certificateTaskUlid(selectedCertificateTask)"
                        @click="selectedCertificateTask && retryCertificateTask(selectedCertificateTask)"
                      >
                        <Loader2 v-if="retryingCertificateTask === certificateTaskUlid(selectedCertificateTask)" class="h-4 w-4 animate-spin" />
                        <RotateCcw v-else class="h-4 w-4" />
                        {{ retryingCertificateTask === certificateTaskUlid(selectedCertificateTask) ? copy.certificateTasks.retrying : copy.certificateTasks.retry }}
                      </button>
                    </div>
                    <div v-if="certificateTaskDetailLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loadingDetails }}
                    </div>
                    <template v-else-if="selectedCertificateTask">
                      <div class="grid gap-3 md:grid-cols-2">
                        <div v-for="entry in certificateTaskEntries(asRecord((certificateTaskDetail || {}).summary || selectedCertificateTask))" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ entry.label }}</div>
                          <div class="mt-1">
                            <UlidChip v-if="isFullChipKey(entry.key)" :value="chipValue(entry.value)" :truncate="false" />
                            <UlidChip v-else-if="isChipKey(entry.key)" :value="chipValue(entry.value)" />
                            <div v-else class="tnum whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                          </div>
                        </div>
                      </div>
                      <div v-if="certificateTaskDetail?.error_message" class="rounded-lg bg-red-50 p-4 ring-1 ring-red-200">
                        <div class="text-xs font-medium text-red-600">{{ copy.certificateTasks.errorMessage }}</div>
                        <div class="mt-1.5 whitespace-pre-wrap break-words text-sm text-red-700">{{ certificateTaskDetail.error_message }}</div>
                      </div>
                      <div v-if="certificateTaskDetail?.template_params" class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
                        <div class="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-500">{{ copy.certificateTasks.templateParams }}</div>
                        <pre class="dark-scroll tnum max-h-[260px] overflow-auto bg-sidebar p-4 font-mono text-xs leading-6 text-slate-200">{{ certificateTaskDetail.template_params }}</pre>
                      </div>
                      <JsonPreview
                        :title="copy.certificateTasks.detailTitle"
                        :value="certificateTaskDetail || selectedCertificateTask || {}"
                        :copy-label="copy.copyJson"
                        :copied-label="copy.copiedJson"
                        :copied-message="copy.toasts.jsonCopied"
                        :copy-error-message="copy.toasts.jsonCopyFailed"
                        max-height="360px"
                      />
                    </template>
                    <div v-else class="ui-empty">
                      <div class="ui-empty-icon"><FileBadge class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.certificateTasks.selectTask }}</p>
                    </div>
                  </div>
                </div>

                <!-- 状态日志：竖向时间线 -->
                <div v-else-if="activeTab === 'logs'" class="grid lg:grid-cols-[340px_minmax(0,1fr)]">
                  <div class="flex min-w-0 flex-col border-b border-slate-100 lg:border-b-0 lg:border-r">
                    <div class="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                      <div class="min-w-0">
                        <div class="text-sm font-semibold text-ink">{{ copy.logListTitle }}</div>
                        <div class="mt-0.5 text-xs text-slate-400">{{ copy.logListDescription }}</div>
                      </div>
                      <button class="ui-btn ui-btn-secondary shrink-0" type="button" @click="loadLogs()">{{ copy.load }}</button>
                    </div>
                    <div v-if="logsLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loading }}
                    </div>
                    <template v-else>
                      <div v-if="logs.length" class="px-4 py-4">
                        <ol class="relative ml-1.5 border-l border-slate-200 pl-5">
                          <li
                            v-for="(log, index) in logs"
                            :key="String(log.transition_ulid)"
                            class="relative pb-4 last:pb-0"
                          >
                            <span
                              class="absolute -left-[26px] top-2.5 h-3 w-3 rounded-full ring-4 ring-white"
                              :class="index === 0 ? 'bg-accent-500 shadow-[0_0_0_3px_var(--color-accent-50)]' : 'bg-slate-300'"
                            />
                            <div
                              class="-mx-2 cursor-pointer rounded-lg px-2 py-1.5 transition-colors duration-150"
                              :class="selectedLog === log ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                              role="button"
                              tabindex="0"
                              @click="selectLog(log)"
                              @keydown.enter.prevent="selectLog(log)"
                              @keydown.space.prevent="selectLog(log)"
                            >
                              <div class="flex flex-wrap items-center gap-2">
                                <span class="text-sm font-medium" :class="index === 0 ? 'text-ink' : 'text-slate-600'">
                                  {{ entityStatusLabel(log.entity_type, log.from_status) }} → {{ entityStatusLabel(log.entity_type, log.to_status) }}
                                </span>
                                <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ entityTypeLabel(log.entity_type) }}</span>
                              </div>
                              <p class="tnum mt-0.5 text-xs text-slate-400">{{ formatDate(String(log.created_at || "")) }}</p>
                              <div class="mt-1"><UlidChip :value="String(log.entity_ulid || '')" /></div>
                            </div>
                          </li>
                        </ol>
                      </div>
                      <div v-else class="ui-empty">
                        <div class="ui-empty-icon"><History class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.noLogs }}</p>
                      </div>
                    </template>
                    <div class="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
                      <span class="tnum text-xs text-slate-400">{{ Math.floor(logOffset / logPageSize) + 1 }} / {{ Math.max(1, Math.ceil(logsTotal / logPageSize)) }}</span>
                      <div class="flex items-center gap-2">
                        <button class="ui-page-btn" type="button" :disabled="!canPrevLogs" @click="loadLogs(selectedPipelineUlid, Math.max(0, logOffset - logPageSize))">{{ copy.prev }}</button>
                        <button class="ui-page-btn" type="button" :disabled="!canNextLogs" @click="loadLogs(selectedPipelineUlid, logOffset + logPageSize)">{{ copy.next }}</button>
                      </div>
                    </div>
                  </div>
                  <div class="min-w-0 space-y-4 p-4 md:p-5">
                    <h5 class="text-[15px] font-semibold text-ink">{{ copy.logDetailTitle }}</h5>
                    <div v-if="logDetailLoading" class="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loadingDetails }}
                    </div>
                    <div v-else-if="selectedLog" class="grid gap-3 md:grid-cols-2">
                      <div v-for="entry in detailEntries('log', asRecord((logDetail || selectedLog).summary || selectedLog))" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ entry.label }}</div>
                        <div class="mt-1">
                          <UlidChip v-if="isChipKey(entry.key)" :value="chipValue(entry.value)" />
                          <div v-else class="tnum whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <!-- 底部操作区：人工操作 -->
              <section class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                <h5 class="text-sm font-semibold text-ink">{{ copy.manualActionsTitle }}</h5>
                <p class="mt-0.5 text-xs text-slate-400">{{ copy.manualActionsDescription }}</p>
                <div class="mt-3 flex flex-wrap gap-2">
                  <span class="inline-flex w-full sm:w-auto" :title="!canTriggerNextStage ? common.reasonUnavailable : undefined">
                    <button
                      class="ui-btn ui-btn-primary w-full"
                      type="button"
                      :disabled="!canTriggerNextStage"
                      @click="openAction({ kind: 'trigger-next-stage', pipelineUlid: selectedPipelineUlid })"
                    >
                      <StepForward class="h-4 w-4" />
                      {{ copy.actions["trigger-next-stage"] }}
                    </button>
                  </span>
                  <button
                    v-if="canViewCertificate"
                    class="ui-btn ui-btn-secondary w-full sm:w-auto"
                    type="button"
                    :disabled="certificateLoading"
                    @click="viewCertificate"
                  >
                    <Loader2 v-if="certificateLoading" class="h-4 w-4 animate-spin" />
                    <Eye v-else class="h-4 w-4" />
                    {{ copy.viewCertificate }}
                  </button>
                </div>
              </section>

              <!-- 危险操作区：终止认证 -->
              <section class="rounded-xl bg-white p-4 shadow-card ring-1 ring-red-200 md:p-5">
                <h5 class="flex items-center gap-2 text-[15px] font-semibold text-red-700">
                  <TriangleAlert class="h-4 w-4" />
                  {{ common.dangerZone }}
                </h5>
                <div class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50/60 px-3.5 py-2.5">
                  <div class="min-w-0">
                    <p class="text-sm font-medium text-ink">{{ copy.actions["terminate-pipeline"] }}</p>
                    <p class="mt-0.5 text-xs text-slate-500">{{ copy.manualActionsDescription }}</p>
                  </div>
                  <span class="inline-flex shrink-0" :title="!canTerminatePipeline ? common.reasonUnavailable : undefined">
                    <button
                      class="ui-btn ui-btn-danger"
                      type="button"
                      :disabled="!canTerminatePipeline"
                      @click="openAction({ kind: 'terminate-pipeline', pipelineUlid: selectedPipelineUlid })"
                    >
                      <ShieldX class="h-4 w-4" />
                      {{ copy.actions["terminate-pipeline"] }}
                    </button>
                  </span>
                </div>
              </section>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>

    <!-- 操作确认框 -->
    <Transition name="fade">
      <div v-if="pendingAction" class="ui-modal-mask">
        <Transition name="pop" appear>
          <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
            <div class="ui-modal-head">
              <h3 class="text-[15px] font-semibold text-ink">{{ copy.confirmTitle }}</h3>
              <button
                class="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-50"
                type="button"
                :aria-label="copy.close"
                :disabled="actionLoading"
                @click="pendingAction = null"
              >
                <X class="h-4 w-4" />
              </button>
            </div>
            <div class="ui-modal-body">
              <div class="flex items-start gap-3">
                <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <TriangleAlert class="h-5 w-5" />
                </div>
                <p class="min-w-0 pt-1 text-sm text-slate-600">{{ copy.confirmDescription(actionLabel(pendingAction.kind)) }}</p>
              </div>
              <textarea v-model="actionReason" class="ui-textarea mt-4 min-h-28" :placeholder="copy.reasonPlaceholder" />
            </div>
            <div class="ui-modal-foot">
              <button class="ui-btn ui-btn-secondary" type="button" :disabled="actionLoading" @click="pendingAction = null">{{ copy.cancel }}</button>
              <button class="ui-btn ui-btn-danger" type="button" :disabled="actionLoading" @click="submitAction">
                <Loader2 v-if="actionLoading" class="h-4 w-4 animate-spin" />
                {{ actionLoading ? copy.submitting : copy.confirmSubmit }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </main>
</template>
