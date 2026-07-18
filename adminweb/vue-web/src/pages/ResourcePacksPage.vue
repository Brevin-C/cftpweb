<script setup lang="ts">
import { ArrowDownToLine, ArrowUpRight, ArrowUpToLine, ChevronDown, ChevronRight, CopyPlus, CornerDownRight, Eye, Inbox, Info, Loader2, Plus, RefreshCw, Save, Trash2, X, UploadCloud } from "lucide-vue-next"
import { computed, onMounted, ref, watch, type Component } from "vue"
import { RouterLink } from "vue-router"
import { toast } from "vue-sonner"
import RowMenu from "@/components/RowMenu.vue"
import UlidChip from "@/components/UlidChip.vue"
import { ApiError, apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { groupByLineage, lineageStem, type LineageGroup } from "@/lib/versionGroup"

const pageSize = 10

const packs = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const total = ref(0)
const loading = ref(false)
const detailLoading = ref(false)
const saving = ref(false)
const detailOpen = ref(false)
const deleteConfirmOpen = ref(false)
const mode = ref<"create" | "edit" | "detail">("detail")
const pageToken = ref("")
const nextPageToken = ref("")
const previousTokens = ref<string[]>([])
const currentPage = ref(1)
let detailRequestId = 0
const { t } = useAdminLanguage()
const copy = computed(() => t.value.resourcePacksAdmin)
const common = computed(() => t.value.common)

const uploadingThumbnail = ref(false)
const thumbnailFileInput = ref<HTMLInputElement | null>(null)

const form = ref({
  pack_id: "",
  title: "",
  description: "",
  thumbnail_object_key: "",
  thumbnail_file_hash: "",
  respath: "",
  status: "Active",
  version: 0,
  icon: "",
  category: "",
  created_at: "",
  updated_at: "",
})

const canPrevious = computed(() => previousTokens.value.length > 0)
const canNext = computed(() => !!nextPageToken.value)

function asRecordList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)) : []
}

function packId(pack: JsonRecord | null) {
  return String(pack?.pack_id || "")
}

function packTitle(pack: JsonRecord | null) {
  return String(pack?.title || pack?.pack_id || copy.value.unnamed)
}

function packVersion(pack: JsonRecord | null) {
  return Number(pack?.version || 0)
}

function packStatusKey(pack: JsonRecord | null) {
  return String(pack?.status || "").trim().toUpperCase()
}

function packStatusLabel(pack: JsonRecord | null) {
  const status = packStatusKey(pack)
  if (status.includes("DRAFT")) return copy.value.statusLabels.draft
  if (status.includes("DEPRECATED")) return copy.value.statusLabels.deprecated
  if (status.includes("ACTIVE") || status.includes("PUBLISHED")) return copy.value.statusLabels.active
  return String(pack?.status || copy.value.statusLabels.unknown)
}

function packStatusClass(pack: JsonRecord | null) {
  const status = packStatusKey(pack)
  if (status.includes("DRAFT")) return "border-amber-200 bg-amber-50 text-amber-700"
  if (status.includes("DEPRECATED")) return "border-slate-200 bg-slate-50 text-slate-600"
  if (status.includes("ACTIVE") || status.includes("PUBLISHED")) return "border-emerald-200 bg-emerald-50 text-emerald-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

function canPublishPack(pack: JsonRecord | null) {
  const status = packStatusKey(pack)
  return status.includes("DRAFT")
}

function canRevertPack(pack: JsonRecord | null) {
  const status = packStatusKey(pack)
  return status.includes("ACTIVE") || status.includes("PUBLISHED")
}

function canDeletePack(pack: JsonRecord | null) {
  return !!pack && !packStatusKey(pack).includes("DEPRECATED")
}

function isDeprecatedPack(pack: JsonRecord | null) {
  return packStatusKey(pack).includes("DEPRECATED")
}

// P4 版本族分组：纯前端 computed，不改任何请求；展开状态本地 ref。
const expandedStems = ref<Set<string>>(new Set())
const packGroups = computed(() => groupByLineage(packs.value, lineageNameOf))

function lineageNameOf(pack: JsonRecord) {
  const raw = String(pack?.title || "").trim()
  return raw || packId(pack)
}

function packGroupTitle(group: LineageGroup<JsonRecord>) {
  return lineageStem(packTitle(group.primary)) || packTitle(group.primary)
}

function toggleStem(stem: string) {
  const next = new Set(expandedStems.value)
  if (next.has(stem)) next.delete(stem)
  else next.add(stem)
  expandedStems.value = next
}

type PackRowMenuItem = { key: string; label: string; icon?: Component; danger?: boolean; disabled?: boolean }

function packRowMenuItems(pack: JsonRecord): PackRowMenuItem[] {
  const items: PackRowMenuItem[] = [
    { key: "detail", label: copy.value.viewDetails, icon: Eye },
    { key: "clone", label: copy.value.copyPack, icon: CopyPlus, disabled: saving.value },
  ]
  if (canPublishPack(pack)) items.push({ key: "publish", label: copy.value.publishPack, icon: ArrowUpToLine, disabled: saving.value })
  if (canRevertPack(pack)) items.push({ key: "revert", label: copy.value.revertPack, icon: ArrowDownToLine, disabled: saving.value })
  items.push({ key: "delete", label: copy.value.deletePack, icon: Trash2, danger: true, disabled: saving.value || !canDeletePack(pack) })
  return items
}

function onPackMenuSelect(pack: JsonRecord, key: string) {
  if (key === "detail") openPackDetail(pack)
  else if (key === "clone") void duplicatePack(pack)
  else if (key === "publish") void runPackAction(pack, "publish")
  else if (key === "revert") void runPackAction(pack, "revert-to-draft")
  else if (key === "delete") requestDeletePack(pack)
}

function onPackRowKeydown(event: KeyboardEvent, pack: JsonRecord) {
  if (event.target !== event.currentTarget) return
  event.preventDefault()
  openPackDetail(pack)
}

function fillForm(pack: JsonRecord | null) {
  form.value = {
    pack_id: String(pack?.pack_id || ""),
    title: String(pack?.title || ""),
    description: String(pack?.description || ""),
    thumbnail_object_key: String(pack?.thumbnail_object_key || ""),
    thumbnail_file_hash: String(pack?.thumbnail_file_hash || ""),
    respath: String(pack?.respath || ""),
    status: String(pack?.status || (mode.value === "create" ? "Draft" : "Active")),
    version: Number(pack?.version || 0),
    icon: String(pack?.icon || ""),
    category: String(pack?.category || (mode.value === "create" ? "public" : "")),
    created_at: String(pack?.created_at || ""),
    updated_at: String(pack?.updated_at || ""),
  }
}

function mergePackDetail(id: string, detail: JsonRecord) {
  const index = packs.value.findIndex((pack) => packId(pack) === id)
  const base = index >= 0 ? packs.value[index] : selected.value || {}
  const merged = { ...base, ...detail }
  if (index >= 0) {
    packs.value.splice(index, 1, merged)
  }
  if (selected.value && packId(selected.value) === id) {
    selected.value = merged
    fillForm(merged)
  }
}

async function loadPackDetail(pack: JsonRecord | null) {
  if (!pack) return
  const id = packId(pack)
  if (!id) return

  const requestId = ++detailRequestId
  detailLoading.value = true
  try {
    const detail = await apiClient<JsonRecord>(`/api/lms/resource-packs/${encodeURIComponent(id)}`)
    if (requestId !== detailRequestId) return
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      mergePackDetail(id, detail)
    }
  } catch (err) {
    console.error(err)
    if (requestId === detailRequestId) {
      toast.error(copy.value.toasts.detailLoadFailed)
    }
  } finally {
    if (requestId === detailRequestId) {
      detailLoading.value = false
    }
  }
}

async function load() {
  loading.value = true
  try {
    const url = new URL("/api/lms/resource-packs", window.location.origin)
    url.searchParams.set("page_size", String(pageSize))
    if (pageToken.value) url.searchParams.set("page_token", pageToken.value)

    const data = await apiClient<JsonRecord>(`${url.pathname}${url.search}`)
    total.value = Number(data.total) || 0
    packs.value = asRecordList(data.packs || data.items)
    nextPageToken.value = String(data.next_page_token || "")
    const nextSelected = packs.value.find((pack) => packId(pack) === form.value.pack_id) || packs.value[0] || null
    selectPack(nextSelected)
  } catch (err) {
    console.error(err)
    packs.value = []
    selected.value = null
    fillForm(null)
    toast.error(copy.value.toasts.listLoadFailed)
  } finally {
    loading.value = false
  }
}

function selectPack(pack: JsonRecord | null, openDetail = false) {
  selected.value = pack
  mode.value = openDetail ? "detail" : pack ? "edit" : "create"
  fillForm(pack)
  void loadPackDetail(pack)
  if (openDetail) detailOpen.value = true
}

watch(() => mode.value, (m) => {
  if (m === "create" && !form.value.status) form.value.status = "Draft"
})

watch(() => form.value.title, (newTitle, oldTitle) => {
  if (mode.value !== "create") return
  const cat = form.value.category || "public"
  const generatePath = (t: string) => t ? `/res-packages/${cat}/${t.trim().toLowerCase().replace(/\s+/g, '_')}` : ''
  const newPath = generatePath(newTitle)
  const oldPath = generatePath(oldTitle)
  if (!form.value.respath || form.value.respath === oldPath) {
    form.value.respath = newPath
  }
})

watch(() => form.value.category, (newCat, oldCat) => {
  if (mode.value !== "create") return
  const t = form.value.title
  if (!t) return
  const generatePath = (c: string) => c ? `/res-packages/${c}/${t.trim().toLowerCase().replace(/\s+/g, '_')}` : ''
  const newPath = generatePath(newCat)
  const oldPath = generatePath(oldCat)
  if (!form.value.respath || form.value.respath === oldPath) {
    form.value.respath = newPath
  }
})

function openPackDetail(pack: JsonRecord) {
  selectPack(pack, true)
}

function openPackEditor(pack: JsonRecord) {
  selectPack(pack)
  mode.value = "edit"
  detailOpen.value = true
}

function closePackDetail() {
  detailOpen.value = false
}

function requestDeletePack(pack: JsonRecord | null = selected.value) {
  if (!pack) return
  if (!canDeletePack(pack)) return
  selected.value = pack
  fillForm(pack)
  const id = packId(pack)
  const version = packVersion(pack)
  if (!id || version <= 0) {
    toast.error(copy.value.toasts.deleteRequiresVersion)
    return
  }
  deleteConfirmOpen.value = true
}

function closeDeleteConfirm() {
  deleteConfirmOpen.value = false
}

function startCreate() {
  detailRequestId += 1
  detailLoading.value = false
  selected.value = null
  mode.value = "create"
  fillForm(null)
  detailOpen.value = true
}

function validatePackForm() {
  if (!form.value.title.trim()) {
    toast.error(copy.value.toasts.titleRequired)
    return false
  }
  if (!form.value.respath.trim()) {
    toast.error(copy.value.toasts.respathRequired)
    return false
  }
  if (mode.value === "edit" && (!form.value.pack_id || form.value.version <= 0)) {
    toast.error(copy.value.toasts.updateRequiresVersion)
    return false
  }
  return true
}

function packSaveErrorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return copy.value.toasts.saveFailed

  const message = String(err.message || "").toLowerCase()
  if (err.status === 409 || (message.includes("resource pack") && message.includes("already exists"))) {
    return copy.value.toasts.duplicatePack
  }
  if (err.status === 400 || message.includes("invalid_request")) {
    return copy.value.toasts.invalidRequest
  }
  return copy.value.toasts.saveFailed
}

function packActionErrorMessage(err: unknown, action: "publish" | "revert-to-draft") {
  if (!(err instanceof ApiError)) return copy.value.toasts.actionFailed

  const message = String(err.message || "").toLowerCase()
  if (action === "publish" && message.includes("thumbnail")) {
    return copy.value.toasts.publishThumbnailRequired
  }
  if (message.includes("precondition") || err.status === 409 || err.status === 412) {
    return copy.value.toasts.preconditionFailed
  }
  if (err.status === 400 || message.includes("invalid_request")) {
    return copy.value.toasts.invalidRequest
  }
  return copy.value.toasts.actionFailed
}

function packDuplicateErrorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return copy.value.toasts.duplicateFailed

  const message = String(err.message || "").toLowerCase()
  if (err.status === 409 || message.includes("already exists")) {
    return copy.value.toasts.duplicatePack
  }
  if (err.status === 400 || message.includes("invalid_request")) {
    return copy.value.toasts.invalidRequest
  }
  return copy.value.toasts.duplicateFailed
}

async function savePack() {
  if (!validatePackForm()) return

  saving.value = true
  try {
    const body: JsonRecord = {
      title: form.value.title.trim(),
      description: form.value.description.trim(),
      thumbnail_object_key: form.value.thumbnail_object_key.trim(),
      thumbnail_file_hash: form.value.thumbnail_file_hash.trim(),
      respath: form.value.respath.trim(),
      icon: form.value.icon.trim(),
      category: form.value.category.trim(),
    }

    if (mode.value === "create") {
      await apiClient("/api/lms/resource-packs", {
        method: "POST",
        body: JSON.stringify(body),
      })
      toast.success(copy.value.toasts.created)
    } else {
      body.version = form.value.version
      await apiClient(`/api/lms/resource-packs/${encodeURIComponent(form.value.pack_id)}`, {
        method: "PUT",
        body: JSON.stringify(body),
      })
      toast.success(copy.value.toasts.saved)
    }

    await load()
    detailOpen.value = false
    mode.value = "detail"
  } catch (err) {
    console.error(err)
    toast.error(packSaveErrorMessage(err))
  } finally {
    saving.value = false
  }
}

async function runPackAction(pack: JsonRecord | null, action: "publish" | "revert-to-draft") {
  const id = packId(pack)
  const version = packVersion(pack)
  if (!id || version <= 0) {
    toast.error(copy.value.toasts.actionRequiresVersion)
    return
  }

  saving.value = true
  try {
    await apiClient(`/api/lms/resource-packs/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      body: JSON.stringify({ version }),
    })
    if (action === "publish") toast.success(copy.value.toasts.published)
    if (action === "revert-to-draft") toast.success(copy.value.toasts.reverted)
    await load()
  } catch (err) {
    console.error(err)
    toast.error(packActionErrorMessage(err, action))
  } finally {
    saving.value = false
  }
}

async function duplicatePack(pack: JsonRecord | null) {
  const id = packId(pack)
  if (!id) {
    toast.error(copy.value.toasts.duplicateRequiresId)
    return
  }

  saving.value = true
  try {
    await apiClient(`/api/lms/resource-packs/${encodeURIComponent(id)}/duplicate`, {
      method: "POST",
      body: JSON.stringify({ title: copy.value.duplicateTitle(packTitle(pack)) }),
    })
    toast.success(copy.value.toasts.duplicated)
    await load()
  } catch (err) {
    console.error(err)
    toast.error(packDuplicateErrorMessage(err))
  } finally {
    saving.value = false
  }
}

async function deletePack() {
  if (!selected.value) return
  const id = packId(selected.value)
  const version = packVersion(selected.value)
  if (!id || version <= 0) {
    toast.error(copy.value.toasts.deleteRequiresVersion)
    return
  }

  saving.value = true
  try {
    await apiClient(`/api/lms/resource-packs/${encodeURIComponent(id)}?version=${version}`, {
      method: "DELETE",
    })
    toast.success(copy.value.toasts.deleted)
    deleteConfirmOpen.value = false
    detailOpen.value = false
    await load()
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.deleteFailed)
  } finally {
    saving.value = false
  }
}

async function handleThumbnailFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!form.value.pack_id) return

  uploadingThumbnail.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      upload_type: 5,
      pack_id: form.value.pack_id,
      file_name: file.name,
      content_type: file.type || "application/octet-stream",
      file_hash: hashHex
    }
    const uploadRes = await apiClient<JsonRecord>("/api/lms/upload-url", { method: "POST", body: JSON.stringify(uploadUrlReq) })

    if (!uploadRes.upload_url) throw new Error("Missing upload URL")
    const uploadResponse = await fetch(String(uploadRes.upload_url), {
      method: "PUT",
      body: file,
      headers: uploadRes.signed_headers as Record<string, string> || {}
    })
    if (!uploadResponse.ok) {
      throw new Error(`Upload failed: ${uploadResponse.status}`)
    }

    form.value.thumbnail_object_key = String(uploadRes.object_key)
    form.value.thumbnail_file_hash = hashHex
    toast.success(copy.value.toasts.thumbnailUploadSuccess)
  } catch (err: any) {
    toast.error(copy.value.toasts.thumbnailUploadFailed(err.message || String(err)))
  } finally {
    uploadingThumbnail.value = false
    if (input) input.value = ""
  }
}

function previousPage() {
  if (!canPrevious.value) return
  pageToken.value = previousTokens.value.pop() || ""
  currentPage.value = Math.max(1, currentPage.value - 1)
  void load()
}

function nextPage() {
  if (!canNext.value) return
  previousTokens.value.push(pageToken.value)
  pageToken.value = nextPageToken.value
  currentPage.value += 1
  void load()
}

watch(() => form.value.title, (newTitle) => {
  if (mode.value !== 'create') return
  if (newTitle && !form.value.respath) {
    form.value.respath = `/res-packages/${newTitle.toLowerCase().replace(/[^a-z0-9]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "")}`
  }
})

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
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" :disabled="loading" @click="load">
            <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
            <RefreshCw v-else class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="startCreate">
            <Plus class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.newPack }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 资源包列表 -->
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
            <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.pageSizeText(packs.length, pageSize) }}</span>
          </div>
        </div>

        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!packs.length" class="ui-empty">
          <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          <p class="text-xs text-slate-400">{{ copy.listDescription }}</p>
        </div>
        <div v-else>
          <div class="hidden grid-cols-[minmax(0,1fr)_84px_110px_170px] gap-4 border-b border-slate-200/70 bg-slate-50 px-5 py-3 text-xs font-medium text-slate-500 lg:grid">
            <span>{{ copy.columns.pack }}</span>
            <span>{{ copy.columns.version }}</span>
            <span class="text-center">{{ copy.columns.status }}</span>
            <span class="text-right">{{ copy.columns.action }}</span>
          </div>
          <div class="divide-y divide-slate-100">
            <template v-for="group in packGroups" :key="packId(group.primary) || group.stem">
              <!-- 版本族主行 -->
              <div
                role="button"
                tabindex="0"
                class="w-full cursor-pointer px-4 py-4 text-left outline-none transition-colors duration-150 hover:bg-slate-50 focus-visible:bg-slate-50 lg:grid lg:grid-cols-[minmax(0,1fr)_84px_110px_170px] lg:items-center lg:gap-4 lg:px-5"
                :class="packId(selected) === packId(group.primary) ? 'bg-accent-50/60' : ''"
                @click="openPackDetail(group.primary)"
                @keydown.enter="onPackRowKeydown($event, group.primary)"
                @keydown.space="onPackRowKeydown($event, group.primary)"
              >
                <div class="min-w-0" :class="isDeprecatedPack(group.primary) ? 'opacity-60' : ''">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="break-words text-sm font-medium text-ink" :title="packTitle(group.primary)">{{ packGroupTitle(group) }}</span>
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
                  <div class="mt-0.5 line-clamp-1 text-xs text-slate-400">{{ group.primary.description || "-" }}</div>
                  <div class="mt-1.5 flex flex-wrap items-center gap-2">
                    <UlidChip :value="packId(group.primary)" />
                    <RouterLink
                      :to="{ path: '/resource-pack-files', query: { pack: packId(group.primary) } }"
                      class="inline-flex items-center gap-1 text-xs text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                      @click.stop
                    >
                      {{ common.viewFiles }}
                      <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                    </RouterLink>
                  </div>
                </div>
                <div class="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 py-2 lg:mt-0 lg:block lg:border-t-0 lg:py-0" :class="isDeprecatedPack(group.primary) ? 'opacity-60' : ''">
                  <span class="ui-label lg:hidden">{{ copy.fields.version }}</span>
                  <span class="tnum text-sm text-slate-600">{{ group.primary.version || 0 }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 border-t border-slate-100 py-2 lg:block lg:justify-self-center lg:border-t-0 lg:py-0" :class="isDeprecatedPack(group.primary) ? 'opacity-60' : ''">
                  <span class="ui-label lg:hidden">{{ copy.columns.status }}</span>
                  <span class="ui-badge" :class="packStatusClass(group.primary)" :title="String(group.primary.status || '')">{{ packStatusLabel(group.primary) }}</span>
                </div>
                <div class="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3 lg:mt-0 lg:justify-end lg:border-t-0 lg:pt-0">
                  <button class="ui-btn ui-btn-secondary px-2.5" type="button" @click.stop="openPackEditor(group.primary)">
                    {{ copy.editPack }}
                  </button>
                  <RowMenu :items="packRowMenuItems(group.primary)" @select="(key) => onPackMenuSelect(group.primary, key)" />
                  <ChevronRight class="ml-auto h-4 w-4 shrink-0 text-slate-300 lg:ml-0" aria-hidden="true" />
                </div>
              </div>
              <!-- 历史版本子行：降权显示，保留原有行操作 -->
              <template v-if="expandedStems.has(group.stem)">
                <div
                  v-for="old in group.history"
                  :key="packId(old)"
                  role="button"
                  tabindex="0"
                  class="w-full cursor-pointer bg-slate-50/60 px-4 py-3 text-left outline-none transition-colors duration-150 hover:bg-slate-100/60 focus-visible:bg-slate-100/60 lg:grid lg:grid-cols-[minmax(0,1fr)_84px_110px_170px] lg:items-center lg:gap-4 lg:px-5"
                  :class="packId(selected) === packId(old) ? 'bg-accent-50/60' : ''"
                  @click="openPackDetail(old)"
                  @keydown.enter="onPackRowKeydown($event, old)"
                  @keydown.space="onPackRowKeydown($event, old)"
                >
                  <div class="min-w-0 lg:pl-2">
                    <div class="flex flex-wrap items-center gap-2" :class="isDeprecatedPack(old) ? 'opacity-60' : ''">
                      <CornerDownRight class="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                      <span class="break-words text-sm text-slate-500">{{ packTitle(old) }}</span>
                      <span v-if="isDeprecatedPack(old)" class="text-xs text-slate-400">{{ common.deprecatedMuted }}</span>
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-2 pl-5">
                      <UlidChip :value="packId(old)" />
                      <RouterLink
                        :to="{ path: '/resource-pack-files', query: { pack: packId(old) } }"
                        class="inline-flex items-center gap-1 text-xs text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
                        @click.stop
                      >
                        {{ common.viewFiles }}
                        <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
                      </RouterLink>
                    </div>
                  </div>
                  <div class="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 py-2 lg:mt-0 lg:block lg:border-t-0 lg:py-0" :class="isDeprecatedPack(old) ? 'opacity-60' : ''">
                    <span class="ui-label lg:hidden">{{ copy.fields.version }}</span>
                    <span class="tnum text-xs text-slate-500">{{ old.version || 0 }}</span>
                  </div>
                  <div class="flex items-center justify-between gap-3 border-t border-slate-100 py-2 lg:block lg:justify-self-center lg:border-t-0 lg:py-0" :class="isDeprecatedPack(old) ? 'opacity-60' : ''">
                    <span class="ui-label lg:hidden">{{ copy.columns.status }}</span>
                    <span class="ui-badge" :class="packStatusClass(old)" :title="String(old.status || '')">{{ packStatusLabel(old) }}</span>
                  </div>
                  <div class="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3 lg:mt-0 lg:justify-end lg:border-t-0 lg:pt-0">
                    <button class="ui-btn ui-btn-secondary px-2.5" type="button" @click.stop="openPackEditor(old)">
                      {{ copy.editPack }}
                    </button>
                    <RowMenu :items="packRowMenuItems(old)" @select="(key) => onPackMenuSelect(old, key)" />
                    <ChevronRight class="ml-auto h-4 w-4 shrink-0 text-slate-300 lg:ml-0" aria-hidden="true" />
                  </div>
                </div>
              </template>
            </template>
          </div>
        </div>

        <!-- 分页条 -->
        <div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
          <span class="tnum text-xs text-slate-400">{{ currentPage }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</span>
          <div class="flex items-center gap-2">
            <button class="ui-page-btn" type="button" :disabled="!canPrevious || loading" @click="previousPage">{{ copy.prev }}</button>
            <button class="ui-page-btn" type="button" :disabled="!canNext || loading" @click="nextPage">{{ copy.next }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 详情 / 编辑弹窗 -->
    <Transition name="fade">
      <div v-if="detailOpen" class="ui-modal-mask p-0 md:p-6">
        <Transition name="pop" appear>
          <section class="ui-modal-panel h-full max-h-none rounded-none md:h-auto md:max-h-[88vh] md:max-w-4xl md:rounded-xl" role="dialog" aria-modal="true">
            <div class="ui-modal-head">
              <div class="min-w-0">
                <h3 class="break-words text-[15px] font-semibold text-ink">{{ mode === "create" ? copy.createTitle : mode === "edit" ? copy.editTitle : copy.detailTitle }}</h3>
                <p class="mt-0.5 text-xs text-slate-400">{{ mode === "detail" ? copy.readonlyHint : mode === "create" ? copy.createHint : copy.editHint }}</p>
                <p v-if="detailLoading" class="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <Loader2 class="h-3.5 w-3.5 animate-spin text-accent-500" />
                  {{ copy.detailLoading }}
                </p>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <RouterLink
                  v-if="mode === 'detail' && form.pack_id"
                  :to="{ path: '/resource-pack-files', query: { pack: form.pack_id } }"
                  class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5"
                >
                  <ArrowUpRight class="h-4 w-4" />
                  <span class="hidden sm:inline">{{ common.viewFiles }}</span>
                </RouterLink>
                <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closePackDetail">
                  <X class="h-4 w-4" />
                </button>
              </div>
            </div>

            <div class="ui-modal-body space-y-5">
              <template v-if="mode === 'detail'">
                <section>
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.basic }}</h4>
                  <dl class="grid gap-x-6 gap-y-4 md:grid-cols-2">
                    <div>
                      <dt class="ui-label">{{ copy.fields.title }}</dt>
                      <dd class="mt-1 break-words text-sm text-slate-700">{{ form.title || "-" }}</dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.status }}</dt>
                      <dd class="mt-1">
                        <span class="ui-badge" :class="packStatusClass(form)" :title="String(form.status || '')">{{ packStatusLabel(form) }}</span>
                      </dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.category }}</dt>
                      <dd class="mt-1 break-words text-sm text-slate-700">{{ form.category || "-" }}</dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.icon }}</dt>
                      <dd class="mt-1 break-words text-sm text-slate-700">{{ form.icon || "-" }}</dd>
                    </div>
                    <div class="md:col-span-2">
                      <dt class="ui-label">{{ copy.fields.description }}</dt>
                      <dd class="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{{ form.description || "-" }}</dd>
                    </div>
                  </dl>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.pathThumbnail }}</h4>
                  <dl class="grid gap-x-6 gap-y-4 md:grid-cols-2">
                    <div class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.respath }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.respath" :truncate="false" /></dd>
                    </div>
                    <div class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.thumbnailObjectKey }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.thumbnail_object_key" :truncate="false" /></dd>
                    </div>
                    <div class="min-w-0 md:col-span-2">
                      <dt class="ui-label">{{ copy.fields.thumbnailFileHash }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.thumbnail_file_hash" :truncate="false" /></dd>
                    </div>
                  </dl>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.system }}</h4>
                  <dl class="grid gap-x-6 gap-y-4 md:grid-cols-3">
                    <div class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.packId }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.pack_id" /></dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.version }}</dt>
                      <dd class="tnum mt-1 text-sm text-slate-700">{{ form.version || 0 }}</dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.createdAt }}</dt>
                      <dd class="tnum mt-1 text-sm text-slate-700">{{ formatDate(form.created_at) || "-" }}</dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.updatedAt }}</dt>
                      <dd class="tnum mt-1 text-sm text-slate-700">{{ formatDate(form.updated_at) || "-" }}</dd>
                    </div>
                  </dl>
                </section>
              </template>

              <template v-else>
                <section>
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.basic }}</h4>
                  <div class="grid gap-4 md:grid-cols-2">
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.title }}</span>
                      <input v-model="form.title" class="ui-input" :placeholder="copy.placeholders.title" required />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label flex items-center gap-1.5">
                        {{ copy.fields.category }}
                        <span class="group relative inline-flex cursor-help rounded-full text-slate-400 outline-none transition-colors duration-150 hover:text-slate-600 focus-visible:text-slate-600 focus-visible:ring-2 focus-visible:ring-accent-500/60" tabindex="0" :aria-label="copy.categoryHint">
                          <Info class="h-3.5 w-3.5" aria-hidden="true" />
                          <span role="tooltip" class="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100">
                            {{ copy.categoryHint }}
                          </span>
                        </span>
                      </span>
                      <input v-model="form.category" class="ui-input" :placeholder="copy.placeholders.category" />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label flex items-center gap-1.5">
                        {{ copy.fields.icon }}
                        <span class="group relative inline-flex cursor-help rounded-full text-slate-400 outline-none transition-colors duration-150 hover:text-slate-600 focus-visible:text-slate-600 focus-visible:ring-2 focus-visible:ring-accent-500/60" tabindex="0" :aria-label="copy.iconHint">
                          <Info class="h-3.5 w-3.5" aria-hidden="true" />
                          <span role="tooltip" class="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100">
                            {{ copy.iconHint }}
                          </span>
                        </span>
                      </span>
                      <input v-model="form.icon" class="ui-input" :placeholder="copy.placeholders.icon" />
                    </label>
                    <label class="grid gap-1.5 md:col-span-2">
                      <span class="ui-label">{{ copy.fields.description }}</span>
                      <textarea v-model="form.description" class="ui-textarea min-h-24" :placeholder="copy.placeholders.description" />
                    </label>
                  </div>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.pathThumbnail }}</h4>
                  <div class="grid gap-4 md:grid-cols-2">
                    <label class="grid gap-1.5">
                      <span class="ui-label flex items-center gap-1.5">
                        <span><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.respath }}</span>
                        <span class="group relative inline-flex cursor-help rounded-full text-slate-400 outline-none transition-colors duration-150 hover:text-slate-600 focus-visible:text-slate-600 focus-visible:ring-2 focus-visible:ring-accent-500/60" tabindex="0" :aria-label="copy.respathHint">
                          <Info class="h-3.5 w-3.5" aria-hidden="true" />
                          <span role="tooltip" class="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100">
                            {{ copy.respathHint }}
                          </span>
                        </span>
                      </span>
                      <input v-model="form.respath" class="ui-input" :placeholder="copy.placeholders.respath" required />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label flex items-center gap-1.5">
                        {{ copy.fields.thumbnailObjectKey }}
                        <span class="group relative inline-flex cursor-help rounded-full text-slate-400 outline-none transition-colors duration-150 hover:text-slate-600 focus-visible:text-slate-600 focus-visible:ring-2 focus-visible:ring-accent-500/60" tabindex="0" :aria-label="copy.objectKeyHint">
                          <Info class="h-3.5 w-3.5" aria-hidden="true" />
                          <span role="tooltip" class="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100">
                            {{ copy.objectKeyHint }}
                          </span>
                        </span>
                      </span>
                      <div class="flex flex-col gap-2 sm:flex-row">
                        <input type="file" ref="thumbnailFileInput" class="hidden" accept="image/*" @change="handleThumbnailFileUpload" />
                        <input v-model="form.thumbnail_object_key" class="ui-input" :placeholder="copy.placeholders.thumbnailObjectKey" />
                        <button type="button" class="ui-btn ui-btn-secondary sm:shrink-0" :disabled="uploadingThumbnail || !form.pack_id" @click="thumbnailFileInput?.click()">
                          <Loader2 v-if="uploadingThumbnail" class="h-4 w-4 animate-spin" />
                          <UploadCloud v-else class="h-4 w-4" />
                          {{ uploadingThumbnail ? copy.uploading : copy.uploadThumbnail }}
                        </button>
                      </div>
                    </label>
                    <label class="grid gap-1.5 md:col-span-2">
                      <span class="ui-label flex items-center gap-1.5">
                        {{ copy.fields.thumbnailFileHash }}
                        <span class="group relative inline-flex cursor-help rounded-full text-slate-400 outline-none transition-colors duration-150 hover:text-slate-600 focus-visible:text-slate-600 focus-visible:ring-2 focus-visible:ring-accent-500/60" tabindex="0" :aria-label="copy.fileHashHint">
                          <Info class="h-3.5 w-3.5" aria-hidden="true" />
                          <span role="tooltip" class="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus:opacity-100">
                            {{ copy.fileHashHint }}
                          </span>
                        </span>
                      </span>
                      <input v-model="form.thumbnail_file_hash" class="ui-input" :placeholder="copy.placeholders.thumbnailFileHash" />
                    </label>
                  </div>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.system }}</h4>
                  <div class="grid gap-4 md:grid-cols-3">
                    <div v-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.packId }}</span>
                      <div class="flex min-h-9 items-center"><UlidChip :value="form.pack_id" /></div>
                    </div>
                    <div class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.status }}</span>
                      <div class="flex min-h-9 items-center rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-900/5">
                        <span class="ui-badge" :class="packStatusClass(form)" :title="String(form.status || '')">{{ packStatusLabel(form) }}</span>
                      </div>
                    </div>
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.version }}</span>
                      <input v-model.number="form.version" class="ui-input tnum" type="number" min="0" :disabled="mode === 'create'" />
                    </label>
                    <div v-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.createdAt }}</span>
                      <div class="tnum min-h-9 break-words rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-900/5">{{ formatDate(form.created_at) || "-" }}</div>
                    </div>
                    <div v-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.updatedAt }}</span>
                      <div class="tnum min-h-9 break-words rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-900/5">{{ formatDate(form.updated_at) || "-" }}</div>
                    </div>
                  </div>
                </section>
              </template>
            </div>

            <div v-if="mode !== 'detail'" class="ui-modal-foot">
              <button class="ui-btn ui-btn-primary w-full sm:w-auto" type="button" :disabled="saving" @click="savePack">
                <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                <Save v-else class="h-4 w-4" />
                {{ mode === "create" ? copy.createPack : copy.savePack }}
              </button>
            </div>
          </section>
        </Transition>
      </div>
    </Transition>

    <!-- 删除确认框 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="deleteConfirmOpen && selected" class="ui-modal-mask">
          <Transition name="pop" appear>
            <section class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <h3 class="text-[15px] font-semibold text-ink">{{ copy.deleteConfirmTitle }}</h3>
                <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" :disabled="saving" @click="closeDeleteConfirm">
                  <X class="h-4 w-4" />
                </button>
              </div>
              <div class="ui-modal-body">
                <div class="flex items-start gap-3">
                  <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <Trash2 class="h-5 w-5" />
                  </div>
                  <p class="text-sm leading-6 text-slate-600">{{ copy.deleteConfirmDescription }}</p>
                </div>
                <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                  <div class="break-words text-sm font-medium text-ink">{{ packTitle(selected) }}</div>
                  <div class="mt-1"><UlidChip :value="packId(selected)" /></div>
                </div>
              </div>
              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="saving" @click="closeDeleteConfirm">{{ copy.cancel }}</button>
                <button class="ui-btn ui-btn-danger" type="button" :disabled="saving" @click="deletePack">
                  <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                  {{ saving ? copy.deleting : copy.confirmDeleteAction }}
                </button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
