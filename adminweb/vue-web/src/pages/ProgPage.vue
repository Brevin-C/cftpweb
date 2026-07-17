<script setup lang="ts">
import { ArrowLeft, BookOpen, Eye, FileBadge, History, Inbox, Layers, Loader2, RefreshCw, RotateCcw, Search, ShieldX, StepForward, TriangleAlert, X } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import JsonPreview from "@/components/JsonPreview.vue"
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
const { t } = useAdminLanguage()
const copy = computed(() => t.value.progAdmin)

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

function clearCandidateFilter() {
  const shouldSearch = Boolean(candidateFilter.value.trim() || appliedCandidateFilter.value)
  candidateFilter.value = ""
  if (shouldSearch) searchPipelines()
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
          <div class="mt-4 grid gap-3 md:grid-cols-[minmax(0,1.5fr)_1fr_auto] md:items-end">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.candidate }}</span>
              <div class="relative">
                <input v-model="candidateFilter" class="ui-input pr-9" :placeholder="copy.filters.candidatePlaceholder" />
                <button
                  v-if="candidateFilter"
                  class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                  type="button"
                  :aria-label="copy.filters.clearInput"
                  :title="copy.filters.clearInput"
                  @click="clearCandidateFilter"
                >
                  <X class="h-3.5 w-3.5" />
                </button>
              </div>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filters.status }}</span>
              <select v-model="statusFilter" class="ui-input">
                <option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <button class="ui-btn ui-btn-primary" type="button" @click="searchPipelines">
              <Search class="h-4 w-4" />
              {{ copy.filters.search }}
            </button>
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
          <!-- 移动端卡片列表 -->
          <div class="md:hidden">
            <div class="divide-y divide-slate-100">
              <button
                v-for="pipeline in pipelines"
                :key="pipelineUlid(pipeline)"
                class="w-full px-4 py-4 text-left transition-colors duration-150"
                :class="pipelineUlid(pipeline) === selectedPipelineUlid ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                type="button"
                @click="openPipeline(pipeline)"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="break-words text-sm font-medium text-ink">{{ pipelineDisplayName(pipeline) }}</div>
                    <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ pipelineUlid(pipeline) || "-" }}</div>
                  </div>
                  <span class="ui-badge shrink-0" :class="pipelineBadgeClass(pipeline.status)">{{ statusLabel(pipeline.status) }}</span>
                </div>
                <div class="mt-3 divide-y divide-slate-100 text-sm">
                  <div class="flex items-start justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.summary.candidate }}</span>
                    <span class="min-w-0 text-right">
                      <span class="block break-words text-slate-700">{{ pipeline.candidate_name || "-" }}</span>
                      <span class="tnum block break-all text-xs text-slate-400">{{ pipeline.candidate_ulid || pipeline.candidate_id || "-" }}</span>
                    </span>
                  </div>
                  <div class="flex items-start justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.summary.currentStage }}</span>
                    <span class="tnum break-all text-right text-xs text-slate-500">{{ pipeline.current_stage_ulid || "-" }}</span>
                  </div>
                  <div class="flex items-center justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.columns.startedAt }}</span>
                    <span class="tnum text-right text-slate-700">{{ formatDate(String(pipeline.started_at || pipeline.created_at || "")) }}</span>
                  </div>
                </div>
                <div class="mt-2 flex items-center justify-end gap-1.5 text-sm font-medium text-accent-700">
                  <Eye class="h-4 w-4" />
                  {{ copy.viewDetails }}
                </div>
              </button>
            </div>
          </div>

          <!-- 桌面端表格 -->
          <div class="hidden overflow-x-auto md:block">
            <table class="w-full min-w-[960px] text-left text-sm">
              <thead class="ui-table-head">
                <tr>
                  <th class="ui-th">{{ copy.columns.pipeline }}</th>
                  <th class="ui-th w-44 whitespace-nowrap">{{ copy.columns.status }}</th>
                  <th class="ui-th w-40 whitespace-nowrap">{{ copy.columns.startedAt }}</th>
                  <th class="ui-th w-36 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="pipeline in pipelines"
                  :key="pipelineUlid(pipeline)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50"
                  :class="pipelineUlid(pipeline) === selectedPipelineUlid ? 'bg-accent-50/60' : ''"
                  @click="openPipeline(pipeline)"
                >
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ pipelineDisplayName(pipeline) }}</div>
                    <div class="mt-0.5 text-xs text-slate-600">{{ copy.candidatePrefix }}{{ pipeline.candidate_name || "-" }}</div>
                    <div class="tnum break-all text-xs text-slate-400">{{ pipeline.candidate_ulid || pipeline.candidate_id || "-" }}</div>
                    <div class="tnum mt-1 break-all text-xs text-slate-400">Pipeline: {{ pipelineUlid(pipeline) || "-" }}</div>
                    <div class="tnum break-all text-xs text-slate-400">{{ copy.currentStagePrefix }}{{ pipeline.current_stage_ulid || "-" }}</div>
                  </td>
                  <td class="ui-td w-44 whitespace-nowrap">
                    <span class="ui-badge" :class="pipelineBadgeClass(pipeline.status)">{{ statusLabel(pipeline.status) }}</span>
                  </td>
                  <td class="ui-td tnum w-40 whitespace-nowrap text-slate-600">{{ formatDate(String(pipeline.started_at || pipeline.created_at || "")) }}</td>
                  <td class="ui-td w-36 whitespace-nowrap text-right">
                    <button class="ui-btn ui-btn-ghost" type="button" @click.stop="openPipeline(pipeline)">
                      <Eye class="h-4 w-4" />
                      {{ copy.viewDetails }}
                    </button>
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
                <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ selectedPipelineUlid }}</p>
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
              <!-- 概要 -->
              <section>
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <h4 class="break-words text-[15px] font-semibold text-ink">{{ pipelineDisplayName(selectedSummary) }}</h4>
                    <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ selectedPipelineUlid }}</p>
                  </div>
                  <span class="ui-badge shrink-0" :class="pipelineBadgeClass(selectedStatus)">{{ statusLabel(selectedStatus) }}</span>
                </div>
                <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.candidate }}</div>
                    <div class="tnum mt-1 break-all text-sm text-slate-700">{{ selectedCandidateUlid || "-" }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.pipelineCc }}</div>
                    <div class="tnum mt-1 break-all text-sm text-slate-700">{{ selectedPipelineCcUlid || "-" }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.currentStage }}</div>
                    <div class="tnum mt-1 break-all text-sm text-slate-700">{{ selectedCurrentStageUlid || "-" }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ copy.summary.count }}</div>
                    <div class="tnum mt-1 text-sm text-slate-700">{{ copy.summary.countText(stages.length, totalUnits) }}</div>
                  </div>
                </div>
              </section>

              <!-- 层级 Tabs 与手动操作 -->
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

                <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <h5 class="text-sm font-semibold text-ink">{{ copy.manualActionsTitle }}</h5>
                  <p class="mt-0.5 text-xs text-slate-400">{{ copy.manualActionsDescription }}</p>
                  <div class="mt-3 flex flex-wrap gap-2">
                    <button
                      class="ui-btn ui-btn-primary w-full sm:w-auto"
                      type="button"
                      :disabled="!canTriggerNextStage"
                      @click="openAction({ kind: 'trigger-next-stage', pipelineUlid: selectedPipelineUlid })"
                    >
                      <StepForward class="h-4 w-4" />
                      {{ copy.actions["trigger-next-stage"] }}
                    </button>
                    <button
                      class="ui-btn ui-btn-danger w-full sm:w-auto"
                      type="button"
                      :disabled="!canTerminatePipeline"
                      @click="openAction({ kind: 'terminate-pipeline', pipelineUlid: selectedPipelineUlid })"
                    >
                      <ShieldX class="h-4 w-4" />
                      {{ copy.actions["terminate-pipeline"] }}
                    </button>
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
                </div>
              </section>

              <!-- Tab 内容 -->
              <section class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
                <div v-if="detailLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
                  <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                  {{ copy.loadingDetails }}
                </div>

                <!-- 总览 -->
                <div v-else-if="activeTab === 'overview'" class="p-4 md:p-5">
                  <div class="grid gap-3 md:grid-cols-2">
                    <div v-for="entry in detailEntries('overview', detailPipelineRecord)" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                      <div class="ui-label">{{ entry.label }}</div>
                      <div class="tnum mt-1 whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                    </div>
                  </div>
                </div>

                <!-- 阶段 -->
                <div v-else-if="activeTab === 'stages'" class="grid lg:grid-cols-[300px_minmax(0,1fr)]">
                  <div class="min-w-0 border-b border-slate-100 lg:border-b-0 lg:border-r">
                    <div class="border-b border-slate-100 px-4 py-3">
                      <div class="text-sm font-semibold text-ink">{{ copy.stageListTitle }}</div>
                      <div class="mt-0.5 text-xs text-slate-400">{{ copy.stageListDescription }}</div>
                    </div>
                    <button
                      v-for="(stage, index) in stages"
                      :key="stageUlid(stage) || index"
                      class="w-full border-b border-slate-100 px-4 py-3 text-left transition-colors duration-150 last:border-b-0"
                      :class="selectedStageIndex === index ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                      type="button"
                      @click="selectedStageIndex = index"
                    >
                      <div class="text-sm font-medium text-ink">{{ stageName(stage) }}</div>
                      <div class="mt-0.5 text-xs text-slate-500">{{ copy.courseUnitCount(courseUnits(stage).length) }}</div>
                      <div class="tnum mt-1 break-all text-xs text-slate-400">ID: {{ stageUlid(stage) || "-" }}</div>
                      <span class="ui-badge mt-2" :class="stageBadgeClass(stageStatus(stage))">{{ statusLabel(stageStatus(stage), "stage") }}</span>
                    </button>
                    <div v-if="!stages.length" class="ui-empty">
                      <div class="ui-empty-icon"><Layers class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.noStages }}</p>
                    </div>
                  </div>
                  <div class="min-w-0 p-4 md:p-5">
                    <div v-if="selectedStage" class="grid gap-3 md:grid-cols-2">
                      <div v-for="entry in detailEntries('stage', stageRecord(selectedStage))" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ entry.label }}</div>
                        <div class="tnum mt-1 whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                      </div>
                    </div>
                    <div v-else class="ui-empty">
                      <div class="ui-empty-icon"><Layers class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.selectStage }}</p>
                    </div>
                  </div>
                </div>

                <!-- 课程单元 -->
                <div v-else-if="activeTab === 'units'" class="grid lg:grid-cols-[320px_minmax(0,1fr)]">
                  <div class="min-w-0 border-b border-slate-100 lg:border-b-0 lg:border-r">
                    <div class="border-b border-slate-100 px-4 py-3">
                      <div class="text-sm font-semibold text-ink">{{ copy.unitListTitle }}</div>
                      <div class="mt-0.5 text-xs text-slate-400">{{ copy.unitListDescription }}</div>
                    </div>
                    <button
                      v-for="item in units"
                      :key="item.key"
                      class="w-full border-b border-slate-100 px-4 py-3 text-left transition-colors duration-150 last:border-b-0"
                      :class="selectedUnitKey === item.key ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                      type="button"
                      @click="selectedUnitKey = item.key"
                    >
                      <div class="tnum break-all text-sm font-medium text-ink">{{ item.unit.course_unit_cc_ulid || item.unit.course_unit_ulid || copy.unitFallback(item.unitIndex + 1) }}</div>
                      <div class="mt-0.5 text-xs text-slate-500">{{ copy.parentStagePrefix }}{{ stageName(item.stage) }}</div>
                      <div class="tnum mt-1 break-all text-xs text-slate-400">ID: {{ courseUnitUlid(item.unit) || "-" }}</div>
                      <span class="ui-badge mt-2" :class="unitBadgeClass(courseUnitStatus(item.unit))">{{ statusLabel(courseUnitStatus(item.unit), "unit") }}</span>
                    </button>
                    <div v-if="!units.length" class="ui-empty">
                      <div class="ui-empty-icon"><BookOpen class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.noUnits }}</p>
                    </div>
                  </div>
                  <div class="min-w-0 space-y-4 p-4 md:p-5">
                    <template v-if="selectedUnit">
                      <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ copy.parentStage }}</div>
                        <div class="tnum mt-1 break-all text-sm text-slate-700">{{ stageName(selectedUnit.stage) }} · {{ stageUlid(selectedUnit.stage) || "-" }}</div>
                      </div>
                      <div class="grid gap-3 md:grid-cols-2">
                        <div v-for="entry in detailEntries('unit', selectedUnit.unit)" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="ui-label">{{ entry.label }}</div>
                          <div class="tnum mt-1 whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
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
                      <button
                        v-for="task in certificateTasks"
                        :key="certificateTaskUlid(task)"
                        class="w-full border-b border-slate-100 px-4 py-3 text-left transition-colors duration-150 last:border-b-0"
                        :class="certificateTaskUlid(selectedCertificateTask) === certificateTaskUlid(task) ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                        type="button"
                        @click="selectedCertificateTask = task; loadCertificateTaskDetail(certificateTaskUlid(task))"
                      >
                        <div class="tnum break-all text-sm font-medium text-ink">{{ task.degree_no || certificateTaskUlid(task) || copy.certificateTasks.taskFallback }}</div>
                        <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ certificateTaskUlid(task) || "-" }}</div>
                        <div class="mt-2 flex flex-wrap items-center gap-2">
                          <span class="ui-badge" :class="badgeClass(task.status)">{{ certificateTaskStatusLabel(task.status) }}</span>
                          <span class="tnum text-xs text-slate-400">{{ formatDate(String(task.created_at || "")) }}</span>
                        </div>
                      </button>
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
                        <p class="tnum mt-0.5 break-all text-xs text-slate-400">{{ certificateTaskUlid(selectedCertificateTask) || "-" }}</p>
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
                          <div class="tnum mt-1 whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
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

                <!-- 状态日志 -->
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
                      <button
                        v-for="log in logs"
                        :key="String(log.transition_ulid)"
                        class="w-full border-b border-slate-100 px-4 py-3 text-left transition-colors duration-150 last:border-b-0"
                        :class="selectedLog === log ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                        type="button"
                        @click="selectedLog = log; loadLogDetail(String(log.transition_ulid || ''))"
                      >
                        <div class="text-sm font-medium text-ink">{{ entityStatusLabel(log.entity_type, log.from_status) }} -> {{ entityStatusLabel(log.entity_type, log.to_status) }}</div>
                        <div class="tnum mt-0.5 break-all text-xs text-slate-500">{{ entityTypeLabel(log.entity_type) }} · {{ log.entity_ulid || "-" }}</div>
                        <div class="tnum mt-1 text-xs text-slate-400">{{ formatDate(String(log.created_at || "")) }}</div>
                      </button>
                      <div v-if="!logs.length" class="ui-empty">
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
                    <div v-if="logDetailLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loadingDetails }}
                    </div>
                    <div v-else-if="selectedLog" class="grid gap-3 md:grid-cols-2">
                      <div v-for="entry in detailEntries('log', asRecord((logDetail || selectedLog).summary || selectedLog))" :key="entry.key" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ entry.label }}</div>
                        <div class="tnum mt-1 whitespace-pre-wrap break-all text-sm text-slate-700">{{ entry.value }}</div>
                      </div>
                    </div>
                  </div>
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
