<script setup lang="ts">
import { ChevronRight, Eye, FileText, Loader2, Plus, RefreshCw, Save, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { toast } from "vue-sonner"
import ReadonlyField from "@/components/ReadonlyField.vue"
import RowMenu from "@/components/RowMenu.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { pickFirst } from "@/lib/status"

type Mode = "detail" | "edit" | "create"

const templates = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const loading = ref(false)
const saving = ref(false)
const detailLoading = ref(false)
const dialogOpen = ref(false)
const mode = ref<Mode>("detail")
const form = ref({
  template_id: "",
  name: "",
  description: "",
  html_template: "",
})
const { t } = useAdminLanguage()
const copy = computed(() => t.value.pdfTemplatesAdmin)

const hiddenRawFieldKeys = new Set(["detail", "summary", "template_id", "template_ulid", "name", "description", "html_template"])
const selectedFields = computed(() => {
  const entries = Object.entries(selected.value || {}).filter(([key]) => !hiddenRawFieldKeys.has(key))
  return Object.fromEntries(entries)
})
const previewHtml = computed(() => form.value.html_template || `<p style="color:#64748b">${copy.value.previewEmpty}</p>`)
const readonlyMode = computed(() => mode.value === "detail")

let detailRequestController: AbortController | null = null
let detailRequestSeq = 0

function fieldLabel(key: string) {
  return copy.value.fieldLabels?.[key as keyof typeof copy.value.fieldLabels] || key.replaceAll("_", " ")
}

function fieldValue(key: string, value: unknown) {
  return key.endsWith("_at") ? formatDate(value) : value
}

function templateUlid(template: JsonRecord | null | undefined) {
  return String(pickFirst(template || {}, ["template_ulid", "template_id", "id"]) || "")
}

function templateName(template: JsonRecord | null | undefined) {
  return String(pickFirst(template || {}, ["name", "title"]) || copy.value.unnamed)
}

function formFromTemplate(template: JsonRecord | null) {
  return {
    template_id: templateUlid(template),
    name: String(template?.name || ""),
    description: String(template?.description || ""),
    html_template: String(template?.html_template || ""),
  }
}

function isAbortError(err: unknown) {
  return Boolean(err && typeof err === "object" && "name" in err && err.name === "AbortError")
}

function cancelTemplateDetailRequest() {
  detailRequestSeq += 1
  detailRequestController?.abort()
  detailRequestController = null
  detailLoading.value = false
}

async function loadTemplateDetail(template: JsonRecord, signal?: AbortSignal) {
  const id = templateUlid(template)
  if (!id) return template
  const detail = await apiClient<JsonRecord>(`/api/pdf-templates/detail?template_id=${encodeURIComponent(id)}`, { signal })
  return { ...template, ...detail }
}

function openCreate() {
  cancelTemplateDetailRequest()
  mode.value = "create"
  selected.value = null
  form.value = { template_id: "", name: "", description: "", html_template: "" }
  dialogOpen.value = true
}

async function openTemplate(template: JsonRecord, nextMode: Exclude<Mode, "create">) {
  cancelTemplateDetailRequest()
  const requestSeq = detailRequestSeq
  const controller = new AbortController()
  detailRequestController = controller
  selected.value = template
  mode.value = nextMode
  form.value = formFromTemplate(template)
  dialogOpen.value = true
  detailLoading.value = true
  try {
    const detail = await loadTemplateDetail(template, controller.signal)
    if (requestSeq !== detailRequestSeq || controller.signal.aborted) return
    selected.value = detail
    form.value = formFromTemplate(selected.value)
  } catch (err) {
    if (isAbortError(err) || requestSeq !== detailRequestSeq) return
    console.error(err)
    toast.error(copy.value.toasts.loadFailed)
  } finally {
    if (requestSeq === detailRequestSeq) {
      detailLoading.value = false
      if (detailRequestController === controller) {
        detailRequestController = null
      }
    }
  }
}

function openTemplateDetail(template: JsonRecord) {
  void openTemplate(template, "detail")
}

// P6：行操作收敛为 编辑(主) + ⋯ 更多（查看详情）；仅用页面既有函数
const rowMenuItems = computed(() => [
  { key: "detail", label: copy.value.viewDetails, icon: Eye },
])

function onRowMenuSelect(template: JsonRecord, key: string) {
  if (key === "detail") openTemplateDetail(template)
}

function openTemplateEditor(template: JsonRecord) {
  void openTemplate(template, "edit")
}

function closeDialog() {
  if (saving.value) return
  if (detailLoading.value) {
    cancelTemplateDetailRequest()
  }
  dialogOpen.value = false
}

async function load() {
  loading.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/pdf-templates")
    const list = Array.isArray(data.templates) ? data.templates : []
    templates.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    if (selected.value) {
      const refreshed = templates.value.find((item) => templateUlid(item) === templateUlid(selected.value))
      if (refreshed) {
        selected.value = { ...selected.value, ...refreshed }
        if (mode.value !== "create") {
          form.value = formFromTemplate(selected.value)
        }
      } else {
        selected.value = null
        if (mode.value !== "create") {
          dialogOpen.value = false
        }
      }
    }
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.loadFailed)
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!form.value.name.trim()) {
    toast.error(copy.value.toasts.nameRequired)
    return
  }
  if (!form.value.html_template.trim()) {
    toast.error(copy.value.toasts.htmlTemplateRequired)
    return
  }
  saving.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/pdf-templates", {
      method: mode.value === "edit" ? "PUT" : "POST",
      body: JSON.stringify(mode.value === "edit" ? form.value : {
        name: form.value.name,
        description: form.value.description,
        html_template: form.value.html_template,
      }),
    })
    toast.success(copy.value.toasts.saved)
    const savedId = templateUlid(data) || form.value.template_id
    await load()
    if (savedId) {
      const refreshed = templates.value.find((item) => templateUlid(item) === savedId)
      selected.value = refreshed || selected.value
    }
    dialogOpen.value = false
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.saveFailed))
  } finally {
    saving.value = false
  }
}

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
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="load">
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="openCreate">
            <Plus class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.newTemplate }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 模板列表 -->
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
          </div>
        </div>

        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!templates.length" class="ui-empty">
          <div class="ui-empty-icon">
            <FileText class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
        </div>
        <template v-else>
          <!-- 移动端卡片列表 -->
          <div class="md:hidden">
            <div class="divide-y divide-slate-100">
              <article
                v-for="template in templates"
                :key="`m-${templateUlid(template)}`"
                class="cursor-pointer px-4 py-4 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
                :class="templateUlid(selected) === templateUlid(template) ? 'bg-accent-50/60' : ''"
                role="button"
                tabindex="0"
                @click="openTemplateDetail(template)"
                @keydown.enter.prevent="openTemplateDetail(template)"
                @keydown.space.prevent="openTemplateDetail(template)"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="break-words text-sm font-medium text-ink">{{ templateName(template) }}</div>
                    <div class="mt-0.5 line-clamp-1 text-xs text-slate-500">{{ template.description || copy.noDescription }}</div>
                    <div class="mt-1"><UlidChip :value="templateUlid(template)" /></div>
                  </div>
                  <ChevronRight class="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />
                </div>
                <div class="mt-3 divide-y divide-slate-100 text-sm">
                  <div class="flex items-start justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.columns.version }}</span>
                    <span class="tnum text-right text-slate-700">v{{ template.version || 1 }}</span>
                  </div>
                  <div class="flex items-start justify-between gap-3 py-2">
                    <span class="ui-label shrink-0">{{ copy.columns.createdAt }}</span>
                    <span class="tnum text-right text-slate-700">{{ formatDate(String(template.created_at || "")) }}</span>
                  </div>
                </div>
                <div class="mt-3 flex items-center gap-1.5">
                  <button class="ui-btn ui-btn-secondary flex-1" type="button" @click.stop="openTemplateEditor(template)">
                    {{ copy.edit }}
                  </button>
                  <RowMenu :items="rowMenuItems" @select="(key) => onRowMenuSelect(template, key)" />
                </div>
              </article>
            </div>
          </div>

          <!-- 桌面端表格 -->
          <div class="hidden overflow-x-auto md:block">
            <table class="w-full min-w-[880px] text-left text-sm">
              <thead class="ui-table-head">
                <tr>
                  <th class="ui-th">{{ copy.columns.template }}</th>
                  <th class="ui-th w-24 whitespace-nowrap">{{ copy.columns.version }}</th>
                  <th class="ui-th w-40 whitespace-nowrap">{{ copy.columns.createdAt }}</th>
                  <th class="ui-th w-44 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="template in templates"
                  :key="templateUlid(template)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
                  :class="templateUlid(selected) === templateUlid(template) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="openTemplateDetail(template)"
                  @keydown.enter.prevent="openTemplateDetail(template)"
                  @keydown.space.prevent="openTemplateDetail(template)"
                >
                  <td class="ui-td">
                    <div class="break-words font-medium text-ink">{{ templateName(template) }}</div>
                    <div class="mt-0.5 line-clamp-1 text-xs text-slate-500">{{ template.description || copy.noDescription }}</div>
                    <div class="mt-1"><UlidChip :value="templateUlid(template)" /></div>
                  </td>
                  <td class="ui-td tnum w-24 whitespace-nowrap text-slate-600">v{{ template.version || 1 }}</td>
                  <td class="ui-td tnum w-40 whitespace-nowrap text-slate-600">{{ formatDate(String(template.created_at || "")) }}</td>
                  <td class="ui-td w-44 whitespace-nowrap text-right">
                    <div class="inline-flex items-center gap-1.5">
                      <button class="ui-btn ui-btn-secondary h-8 px-2.5" type="button" @click.stop="openTemplateEditor(template)">
                        {{ copy.edit }}
                      </button>
                      <RowMenu :items="rowMenuItems" @select="(key) => onRowMenuSelect(template, key)" />
                      <ChevronRight class="h-3.5 w-3.5 text-slate-300" />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>
    </div>

    <!-- 详情 / 编辑 / 新建弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="dialogOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none rounded-none md:h-auto md:max-h-[88vh] md:max-w-4xl md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">
                    {{ mode === "create" ? copy.newTemplate : mode === "edit" ? copy.editTitle : copy.detailTitle }}
                  </h3>
                  <p v-if="mode === 'create'" class="mt-0.5 break-all text-xs text-slate-400">{{ copy.createDescription }}</p>
                  <div v-else class="mt-1"><UlidChip :value="templateUlid(selected)" /></div>
                </div>
                <button
                  class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-50"
                  type="button"
                  :aria-label="copy.close"
                  :disabled="saving"
                  @click="closeDialog"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body relative">
                <div v-if="detailLoading" class="absolute inset-0 z-10 flex items-center justify-center bg-white/70 backdrop-blur-[2px]">
                  <div class="flex items-center gap-2 rounded-lg bg-white px-4 py-3 text-sm text-slate-500 shadow-card ring-1 ring-slate-900/5">
                    <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                    {{ copy.loading }}
                  </div>
                </div>
                <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <form id="pdf-template-form" class="space-y-4" @submit.prevent="save">
                    <ReadonlyField v-if="readonlyMode" :label="copy.fields.templateId" :value="form.template_id" />
                    <label v-else-if="mode !== 'create'" class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.templateId }}</span>
                      <input v-model="form.template_id" disabled class="ui-input tnum" />
                    </label>
                    <ReadonlyField v-if="readonlyMode" :label="copy.fields.name" :value="form.name" />
                    <label v-else class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.name }}</span>
                      <input v-model="form.name" class="ui-input" maxlength="160" required />
                    </label>
                    <ReadonlyField v-if="readonlyMode" :label="copy.fields.description" :value="form.description" />
                    <label v-else class="grid gap-1.5">
                      <span class="ui-label">{{ copy.fields.description }}</span>
                      <input v-model="form.description" class="ui-input" maxlength="500" />
                    </label>
                    <ReadonlyField v-if="readonlyMode" :label="copy.fields.htmlTemplate" :value="form.html_template" mono min-height="460px" max-height="460px" />
                    <label v-else class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.fields.htmlTemplate }}</span>
                      <textarea v-model="form.html_template" class="ui-textarea min-h-80 font-mono leading-6 md:min-h-[460px]" required />
                    </label>
                  </form>

                  <div class="space-y-4">
                    <div v-if="mode === 'detail'" class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <h4 class="text-sm font-semibold text-ink">{{ copy.rawFields }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.rawHint }}</p>
                      <div class="mt-3 grid gap-3">
                        <ReadonlyField
                          v-for="(value, key) in selectedFields"
                          :key="key"
                          :label="fieldLabel(String(key))"
                          :value="fieldValue(String(key), value)"
                          :mono="Array.isArray(value) || (!!value && typeof value === 'object')"
                          :max-height="Array.isArray(value) || (!!value && typeof value === 'object') ? '180px' : undefined"
                        />
                      </div>
                    </div>
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <h4 class="text-sm font-semibold text-ink">{{ copy.preview }}</h4>
                      <iframe class="mt-3 h-80 w-full rounded-lg bg-white ring-1 ring-slate-900/5 md:h-[520px]" sandbox="allow-same-origin" :srcdoc="previewHtml" />
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="!readonlyMode" class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="saving" @click="closeDialog">{{ copy.close }}</button>
                <button class="ui-btn ui-btn-primary min-w-[140px]" type="submit" form="pdf-template-form" :disabled="saving || detailLoading">
                  <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                  <Save v-else class="h-4 w-4" />
                  {{ saving ? copy.saving : copy.saveTemplate }}
                </button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
