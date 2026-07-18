<script setup lang="ts">
import { ChevronRight, Eye, Inbox, Loader2, Plus, RefreshCw, Save, Trash2, X, UploadCloud } from "lucide-vue-next"
import { computed, onMounted, ref, type Component } from "vue"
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

type FileRowMenuItem = { key: string; label: string; icon?: Component; danger?: boolean; disabled?: boolean }

function fileRowMenuItems(): FileRowMenuItem[] {
  return [
    { key: "detail", label: copy.value.viewDetails, icon: Eye },
    { key: "delete", label: copy.value.deleteFile, icon: Trash2, danger: true, disabled: saving.value },
  ]
}

function onFileMenuSelect(file: JsonRecord, key: string) {
  if (key === "detail") openFileDetail(file)
  else if (key === "delete") requestDeleteFile(file)
}

function onFileRowKeydown(event: KeyboardEvent, file: JsonRecord) {
  if (event.target !== event.currentTarget) return
  event.preventDefault()
  openFileDetail(file)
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
  const pack = typeof route.query.pack === "string" ? route.query.pack.trim() : ""
  if (pack) packFilter.value = pack
  void load()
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
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" :disabled="loading" @click="load">
            <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
            <RefreshCw v-else class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="startCreate">
            <Plus class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.newFile }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 资源文件列表（含筛选区） -->
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
            <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.pageSizeText(files.length, pageSize) }}</span>
          </div>
          <div class="mt-4 grid gap-3 lg:grid-cols-2">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.filterTitle }}</span>
              <select v-model="packFilter" class="ui-input" @change="changePackFilter">
                <option value="">{{ copy.allPacks }}</option>
                <option v-for="pack in packs" :key="packId(pack)" :value="packId(pack)">{{ copy.ownerText(packTitle(pack), packId(pack)) }}</option>
              </select>
              <p class="text-xs text-slate-400">{{ copy.filterDescription }}</p>
            </label>
          </div>
        </div>

        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!files.length" class="ui-empty">
          <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
          <p class="text-xs text-slate-400">{{ copy.filterDescription }}</p>
        </div>
        <div v-else>
          <div class="hidden grid-cols-[minmax(0,1fr)_72px_130px_170px] gap-4 border-b border-slate-200/70 bg-slate-50 px-5 py-3 text-xs font-medium text-slate-500 md:grid">
            <span>{{ copy.columns.file }}</span>
            <span class="text-center">{{ copy.columns.sort }}</span>
            <span class="text-center">{{ copy.columns.type }}</span>
            <span class="text-right">{{ copy.columns.action }}</span>
          </div>
          <div class="divide-y divide-slate-100">
            <div
              v-for="file in files"
              :key="fileId(file)"
              role="button"
              tabindex="0"
              class="w-full cursor-pointer px-4 py-4 text-left outline-none transition-colors duration-150 hover:bg-slate-50 focus-visible:bg-slate-50 md:grid md:grid-cols-[minmax(0,1fr)_72px_130px_170px] md:items-center md:gap-4 md:px-5"
              :class="fileId(selected) === fileId(file) ? 'bg-accent-50/60' : ''"
              @click="openFileDetail(file)"
              @keydown.enter="onFileRowKeydown($event, file)"
              @keydown.space="onFileRowKeydown($event, file)"
            >
              <div class="min-w-0">
                <div class="break-words text-sm font-medium text-ink md:truncate">{{ fileTitle(file) }}</div>
                <div class="mt-0.5 line-clamp-2 text-xs text-slate-400">{{ file.description || "-" }}</div>
                <div class="mt-2 flex flex-wrap items-center gap-1.5">
                  <span class="max-w-full break-words rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">{{ copy.ownerPrefix }}{{ packTitle(packById(file.pack_id)) }}</span>
                  <UlidChip :value="String(file.pack_id || '')" />
                  <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">{{ copy.fields.version }} {{ file.version || 0 }}</span>
                </div>
              </div>
              <div class="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 py-2 md:mt-0 md:block md:border-t-0 md:py-0 md:text-center">
                <span class="ui-label md:hidden">{{ copy.columns.sort }}</span>
                <span class="tnum text-sm text-slate-600">{{ file.sort_order || 0 }}</span>
              </div>
              <div class="flex items-center justify-between gap-3 border-t border-slate-100 py-2 md:block md:justify-self-center md:border-t-0 md:py-0">
                <span class="ui-label md:hidden">{{ copy.columns.type }}</span>
                <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ fileTypeLabel(file.file_type) }}</span>
              </div>
              <div class="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3 md:mt-0 md:justify-end md:border-t-0 md:pt-0">
                <button class="ui-btn ui-btn-secondary px-2.5" type="button" @click.stop="openFileEditor(file)">
                  {{ copy.editFile }}
                </button>
                <RowMenu :items="fileRowMenuItems()" @select="(key) => onFileMenuSelect(file, key)" />
                <ChevronRight class="ml-auto h-4 w-4 shrink-0 text-slate-300 md:ml-0" aria-hidden="true" />
              </div>
            </div>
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
              <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeFileDetail">
                <X class="h-4 w-4" />
              </button>
            </div>

            <div class="ui-modal-body space-y-5">
              <!-- 所属资源包 -->
              <div class="rounded-lg bg-accent-50 p-4">
                <div class="ui-label">{{ copy.ownerCardTitle }}</div>
                <div class="mt-1.5 break-words text-sm font-medium text-ink">{{ selectedPack ? packTitle(selectedPack) : form.pack_id ? copy.unknownPack : copy.selectPack }}</div>
                <div class="mt-1"><UlidChip :value="form.pack_id" /></div>
              </div>

              <!-- 只读详情：定义列表 -->
              <template v-if="mode === 'detail'">
                <section>
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.basic }}</h4>
                  <dl class="grid gap-x-6 gap-y-4 md:grid-cols-2">
                    <div class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.fileId }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.file_id" /></dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.fileType }}</dt>
                      <dd class="mt-1"><span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ fileTypeLabel(form.file_type) }}</span></dd>
                    </div>
                    <div class="md:col-span-2">
                      <dt class="ui-label">{{ copy.fields.title }}</dt>
                      <dd class="mt-1 break-words text-sm text-slate-700">{{ displayValue(form.title) }}</dd>
                    </div>
                    <div class="md:col-span-2">
                      <dt class="ui-label">{{ copy.fields.description }}</dt>
                      <dd class="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{{ displayValue(form.description) }}</dd>
                    </div>
                  </dl>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.fileThumbnail }}</h4>
                  <dl class="grid gap-x-6 gap-y-4 md:grid-cols-2">
                    <div>
                      <dt class="ui-label">{{ copy.fields.fileName }}</dt>
                      <dd class="mt-1 break-words text-sm text-slate-700">{{ displayValue(form.file_name) }}</dd>
                    </div>
                    <div v-if="form.file_type !== 1">
                      <dt class="ui-label">{{ copy.fields.fileSize }}</dt>
                      <dd class="tnum mt-1 text-sm text-slate-700">{{ displayValue(form.file_size) }}</dd>
                    </div>
                    <div v-if="form.file_type !== 1" class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.fileObjectKey }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.file_object_key" :truncate="false" /></dd>
                    </div>
                    <div v-if="form.file_type !== 1" class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.fileHash }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.file_hash" :truncate="false" /></dd>
                    </div>
                    <div class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.thumbnailObjectKey }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.thumbnail_object_key" :truncate="false" /></dd>
                    </div>
                    <div class="min-w-0">
                      <dt class="ui-label">{{ copy.fields.thumbnailHash }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.thumbnail_file_hash" :truncate="false" /></dd>
                    </div>
                  </dl>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.orderVersion }}</h4>
                  <dl class="grid gap-x-6 gap-y-4 md:grid-cols-3">
                    <div v-if="form.file_type === 1" class="min-w-0 md:col-span-3">
                      <dt class="ui-label">{{ copy.fields.videoStreamUid }}</dt>
                      <dd class="mt-1"><UlidChip :value="form.video_stream_uid" :truncate="false" /></dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.sort }}</dt>
                      <dd class="tnum mt-1 text-sm text-slate-700">{{ displayValue(form.sort_order) }}</dd>
                    </div>
                    <div>
                      <dt class="ui-label">{{ copy.fields.version }}</dt>
                      <dd class="tnum mt-1 text-sm text-slate-700">{{ displayValue(form.version) }}</dd>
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

              <!-- 新建 / 编辑表单 -->
              <template v-else>
                <section>
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.basic }}</h4>
                  <div class="grid gap-4 md:grid-cols-2">
                    <div v-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.fileId }}</span>
                      <div class="flex min-h-9 items-center"><UlidChip :value="form.file_id" /></div>
                    </div>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.pack }}</span>
                      <select v-model="form.pack_id" class="ui-input" :disabled="mode === 'edit'">
                        <option value="">{{ copy.selectPack }}</option>
                        <option v-for="pack in packs" :key="packId(pack)" :value="packId(pack)">{{ copy.ownerText(packTitle(pack), packId(pack)) }}</option>
                      </select>
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.title }}</span>
                      <input v-model="form.title" class="ui-input" :placeholder="copy.placeholders.title" />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.fileType }}</span>
                      <select v-model.number="form.file_type" class="ui-input">
                        <option v-for="option in fileTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                      </select>
                    </label>
                    <label class="grid gap-1.5 md:col-span-2">
                      <span class="ui-label">{{ copy.fields.description }}</span>
                      <textarea v-model="form.description" class="ui-textarea min-h-20" :placeholder="copy.placeholders.description" />
                    </label>
                  </div>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.fileThumbnail }}</h4>
                  <div class="grid gap-4 md:grid-cols-2">
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.fileName }}</span>
                      <input v-model="form.file_name" class="ui-input" :placeholder="copy.placeholders.fileName" />
                    </label>
                    <label v-if="form.file_type !== 1" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.fileSize }}</span>
                      <input v-model.number="form.file_size" class="ui-input tnum" type="number" min="0" />
                    </label>
                    <label v-if="form.file_type !== 1" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.fileObjectKey }}</span>
                      <div class="flex flex-col gap-2 sm:flex-row">
                        <input type="file" ref="fileInput" class="hidden" @change="handleFileUpload" />
                        <input v-model="form.file_object_key" class="ui-input" :placeholder="copy.placeholders.fileObjectKey" />
                        <button type="button" class="ui-btn ui-btn-secondary sm:shrink-0" :disabled="uploadingFile || !form.file_id" :title="!form.file_id ? copy.toasts.fileSaveFirst : ''" @click="fileInput?.click()">
                          <Loader2 v-if="uploadingFile" class="h-4 w-4 animate-spin" />
                          <UploadCloud v-else class="h-4 w-4" />
                          {{ uploadingFile ? copy.uploading : copy.uploadFile }}
                        </button>
                      </div>
                    </label>
                    <label v-if="form.file_type !== 1" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.fileHash }}</span>
                      <input v-model="form.file_hash" class="ui-input tnum" :placeholder="copy.placeholders.fileHash" />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.thumbnailObjectKey }}</span>
                      <div class="flex flex-col gap-2 sm:flex-row">
                        <input type="file" ref="thumbnailFileInput" class="hidden" accept="image/*" @change="handleThumbnailFileUpload" />
                        <input v-model="form.thumbnail_object_key" class="ui-input" :placeholder="copy.placeholders.thumbnailObjectKey" />
                        <button type="button" class="ui-btn ui-btn-secondary sm:shrink-0" :disabled="uploadingThumbnail || !form.file_id" :title="!form.file_id ? copy.toasts.fileSaveFirst : ''" @click="thumbnailFileInput?.click()">
                          <Loader2 v-if="uploadingThumbnail" class="h-4 w-4 animate-spin" />
                          <UploadCloud v-else class="h-4 w-4" />
                          {{ uploadingThumbnail ? copy.uploading : copy.uploadThumbnail }}
                        </button>
                      </div>
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.thumbnailHash }}</span>
                      <input v-model="form.thumbnail_file_hash" class="ui-input tnum" :placeholder="copy.placeholders.thumbnailHash" />
                    </label>
                  </div>
                </section>

                <section class="border-t border-slate-100 pt-5">
                  <h4 class="mb-3 text-sm font-semibold text-ink">{{ copy.sections.orderVersion }}</h4>
                  <div class="grid gap-4 md:grid-cols-3">
                    <label v-if="form.file_type === 1" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.videoStreamUid }}</span>
                      <input v-model="form.video_stream_uid" class="ui-input" :placeholder="copy.placeholders.videoStreamUid" />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.sort }}</span>
                      <input v-model.number="form.sort_order" class="ui-input tnum" type="number" min="0" />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.version }}</span>
                      <input v-model.number="form.version" class="ui-input tnum" type="number" min="0" :disabled="mode === 'create'" />
                    </label>
                    <div v-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.createdAt }}</span>
                      <div class="tnum flex min-h-9 items-center text-sm text-slate-700">{{ formatDate(form.created_at) || "-" }}</div>
                    </div>
                    <div v-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.updatedAt }}</span>
                      <div class="tnum flex min-h-9 items-center text-sm text-slate-700">{{ formatDate(form.updated_at) || "-" }}</div>
                    </div>
                  </div>
                </section>
              </template>
            </div>

            <div v-if="mode !== 'detail'" class="ui-modal-foot">
              <button class="ui-btn ui-btn-primary w-full sm:w-auto" type="button" :disabled="saving" @click="saveFile">
                <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                <Save v-else class="h-4 w-4" />
                {{ mode === "create" ? copy.createFile : copy.saveFile }}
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
                  <div class="break-words text-sm font-medium text-ink">{{ fileTitle(selected) }}</div>
                  <div class="mt-1"><UlidChip :value="fileId(selected)" /></div>
                </div>
              </div>
              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="saving" @click="closeDeleteConfirm">{{ copy.cancel }}</button>
                <button class="ui-btn ui-btn-danger" type="button" :disabled="saving" @click="deleteFile">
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
