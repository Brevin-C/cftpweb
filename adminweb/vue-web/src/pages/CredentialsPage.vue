<script setup lang="ts">
import { ChevronRight, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, X } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { pickFirst } from "@/lib/status"

type FileConstraint = {
  name: string
  type: number
  is_required: boolean
}

type DetailMode = "detail" | "create"

const definitions = ref<JsonRecord[]>([])
const selected = ref<JsonRecord | null>(null)
const loading = ref(false)
const detailLoading = ref(false)
const detailOpen = ref(false)
const creating = ref(false)
const mode = ref<DetailMode>("detail")
const name = ref("")
const category = ref("")
const description = ref("")
const respath = ref("")
const acquisitionMethod = ref("")
const constraints = ref<FileConstraint[]>([])
const { t } = useAdminLanguage()
const copy = computed(() => t.value.credentials)
const common = computed(() => t.value.common)

const fileTypes = computed(() => [
  { value: 0, label: copy.value.fileTypes.any },
  { value: 1, label: copy.value.fileTypes.image },
  { value: 2, label: copy.value.fileTypes.pdf },
  { value: 4, label: copy.value.fileTypes.video },
  { value: 8, label: copy.value.fileTypes.text },
])
const categoryOptions = computed(() => [
  { value: "Certification", label: copy.value.categoryOptions.certification },
  { value: "Exemption", label: copy.value.categoryOptions.exemption },
  { value: "Qualification", label: copy.value.categoryOptions.qualification },
  { value: "Academic", label: copy.value.categoryOptions.academic },
])
const categoryValues = computed(() => new Set(categoryOptions.value.map((option) => option.value)))

// P7：分类筛选 chips 化。列表接口一次性返回全量，纯前端 computed 过滤；
// 再点一次已激活的 chip 取消筛选（回到全部）。
const categoryFilter = ref("")
const categoryChips = computed(() =>
  categoryOptions.value.map((option) => ({
    ...option,
    count: definitions.value.filter((definition) => categoryLabel(definition.category) === option.label).length,
  })),
)
const visibleDefinitions = computed(() => {
  const active = categoryOptions.value.find((option) => option.value === categoryFilter.value)
  if (!active) return definitions.value
  return definitions.value.filter((definition) => categoryLabel(definition.category) === active.label)
})

function toggleCategoryChip(value: string) {
  categoryFilter.value = categoryFilter.value === value ? "" : value
}

function definitionUlid(definition: JsonRecord | null | undefined) {
  return String(pickFirst(definition || {}, ["cred_def_ulid", "cred_def_id", "qual_ulid"]) || "")
}

function definitionName(definition: JsonRecord | null | undefined) {
  return String(pickFirst(definition || {}, ["name", "name_hint", "title"]) || copy.value.unnamedCredential)
}

function fileConstraints(definition: JsonRecord | null | undefined) {
  const value = definition?.file_constraints
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item)) : []
}

function fileTypeLabel(type: unknown) {
  return fileTypes.value.find((item) => item.value === Number(type))?.label || String(type || "-")
}

function categoryLabel(value: unknown) {
  const text = String(value ?? "").trim()
  if (!text) return "-"
  const option = categoryOptions.value.find((item) => item.value.toLowerCase() === text.toLowerCase())
  if (option) return option.label
  if (text === "学业类") return copy.value.categoryOptions.academic
  return text
}

function resetForm() {
  name.value = ""
  category.value = ""
  description.value = ""
  respath.value = ""
  acquisitionMethod.value = ""
  constraints.value = []
  respathEdited = false
}

let respathEdited = false

watch(name, (val) => {
  if (mode.value === "create" && !respathEdited) {
    const slug = val.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    respath.value = slug ? `/gcc/credential/${slug}` : ""
  }
})

function onRespathInput() {
  respathEdited = true
}

function startCreate() {
  mode.value = "create"
  detailOpen.value = true
  resetForm()
}

function closeDetail() {
  detailOpen.value = false
  if (mode.value === "create") mode.value = "detail"
}

async function loadDefinitionDetail(definition: JsonRecord) {
  const id = definitionUlid(definition)
  if (!id) {
    selected.value = definition
    return
  }

  detailLoading.value = true
  try {
    const detail = await apiClient<JsonRecord>(`/api/credentials/definitions/${encodeURIComponent(id)}`)
    const merged = { ...definition, ...detail }
    const index = definitions.value.findIndex((item) => definitionUlid(item) === id)
    if (index >= 0) definitions.value.splice(index, 1, merged)
    selected.value = merged
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.detailLoadFailed)
    selected.value = definition
  } finally {
    detailLoading.value = false
  }
}

async function selectDefinition(definition: JsonRecord) {
  selected.value = definition
  mode.value = "detail"
  detailOpen.value = true
  await loadDefinitionDetail(definition)
}

async function load() {
  loading.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/credentials/definitions")
    const list = Array.isArray(data.definitions) ? data.definitions : []
    definitions.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    if (!selected.value || !definitions.value.some((item) => definitionUlid(item) === definitionUlid(selected.value))) {
      selected.value = definitions.value[0] || null
    }
    if (!selected.value) mode.value = "create"
    if (selected.value && mode.value === "detail") await loadDefinitionDetail(selected.value)
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.listLoadFailed)
  } finally {
    loading.value = false
  }
}

function addConstraint() {
  constraints.value.push({ name: "", type: 2, is_required: true })
}

async function createDefinition() {
  if (!name.value.trim() || !categoryValues.value.has(category.value.trim()) || !respath.value.trim() || !description.value.trim()) {
    toast.error(copy.value.toasts.requiredCreateFields)
    return
  }
  creating.value = true
  try {
    await apiClient("/api/credentials/definitions", {
      method: "POST",
      body: JSON.stringify({
        name: name.value.trim(),
        category: category.value.trim(),
        description: description.value.trim(),
        respath: respath.value.trim(),
        acquisition_method: acquisitionMethod.value.trim(),
        file_constraints: constraints.value.map((constraint) => ({
          name: constraint.name.trim(),
          type: Number(constraint.type),
          is_required: Boolean(constraint.is_required),
        })),
      }),
    })
    toast.success(copy.value.toasts.createSuccess)
    resetForm()
    mode.value = "detail"
    await load()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.createFailed))
  } finally {
    creating.value = false
  }
}

onMounted(load)
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.pageDescription">{{ copy.pageTitle }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.pageDescription }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="load">
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
          <button class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="startCreate">
            <Plus class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.newCredential }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 资格列表 -->
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.listTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.listDescription }}</p>
            </div>
            <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.total(definitions.length) }}</span>
          </div>
          <!-- P7：分类 chips（前端过滤；再点一次取消筛选） -->
          <div v-if="definitions.length" class="mt-4 flex flex-wrap items-center gap-2">
            <button
              v-for="chip in categoryChips"
              :key="chip.value"
              type="button"
              :aria-pressed="categoryFilter === chip.value"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
              :class="categoryFilter === chip.value
                ? 'bg-accent-600 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
              :disabled="loading"
              @click="toggleCategoryChip(chip.value)"
            >
              {{ chip.label }}
              <span class="tnum rounded-full px-1.5 text-[11px]" :class="categoryFilter === chip.value ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'">{{ chip.count }}</span>
            </button>
          </div>
        </div>

        <div v-if="loading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!definitions.length" class="ui-empty">
          <div class="ui-empty-icon">
            <ShieldCheck class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-slate-600">{{ copy.empty }}</p>
        </div>
        <div v-else-if="!visibleDefinitions.length" class="ui-empty">
          <div class="ui-empty-icon">
            <ShieldCheck class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-slate-600">{{ common.noResults }}</p>
        </div>
        <template v-else>
          <!-- 移动端卡片列表 -->
          <div class="md:hidden">
            <div class="divide-y divide-slate-100">
              <article
                v-for="definition in visibleDefinitions"
                :key="`m-${definitionUlid(definition)}`"
                class="cursor-pointer px-4 py-4 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
                :class="mode === 'detail' && definitionUlid(selected) === definitionUlid(definition) ? 'bg-accent-50/60' : ''"
                role="button"
                tabindex="0"
                @click="selectDefinition(definition)"
                @keydown.enter.prevent="selectDefinition(definition)"
                @keydown.space.prevent="selectDefinition(definition)"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="break-words text-sm font-medium text-ink">{{ definitionName(definition) }}</div>
                    <div class="mt-1"><UlidChip :value="definitionUlid(definition)" /></div>
                  </div>
                  <span class="ui-badge shrink-0 border-slate-200 bg-slate-50 text-slate-600">{{ categoryLabel(definition.category) }}</span>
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
            <table class="w-full min-w-[720px] text-left text-sm">
              <thead class="ui-table-head">
                <tr>
                  <th class="ui-th">{{ copy.columns.credential }}</th>
                  <th class="ui-th w-44 whitespace-nowrap">{{ copy.columns.category }}</th>
                  <th class="ui-th w-28 whitespace-nowrap text-right">{{ copy.columns.action }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="definition in visibleDefinitions"
                  :key="definitionUlid(definition)"
                  class="cursor-pointer transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/60"
                  :class="mode === 'detail' && definitionUlid(selected) === definitionUlid(definition) ? 'bg-accent-50/60' : ''"
                  role="button"
                  tabindex="0"
                  @click="selectDefinition(definition)"
                  @keydown.enter.prevent="selectDefinition(definition)"
                  @keydown.space.prevent="selectDefinition(definition)"
                >
                  <td class="ui-td">
                    <div class="font-medium text-ink">{{ definitionName(definition) }}</div>
                    <div class="mt-1"><UlidChip :value="definitionUlid(definition)" /></div>
                  </td>
                  <td class="ui-td w-44 whitespace-nowrap">
                    <span class="ui-badge border-slate-200 bg-slate-50 text-slate-600">{{ categoryLabel(definition.category) }}</span>
                  </td>
                  <td class="ui-td w-28 whitespace-nowrap text-right">
                    <span class="inline-flex items-center gap-1 text-sm font-medium text-accent-700">
                      {{ copy.viewDetails }}
                      <ChevronRight class="h-3.5 w-3.5" />
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>
    </div>

    <!-- 详情 / 新建弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="detailOpen" class="ui-modal-mask p-0 md:p-6">
          <Transition name="pop" appear>
            <section class="ui-modal-panel h-full max-h-none rounded-none md:h-auto md:max-h-[88vh] md:max-w-4xl md:rounded-xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h3 class="break-words text-[15px] font-semibold text-ink">{{ mode === "create" ? copy.createTitle : selected ? definitionName(selected) : copy.detailTitle }}</h3>
                  <p v-if="mode === 'create'" class="mt-0.5 break-all text-xs text-slate-400">{{ copy.createHint }}</p>
                  <div v-else-if="definitionUlid(selected)" class="mt-1"><UlidChip :value="definitionUlid(selected)" /></div>
                  <p v-else class="mt-0.5 text-xs text-slate-400">{{ copy.selectCredential }}</p>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <Loader2 v-if="detailLoading" class="h-4 w-4 animate-spin text-accent-500" />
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

              <div class="ui-modal-body">
                <template v-if="mode === 'create'">
                  <div class="grid gap-5">
                    <div class="grid items-start gap-4 md:grid-cols-2">
                      <label class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500">*</span>{{ copy.labels.name }}</span>
                        <input v-model="name" class="ui-input" maxlength="120" :placeholder="copy.placeholders.name" />
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500">*</span>{{ copy.labels.category }}</span>
                        <select v-model="category" class="ui-input">
                          <option value="" disabled>{{ copy.placeholders.category }}</option>
                          <option v-for="option in categoryOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                        </select>
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500">*</span>{{ copy.labels.respath }}</span>
                        <input v-model="respath" class="ui-input" maxlength="240" :placeholder="copy.placeholders.respath" @input="onRespathInput" />
                        <p class="text-xs text-slate-400">{{ copy.respathHint }}</p>
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.labels.acquisitionMethod }}</span>
                        <input v-model="acquisitionMethod" class="ui-input" maxlength="240" :placeholder="copy.placeholders.optional" />
                      </label>
                    </div>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500">*</span>{{ copy.labels.description }}</span>
                      <textarea v-model="description" class="ui-textarea min-h-28" maxlength="1000" :placeholder="copy.placeholders.description" />
                    </label>
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
                        <div class="min-w-0">
                          <h4 class="text-sm font-semibold text-ink">{{ copy.labels.fileConstraints }}</h4>
                          <p class="mt-0.5 text-xs text-slate-400">{{ copy.fileConstraintsHint }}</p>
                        </div>
                        <button class="ui-btn ui-btn-secondary w-full sm:w-auto" type="button" @click="addConstraint">
                          <Plus class="h-4 w-4" />
                          {{ copy.addFile }}
                        </button>
                      </div>
                      <div
                        v-for="(constraint, index) in constraints"
                        :key="index"
                        class="mb-3 grid items-center gap-3 rounded-lg bg-white p-3 ring-1 ring-slate-900/5 last:mb-0 md:grid-cols-[minmax(0,1fr)_170px_100px_auto]"
                      >
                        <input v-model="constraint.name" class="ui-input" maxlength="120" :placeholder="copy.placeholders.filePurpose" />
                        <select v-model.number="constraint.type" class="ui-input">
                          <option v-for="type in fileTypes" :key="type.value" :value="type.value">{{ type.label }}</option>
                        </select>
                        <label class="flex items-center gap-2 text-sm font-medium text-slate-700">
                          <input v-model="constraint.is_required" class="h-4 w-4 shrink-0 accent-accent-600" type="checkbox" />
                          {{ copy.required }}
                        </label>
                        <button
                          class="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 ring-1 ring-slate-200 ring-inset transition-colors duration-150 hover:bg-red-50 hover:text-red-600"
                          type="button"
                          @click="constraints.splice(index, 1)"
                        >
                          <Trash2 class="h-4 w-4" />
                        </button>
                      </div>
                      <p v-if="!constraints.length" class="text-sm text-slate-500">{{ copy.noFileConstraints }}</p>
                    </div>
                  </div>
                </template>

                <template v-else>
                  <div v-if="!selected" class="ui-empty">
                    <div class="ui-empty-icon">
                      <ShieldCheck class="h-5 w-5" />
                    </div>
                    <p class="text-sm font-medium text-slate-600">{{ copy.selectCredential }}</p>
                  </div>
                  <div v-else class="space-y-4">
                    <div class="grid gap-3 md:grid-cols-2">
                      <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ copy.labels.name }}</div>
                        <div class="mt-1.5 break-all text-sm font-medium text-ink">{{ definitionName(selected) }}</div>
                      </div>
                      <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ copy.labels.category }}</div>
                        <div class="mt-1.5 break-all text-sm font-medium text-ink">{{ categoryLabel(selected.category) }}</div>
                      </div>
                      <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ copy.labels.respath }}</div>
                        <div class="tnum mt-1.5 break-all text-sm text-slate-700">{{ selected.respath || "-" }}</div>
                      </div>
                      <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="ui-label">{{ copy.labels.description }}</div>
                        <div class="mt-1.5 break-all text-sm text-slate-700">{{ selected.description || "-" }}</div>
                      </div>
                    </div>

                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <h4 class="text-sm font-semibold text-ink">{{ copy.labels.requiredFiles }}</h4>
                      <p v-if="!fileConstraints(selected).length" class="mt-2 text-sm text-slate-500">{{ copy.noFileConstraints }}</p>
                      <div v-else class="mt-3 grid gap-3 md:grid-cols-2">
                        <div v-for="constraint in fileConstraints(selected)" :key="String(constraint.name)" class="rounded-lg bg-white p-4 ring-1 ring-slate-900/5">
                          <div class="text-sm font-medium text-ink">{{ constraint.name || copy.unnamedFile }}</div>
                          <div class="mt-1 text-xs text-slate-500">
                            {{ copy.fileTypePrefix }} {{ fileTypeLabel(constraint.type) }}
                            · {{ constraint.is_required ? copy.required : copy.optional }}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </template>
              </div>

              <div v-if="mode === 'create'" class="ui-modal-foot">
                <button class="ui-btn ui-btn-secondary" type="button" :disabled="creating" @click="closeDetail">{{ copy.cancel }}</button>
                <button class="ui-btn ui-btn-primary min-w-[120px]" type="button" :disabled="creating" @click="createDefinition">
                  <Loader2 v-if="creating" class="h-4 w-4 animate-spin" />
                  {{ creating ? copy.creating : copy.create }}
                </button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>
  </main>
</template>
