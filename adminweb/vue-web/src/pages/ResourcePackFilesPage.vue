<script setup lang="ts">
import { ChevronRight, Eye, FileText, Loader2, Plus, RefreshCw, Save, Trash2, UploadCloud, X } from "lucide-vue-next"
import type { Component } from "vue"
import { computed, onMounted, ref } from "vue"
import { useRoute } from "vue-router"
import { toast } from "vue-sonner"
import RowMenu from "@/components/RowMenu.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"

const pageSize = 10

const packs = ref<JsonRecord[]>([])
const files = ref<JsonRecord[]>([])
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
const packFilter = ref("")
let detailRequestId = 0
const route = useRoute()
const { t } = useAdminLanguage()
const copy = computed(() => t.value.resourcePackFilesAdmin)

const uploadingFile = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const uploadingThumbnail = ref(false)
const thumbnailFileInput = ref<HTMLInputElement | null>(null)

const fileTypeOptions = computed(() => [
  { value: 1, label: copy.value.fileTypes.video },
  { value: 2, label: copy.value.fileTypes.pdf },
  { value: 3, label: copy.value.fileTypes.zip },
])

const form = ref({
  file_id: "",
  pack_id: "",
  title: "",
  description: "",
  thumbnail_object_key: "",
  thumbnail_file_hash: "",
  file_type: 2,
  file_name: "",
  file_size: 0,
  file_hash: "",
  file_object_key: "",
  video_stream_uid: "",
  sort_order: 1,
  version: 0,
  created_at: "",
  updated_at: "",
})

const canPrevious = computed(() => previousTokens.value.length > 0)
const canNext = computed(() => !!nextPageToken.value)
const selectedPack = computed(() => packById(form.value.pack_id))

function displayValue(value: unknown) {
  const text = String(value ?? "").trim()
  return text || "-"
}

function asRecordList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)) : []
}

function fileId(file: JsonRecord | null) {
  return String(file?.file_id || "")
}

function fileTitle(file: JsonRecord | null) {
  return String(file?.title || file?.file_name || file?.file_id || copy.value.unnamed)
}

function fileVersion(file: JsonRecord | null) {
  return Number(file?.version || 0)
}

function packId(pack: JsonRecord | null) {
  return String(pack?.pack_id || "")
}

function packTitle(pack: JsonRecord | null) {
  return String(pack?.title || pack?.pack_id || copy.value.unknownPack)
}

function packById(id: unknown) {
  const value = String(id || "")
  return packs.value.find((pack) => packId(pack) === value) || null
}

function fileTypeLabel(value: unknown) {
  const numeric = Number(value || 0)
  return fileTypeOptions.value.find((option) => option.value === numeric)?.label || String(value || "-")
}

function fillForm(file: JsonRecord | null) {
  form.value = {
    file_id: String(file?.file_id || ""),
    pack_id: String(file?.pack_id || packFilter.value || packs.value[0]?.pack_id || ""),
    title: String(file?.title || ""),
    description: String(file?.description || ""),
    thumbnail_object_key: String(file?.thumbnail_object_key || ""),
    thumbnail_file_hash: String(file?.thumbnail_file_hash || ""),
    file_type: Number(file?.file_type || 2),
    file_name: String(file?.file_name || ""),
    file_size: Number(file?.file_size || 0),
    file_hash: String(file?.file_hash || ""),
    file_object_key: String(file?.file_object_key || ""),
    video_stream_uid: String(file?.video_stream_uid || ""),
    sort_order: Number(file?.sort_order || 1),
    version: Number(file?.version || 0),
    created_at: String(file?.created_at || ""),
    updated_at: String(file?.updated_at || ""),
  }
}

function mergeFileDetail(id: string, detail: JsonRecord) {
  const index = files.value.findIndex((file) => fileId(file) === id)
  const base = index >= 0 ? files.value[index] : selected.value || {}
  const merged = { ...base, ...detail }
  if (index >= 0) {
    files.value.splice(index, 1, merged)
  }
  if (selected.value && fileId(selected.value) === id) {
    selected.value = merged
    fillForm(merged)
  }
}

async function loadFileDetail(file: JsonRecord | null) {
  if (!file) return
  const id = fileId(file)
  if (!id) return

  const requestId = ++detailRequestId
  detailLoading.value = true
  try {
    const detail = await apiClient<JsonRecord>(`/api/lms/resource-pack-files/${encodeURIComponent(id)}`)
    if (requestId !== detailRequestId) return
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      mergeFileDetail(id, detail)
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

async function loadPacks() {
  const data = await apiClient<JsonRecord>("/api/lms/resource-packs?page_size=100")
  total.value = Number(data.total) || 0
  packs.value = asRecordList(data.packs || data.items)
}

async function loadFiles() {
  const url = new URL("/api/lms/resource-pack-files", window.location.origin)
  url.searchParams.set("page_size", String(pageSize))
  if (packFilter.value) url.searchParams.set("pack_id", packFilter.value)
  if (pageToken.value) url.searchParams.set("page_token", pageToken.value)

  const data = await apiClient<JsonRecord>(`${url.pathname}${url.search}`)
  files.value = asRecordList(data.files || data.items)
  nextPageToken.value = String(data.next_page_token || "")
  const nextSelected = files.value.find((file) => fileId(file) === form.value.file_id) || files.value[0] || null
  selectFile(nextSelected)
}

async function load() {
  loading.value = true
  try {
    await loadPacks()
    await loadFiles()
  } catch (err) {
    console.error(err)
    packs.value = []
    files.value = []
    selected.value = null
    fillForm(null)
    toast.error(copy.value.toasts.loadFailed)
  } finally {
    loading.value = false
  }
}

function selectFile(file: JsonRecord | null, openDetail = false) {
  selected.value = file
  mode.value = openDetail ? "detail" : file ? "edit" : "create"
  fillForm(file)
  void loadFileDetail(file)
  if (openDetail) detailOpen.value = true
}

function openFileDetail(file: JsonRecord) {
  selectFile(file, true)
}

function openFileEditor(file: JsonRecord) {
  selectFile(file)
  mode.value = "edit"
  detailOpen.value = true
}

function closeFileDetail() {
  detailOpen.value = false
}

function requestDeleteFile(file: JsonRecord | null = selected.value) {
  if (!file) return
  selected.value = file
  fillForm(file)
  const id = fileId(file)
  const version = fileVersion(file)
  if (!id || version <= 0) {
    toast.error(copy.value.toasts.deleteRequiresVersion)
    return
  }
  deleteConfirmOpen.value = true
}

function closeDeleteConfirm() {
  deleteConfirmOpen.value = false
}

type FileMenuItem = { key: string; label: string; icon?: Component; danger?: boolean; disabled?: boolean }

function fileMenuItems(): FileMenuItem[] {
  return [
    { key: "detail", label: copy.value.viewDetails, icon: Eye },
    { key: "delete", label: copy.value.deleteFile, icon: Trash2, danger: true, disabled: saving.value },
  ]
}

function onFileMenu(key: string, file: JsonRecord) {
  if (key === "detail") openFileDetail(file)
  if (key === "delete") requestDeleteFile(file)
}

function startCreate() {
  detailRequestId += 1
  detailLoading.value = false
  selected.value = null
  mode.value = "create"
  fillForm(null)
  detailOpen.value = true
}

async function saveFile() {
  if (!form.value.title.trim()) {
    toast.error(copy.value.toasts.titleRequired)
    return
  }
  if (!form.value.file_type) {
    toast.error(copy.value.toasts.typeRequired)
    return
  }
  if (mode.value === "create" && !form.value.pack_id) {
    toast.error(copy.value.toasts.packRequired)
    return
  }
  if (mode.value === "edit" && (!form.value.file_id || form.value.version <= 0)) {
    toast.error(copy.value.toasts.updateRequiresVersion)
    return
  }

  saving.value = true
  try {
    const body: JsonRecord = {
      title: form.value.title.trim(),
      description: form.value.description,
      thumbnail_object_key: form.value.thumbnail_object_key,
      thumbnail_file_hash: form.value.thumbnail_file_hash,
      file_type: form.value.file_type,
      file_name: form.value.file_name,
      file_size: Number(form.value.file_size || 0),
      file_hash: form.value.file_hash,
      file_object_key: form.value.file_object_key,
      video_stream_uid: form.value.video_stream_uid,
      sort_order: Number(form.value.sort_order || 0),
    }

    if (mode.value === "create") {
      await apiClient(`/api/lms/resource-packs/${encodeURIComponent(form.value.pack_id)}/files`, {
        method: "POST",
        body: JSON.stringify(body),
      })
      toast.success(copy.value.toasts.created)
    } else {
      body.version = form.value.version
      await apiClient(`/api/lms/resource-pack-files/${encodeURIComponent(form.value.file_id)}`, {
        method: "PUT",
        body: JSON.stringify(body),
      })
      toast.success(copy.value.toasts.saved)
    }

    await loadFiles()
    detailOpen.value = false
    mode.value = "detail"
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.saveFailed))
  } finally {
    saving.value = false
  }
}

async function deleteFile() {
  if (!selected.value) return
  const id = fileId(selected.value)
  const version = fileVersion(selected.value)
  if (!id || version <= 0) {
    toast.error(copy.value.toasts.deleteRequiresVersion)
    return
  }

  saving.value = true
  try {
    await apiClient(`/api/lms/resource-pack-files/${encodeURIComponent(id)}?version=${version}`, {
      method: "DELETE",
    })
    toast.success(copy.value.toasts.deleted)
    deleteConfirmOpen.value = false
    detailOpen.value = false
    await loadFiles()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.deleteFailed))
  } finally {
    saving.value = false
  }
}

function resetPaging() {
  pageToken.value = ""
  nextPageToken.value = ""
  previousTokens.value = []
  currentPage.value = 1
}

function changePackFilter() {
  resetPaging()
  void loadFiles()
}

async function handleFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!form.value.pack_id || !form.value.file_id) {
    toast.error(copy.value.toasts.fileSaveFirst)
    return
  }

  uploadingFile.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      upload_type: 6,
      pack_id: form.value.pack_id,
      resource_pack_file_id: form.value.file_id,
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

    form.value.file_object_key = String(uploadRes.object_key)
    form.value.file_hash = hashHex
    form.value.file_name = file.name
    form.value.file_size = file.size
    toast.success(copy.value.toasts.fileUploadSuccess)
  } catch (err: any) {
    toast.error(copy.value.toasts.fileUploadFailed(err.message || String(err)))
  } finally {
    uploadingFile.value = false
    if (input) input.value = ""
  }
}

async function handleThumbnailFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!form.value.pack_id || !form.value.file_id) {
    toast.error(copy.value.toasts.fileSaveFirst)
    return
  }

  uploadingThumbnail.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      upload_type: 6, // Reuse resource pack file upload type
      pack_id: form.value.pack_id,
      resource_pack_file_id: form.value.file_id,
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
    // Note: We use the thumbnail success message from resourcePacksAdmin, but fallback to file upload success if not found in this context, or just reuse the file upload one since we're in files page.
    toast.success(copy.value.toasts.fileUploadSuccess)
  } catch (err: any) {
    toast.error(copy.value.toasts.fileUploadFailed(err.message || String(err)))
  } finally {
    uploadingThumbnail.value = false
    if (input) input.value = ""
  }
}

function previousPage() {
  if (!canPrevious.value) return
  pageToken.value = previousTokens.value.pop() || ""
  currentPage.value = Math.max(1, currentPage.value - 1)
  void loadFiles()
}

function nextPage() {
  if (!canNext.value) return
  previousTokens.value.push(pageToken.value)
  pageToken.value = nextPageToken.value
  currentPage.value += 1
  void loadFiles()
}

onMounted(() => {
  const pack = String(route.query.pack || "")
  if (pack) packFilter.value = pack
  void load()
})
</script>

<template>
  <main class="ui-page">
    <header class="flex flex-wrap items-start justify-between gap-4 md:items-center">
      <div class="min-w-0">
        <h1 class="ui-page-title">{{ copy.title }}</h1>
        <p class="ui-page-subtitle">{{ copy.subtitle }}</p>
      </div>
      <div class="flex flex-wrap gap-3">
        <button class="ui-btn ui-btn-secondary" type="button" :disabled="loading" @click="load">
          <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
          <RefreshCw v-else class="h-4 w-4 text-slate-400" />
          {{ copy.refresh }}
        </button>
        <button class="ui-btn ui-btn-primary" type="button" @click="startCreate">
          <Plus class="h-4 w-4" />
          {{ copy.newFile }}
        </button>
      </div>
    </header>

    <section class="ui-card mt-6 px-4 py-4 md:px-6 md:py-5">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="min-w-0">
          <h2 class="text-base font-semibold text-ink">{{ copy.filterTitle }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ copy.filterDescription }}</p>
        </div>
        <select v-model="packFilter" class="ui-input sm:w-auto sm:min-w-[360px]" @change="changePackFilter">
          <option value="">{{ copy.allPacks }}</option>
          <option v-for="pack in packs" :key="packId(pack)" :value="packId(pack)">{{ copy.ownerText(packTitle(pack), packId(pack)) }}</option>
        </select>
      </div>
    </section>

    <section class="ui-card mt-4 overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-hairline px-4 py-4 md:px-6 md:py-5">
        <div class="min-w-0">
          <h2 class="text-base font-semibold text-ink">{{ copy.listTitle }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ copy.listDescription }}</p>
        </div>
        <span class="tnum ui-badge shrink-0 bg-slate-100 text-slate-600">{{ copy.pageSizeText(files.length, pageSize) }}</span>
      </div>

      <div v-if="loading" class="divide-y divide-hairline">
        <div
          v-for="i in 5"
          :key="`sk-${i}`"
          class="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_72px_130px_180px] md:items-center md:gap-5 md:py-3.5"
        >
          <div>
            <div class="skeleton h-4 w-2/5" />
            <div class="skeleton mt-2 h-3 w-4/5" />
          </div>
          <div class="skeleton h-4 w-8" />
          <div class="skeleton h-5 w-16 rounded-full" />
          <div class="skeleton h-8 w-3/5 md:w-full" />
        </div>
      </div>

      <div v-else-if="!files.length" class="ui-empty">
        <div class="ui-empty-icon">
          <FileText class="h-6 w-6" />
        </div>
        <p class="ui-empty-title">{{ copy.empty }}</p>
        <p class="ui-empty-hint">{{ copy.filterDescription }}</p>
      </div>

      <div v-else>
        <div class="hidden grid-cols-[minmax(0,1fr)_72px_130px_180px] gap-5 border-b border-edge bg-paper-sunk px-4 py-3 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400 md:grid">
          <span>{{ copy.columns.file }}</span>
          <span class="text-center">{{ copy.columns.sort }}</span>
          <span class="text-center">{{ copy.columns.type }}</span>
          <span class="text-right">{{ copy.columns.action }}</span>
        </div>
        <div class="divide-y divide-hairline">
          <div
            v-for="file in files"
            :key="fileId(file)"
            class="ui-table-row grid w-full cursor-pointer gap-3 px-4 py-4 text-left md:grid-cols-[minmax(0,1fr)_72px_130px_180px] md:items-center md:gap-5 md:py-3.5"
            :class="fileId(selected) === fileId(file) ? 'bg-brass-50/60' : ''"
            role="button"
            tabindex="0"
            @click="openFileDetail(file)"
            @keydown.enter.self.prevent="openFileDetail(file)"
            @keydown.space.self.prevent="openFileDetail(file)"
          >
            <div class="min-w-0">
              <div class="break-words text-sm font-medium text-ink md:truncate">{{ fileTitle(file) }}</div>
              <div class="mt-0.5 line-clamp-2 text-sm text-slate-500">{{ file.description || "-" }}</div>
              <div class="mt-2 flex flex-wrap items-center gap-2">
                <span class="ui-badge max-w-full bg-primary-50 text-primary-700">
                  <span class="truncate">{{ copy.ownerPrefix }}{{ packTitle(packById(file.pack_id)) }}</span>
                </span>
                <UlidChip :value="String(file.pack_id || '')" />
                <span class="tnum ui-badge bg-slate-100 text-slate-600">{{ copy.fields.version }}: {{ file.version || 0 }}</span>
              </div>
            </div>
            <div class="flex items-center justify-between gap-4 border-t border-hairline pt-3 text-sm md:block md:border-0 md:pt-0 md:text-center">
              <span class="text-xs font-medium text-slate-400 md:hidden">{{ copy.columns.sort }}</span>
              <span class="tnum text-slate-600">{{ file.sort_order || 0 }}</span>
            </div>
            <div class="flex items-center justify-between gap-4 border-t border-hairline pt-3 md:block md:justify-self-center md:border-0 md:pt-0">
              <span class="text-xs font-medium text-slate-400 md:hidden">{{ copy.columns.type }}</span>
              <span class="ui-badge bg-slate-100 text-slate-600">{{ fileTypeLabel(file.file_type) }}</span>
            </div>
            <div class="flex items-center justify-between gap-2 border-t border-hairline pt-3 md:justify-end md:border-0 md:pt-0">
              <span class="text-xs font-medium text-slate-400 md:hidden">{{ copy.columns.action }}</span>
              <div class="flex items-center gap-2">
                <button class="ui-btn ui-btn-secondary ui-btn-sm" type="button" @click.stop="openFileEditor(file)">
                  {{ copy.editFile }}
                </button>
                <RowMenu :items="fileMenuItems()" @select="(key) => onFileMenu(key, file)" />
                <ChevronRight class="hidden h-4 w-4 shrink-0 text-slate-300 md:block" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="flex flex-col items-stretch justify-between gap-3 border-t border-hairline px-4 py-4 sm:flex-row sm:items-center md:px-6">
        <span class="tnum text-center text-sm text-slate-500 sm:text-left">{{ `${currentPage} / ${Math.max(1, Math.ceil(total / pageSize))}` }}</span>
        <div class="flex flex-col gap-2 sm:flex-row">
          <button class="ui-btn ui-btn-secondary ui-btn-sm" type="button" :disabled="!canPrevious || loading" @click="previousPage">{{ copy.prev }}</button>
          <button class="ui-btn ui-btn-secondary ui-btn-sm" type="button" :disabled="!canNext || loading" @click="nextPage">{{ copy.next }}</button>
        </div>
      </div>
    </section>

    <Teleport to="body">
      <Transition name="modal">
        <div v-if="detailOpen" class="ui-modal-mask">
          <section class="ui-modal-panel max-w-[1100px]">
            <div class="flex items-start justify-between gap-4 border-b border-hairline px-4 py-4 md:px-6 md:py-5">
              <div class="min-w-0">
                <h2 class="break-words text-base font-semibold text-ink md:text-lg">{{ mode === "create" ? copy.createTitle : mode === "edit" ? copy.editTitle : copy.detailTitle }}</h2>
                <p class="mt-1 text-sm text-slate-500">{{ mode === "detail" ? copy.readonlyHint : mode === "create" ? copy.createHint : copy.editHint }}</p>
                <p v-if="detailLoading" class="mt-1 inline-flex items-center gap-2 text-xs font-medium text-primary-700">
                  <Loader2 class="h-3.5 w-3.5 animate-spin" />
                  {{ copy.detailLoading }}
                </p>
              </div>
              <button class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600" type="button" :aria-label="copy.close" @click="closeFileDetail">
                <X class="h-5 w-5" />
              </button>
            </div>

            <div class="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
              <div class="rounded-[10px] bg-primary-50 p-4">
                <div class="text-xs font-medium uppercase tracking-wider text-primary-700">{{ copy.ownerCardTitle }}</div>
                <div class="mt-1 break-words text-sm font-semibold text-ink">{{ selectedPack ? packTitle(selectedPack) : copy.selectPack }}</div>
                <div class="mt-1.5"><UlidChip :value="form.pack_id" :truncate="false" /></div>
              </div>

              <template v-if="mode === 'detail'">
                <div class="mb-3 mt-6 text-sm font-semibold text-ink">{{ copy.sections.basic }}</div>
                <dl class="grid gap-4 md:grid-cols-2">
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.fileId }}</dt>
                    <dd class="mt-1"><UlidChip :value="form.file_id" :truncate="false" /></dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.fileType }}</dt>
                    <dd class="mt-1"><span class="ui-badge bg-slate-100 text-slate-600">{{ fileTypeLabel(form.file_type) }}</span></dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.title }}</dt>
                    <dd class="mt-1 break-words text-sm text-ink">{{ displayValue(form.title) }}</dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.fileName }}</dt>
                    <dd class="mt-1 break-words text-sm text-slate-600">{{ displayValue(form.file_name) }}</dd>
                  </div>
                  <div class="min-w-0 md:col-span-2">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.description }}</dt>
                    <dd class="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{{ displayValue(form.description) }}</dd>
                  </div>
                </dl>

                <div class="mb-3 mt-6 border-t border-hairline pt-6 text-sm font-semibold text-ink">{{ copy.sections.fileThumbnail }}</div>
                <dl class="grid gap-4 md:grid-cols-2">
                  <div v-if="form.file_type !== 1" class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.fileSize }}</dt>
                    <dd class="tnum mt-1 text-sm text-slate-600">{{ displayValue(form.file_size) }}</dd>
                  </div>
                  <div v-if="form.file_type !== 1" class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.fileObjectKey }}</dt>
                    <dd class="mt-1"><UlidChip :value="form.file_object_key" :truncate="false" /></dd>
                  </div>
                  <div v-if="form.file_type !== 1" class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.fileHash }}</dt>
                    <dd class="mt-1"><UlidChip :value="form.file_hash" :truncate="false" /></dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.thumbnailObjectKey }}</dt>
                    <dd class="mt-1"><UlidChip :value="form.thumbnail_object_key" :truncate="false" /></dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.thumbnailHash }}</dt>
                    <dd class="mt-1"><UlidChip :value="form.thumbnail_file_hash" :truncate="false" /></dd>
                  </div>
                </dl>

                <div class="mb-3 mt-6 border-t border-hairline pt-6 text-sm font-semibold text-ink">{{ copy.sections.orderVersion }}</div>
                <dl class="grid gap-4 md:grid-cols-3">
                  <div v-if="form.file_type === 1" class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.videoStreamUid }}</dt>
                    <dd class="mt-1"><UlidChip :value="form.video_stream_uid" :truncate="false" /></dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.sort }}</dt>
                    <dd class="tnum mt-1 text-sm text-slate-600">{{ displayValue(form.sort_order) }}</dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.version }}</dt>
                    <dd class="tnum mt-1 text-sm text-slate-600">{{ displayValue(form.version) }}</dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.createdAt }}</dt>
                    <dd class="tnum mt-1 text-sm text-slate-600">{{ formatDate(form.created_at) || "-" }}</dd>
                  </div>
                  <div class="min-w-0">
                    <dt class="text-xs font-medium text-slate-400">{{ copy.fields.updatedAt }}</dt>
                    <dd class="tnum mt-1 text-sm text-slate-600">{{ formatDate(form.updated_at) || "-" }}</dd>
                  </div>
                </dl>
              </template>

              <template v-else>
                <div class="mb-3 mt-6 text-sm font-semibold text-ink">{{ copy.sections.basic }}</div>
                <div class="grid gap-4 md:grid-cols-2">
                  <div v-if="mode !== 'create'" class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.fileId }}</span>
                    <div class="flex min-h-10 items-center"><UlidChip :value="form.file_id" :truncate="false" /></div>
                  </div>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-danger-600" aria-hidden="true">*</span>{{ copy.fields.pack }}</span>
                    <select v-model="form.pack_id" class="ui-input" :disabled="mode === 'edit'">
                      <option value="">{{ copy.selectPack }}</option>
                      <option v-for="pack in packs" :key="packId(pack)" :value="packId(pack)">{{ copy.ownerText(packTitle(pack), packId(pack)) }}</option>
                    </select>
                  </label>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-danger-600" aria-hidden="true">*</span>{{ copy.fields.title }}</span>
                    <input v-model="form.title" class="ui-input" :placeholder="copy.placeholders.title" />
                  </label>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-danger-600" aria-hidden="true">*</span>{{ copy.fields.fileType }}</span>
                    <select v-model.number="form.file_type" class="ui-input">
                      <option v-for="option in fileTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                    </select>
                  </label>
                  <label class="grid content-start gap-1.5 md:col-span-2">
                    <span class="ui-label">{{ copy.fields.description }}</span>
                    <textarea v-model="form.description" class="ui-textarea" :placeholder="copy.placeholders.description" />
                  </label>
                </div>

                <div class="mb-3 mt-6 border-t border-hairline pt-6 text-sm font-semibold text-ink">{{ copy.sections.fileThumbnail }}</div>
                <div class="grid gap-4 md:grid-cols-2">
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.fileName }}</span>
                    <input v-model="form.file_name" class="ui-input" :placeholder="copy.placeholders.fileName" />
                  </label>
                  <label class="grid content-start gap-1.5" v-if="form.file_type !== 1">
                    <span class="ui-label">{{ copy.fields.fileSize }}</span>
                    <input v-model.number="form.file_size" class="tnum ui-input" type="number" min="0" />
                  </label>
                  <label class="grid content-start gap-1.5" v-if="form.file_type !== 1">
                    <span class="ui-label">{{ copy.fields.fileObjectKey }}</span>
                    <div class="flex flex-col gap-3 sm:flex-row">
                      <input type="file" ref="fileInput" class="hidden" @change="handleFileUpload" />
                      <input v-model="form.file_object_key" class="ui-input" :placeholder="copy.placeholders.fileObjectKey" />
                      <button type="button" class="ui-btn ui-btn-secondary sm:shrink-0" :disabled="uploadingFile || !form.file_id" :title="!form.file_id ? copy.toasts.fileSaveFirst : ''" @click="fileInput?.click()">
                        <Loader2 v-if="uploadingFile" class="h-4 w-4 animate-spin" />
                        <UploadCloud v-else class="h-4 w-4 text-slate-400" />
                        {{ uploadingFile ? (copy as any).uploading : (copy as any).uploadFile }}
                      </button>
                    </div>
                  </label>
                  <label class="grid content-start gap-1.5" v-if="form.file_type !== 1">
                    <span class="ui-label">{{ copy.fields.fileHash }}</span>
                    <input v-model="form.file_hash" class="ui-input" :placeholder="copy.placeholders.fileHash" />
                  </label>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.thumbnailObjectKey }}</span>
                    <div class="flex flex-col gap-3 sm:flex-row">
                      <input type="file" ref="thumbnailFileInput" class="hidden" accept="image/*" @change="handleThumbnailFileUpload" />
                      <input v-model="form.thumbnail_object_key" class="ui-input" :placeholder="copy.placeholders.thumbnailObjectKey" />
                      <button type="button" class="ui-btn ui-btn-secondary sm:shrink-0" :disabled="uploadingThumbnail || !form.file_id" :title="!form.file_id ? copy.toasts.fileSaveFirst : ''" @click="thumbnailFileInput?.click()">
                        <Loader2 v-if="uploadingThumbnail" class="h-4 w-4 animate-spin" />
                        <UploadCloud v-else class="h-4 w-4 text-slate-400" />
                        {{ uploadingThumbnail ? (copy as any).uploading : (copy as any).uploadFile }}
                      </button>
                    </div>
                  </label>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.thumbnailHash }}</span>
                    <input v-model="form.thumbnail_file_hash" class="ui-input" :placeholder="copy.placeholders.thumbnailHash" />
                  </label>
                </div>

                <div class="mb-3 mt-6 border-t border-hairline pt-6 text-sm font-semibold text-ink">{{ copy.sections.orderVersion }}</div>
                <div class="grid gap-4 md:grid-cols-3">
                  <label class="grid content-start gap-1.5" v-if="form.file_type === 1">
                    <span class="ui-label">{{ copy.fields.videoStreamUid }}</span>
                    <input v-model="form.video_stream_uid" class="ui-input" :placeholder="copy.placeholders.videoStreamUid" />
                  </label>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.sort }}</span>
                    <input v-model.number="form.sort_order" class="tnum ui-input" type="number" min="0" />
                  </label>
                  <label class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.version }}</span>
                    <input v-model.number="form.version" class="tnum ui-input" type="number" min="0" :disabled="mode === 'create'" />
                  </label>
                  <div v-if="mode !== 'create'" class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.createdAt }}</span>
                    <div class="tnum readonly-field readonly-field--compact">{{ formatDate(form.created_at) || "-" }}</div>
                  </div>
                  <div v-if="mode !== 'create'" class="grid content-start gap-1.5">
                    <span class="ui-label">{{ copy.fields.updatedAt }}</span>
                    <div class="tnum readonly-field readonly-field--compact">{{ formatDate(form.updated_at) || "-" }}</div>
                  </div>
                </div>
              </template>
            </div>

            <div v-if="mode !== 'detail'" class="flex shrink-0 flex-col justify-end gap-3 border-t border-hairline px-4 py-4 sm:flex-row md:px-6">
              <button class="ui-btn ui-btn-primary w-full sm:w-auto" type="button" :disabled="saving" @click="saveFile">
                <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                <Save v-else class="h-4 w-4" />
                {{ mode === "create" ? copy.createFile : copy.saveFile }}
              </button>
            </div>
          </section>
        </div>
      </Transition>
    </Teleport>

    <Teleport to="body">
      <Transition name="modal">
        <div v-if="deleteConfirmOpen && selected" class="ui-modal-mask z-50">
          <section class="ui-modal-panel md:max-w-md">
            <div class="border-b border-hairline px-4 py-4 md:px-6 md:py-5">
              <h2 class="text-base font-semibold text-ink md:text-lg">{{ copy.deleteConfirmTitle }}</h2>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
              <p class="text-sm text-slate-600">{{ copy.deleteConfirmDescription }}</p>
              <div class="mt-4 rounded-[10px] border border-hairline bg-paper-sunk p-4">
                <div class="break-words text-sm font-semibold text-ink">{{ fileTitle(selected) }}</div>
                <div class="mt-1.5"><UlidChip :value="fileId(selected)" :truncate="false" /></div>
              </div>
            </div>
            <div class="flex flex-col justify-end gap-3 border-t border-hairline px-4 py-4 sm:flex-row md:px-6">
              <button class="ui-btn ui-btn-secondary" type="button" :disabled="saving" @click="closeDeleteConfirm">{{ copy.cancel }}</button>
              <button class="ui-btn ui-btn-danger" type="button" :disabled="saving" @click="deleteFile">
                {{ saving ? copy.deleting : copy.confirmDeleteAction }}
              </button>
            </div>
          </section>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>

<style scoped>
.readonly-field {
  min-height: 2.5rem;
  width: 100%;
  border: 1px solid var(--color-edge);
  border-radius: 9px;
  background: var(--color-paper-sunk);
  padding: 0.5rem 0.75rem;
  color: var(--color-body);
  font-size: 0.875rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.readonly-field--compact {
  display: flex;
  align-items: center;
}

.readonly-field--long {
  min-height: 4.75rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 0.8125rem;
  line-height: 1.45;
  word-break: break-all;
}

.readonly-field--textarea {
  min-height: 6rem;
}

.ui-textarea {
  min-height: 5rem;
  width: 100%;
  border: 1px solid var(--color-edge);
  border-radius: 9px;
  background: var(--color-surface);
  padding: 0.5rem 0.75rem;
  font-size: 0.875rem;
  color: var(--color-ink);
  transition: border-color 200ms cubic-bezier(0.2, 0.6, 0.2, 1), box-shadow 200ms cubic-bezier(0.2, 0.6, 0.2, 1);
}

.ui-textarea::placeholder {
  color: var(--color-slate-400);
}

.ui-textarea:focus {
  border-color: var(--color-primary-400);
  outline: none;
  box-shadow: 0 0 0 2px rgb(46 92 100 / 0.12);
}
</style>
