<script setup lang="ts">
import { AlertTriangle, Archive, ArrowUpRight, Boxes, ChevronDown, ChevronRight, Copy, CornerDownRight, Eye, Inbox, Loader2, Plus, RefreshCw, Save, Send, Trash2, UploadCloud, X } from "lucide-vue-next"
import { computed, onMounted, ref, watch, type Component } from "vue"
import { RouterLink } from "vue-router"
import { toast } from "vue-sonner"

import JsonPreview from "@/components/JsonPreview.vue"
import PricingEditor from "@/components/PricingEditor.vue"
import RowMenu from "@/components/RowMenu.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"
import { groupByLineage, lineageStem, type LineageGroup } from "@/lib/versionGroup"

type BundleForm = {
  bundle_ulid: string
  bundle_gpath: string
  name: string
  description: string
  items_json: string
  pricing_json: string
  thumbnail_object_key: string
  thumbnail_file_hash: string
}

type DetailTab = "summary" | "meta" | "pricing" | "schema" | "actions"
type Mode = "detail" | "create"
type BundleItemType = "pipeline" | "membership"
type CreateBundleItem = {
  key: number
  item_type: BundleItemType
  ref_ulid: string
}
type SummaryField = {
  label: string
  value: string
}
type DetailField = {
  key: string
  label: string
  value: unknown
}
type LinkedItemView = {
  type: string
  ref: string
}
type PriceRefView = {
  label: string
  priceId: string
  productId: string
}
type UnitPricingView = {
  unitId: string
  prices: PriceRefView[]
}
type UnlockPricingView = {
  targetId: string
  priceId: string
  productId: string
}
type PricingPreviewView = {
  units: UnitPricingView[]
  unlocks: UnlockPricingView[]
  packageCoupon: string
  memberships: number
  qualReviews: number
}
type TargetOption = {
  id: string
  title: string
  subtitle: string
}
type PricingSelectOption = {
  id: string
  label: string
  subtitle?: string
  durationMonths?: number
}

const emptyForm: BundleForm = {
  bundle_ulid: "",
  bundle_gpath: "",
  name: "",
  description: "",
  items_json: "[]",
  pricing_json: "{}",
  thumbnail_object_key: "",
  thumbnail_file_hash: "",
}

const bundles = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const form = ref<BundleForm>({ ...emptyForm })
const createItems = ref<CreateBundleItem[]>([])
const pipelineOptions = ref<JsonRecord[]>([])
const membershipOptions = ref<JsonRecord[]>([])
const linkedUnitOptions = ref<PricingSelectOption[]>([])
const targetOptionsLoading = ref(false)
const pricingTargetsLoading = ref(false)
const loading = ref(false)
const saving = ref(false)
const publishing = ref(false)
const deprecating = ref(false)
const deleting = ref(false)
const duplicating = ref(false)
const detailOpen = ref(false)
const statusFilter = ref("")
const offset = ref(0)
const total = ref(0)
const hasMore = ref(false)
const nextCursor = ref("")
const prevCursor = ref("")
const lastPage = ref(1)

const activeTab = ref<DetailTab>("summary")
const mode = ref<Mode>("detail")
const showDeleteConfirm = ref(false)
const replacementPipelineId = ref("")
const limit = 10
let nextCreateItemKey = 1
const { t } = useAdminLanguage()
const copy = computed(() => t.value.bundlesAdmin)
const common = computed(() => t.value.common)

const currentPage = computed(() => Math.floor(offset.value / limit) + 1)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / limit)))
const canPrev = computed(() => offset.value > 0)
const canNext = computed(() => hasMore.value)
const statusActionBusy = computed(() => publishing.value || deprecating.value || deleting.value || duplicating.value)
const selectedId = computed(() => selected.value ? bundleUlid(selected.value) : "")
const selectedStatusKey = computed(() => bundleStatusKey(selected.value))
const canCloneSelectedBundle = computed(() => !!selectedId.value)
const canPublishSelectedBundle = computed(() => !!selectedId.value && selectedStatusKey.value === "draft")
const canDeprecateSelectedBundle = computed(() => !!selectedId.value && selectedStatusKey.value === "published")
const canDeleteSelectedBundle = computed(() => !!selectedId.value && selectedStatusKey.value === "draft")
const statusActionCount = computed(() => [
  canCloneSelectedBundle.value,
  canPublishSelectedBundle.value,
  canDeprecateSelectedBundle.value,
  canDeleteSelectedBundle.value,
].filter(Boolean).length)

const statusChips = computed(() => [
  { value: "", label: copy.value.allStatus },
  { value: "Draft", label: copy.value.statusOptions.Draft },
  { value: "Active", label: copy.value.statusOptions.Active },
  { value: "Deprecated", label: copy.value.statusOptions.Deprecated },
])

// P4 版本族分组：纯前端 computed，不改任何请求。
const expandedStems = ref<Set<string>>(new Set())
const bundleGroups = computed(() => groupByLineage(bundles.value, lineageNameOf))

function lineageNameOf(bundle: JsonRecord) {
  const raw = String(pickFirst(bundle, ["name", "title"]) || "").trim()
  return raw || bundleUlid(bundle)
}

function bundleGroupTitle(group: LineageGroup<JsonRecord>) {
  return lineageStem(bundleName(group.primary)) || bundleName(group.primary)
}

function toggleStem(stem: string) {
  const next = new Set(expandedStems.value)
  if (next.has(stem)) next.delete(stem)
  else next.add(stem)
  expandedStems.value = next
}

function isDeprecatedBundle(bundle: JsonRecord) {
  return bundleStatusKey(bundle) === "deprecated"
}

function selectStatusChip(value: string) {
  if (statusFilter.value === value) return
  statusFilter.value = value
}

function rowMenuItems(bundle: JsonRecord) {
  const statusKey = bundleStatusKey(bundle)
  const items: { key: string; label: string; icon?: Component; danger?: boolean }[] = [
    { key: "detail", label: copy.value.viewDetails, icon: Eye },
    { key: "clone", label: copy.value.duplicateDraft, icon: Copy },
  ]
  if (statusKey === "draft") items.push({ key: "publish", label: copy.value.publish, icon: Send })
  if (statusKey === "published") items.push({ key: "deprecate", label: copy.value.deprecate, icon: Archive })
  if (statusKey === "draft") items.push({ key: "delete", label: copy.value.delete, icon: Trash2, danger: true })
  return items
}

async function onRowMenuSelect(bundle: JsonRecord, key: string) {
  if (key === "detail") {
    await selectBundle(bundle)
    return
  }
  await selectBundle(bundle, false)
  if (key === "clone") await duplicateBundle()
  else if (key === "publish") await publish()
  else if (key === "deprecate") await deprecate()
  else if (key === "delete") showDeleteConfirm.value = true
}

const createItemTypeOptions = computed(() => [
  { value: "pipeline" as const, label: copy.value.createItemTypes.pipeline },
  { value: "membership" as const, label: copy.value.createItemTypes.membership },
])
const replacementPipelineOptions = computed<TargetOption[]>(() => pipelineOptions.value.map(pipelineTargetOption).filter(hasTargetId))
const createItemsJson = computed(() => {
  return JSON.stringify(createItems.value.map((item) => ({
    item_type: item.item_type,
    ref_ulid: item.ref_ulid.trim(),
  })), null, 2)
})
const detailTabs = computed(() => [
  { key: "summary" as const, title: copy.value.tabs.summary, count: 0 },
  { key: "meta" as const, title: copy.value.tabs.meta, count: 0 },
  { key: "pricing" as const, title: copy.value.tabs.pricing, count: 0 },
  { key: "actions" as const, title: copy.value.tabs.actions, count: statusActionCount.value },
])
const summaryFields = computed<SummaryField[]>(() => {
  const bundle = selected.value
  if (!bundle) return []
  return [
    { label: copy.value.summary.version, value: String(bundle.version ?? "-") },
  ]
})
const linkedItemsPreview = computed<LinkedItemView[]>(() => {
  const parsed = parseJsonSilently(form.value.items_json)
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    .map((item) => ({
      type: String(pickFirst(item, ["item_type", "type"]) || "-"),
      ref: String(pickFirst(item, ["ref_ulid", "ref_id", "ulid", "id"]) || "-"),
    }))
})
const currentPipelineRefs = computed(() => pipelineRefsFromItemsJson(form.value.items_json))
const currentPipelineRef = computed(() => currentPipelineRefs.value[0] || "")
const currentMembershipRefs = computed(() => membershipRefsFromItemsJson(form.value.items_json))
const linkedPipelinePricingOptions = computed<PricingSelectOption[]>(() => currentPipelineRefs.value.map((id) => {
  const target = pipelineOptions.value.find((item) => pipelineTargetOption(item).id === id)
  const option = target ? pipelineTargetOption(target) : null
  return {
    id,
    label: option?.title || id,
    subtitle: option?.subtitle || id,
  }
}))
const linkedMembershipPricingOptions = computed<PricingSelectOption[]>(() => currentMembershipRefs.value.map((id) => {
  const target = membershipOptions.value.find((item) => membershipTargetOption(item).id === id)
  const option = target ? membershipTargetOption(target) : null
  return {
    id,
    label: option?.title || id,
    subtitle: option?.subtitle || id,
    durationMonths: Number(pickFirst(target || {}, ["duration_in_months", "duration_months"])) || 0,
  }
}))
const pricingPreview = computed<PricingPreviewView | null>(() => {
  const parsed = asRecord(parseJsonSilently(form.value.pricing_json))
  if (!parsed) return null
  const units = Array.isArray(parsed.units)
    ? parsed.units.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)).map((unit) => {
      const prices = [
        priceRef(copy.value.pricingPreview.access, unit.access),
        priceRef(copy.value.pricingPreview.retake, unit.retake),
        priceRef(copy.value.pricingPreview.exemption, unit.exemption),
      ].filter((item): item is PriceRefView => !!item)
      return {
        unitId: String(unit.unit_id || "-"),
        prices,
      }
    })
    : []
  const unlocks = Object.entries(asRecord(parsed.unlocks) || {}).map(([targetId, value]) => {
    const ref = asRecord(value)
    return {
      targetId,
      priceId: String(ref?.stripe_price_id || "-"),
      productId: String(ref?.stripe_product_id || "-"),
    }
  })
  return {
    units,
    unlocks,
    packageCoupon: String(parsed.package_coupon || "-"),
    memberships: Array.isArray(parsed.memberships) ? parsed.memberships.length : 0,
    qualReviews: Array.isArray(parsed.qual_reviews) ? parsed.qual_reviews.length : 0,
  }
})
const selectedFields = computed<DetailField[]>(() => {
  if (!selected.value) return []
  return Object.entries(selected.value)
    .filter(([key]) => !["version", "items_json", "pricing_json"].includes(key))
    .map(([key, value]) => ({
      key,
      label: copy.value.fieldLabels[key as keyof typeof copy.value.fieldLabels] || key.replaceAll("_", " "),
      value,
    }))
})

function bundleUlid(bundle: JsonRecord | null | undefined) {
  return String(pickFirst(bundle || {}, ["bundle_ulid", "bundle_id"]) || "")
}

function bundleName(bundle: JsonRecord | null | undefined) {
  return String(pickFirst(bundle || {}, ["name", "title"]) || copy.value.unnamed)
}

function bundleStatus(bundle: JsonRecord | null | undefined) {
  return pickFirst(bundle || {}, ["status", "raw_status"])
}

function bundleStatusKey(bundle: JsonRecord | null | undefined) {
  const normalized = String(bundleStatus(bundle) || "").trim().toLowerCase()
  if (normalized === "active" || normalized === "published") return "published"
  if (normalized === "deprecated" || normalized === "deprecate") return "deprecated"
  if (normalized === "draft" || normalized === "inactive") return "draft"
  return normalized || "draft"
}

function bundleStatusLabel(bundle: JsonRecord | null | undefined) {
  const key = bundleStatusKey(bundle)
  return copy.value.statusLabels[key as keyof typeof copy.value.statusLabels] || String(bundleStatus(bundle) || "-")
}

function bundleStatusBadgeValue(bundle: JsonRecord | null | undefined) {
  const key = bundleStatusKey(bundle)
  if (key === "published") return "COMPLETED"
  if (key === "deprecated") return "DEPRECATED"
  return "PENDING"
}

function normalizeItemType(value: unknown) {
  return String(value || "").trim().toLowerCase().replace(/-/g, "_")
}

function linkedItemTypeLabel(value: unknown) {
  const type = normalizeItemType(value)
  if (type.includes("pipeline")) return copy.value.createItemTypes.pipeline
  if (type.includes("membership")) return copy.value.createItemTypes.membership
  return String(value || "-")
}

function itemReference(record: JsonRecord) {
  return String(pickFirst(record, ["ref_ulid", "ref_id", "ulid", "id", "item_id", "pipeline_id", "pipeline_cc_ulid", "membership_id"]) || "").trim()
}

function isPipelineItem(record: JsonRecord) {
  const type = normalizeItemType(pickFirst(record, ["item_type", "type", "itemType", "kind"]))
  return type.includes("pipeline") || !!String(pickFirst(record, ["pipeline_id", "pipeline_cc_ulid"]) || "").trim()
}

function isMembershipItem(record: JsonRecord) {
  const type = normalizeItemType(pickFirst(record, ["item_type", "type", "itemType", "kind"]))
  return type.includes("membership") || !!String(pickFirst(record, ["membership_id", "membership_ulid"]) || "").trim()
}

function pipelineRefsFromItemsJson(value: string) {
  const parsed = parseJsonSilently(value)
  const items = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? [parsed] : []
  const refs = new Set<string>()
  for (const item of items) {
    const record = asRecord(item)
    if (!record || !isPipelineItem(record)) continue
    const ref = itemReference(record)
    if (ref) refs.add(ref)
  }
  return Array.from(refs)
}

function membershipRefsFromItemsJson(value: string) {
  const parsed = parseJsonSilently(value)
  const items = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? [parsed] : []
  const refs = new Set<string>()
  for (const item of items) {
    const record = asRecord(item)
    if (!record || !isMembershipItem(record)) continue
    const ref = itemReference(record)
    if (ref) refs.add(ref)
  }
  return Array.from(refs)
}

function pipelineConfigRecord(value: unknown) {
  const record = asRecord(value)
  if (!record) return null
  const pipeline = asRecord(record.pipeline)
  if (pipeline) return asRecord(pipeline.config) || pipeline
  return asRecord(record.config) || record
}

function pipelineUnitIds(value: unknown) {
  const config = pipelineConfigRecord(value)
  const stages = Array.isArray(config?.stages) ? config.stages : []
  const unitIds: string[] = []
  for (const stage of stages) {
    const stageRecord = asRecord(stage)
    if (!Array.isArray(stageRecord?.units)) continue
    for (const item of stageRecord.units) {
      const unit = asRecord(item)
      const unitId = String(pickFirst(unit || {}, ["unit_ulid", "unit_id"]) || "").trim()
      if (unitId) unitIds.push(unitId)
    }
  }
  return unitIds
}

function bundlePipelineRefs(bundle: JsonRecord | null | undefined) {
  const direct = String(pickFirst(bundle || {}, ["pipeline_id", "pipeline_cc_ulid"]) || "").trim()
  const refs = pipelineRefsFromItemsJson(String(bundle?.items_json || ""))
  if (direct && !refs.includes(direct)) refs.unshift(direct)
  return refs
}

function bundleMembershipRefs(bundle: JsonRecord | null | undefined) {
  const direct = String(pickFirst(bundle || {}, ["membership_id", "membership_ulid"]) || "").trim()
  const refs = membershipRefsFromItemsJson(String(bundle?.items_json || ""))
  if (direct && !refs.includes(direct)) refs.unshift(direct)
  return refs
}

function linkedPipelineTarget(id: string) {
  return pipelineOptions.value.find((item) => pipelineTargetOption(item).id === id) || null
}

// P1 实体链接：仅当已加载的认证配置里能找到分类数据时，才渲染跳 /pipelines?category= 的活链接。
function pipelineCategoryFor(id: string) {
  const target = linkedPipelineTarget(id)
  return String(pickFirst(target || {}, ["category_tips"]) || "").trim()
}

function pipelineTitleFor(id: string) {
  const target = linkedPipelineTarget(id)
  return target ? pipelineTargetOption(target).title : ""
}

function isPipelineTypeValue(value: unknown) {
  return normalizeItemType(value).includes("pipeline")
}

const detailIdKeys = ["bundle_ulid", "bundle_id", "thumbnail_object_key", "thumbnail_file_hash"]

function isIdField(key: string) {
  return detailIdKeys.includes(key)
}

function displayPrice(bundle: JsonRecord | null | undefined) {
  const currency = String(bundle?.display_currency || "")
  const min = Number(bundle?.display_amount_min || 0) / 100
  const max = Number(bundle?.display_amount_max || 0) / 100
  if (!currency || (!min && !max)) return "-"
  if (min === max) return `${currency} ${min.toFixed(2)}`
  return `${currency} ${min.toFixed(2)} - ${max.toFixed(2)}`
}

function targetStatusText(target: JsonRecord | null | undefined) {
  return String(pickFirst(target || {}, ["status", "raw_status", "runtime_status"]) || "")
}

function targetVersionText(target: JsonRecord | null | undefined) {
  const version = pickFirst(target || {}, ["version", "revision"])
  return version === undefined || version === null || version === "" ? "" : `v${version}`
}

function targetUsable(target: JsonRecord | null | undefined) {
  const status = targetStatusText(target).toLowerCase()
  return !status.includes("deprecated") && !status.includes("deleted")
}

function hasTargetId(option: TargetOption) {
  return !!option.id
}

function targetSubtitle(parts: string[]) {
  return parts.filter(Boolean).join(" · ")
}

function pipelineTargetOption(target: JsonRecord): TargetOption {
  const id = String(pickFirst(target, ["pipeline_ulid", "pipeline_id"]) || "")
  const title = String(pickFirst(target, ["name", "title", "category_tips"]) || id || copy.value.unnamedTarget)
  return {
    id,
    title,
    subtitle: targetSubtitle([String(pickFirst(target, ["category_tips", "program"]) || ""), targetVersionText(target), targetStatusText(target), id]),
  }
}

function membershipTargetOption(target: JsonRecord): TargetOption {
  const id = String(pickFirst(target, ["membership_ulid", "membership_id"]) || "")
  const title = String(pickFirst(target, ["name", "title", "membership_gpath"]) || id || copy.value.unnamedTarget)
  return {
    id,
    title,
    subtitle: targetSubtitle([String(pickFirst(target, ["membership_gpath", "level", "tier"]) || ""), targetVersionText(target), targetStatusText(target), id]),
  }
}

function createTargetOptions(itemType: BundleItemType) {
  if (itemType === "membership") return membershipOptions.value.map(membershipTargetOption).filter(hasTargetId)
  return pipelineOptions.value.map(pipelineTargetOption).filter(hasTargetId)
}

function selectedCreateTarget(item: CreateBundleItem) {
  return createTargetOptions(item.item_type).find((option) => option.id === item.ref_ulid) || null
}

function createBundleItem(itemType: BundleItemType = "pipeline"): CreateBundleItem {
  const item = {
    key: nextCreateItemKey,
    item_type: itemType,
    ref_ulid: "",
  }
  nextCreateItemKey += 1
  return item
}

function addCreateItem() {
  if (createItems.value.length >= 2) return
  const itemType: BundleItemType = createItems.value.some((item) => item.item_type === "pipeline") ? "membership" : "pipeline"
  createItems.value.push(createBundleItem(itemType))
}

function removeCreateItem(index: number) {
  if (createItems.value.length <= 1) return
  createItems.value.splice(index, 1)
}

function changeCreateItemType(item: CreateBundleItem) {
  item.ref_ulid = ""
}

function createItemTypeDisabled(item: CreateBundleItem, itemType: BundleItemType) {
  return createItems.value.some((candidate) => candidate.key !== item.key && candidate.item_type === itemType)
}

function isStructuredValue(value: unknown) {
  return Array.isArray(value) || (!!value && typeof value === "object")
}

function jsonText(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2)
}

function detailFieldText(key: string, value: unknown) {
  if (key === "status" || key === "raw_status") return bundleStatusLabel({ [key]: value } as JsonRecord)
  if (key.endsWith("_at")) return formatDate(String(value || "")) || "-"
  const text = String(value ?? "").trim()
  return text || "-"
}

function parseJsonSilently(value: string) {
  try {
    return JSON.parse(value || "")
  } catch {
    return null
  }
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null
}

function priceRef(label: string, value: unknown): PriceRefView | null {
  const ref = asRecord(value)
  if (!ref) return null
  return {
    label,
    priceId: String(ref.stripe_price_id || "-"),
    productId: String(ref.stripe_product_id || "-"),
  }
}

function parseJson(value: string, field: string) {
  try {
    return JSON.parse(value || "")
  } catch {
    toast.error(copy.value.jsonInvalid(field))
    return null
  }
}

function isBlank(value: unknown) {
  return String(value ?? "").trim() === ""
}

function validateItemsJson() {
  const parsed = parseJson(form.value.items_json, "items_json")
  if (parsed === null) return false
  if (!Array.isArray(parsed) || parsed.length === 0) {
    toast.error(copy.value.toasts.itemsRequired)
    return false
  }

  const seen = new Set<string>()
  let pipelineCount = 0
  let membershipCount = 0
  for (const [index, item] of parsed.entries()) {
    const record = asRecord(item)
    if (!record || isBlank(record.item_type) || isBlank(record.ref_ulid)) {
      toast.error(copy.value.toasts.itemRequired(index + 1))
      return false
    }
    const itemType = normalizeItemType(record.item_type)
    const ref = String(record.ref_ulid).trim()
    if (itemType !== "pipeline" && itemType !== "membership") {
      toast.error(copy.value.toasts.itemTypeUnsupported(index + 1))
      return false
    }
    if (itemType === "pipeline") pipelineCount += 1
    if (itemType === "membership") membershipCount += 1
    const key = `${itemType}:${ref}`
    if (seen.has(key)) {
      toast.error(copy.value.toasts.itemDuplicate(index + 1))
      return false
    }
    seen.add(key)
  }
  if (pipelineCount > 1) {
    toast.error(copy.value.toasts.pipelineLimit)
    return false
  }
  if (membershipCount > 1) {
    toast.error(copy.value.toasts.membershipLimit)
    return false
  }
  return true
}

function validatePriceObject(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return true
  const record = asRecord(value)
  if (!record || isBlank(record.stripe_price_id) || isBlank(record.stripe_product_id)) {
    toast.error(copy.value.toasts.priceRefRequired(label))
    return false
  }
  return true
}

function validatePricingJson() {
  const parsed = parseJson(form.value.pricing_json, "pricing_json")
  if (parsed === null) return false
  const pricing = asRecord(parsed)
  if (!pricing) {
    toast.error(copy.value.toasts.pricingObjectRequired)
    return false
  }

  if (Array.isArray(pricing.units)) {
    for (const [index, value] of pricing.units.entries()) {
      const unit = asRecord(value)
      if (!unit || isBlank(unit.unit_id)) {
        toast.error(copy.value.toasts.unitIdRequired(index + 1))
        return false
      }
      if (!validatePriceObject(unit.access, copy.value.pricingPreview.access)) return false
      if (!validatePriceObject(unit.retake, copy.value.pricingPreview.retake)) return false
      if (!validatePriceObject(unit.exemption, copy.value.pricingPreview.exemption)) return false
    }
  }

  const unlocks = asRecord(pricing.unlocks)
  if (unlocks) {
    for (const [targetId, value] of Object.entries(unlocks)) {
      if (isBlank(targetId)) {
        toast.error(copy.value.toasts.unlockTargetRequired)
        return false
      }
      if (!currentPipelineRefs.value.includes(targetId)) {
        toast.error(copy.value.toasts.unlockTargetNotLinked(targetId))
        return false
      }
      if (!validatePriceObject(value, copy.value.toasts.unlockPriceLabel(targetId))) return false
    }
  }

  if (Array.isArray(pricing.memberships)) {
    if (pricing.memberships.length > 1) {
      toast.error(copy.value.toasts.membershipPricingLimit)
      return false
    }
    for (const [index, value] of pricing.memberships.entries()) {
      const membership = asRecord(value)
      if (!membership || isBlank(membership.membership_id) || Number(membership.duration_months) < 1) {
        toast.error(copy.value.toasts.membershipPricingRequired(index + 1))
        return false
      }
      if (!currentMembershipRefs.value.includes(String(membership.membership_id).trim())) {
        toast.error(copy.value.toasts.membershipPricingNotLinked(index + 1))
        return false
      }
      if (!validatePriceObject(membership, copy.value.toasts.membershipPriceLabel(index + 1))) return false
    }
  }

  if (Array.isArray(pricing.qual_reviews)) {
    for (const [index, value] of pricing.qual_reviews.entries()) {
      const review = asRecord(value)
      if (!review || isBlank(review.qual_id)) {
        toast.error(copy.value.toasts.qualReviewRequired(index + 1))
        return false
      }
      if (!validatePriceObject(review, copy.value.toasts.qualReviewPriceLabel(index + 1))) return false
    }
  }

  return true
}

function validateStructureJson() {
  return validateItemsJson() && validatePricingJson()
}

function formFromBundle(bundle: JsonRecord | null): BundleForm {
  if (!bundle) return { ...emptyForm }
  return {
    bundle_ulid: String(bundle.bundle_ulid || bundle.bundle_id || ""),
    bundle_gpath: String(bundle.bundle_gpath || ""),
    name: String(bundle.name || ""),
    description: String(bundle.description || ""),
    items_json: String(bundle.items_json || "[]"),
    pricing_json: String(bundle.pricing_json || "{}"),
    thumbnail_object_key: String(bundle.thumbnail_object_key || ""),
    thumbnail_file_hash: String(bundle.thumbnail_file_hash || ""),
  }
}

async function load() {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page_size: String(limit),
    })

    let cursor = ""

    if (currentPage.value > lastPage.value) {

      cursor = nextCursor.value

    } else if (currentPage.value < lastPage.value) {

      cursor = prevCursor.value


    }

    

    if (cursor) params.set("cursor", cursor)


    if (statusFilter.value) params.set("status", statusFilter.value)
    const data = await apiClient<JsonRecord>(`/api/mall/bundles?${params}`)
    total.value = Number(data.total) || 0
    const list = Array.isArray(data.bundles) ? data.bundles : []

    bundles.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    total.value = Number(data.total || 0)
    const isBackward = currentPage.value < lastPage.value
    hasMore.value = isBackward ? true : Boolean(data.has_more)
    lastPage.value = currentPage.value
nextCursor.value = String(data.next_cursor || "")
    prevCursor.value = String(data?.prev_cursor || "")

    lastPage.value = currentPage.value
    if (!selected.value && bundles.value.length) {
      await selectBundle(bundles.value[0], false)
    }
  } catch (err) {
    console.error(err)
    bundles.value = []
    total.value = 0
    hasMore.value = false
    nextCursor.value = ""
    toast.error(copy.value.toasts.loadFailed)
  } finally {
    loading.value = false
  }
}

function prevPage() {
  offset.value = Math.max(0, offset.value - limit)
}

function nextPage() {
  if (!canNext.value) return
  offset.value += limit
}

function recordList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)) : []
}

async function loadCreateTargetOptions() {
  targetOptionsLoading.value = true
  const failures: string[] = []
  const loadRecords = async (label: string, request: Promise<JsonRecord>, keys: string[]) => {
    try {
      const data = await request
      for (const key of keys) {
        const list = recordList(data[key])
        if (list.length) return list
      }
      return []
    } catch (err) {
      console.error(err)
      failures.push(label)
      return []
    }
  }
  try {
    const [pipelines, memberships] = await Promise.all([
      loadRecords("pipelines", apiClient<JsonRecord>("/api/pipelines?page_size=100&only_current=true"), ["pipelines", "items"]),
      loadRecords("memberships", apiClient<JsonRecord>("/api/memberships?page=1&page_size=100"), ["memberships", "membership_configs", "items"]),
    ])
    pipelineOptions.value = pipelines.filter(targetUsable)
    membershipOptions.value = memberships.filter(targetUsable)
  } finally {
    if (failures.length) {
      console.warn("Some product target options failed to load", failures)
      toast.error(copy.value.toasts.targetOptionsLoadFailed)
    }
    targetOptionsLoading.value = false
  }
}

async function loadPricingTargets() {
  const pipelineRefs = currentPipelineRefs.value
  linkedUnitOptions.value = []
  if (!pipelineRefs.length) return

  pricingTargetsLoading.value = true
  try {
    const results = await Promise.allSettled(
      pipelineRefs.map((pipelineId) => apiClient<JsonRecord>(`/api/pipelines/${encodeURIComponent(pipelineId)}`)),
    )
    const options: PricingSelectOption[] = []
    results.forEach((result, index) => {
      if (result.status !== "fulfilled") {
        console.error("Failed to load linked pipeline pricing targets", result.reason)
        return
      }
      const pipelineId = pipelineRefs[index]
      const pipelineTarget = pipelineOptions.value.find((item) => pipelineTargetOption(item).id === pipelineId)
      const pipelineLabel = pipelineTarget ? pipelineTargetOption(pipelineTarget).title : pipelineId
      for (const unitId of pipelineUnitIds(result.value)) {
        options.push({
          id: unitId,
          label: `${pipelineLabel} · ${unitId}`,
          subtitle: pipelineId,
        })
      }
    })
    linkedUnitOptions.value = options
  } finally {
    pricingTargetsLoading.value = false
  }
}

async function selectBundle(bundle: JsonRecord, open = true) {
  const id = bundleUlid(bundle)
  selected.value = bundle
  detailOpen.value = open
  mode.value = "detail"
  activeTab.value = "summary"
  showDeleteConfirm.value = false
  replacementPipelineId.value = ""
  form.value = formFromBundle(bundle)
  if (!id) return
  try {
    const detail = await apiClient<JsonRecord>(`/api/mall/bundles/${encodeURIComponent(id)}`)
    const actualBundle = (detail.bundle && typeof detail.bundle === "object" ? detail.bundle : detail) as JsonRecord
    selected.value = actualBundle
    form.value = formFromBundle(actualBundle)
  } catch {
    form.value = formFromBundle(bundle)
  }
}

function newBundle() {
  selected.value = null
  detailOpen.value = true
  mode.value = "create"
  activeTab.value = "meta"
  showDeleteConfirm.value = false
  createItems.value = [createBundleItem()]
  form.value = { ...emptyForm }
  void loadCreateTargetOptions()
}

function closeDetail() {
  detailOpen.value = false
  if (mode.value === "create") mode.value = "detail"
}

const uploadingThumbnail = ref(false)
const thumbnailFileInput = ref<HTMLInputElement | null>(null)

watch(() => form.value.name, (newName, oldName) => {
  if (mode.value !== "create") return
  const generatePath = (t: string) => t ? `/bundle/${t.trim().toLowerCase().replace(/\s+/g, '_')}` : ''
  const newPath = generatePath(newName)
  const oldPath = generatePath(oldName)
  
  if (!form.value.bundle_gpath || form.value.bundle_gpath === oldPath) {
    form.value.bundle_gpath = newPath
  }
})

async function handleThumbnailUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!form.value.bundle_ulid) {
    if (mode.value === "create") {
      await createBundle()
      if (!form.value.bundle_ulid) {
        if (thumbnailFileInput.value) thumbnailFileInput.value.value = ""
        return
      }
    } else {
      toast.error("状态错误，请先刷新页面")
      if (thumbnailFileInput.value) thumbnailFileInput.value.value = ""
      return
    }
  }

  uploadingThumbnail.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      bundle_ulid: form.value.bundle_ulid,
      file_name: file.name,
      content_type: file.type || "application/octet-stream",
      file_hash: hashHex,
    }
    const uploadUrlRes = await apiClient<JsonRecord>(`/api/mall/bundles/upload-url`, {
      method: "POST",
      body: JSON.stringify(uploadUrlReq),
    })

    const uploadUrl = String(uploadUrlRes.upload_url || "")
    const objectKey = String(uploadUrlRes.object_key || "")
    if (!uploadUrl || !objectKey) throw new Error("Invalid upload URL response")

    const uploadRes = await fetch(uploadUrl, {
      method: "PUT",
      body: file,
      headers: uploadUrlRes.signed_headers as Record<string, string> || {},
    })

    if (!uploadRes.ok) {
      throw new Error(`Upload failed with status ${uploadRes.status}`)
    }

    form.value.thumbnail_object_key = objectKey
    form.value.thumbnail_file_hash = hashHex
    toast.success("上传成功")
  } catch (err: any) {
    console.error(err)
    toast.error(apiErrorMessage(err, "上传失败"))
  } finally {
    uploadingThumbnail.value = false
    if (thumbnailFileInput.value) thumbnailFileInput.value.value = ""
  }
}

async function createBundle() {
  form.value.items_json = createItemsJson.value
  if (!form.value.bundle_gpath.trim() || !form.value.name.trim()) {
    toast.error(copy.value.toasts.createRequired)
    return
  }
  if (!createItems.value.length || createItems.value.some((item) => !item.ref_ulid.trim())) {
    toast.error(copy.value.toasts.targetRequired)
    return
  }
  if (!validateStructureJson()) return

  saving.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/mall/bundles", {
      method: "POST",
      body: JSON.stringify({
        bundle_gpath: form.value.bundle_gpath.trim(),
        name: form.value.name.trim(),
        description: form.value.description.trim(),
        items_json: form.value.items_json.trim(),
        pricing_json: form.value.pricing_json.trim(),
        thumbnail_object_key: form.value.thumbnail_object_key.trim(),
        thumbnail_file_hash: form.value.thumbnail_file_hash.trim(),
      }),
    })
    toast.success(copy.value.toasts.created)
    await load()
    const id = String(pickFirst(data, ["bundle_ulid", "bundle_id"]) || "")
    const created = bundles.value.find((item) => bundleUlid(item) === id)
    if (created) await selectBundle(created)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.createFailed))
  } finally {
    saving.value = false
  }
}

async function saveMeta() {
  if (!selectedId.value) return
  saving.value = true
  try {
    await apiClient(`/api/mall/bundles/${encodeURIComponent(selectedId.value)}/meta`, {
      method: "PUT",
      body: JSON.stringify({
        name: form.value.name.trim(),
        description: form.value.description.trim(),
        thumbnail_object_key: form.value.thumbnail_object_key.trim(),
        thumbnail_file_hash: form.value.thumbnail_file_hash.trim(),
      }),
    })
    toast.success(copy.value.toasts.metaSaved)
    await load()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.saveFailed))
  } finally {
    saving.value = false
  }
}

async function persistPricing(showToast = true) {
  if (!selectedId.value) return
  saving.value = true
  try {
    const bundleId = selectedId.value
    const data = await apiClient<JsonRecord>("/api/mall/bundles/pricing", {
      method: "PUT",
      body: JSON.stringify({
        bundle_ulid: bundleId,
        items_json: form.value.items_json.trim(),
        pricing_json: form.value.pricing_json.trim(),
      }),
    })
    const actualBundle = (data.bundle && typeof data.bundle === "object" ? data.bundle : data) as JsonRecord
    selected.value = actualBundle
    form.value = formFromBundle(actualBundle)
    await syncBundleDisplayPricing(bundleId)
    await load()
    await refreshSelectedBundleDetail(bundleId)
    if (showToast) toast.success(copy.value.toasts.pricingSaved)
    return true
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.saveFailed))
    return false
  } finally {
    saving.value = false
  }
}

async function savePricing() {
  if (!selectedId.value) return
  if (!validateStructureJson()) return
  await persistPricing()
}

async function duplicateBundle() {
  if (!selected.value || !canCloneSelectedBundle.value || statusActionBusy.value) return
  duplicating.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/mall/bundles/${encodeURIComponent(selectedId.value)}/duplicate`, {
      method: "POST",
      body: JSON.stringify({ name: copy.value.duplicateName(bundleName(selected.value)) }),
    })
    toast.success(copy.value.toasts.duplicated)
    await load()
    const actualBundle = (data.bundle && typeof data.bundle === "object" ? data.bundle : data) as JsonRecord
    const id = String(pickFirst(actualBundle, ["bundle_ulid", "bundle_id"]) || "")
    const created = bundles.value.find((item) => bundleUlid(item) === id) || actualBundle
    await selectBundle(created)
    activeTab.value = "pricing"
    await loadCreateTargetOptions()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.duplicateFailed))
  } finally {
    duplicating.value = false
  }
}

async function replacePipelineBindingInForm() {
  const fromId = currentPipelineRef.value.trim()
  const toId = replacementPipelineId.value.trim()
  if (!fromId || !toId) {
    toast.error(copy.value.toasts.relinkRequiresTarget)
    return false
  }
  if (fromId === toId) {
    toast.error(copy.value.toasts.relinkNoChange)
    return false
  }

  const items = parseJson(form.value.items_json, "items_json")
  const pricing = parseJson(form.value.pricing_json, "pricing_json")
  if (!Array.isArray(items) || pricing === null) {
    toast.error(copy.value.toasts.relinkInvalidJson)
    return false
  }
  const pricingRecord = asRecord(pricing)
  if (!pricingRecord) {
    toast.error(copy.value.toasts.relinkInvalidJson)
    return false
  }

  saving.value = true
  try {
    let changed = false
    const refKeys = ["ref_ulid", "ref_id", "ulid", "id", "item_id", "pipeline_id", "pipeline_cc_ulid"]
    for (const item of items) {
      const record = asRecord(item)
      if (!record) continue
      if (!isPipelineItem(record) && !refKeys.some((key) => String(record[key] || "").trim() === fromId)) continue
      for (const key of refKeys) {
        if (String(record[key] || "").trim() === fromId) {
          record[key] = toId
          changed = true
        }
      }
    }

    const unlocks = asRecord(pricingRecord.unlocks)
    if (unlocks && Object.prototype.hasOwnProperty.call(unlocks, fromId)) {
      if (!Object.prototype.hasOwnProperty.call(unlocks, toId)) {
        unlocks[toId] = unlocks[fromId]
      }
      delete unlocks[fromId]
      pricingRecord.unlocks = unlocks
      changed = true
    }

    if (Array.isArray(pricingRecord.units) && pricingRecord.units.length > 0) {
      try {
        const [oldRes, newRes] = await Promise.all([
          apiClient<JsonRecord>(`/api/pipelines/${fromId}`),
          apiClient<JsonRecord>(`/api/pipelines/${toId}`)
        ])
        const oldUnits = pipelineUnitIds(oldRes)
        const newUnits = pipelineUnitIds(newRes)
        
        if (oldUnits.length > 0 && newUnits.length > 0) {
          const mapping = new Map<string, string>()
          for (let i = 0; i < Math.min(oldUnits.length, newUnits.length); i++) {
            mapping.set(oldUnits[i], newUnits[i])
          }
          for (const value of pricingRecord.units) {
            const u = asRecord(value)
            if (u && typeof u.unit_id === "string" && mapping.has(u.unit_id)) {
              u.unit_id = mapping.get(u.unit_id)
              changed = true
            }
          }
        } else {
          toast.error(copy.value.toasts.relinkUnitMapFailed)
          return false
        }
      } catch (err) {
        console.error("Failed to auto-map units:", err)
        toast.error(copy.value.toasts.relinkUnitMapFailed)
        return false
      }
    }

    if (!changed) {
      toast.error(copy.value.toasts.relinkNoChange)
      return false
    }

    form.value.items_json = JSON.stringify(items, null, 2)
    form.value.pricing_json = JSON.stringify(pricingRecord, null, 2)
    return true
  } finally {
    saving.value = false
  }
}

async function replaceAndSavePipelineBinding() {
  if (!await replacePipelineBindingInForm()) return
  await savePricing()
}

async function publish() {
  if (!canPublishSelectedBundle.value || statusActionBusy.value) return
  if (!validateStructureJson()) return
  publishing.value = true
  try {
    await apiClient(`/api/mall/bundles/${encodeURIComponent(selectedId.value)}/publish`, { method: "POST" })
    toast.success(copy.value.toasts.published)
    await load()
    await refreshSelectedBundleDetail()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.publishFailed))
  } finally {
    publishing.value = false
  }
}

async function deprecate() {
  if (!canDeprecateSelectedBundle.value || statusActionBusy.value) return
  deprecating.value = true
  try {
    await apiClient(`/api/mall/bundles/${encodeURIComponent(selectedId.value)}/deprecate`, { method: "POST" })
    toast.success(copy.value.toasts.deprecated)
    await load()
    await refreshSelectedBundleDetail()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.deprecateFailed))
  } finally {
    deprecating.value = false
  }
}

async function removeBundle() {
  if (!canDeleteSelectedBundle.value || statusActionBusy.value) {
    showDeleteConfirm.value = false
    return
  }
  deleting.value = true
  try {
    await apiClient(`/api/mall/bundles/${encodeURIComponent(selectedId.value)}`, { method: "DELETE" })
    toast.success(copy.value.toasts.deleted)
    selected.value = null
    detailOpen.value = false
    form.value = { ...emptyForm }
    showDeleteConfirm.value = false
    await load()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.deleteFailed))
  } finally {
    deleting.value = false
  }
}

async function refreshSelectedBundleDetail(bundleId = selectedId.value) {
  if (!bundleId) return
  try {
    const detail = await apiClient<JsonRecord>(`/api/mall/bundles/${encodeURIComponent(bundleId)}`)
    const actualBundle = (detail.bundle && typeof detail.bundle === "object" ? detail.bundle : detail) as JsonRecord
    selected.value = actualBundle
    form.value = formFromBundle(actualBundle)
  } catch (err) {
    console.error(err)
  }
}

async function syncBundleDisplayPricing(bundleId = selectedId.value) {
  await apiClient("/api/mall/bundles/sync-display-pricing", {
    method: "POST",
    body: JSON.stringify({ bundle_ulid: bundleId || undefined }),
  })
}

async function syncDisplayPricing() {
  await syncBundleDisplayPricing()
  toast.success(copy.value.toasts.displayPricingSynced)
  await load()
  await refreshSelectedBundleDetail()
}



watch(statusFilter, () => {
  selected.value = null
  lastPage.value = 1

  prevCursor.value = ""
  nextCursor.value = ""
  hasMore.value = false
  if (offset.value !== 0) {
    offset.value = 0
    return
  }
  void load()
})
watch(offset, () => {
  selected.value = null
  void load()
})
watch(createItemsJson, (value) => {
  if (mode.value === "create") form.value.items_json = value
})
watch(activeTab, (tab) => {
  if (tab !== "pricing") return
  void loadCreateTargetOptions().then(loadPricingTargets)
})
watch(() => form.value.items_json, () => {
  if (mode.value === "detail" && activeTab.value === "pricing") void loadPricingTargets()
})
onMounted(() => {
  void load()
  // 预取可关联认证配置（既有 API），用于列表/详情里的「绑定认证」实体链接分类数据。
  void loadCreateTargetOptions()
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
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="syncDisplayPricing">
            <RefreshCw class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.syncDisplayPricing }}</span>
          </button>
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="load">
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="newBundle">
            <Plus class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.newBundle }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 flex-wrap items-center gap-3">
              <div class="min-w-0">
                <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
                <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
              </div>
              <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.totalText(total) }}</span>
            </div>
          </div>
          <div class="mt-4 flex flex-wrap items-center gap-2" role="tablist">
            <button
              v-for="chip in statusChips"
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
        </div>
        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <template v-else>
          <div v-if="bundles.length" class="hidden grid-cols-[minmax(0,1fr)_110px_170px_120px] gap-4 border-b border-slate-200/70 bg-slate-50 px-5 py-3 text-xs font-medium text-slate-500 md:grid">
            <span>{{ copy.columns.bundle }}</span>
            <span class="text-center">{{ copy.columns.version }}</span>
            <span class="text-right">{{ copy.columns.updatedAt }}</span>
            <span class="text-right">{{ copy.columns.action }}</span>
          </div>
          <div class="divide-y divide-slate-100">
            <template v-for="group in bundleGroups" :key="bundleUlid(group.primary) || group.stem">
              <div
                class="group flex w-full cursor-pointer flex-col px-4 py-4 text-left transition-colors duration-150 hover:bg-slate-50 md:grid md:grid-cols-[minmax(0,1fr)_110px_170px_120px] md:items-center md:gap-4 md:px-5"
                :class="mode === 'detail' && selectedId === bundleUlid(group.primary) ? 'bg-accent-50/60' : ''"
                role="button"
                tabindex="0"
                @click="selectBundle(group.primary)"
                @keydown.enter.prevent="selectBundle(group.primary)"
                @keydown.space.prevent="selectBundle(group.primary)"
              >
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="break-words text-sm font-medium text-ink" :title="bundleName(group.primary)">{{ bundleGroupTitle(group) }}</span>
                    <button
                      v-if="group.history.length"
                      type="button"
                      class="tnum inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2 text-xs font-medium text-slate-500 transition-colors duration-150 hover:bg-slate-200 hover:text-slate-700"
                      :aria-expanded="expandedStems.has(group.stem)"
                      :title="expandedStems.has(group.stem) ? common.collapse : common.expand"
                      @click.stop="toggleStem(group.stem)"
                    >
                      {{ common.historyVersions }} {{ group.history.length }}
                      <ChevronDown class="h-3 w-3 transition-transform duration-200" :class="expandedStems.has(group.stem) ? 'rotate-180' : ''" />
                    </button>
                  </div>
                  <div class="mt-0.5 line-clamp-1 text-xs text-slate-400">{{ group.primary.description || copy.noDescription }}</div>
                  <div class="mt-1.5 flex flex-wrap items-center gap-2">
                    <span class="tnum text-sm font-semibold text-ink">{{ displayPrice(group.primary) }}</span>
                    <span class="ui-badge" :class="badgeClass(bundleStatusBadgeValue(group.primary))">{{ bundleStatusLabel(group.primary) }}</span>
                  </div>
                  <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span v-if="bundlePipelineRefs(group.primary).length || bundleMembershipRefs(group.primary).length" class="ui-label">{{ copy.linkedTargetPrefix }}</span>
                    <span v-for="ref in bundlePipelineRefs(group.primary)" :key="`p-${ref}`" class="inline-flex max-w-full items-center gap-1.5">
                      <RouterLink
                        v-if="pipelineCategoryFor(ref)"
                        :to="{ path: '/pipelines', query: { category: pipelineCategoryFor(ref) } }"
                        class="inline-flex items-center gap-1 text-xs text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                        @click.stop
                      >
                        {{ pipelineTitleFor(ref) || copy.createItemTypes.pipeline }}
                        <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                      </RouterLink>
                      <span v-else class="text-xs text-slate-500">{{ copy.createItemTypes.pipeline }}</span>
                      <UlidChip :value="ref" />
                    </span>
                    <span v-for="ref in bundleMembershipRefs(group.primary)" :key="`m-${ref}`" class="inline-flex max-w-full items-center gap-1.5">
                      <span class="text-xs text-slate-500">{{ copy.createItemTypes.membership }}</span>
                      <UlidChip :value="ref" />
                    </span>
                    <span class="inline-flex max-w-full items-center gap-1.5">
                      <span class="ui-label">{{ copy.fields.idPrefix }}</span>
                      <UlidChip :value="bundleUlid(group.primary)" />
                    </span>
                  </div>
                </div>
                <span class="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 py-2 md:mt-0 md:block md:self-center md:justify-self-center md:border-t-0 md:py-0 md:text-center">
                  <span class="ui-label md:hidden">{{ copy.columns.version }}</span>
                  <span class="tnum text-sm text-slate-600">{{ copy.fields.versionPrefix }} {{ group.primary.version || 0 }}</span>
                </span>
                <span class="flex items-center justify-between gap-3 border-t border-slate-100 py-2 md:block md:self-center md:justify-self-end md:border-t-0 md:py-0 md:text-right">
                  <span class="ui-label md:hidden">{{ copy.columns.updatedAt }}</span>
                  <span class="tnum text-sm text-slate-600">{{ formatDate(String(group.primary.updated_at || group.primary.created_at || "")) }}</span>
                </span>
                <span class="flex items-center justify-end gap-1 border-t border-slate-100 pt-3 md:justify-self-end md:border-t-0 md:pt-0">
                  <RowMenu :items="rowMenuItems(group.primary)" @select="(key) => onRowMenuSelect(group.primary, key)" />
                  <ChevronRight class="h-4 w-4 shrink-0 text-slate-300 transition-colors duration-150 group-hover:text-slate-400" aria-hidden="true" />
                </span>
              </div>
              <template v-if="expandedStems.has(group.stem)">
                <div
                  v-for="old in group.history"
                  :key="bundleUlid(old)"
                  class="flex w-full cursor-pointer flex-col bg-slate-50/60 px-4 py-3 text-left transition-colors duration-150 hover:bg-slate-100/60 md:grid md:grid-cols-[minmax(0,1fr)_110px_170px_120px] md:items-center md:gap-4 md:px-5"
                  :class="mode === 'detail' && selectedId === bundleUlid(old) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="selectBundle(old)"
                  @keydown.enter.prevent="selectBundle(old)"
                  @keydown.space.prevent="selectBundle(old)"
                >
                  <div class="min-w-0 md:pl-2">
                    <div class="flex flex-wrap items-center gap-2" :class="isDeprecatedBundle(old) ? 'opacity-60' : ''">
                      <CornerDownRight class="h-3.5 w-3.5 shrink-0 text-slate-300" />
                      <span class="break-words text-sm text-slate-500">{{ bundleName(old) }}</span>
                      <span class="ui-badge" :class="badgeClass(bundleStatusBadgeValue(old))">{{ bundleStatusLabel(old) }}</span>
                      <span v-if="isDeprecatedBundle(old)" class="text-xs text-slate-400">{{ common.deprecatedMuted }}</span>
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-2 pl-5">
                      <span class="tnum text-xs text-slate-500">{{ displayPrice(old) }}</span>
                      <UlidChip :value="bundleUlid(old)" />
                    </div>
                  </div>
                  <span class="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 py-2 md:mt-0 md:block md:self-center md:justify-self-center md:border-t-0 md:py-0 md:text-center">
                    <span class="ui-label md:hidden">{{ copy.columns.version }}</span>
                    <span class="tnum text-xs text-slate-500">{{ copy.fields.versionPrefix }} {{ old.version || 0 }}</span>
                  </span>
                  <span class="flex items-center justify-between gap-3 border-t border-slate-100 py-2 md:block md:self-center md:justify-self-end md:border-t-0 md:py-0 md:text-right">
                    <span class="ui-label md:hidden">{{ copy.columns.updatedAt }}</span>
                    <span class="tnum text-xs text-slate-500">{{ formatDate(String(old.updated_at || old.created_at || "")) }}</span>
                  </span>
                  <span class="flex items-center justify-end gap-1 border-t border-slate-100 pt-2 md:justify-self-end md:border-t-0 md:pt-0">
                    <RowMenu :items="rowMenuItems(old)" @select="(key) => onRowMenuSelect(old, key)" />
                    <ChevronRight class="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                  </span>
                </div>
              </template>
            </template>
          </div>
        </template>
        <div v-if="!loading && !bundles.length" class="ui-empty">
          <div class="ui-empty-icon"><Boxes class="h-5 w-5" /></div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
        </div>
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ copy.pageText(currentPage, totalPages, total) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="!canPrev" @click="prevPage">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!canNext" @click="nextPage">{{ copy.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none w-full max-w-[1320px] rounded-none md:h-auto md:max-h-[88vh] md:rounded-xl" role="dialog" aria-modal="true">
        <template v-if="mode === 'create'">
          <div class="ui-modal-head">
            <div class="min-w-0">
              <h3 class="break-words text-[15px] font-semibold text-ink">{{ copy.createTitle }}</h3>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.createDescription }}</p>
            </div>
            <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeDetail">
              <X class="h-4 w-4" />
            </button>
          </div>
          <div class="ui-modal-body space-y-4">
            <section class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 class="text-sm font-semibold text-ink">{{ copy.createSections.linkTarget }}</h4>
                  <p class="mt-0.5 text-xs text-slate-400">{{ copy.createSections.linkTargetDesc }}</p>
                </div>
                <div class="flex items-center gap-3">
                  <Loader2 v-if="targetOptionsLoading" class="h-4 w-4 animate-spin text-accent-500" />
                  <button class="ui-btn ui-btn-primary" type="button" :disabled="createItems.length >= 2" @click="addCreateItem">
                    <Plus class="h-4 w-4" />
                    {{ copy.addLinkedItem }}
                  </button>
                </div>
              </div>
              <div class="mt-4 grid gap-3">
                <div v-for="(item, index) in createItems" :key="item.key" class="rounded-lg bg-white p-4 ring-1 ring-slate-900/5">
                  <div class="grid gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_auto]">
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.itemType }}</span>
                      <select v-model="item.item_type" class="ui-input" @change="changeCreateItemType(item)">
                        <option v-for="option in createItemTypeOptions" :key="option.value" :value="option.value" :disabled="createItemTypeDisabled(item, option.value)">
                          {{ option.label }}
                        </option>
                      </select>
                      <p class="text-xs text-slate-400">{{ copy.itemTypeHint }}</p>
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.linkedTarget }}</span>
                      <select v-model="item.ref_ulid" class="ui-input" :disabled="targetOptionsLoading || !createTargetOptions(item.item_type).length">
                        <option value="" disabled>{{ targetOptionsLoading ? copy.loadingTargets : copy.selectLinkedTarget }}</option>
                        <option v-for="option in createTargetOptions(item.item_type)" :key="option.id" :value="option.id">{{ option.title }} · {{ option.subtitle }}</option>
                      </select>
                      <p class="text-xs text-slate-400">{{ createTargetOptions(item.item_type).length ? copy.linkedTargetHint : copy.noLinkedTargets }}</p>
                    </label>
                    <button class="mt-[26px] inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 ring-1 ring-slate-200 ring-inset transition-colors duration-150 hover:bg-red-50 hover:text-red-600 disabled:pointer-events-none disabled:opacity-40" type="button" :disabled="createItems.length <= 1" :aria-label="copy.removeLinkedItem" @click="removeCreateItem(index)">
                      <Trash2 class="h-4 w-4" />
                    </button>
                  </div>
                  <div v-if="selectedCreateTarget(item)" class="mt-4 rounded-lg bg-accent-50 p-4">
                    <div class="ui-label">{{ copy.selectedTarget }}</div>
                    <div class="mt-1.5 text-sm font-medium text-ink">{{ selectedCreateTarget(item)?.title }}</div>
                    <div class="tnum mt-0.5 break-all text-xs text-slate-500">{{ selectedCreateTarget(item)?.subtitle }}</div>
                  </div>
                </div>
              </div>
            </section>

            <section class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
              <h4 class="text-sm font-semibold text-ink">{{ copy.createSections.basicInfo }}</h4>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.createSections.basicInfoDesc }}</p>
              <div class="mt-4 grid gap-4 md:grid-cols-2">
                <label class="grid grid-rows-[auto_auto_1.25rem] gap-1.5 md:col-span-2">
                  <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.name }}</span>
                  <input v-model="form.name" class="ui-input" maxlength="160" :placeholder="copy.placeholders.name" />
                  <span aria-hidden="true"></span>
                </label>
                <label class="grid grid-rows-[auto_auto_1.25rem] gap-1.5">
                  <span class="ui-label">{{ copy.fields.thumbnailObjectKey }}</span>
                  <input v-model="form.thumbnail_object_key" class="ui-input" :placeholder="copy.placeholders.thumbnailObjectKey" />
                  <p class="text-xs text-slate-400">{{ copy.optionalImageHint }}</p>
                </label>
                <label class="grid grid-rows-[auto_auto_1.25rem] gap-1.5">
                  <span class="ui-label">{{ copy.fields.thumbnailFileHash }}</span>
                  <input v-model="form.thumbnail_file_hash" class="ui-input" :placeholder="copy.placeholders.thumbnailFileHash" />
                  <span aria-hidden="true"></span>
                </label>
                <div class="md:col-span-2 flex gap-3">
                  <input type="file" ref="thumbnailFileInput" class="hidden" accept="image/*" @change="handleThumbnailUpload" />
                  <button type="button" class="ui-btn ui-btn-secondary w-full sm:w-auto" :disabled="uploadingThumbnail" @click="thumbnailFileInput?.click()">
                    <Loader2 v-if="uploadingThumbnail" class="h-4 w-4 animate-spin" />
                    <UploadCloud v-else class="h-4 w-4" />
                    {{ uploadingThumbnail ? t.resourcePacksAdmin.uploading : t.resourcePacksAdmin.uploadThumbnail }}
                  </button>
                </div>
                <label class="grid gap-1.5 md:col-span-2">
                  <span class="ui-label">{{ copy.fields.description }}</span>
                  <textarea v-model="form.description" class="ui-textarea min-h-24" maxlength="1200" :placeholder="copy.placeholders.description" />
                </label>
              </div>
            </section>

            <details class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
              <summary class="cursor-pointer text-sm font-medium text-slate-700">{{ t.lmsAdmin.advancedConfig }}</summary>
              <div class="mt-4 grid gap-4 md:grid-cols-2">
                <label class="grid grid-rows-[auto_auto_1.25rem] gap-1.5 md:col-span-2">
                  <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.bundleGpath }}</span>
                  <input v-model="form.bundle_gpath" class="ui-input" :placeholder="copy.placeholders.bundleGpath" />
                  <p class="text-xs text-slate-400">{{ copy.bundleGpathHint }}</p>
                </label>
                <label class="grid gap-1.5 md:col-span-2 xl:col-span-1">
                  <span class="ui-label">{{ copy.fields.itemsJson }}</span>
                  <textarea :value="createItemsJson" readonly class="ui-textarea tnum min-h-[180px] bg-slate-50 font-mono text-xs leading-6 text-slate-600" />
                </label>
                <label class="grid gap-1.5">
                  <span class="ui-label">{{ copy.fields.pricingJson }}</span>
                  <textarea v-model="form.pricing_json" class="ui-textarea tnum min-h-[180px] font-mono text-xs leading-6" />
                  <p class="text-xs text-slate-400">{{ copy.pricingJsonCreateHint }}</p>
                </label>
              </div>
            </details>
          </div>
          <div class="ui-modal-foot">
            <button class="ui-btn ui-btn-primary w-full sm:w-auto" type="button" :disabled="saving" @click="createBundle">
              <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
              <Plus v-else class="h-4 w-4" />
              {{ copy.createDraft }}
            </button>
          </div>
        </template>

        <div v-else-if="!selected" class="ui-modal-head">
          <div class="min-w-0">
            <h3 class="text-[15px] font-semibold text-ink">{{ copy.detailTitle }}</h3>
            <p class="mt-0.5 text-xs text-slate-400">{{ copy.detailDescription }}</p>
          </div>
          <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeDetail">
            <X class="h-4 w-4" />
          </button>
        </div>

        <template v-else>
          <div class="ui-modal-head">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="break-words text-[15px] font-semibold text-ink">{{ bundleName(selected) }}</h3>
                <span class="ui-badge" :class="badgeClass(bundleStatusBadgeValue(selected))">{{ bundleStatusLabel(selected) }}</span>
              </div>
              <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span class="tnum text-[28px] font-semibold leading-tight tracking-tight text-ink">{{ displayPrice(selected) }}</span>
                <UlidChip :value="selectedId" />
              </div>
            </div>
            <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeDetail">
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="shrink-0 overflow-x-auto border-b border-slate-200/70 px-5 py-3">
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

          <div class="min-h-0 flex-1 overflow-hidden">
            <main class="h-full min-h-0 max-h-none min-w-0 overflow-y-auto p-4 md:h-[60vh] md:min-h-[360px] md:max-h-[620px] md:p-5">
              <div v-if="activeTab === 'summary'" class="space-y-4">
                <div class="grid gap-3 md:grid-cols-2">
                  <div v-for="field in summaryFields" :key="field.label" class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="ui-label">{{ field.label }}</div>
                    <div class="tnum mt-1.5 break-all text-sm font-medium text-ink">{{ field.value }}</div>
                  </div>
                </div>
                <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <div class="ui-label">{{ copy.summary.description }}</div>
                  <p class="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700">{{ form.description || "-" }}</p>
                </div>
                <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <div class="ui-label">{{ copy.pricingPreview.linkedItems }}</div>
                  <div v-if="linkedItemsPreview.length" class="mt-3 grid gap-2 md:grid-cols-2">
                    <div v-for="item in linkedItemsPreview" :key="`${item.type}-${item.ref}`" class="rounded-lg bg-white p-3 ring-1 ring-slate-900/5">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-medium text-ink">{{ linkedItemTypeLabel(item.type) }}</span>
                        <RouterLink
                          v-if="isPipelineTypeValue(item.type) && pipelineCategoryFor(item.ref)"
                          :to="{ path: '/pipelines', query: { category: pipelineCategoryFor(item.ref) } }"
                          class="inline-flex items-center gap-1 text-xs text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                          @click.stop
                        >
                          {{ common.openLink }}
                          <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                        </RouterLink>
                      </div>
                      <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span class="ui-label">{{ copy.pricingPreview.itemRef }}</span>
                        <UlidChip :value="item.ref" />
                      </div>
                    </div>
                  </div>
                  <div v-else class="ui-empty">
                    <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.pricingPreview.emptyJson }}</p>
                  </div>
                </div>
                <div class="grid gap-3 md:grid-cols-2">
                  <template v-for="field in selectedFields" :key="field.key">
                    <div v-if="isStructuredValue(field.value)" class="md:col-span-2">
                      <JsonPreview
                        :title="field.label"
                        :text="jsonText(field.value)"
                        :copy-label="copy.copyJson"
                        :copied-label="copy.copiedJson"
                        :copied-message="copy.toasts.jsonCopied"
                        :copy-error-message="copy.toasts.jsonCopyFailed"
                        max-height="256px"
                      />
                    </div>
                    <div v-else class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="ui-label">{{ field.label }}</div>
                      <div class="mt-1.5">
                        <UlidChip v-if="isIdField(field.key)" :value="String(field.value ?? '')" />
                        <span v-else class="break-words text-sm leading-5 text-slate-700">{{ detailFieldText(field.key, field.value) }}</span>
                      </div>
                    </div>
                  </template>
                </div>
              </div>

              <div v-else-if="activeTab === 'meta'" class="space-y-4">
                <div class="grid gap-4 md:grid-cols-2">
                  <div class="grid justify-items-start gap-1.5 md:col-span-2">
                    <span class="ui-label">{{ copy.fields.bundleUlid }}</span>
                    <UlidChip :value="form.bundle_ulid" />
                  </div>
                  <label class="grid gap-1.5 md:col-span-2">
                    <span class="ui-label">{{ copy.fields.name }}</span>
                    <input v-model="form.name" class="ui-input" maxlength="160" />
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label">{{ copy.fields.thumbnailObjectKey }}</span>
                    <input v-model="form.thumbnail_object_key" class="ui-input" />
                  </label>
                  <label class="grid gap-1.5 md:col-span-2">
                    <span class="ui-label">{{ copy.fields.description }}</span>
                    <textarea v-model="form.description" class="ui-textarea min-h-28" maxlength="1200" />
                  </label>
                  <label class="grid gap-1.5 md:col-span-2">
                    <span class="ui-label">{{ copy.fields.thumbnailFileHash }}</span>
                    <input v-model="form.thumbnail_file_hash" class="ui-input tnum font-mono text-xs" />
                  </label>
                  <div class="md:col-span-2 flex gap-3">
                    <input type="file" ref="thumbnailFileInput" class="hidden" accept="image/*" @change="handleThumbnailUpload" />
                    <button type="button" class="ui-btn ui-btn-secondary w-full sm:w-auto" :disabled="uploadingThumbnail" @click="thumbnailFileInput?.click()">
                      <Loader2 v-if="uploadingThumbnail" class="h-4 w-4 animate-spin" />
                      <UploadCloud v-else class="h-4 w-4" />
                      {{ uploadingThumbnail ? t.resourcePacksAdmin.uploading : t.resourcePacksAdmin.uploadThumbnail }}
                    </button>
                  </div>
                </div>

                <details class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
                  <summary class="cursor-pointer text-sm font-medium text-slate-700">{{ t.lmsAdmin.advancedConfig }}</summary>
                  <div class="mt-4 grid gap-4">
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.bundleGpath }}</span>
                      <input v-model="form.bundle_gpath" disabled class="ui-input tnum font-mono text-xs" />
                    </label>
                  </div>
                </details>

                <div class="flex justify-stretch sm:justify-end">
                  <button class="ui-btn ui-btn-primary w-full sm:w-auto" type="button" :disabled="saving" @click="saveMeta">
                    <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                    <Save v-else class="h-4 w-4" />
                    {{ copy.saveMeta }}
                  </button>
                </div>
              </div>

              <div v-else-if="activeTab === 'pricing'" class="space-y-4">
                <section class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <h4 class="text-sm font-semibold text-ink">{{ copy.relink.title }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.relink.description }}</p>
                    </div>
                    <button class="ui-btn ui-btn-secondary" type="button" :disabled="targetOptionsLoading" @click="loadCreateTargetOptions">
                      <Loader2 v-if="targetOptionsLoading" class="h-4 w-4 animate-spin" />
                      <RefreshCw v-else class="h-4 w-4" />
                      {{ copy.relink.reloadTargets }}
                    </button>
                  </div>
                  <div class="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
                    <div class="rounded-lg bg-white p-4 ring-1 ring-slate-900/5">
                      <div class="ui-label">{{ copy.relink.currentPipeline }}</div>
                      <div v-if="currentPipelineRef" class="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <UlidChip :value="currentPipelineRef" />
                        <RouterLink
                          v-if="pipelineCategoryFor(currentPipelineRef)"
                          :to="{ path: '/pipelines', query: { category: pipelineCategoryFor(currentPipelineRef) } }"
                          class="inline-flex items-center gap-1 text-xs text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                          @click.stop
                        >
                          {{ common.openLink }}
                          <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                        </RouterLink>
                      </div>
                      <div v-else class="mt-1.5 text-sm text-slate-500">{{ copy.relink.noPipelineBinding }}</div>
                    </div>
                    <label class="grid content-start gap-1.5">
                      <span class="ui-label">{{ copy.relink.newPipeline }}</span>
                      <select v-model="replacementPipelineId" class="ui-input" :disabled="!currentPipelineRef || targetOptionsLoading">
                        <option value="">{{ copy.relink.selectNewPipeline }}</option>
                        <option v-for="option in replacementPipelineOptions" :key="option.id" :value="option.id">
                          {{ option.title }} · {{ option.subtitle }}
                        </option>
                      </select>
                    </label>
                    <div class="flex flex-wrap items-end">
                      <button class="ui-btn ui-btn-primary" type="button" :disabled="!currentPipelineRef || !replacementPipelineId || saving" @click="replaceAndSavePipelineBinding">
                        <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                        {{ copy.relink.save }}
                      </button>
                    </div>
                  </div>
                </section>
                <section class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
                  <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <h4 class="text-sm font-semibold text-ink">{{ copy.pricingEditorTitle }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.pricingEditorDescription }}</p>
                    </div>
                    <div v-if="pricingTargetsLoading" class="inline-flex items-center gap-2 rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-500">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loadingPricingTargets }}
                    </div>
                  </div>
                  <PricingEditor
                    v-model="form.pricing_json"
                    :unit-options="linkedUnitOptions"
                    :pipeline-options="linkedPipelinePricingOptions"
                    :membership-options="linkedMembershipPricingOptions"
                  />
                </section>
                <section class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <h4 class="text-sm font-semibold text-ink">{{ copy.pricingPreview.title }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.pricingPreview.description }}</p>
                    </div>
                    <span class="tnum rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-500">
                      {{ copy.summary.displayPrice }}: {{ selected ? displayPrice(selected) : "-" }}
                    </span>
                  </div>

                  <div class="mt-4 grid gap-4 xl:grid-cols-2">
                    <div class="rounded-lg bg-white p-4 ring-1 ring-slate-900/5">
                      <h5 class="text-sm font-semibold text-ink">{{ copy.pricingPreview.linkedItems }}</h5>
                      <div v-if="linkedItemsPreview.length" class="mt-3 grid gap-2">
                        <div v-for="item in linkedItemsPreview" :key="`${item.type}-${item.ref}`" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <div class="text-sm font-medium text-slate-600">{{ copy.pricingPreview.itemType }}: {{ linkedItemTypeLabel(item.type) }}</div>
                          <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span class="ui-label">{{ copy.pricingPreview.itemRef }}</span>
                            <UlidChip :value="item.ref" />
                          </div>
                        </div>
                      </div>
                      <div v-else class="ui-empty">
                        <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.pricingPreview.emptyJson }}</p>
                      </div>
                    </div>

                    <div class="rounded-lg bg-white p-4 ring-1 ring-slate-900/5">
                      <h5 class="text-sm font-semibold text-ink">{{ copy.pricingPreview.otherConfig }}</h5>
                      <div v-if="pricingPreview" class="mt-3 grid gap-2 text-sm">
                        <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                          <span class="ui-label">{{ copy.pricingPreview.packageCoupon }}</span>
                          <div class="tnum mt-1 break-all font-mono text-xs text-slate-600">{{ pricingPreview.packageCoupon }}</div>
                        </div>
                        <div class="grid gap-2 sm:grid-cols-2">
                          <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                            <span class="ui-label">{{ copy.pricingPreview.memberships }}</span>
                            <div class="tnum mt-1 text-lg font-semibold tracking-tight text-ink">{{ pricingPreview.memberships }}</div>
                          </div>
                          <div class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                            <span class="ui-label">{{ copy.pricingPreview.qualReviews }}</span>
                            <div class="tnum mt-1 text-lg font-semibold tracking-tight text-ink">{{ pricingPreview.qualReviews }}</div>
                          </div>
                        </div>
                      </div>
                      <div v-else class="ui-empty">
                        <div class="ui-empty-icon"><AlertTriangle class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.pricingPreview.invalidJson }}</p>
                      </div>
                    </div>
                  </div>

                  <div v-if="pricingPreview" class="mt-4 grid gap-4">
                    <div class="overflow-hidden rounded-lg bg-white ring-1 ring-slate-900/5">
                      <div class="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-ink">{{ copy.pricingPreview.unitsTitle }}</div>
                      <div v-if="pricingPreview.units.length" class="divide-y divide-slate-100">
                        <div v-for="unit in pricingPreview.units" :key="unit.unitId" class="grid gap-3 p-4 xl:grid-cols-[240px_1fr]">
                          <div class="min-w-0">
                            <div class="ui-label">{{ copy.pricingPreview.unitId }}</div>
                            <div class="mt-1"><UlidChip :value="unit.unitId" /></div>
                          </div>
                          <div v-if="unit.prices.length" class="grid gap-3 lg:grid-cols-3">
                            <div v-for="price in unit.prices" :key="`${unit.unitId}-${price.label}`" class="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-900/5">
                              <div class="text-sm font-medium text-ink">{{ price.label }}</div>
                              <div class="ui-label mt-2">{{ copy.pricingPreview.priceId }}</div>
                              <div class="tnum break-all font-mono text-xs text-slate-600">{{ price.priceId }}</div>
                              <div class="ui-label mt-2">{{ copy.pricingPreview.productId }}</div>
                              <div class="tnum break-all font-mono text-xs text-slate-600">{{ price.productId }}</div>
                            </div>
                          </div>
                          <div v-else class="rounded-lg bg-slate-50 px-4 py-3 text-center text-sm text-slate-400 ring-1 ring-slate-900/5">
                            {{ copy.pricingPreview.notConfigured }}
                          </div>
                        </div>
                      </div>
                      <div v-else class="ui-empty">
                        <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.pricingPreview.notConfigured }}</p>
                      </div>
                    </div>

                    <div class="overflow-hidden rounded-lg bg-white ring-1 ring-slate-900/5">
                      <div class="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-ink">{{ copy.pricingPreview.unlocksTitle }}</div>
                      <div v-if="pricingPreview.unlocks.length" class="divide-y divide-slate-100">
                        <div v-for="unlock in pricingPreview.unlocks" :key="unlock.targetId" class="grid gap-3 p-4 md:grid-cols-3">
                          <div class="min-w-0">
                            <div class="ui-label">{{ copy.pricingPreview.unlockTarget }}</div>
                            <div class="mt-1"><UlidChip :value="unlock.targetId" /></div>
                          </div>
                          <div class="min-w-0">
                            <div class="ui-label">{{ copy.pricingPreview.priceId }}</div>
                            <div class="tnum mt-1 break-all font-mono text-xs text-slate-600">{{ unlock.priceId }}</div>
                          </div>
                          <div class="min-w-0">
                            <div class="ui-label">{{ copy.pricingPreview.productId }}</div>
                            <div class="tnum mt-1 break-all font-mono text-xs text-slate-600">{{ unlock.productId }}</div>
                          </div>
                        </div>
                      </div>
                      <div v-else class="ui-empty">
                        <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.pricingPreview.notConfigured }}</p>
                      </div>
                    </div>
                  </div>

                  <details class="mt-4 rounded-lg bg-white p-4 ring-1 ring-slate-900/5 md:p-5">
                    <summary class="cursor-pointer text-sm font-medium text-slate-700">{{ copy.advancedJsonTitle }}</summary>
                    <p class="mt-2 text-xs text-slate-400">{{ copy.advancedJsonHint }}</p>
                    <div class="mt-4 grid gap-4 xl:grid-cols-2">
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.fields.itemsJson }}</span>
                        <textarea v-model="form.items_json" class="ui-textarea tnum min-h-[180px] font-mono text-xs leading-6" />
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.fields.pricingJson }}</span>
                        <textarea v-model="form.pricing_json" class="ui-textarea tnum min-h-[180px] font-mono text-xs leading-6" />
                        <p class="text-xs text-slate-400">{{ copy.pricingJsonCreateHint }}</p>
                      </label>
                    </div>
                  </details>
                </section>
              </div>

              <div v-else-if="activeTab === 'actions'" class="space-y-4">
                <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5 md:p-5">
                  <h4 class="text-sm font-semibold text-ink">{{ copy.actionsTitle }}</h4>
                  <p class="mt-0.5 text-xs text-slate-400">{{ copy.actionsDescription }}</p>
                  <div class="mt-4 flex flex-wrap gap-3">
                    <button v-if="canCloneSelectedBundle" class="ui-btn ui-btn-secondary" type="button" :disabled="statusActionBusy" @click="duplicateBundle">
                      <Loader2 v-if="duplicating" class="h-4 w-4 animate-spin" />
                      <Copy v-else class="h-4 w-4" />
                      {{ duplicating ? copy.duplicating : copy.duplicateDraft }}
                    </button>
                    <button v-if="canPublishSelectedBundle" class="ui-btn ui-btn-primary" type="button" :disabled="statusActionBusy" @click="publish">
                      <Loader2 v-if="publishing" class="h-4 w-4 animate-spin" />
                      <Send v-else class="h-4 w-4" />
                      {{ publishing ? copy.publishing : copy.publish }}
                    </button>
                    <button v-if="canDeprecateSelectedBundle" class="ui-btn ui-btn-secondary" type="button" :disabled="statusActionBusy" @click="deprecate">
                      <Loader2 v-if="deprecating" class="h-4 w-4 animate-spin" />
                      <Archive v-else class="h-4 w-4" />
                      {{ deprecating ? copy.deprecating : copy.deprecate }}
                    </button>
                  </div>
                </div>
                <section v-if="canDeleteSelectedBundle" class="rounded-xl bg-white p-4 shadow-card ring-1 ring-red-200 md:p-5">
                  <h4 class="flex items-center gap-2 text-[15px] font-semibold text-red-700">
                    <AlertTriangle class="h-4 w-4" />
                    {{ common.dangerZone }}
                  </h4>
                  <div class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50/60 px-3.5 py-2.5">
                    <div class="min-w-0">
                      <p class="text-sm font-medium text-ink">{{ copy.delete }}</p>
                      <p class="mt-0.5 text-xs text-slate-500">{{ copy.deleteConfirmDescription }}</p>
                    </div>
                    <button class="ui-btn ui-btn-danger shrink-0" type="button" :disabled="statusActionBusy" @click="showDeleteConfirm = true">
                      <Loader2 v-if="deleting" class="h-4 w-4 animate-spin" />
                      <Trash2 v-else class="h-4 w-4" />
                      {{ deleting ? copy.deleting : copy.delete }}
                    </button>
                  </div>
                </section>
              </div>

            </main>
          </div>
          <div v-if="activeTab === 'pricing'" class="ui-modal-foot">
            <button class="ui-btn ui-btn-primary w-full sm:w-auto" type="button" :disabled="saving" @click="savePricing">
              <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
              <Send v-else class="h-4 w-4" />
              {{ copy.savePricing }}
            </button>
          </div>
        </template>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="showDeleteConfirm && canDeleteSelectedBundle" class="ui-modal-mask z-[60]">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
              <div class="ui-modal-body">
                <div class="flex items-start gap-4">
                  <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <AlertTriangle class="h-5 w-5" />
                  </div>
                  <div class="min-w-0">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.deleteConfirmTitle }}</h3>
                    <p class="mt-1.5 text-sm text-slate-600">{{ copy.deleteConfirmDescription }}</p>
                  </div>
                </div>
                <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <div class="break-words text-sm font-medium text-ink">{{ bundleName(selected) }}</div>
                  <div class="mt-1"><UlidChip :value="selectedId" /></div>
                </div>
              </div>
              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="deleting" @click="showDeleteConfirm = false">{{ copy.cancel }}</button>
                <button class="ui-btn ui-btn-danger" type="button" :disabled="deleting" @click="removeBundle">
                  <Loader2 v-if="deleting" class="h-4 w-4 animate-spin" />
                  {{ deleting ? copy.deleting : copy.confirmDelete }}
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>

