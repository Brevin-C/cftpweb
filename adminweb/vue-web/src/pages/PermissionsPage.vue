<script setup lang="ts">
import { FileWarning, Loader2, RefreshCw, Search, ShieldCheck, ShieldOff, UserX, X } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { toast } from "vue-sonner"
import JsonPreview from "@/components/JsonPreview.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

type PermissionAction = "grant" | "revoke-upload" | "mark-expired" | "revoke-credential"

const definitions = ref<JsonRecord[]>([])
const selectedDefinition = ref<JsonRecord | null>(null)
const candidateUlid = ref("")
const reason = ref("")
const checkResult = ref<JsonRecord | null>(null)
const definitionsLoading = ref(false)
const loading = ref(false)
const activeAction = ref<PermissionAction | null>(null)
const detailOpen = ref(false)
const { t, isZh } = useAdminLanguage()
const copy = computed(() => t.value.permissions)

const credDefUlid = computed(() => definitionUlid(selectedDefinition.value))
const canCheck = computed(() => Boolean(candidateUlid.value.trim() && credDefUlid.value))
const resultFields = computed(() => checkResult.value || {})
const viewDetailLabel = computed(() => copy.value.viewDetail || (isZh.value ? "查看详情" : "View Details"))
const detailDialogTitle = computed(() => copy.value.detailDialogTitle || (isZh.value ? "权限详情" : "Permission Details"))
const closeLabel = computed(() => copy.value.close || (isZh.value ? "关闭" : "Close"))
const clearInputLabel = computed(() => copy.value.clearInput || (isZh.value ? "清除输入" : "Clear input"))

const actions = computed(() => [
  {
    key: "grant" as const,
    title: copy.value.actions.grant.title,
    desc: copy.value.actions.grant.desc,
    endpoint: "/api/permissions/grant",
    icon: ShieldCheck,
    tone: "bg-accent-600 text-white shadow-sm hover:bg-accent-700",
  },
  {
    key: "revoke-upload" as const,
    title: copy.value.actions.revokeUpload.title,
    desc: copy.value.actions.revokeUpload.desc,
    endpoint: "/api/permissions/revoke",
    icon: ShieldOff,
    tone: "bg-white text-amber-700 ring-1 ring-amber-200 ring-inset hover:bg-amber-50",
  },
  {
    key: "mark-expired" as const,
    title: copy.value.actions.markExpired.title,
    desc: copy.value.actions.markExpired.desc,
    endpoint: "/api/permissions/mark-expired",
    icon: FileWarning,
    tone: "bg-white text-red-700 ring-1 ring-red-200 ring-inset hover:bg-red-50",
  },
  {
    key: "revoke-credential" as const,
    title: copy.value.actions.revokeCredential.title,
    desc: copy.value.actions.revokeCredential.desc,
    endpoint: "/api/permissions/revoke-credential",
    icon: UserX,
    tone: "bg-red-600 text-white shadow-sm hover:bg-red-700",
  },
])

function definitionUlid(definition: JsonRecord | null | undefined) {
  return String(pickFirst(definition || {}, ["cred_def_ulid", "cred_def_id", "qual_ulid"]) || "")
}

function definitionName(definition: JsonRecord | null | undefined) {
  return String(pickFirst(definition || {}, ["name", "name_hint", "title"]) || definitionUlid(definition) || copy.value.unnamedDefinition)
}

function selectDefinition(definition: JsonRecord) {
  const changed = definitionUlid(selectedDefinition.value) !== definitionUlid(definition)
  selectedDefinition.value = definition
  if (changed) checkResult.value = null
}

function openDetail(definition: JsonRecord) {
  selectDefinition(definition)
  detailOpen.value = true
}

function clearCandidate() {
  candidateUlid.value = ""
  checkResult.value = null
  detailOpen.value = false
}

function resultStatus() {
  return pickFirst(checkResult.value || {}, ["credential_status", "status", "state", "eligible"])
}

async function loadDefinitions() {
  definitionsLoading.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/credentials/definitions")
    const list = Array.isArray(data.definitions) ? data.definitions : []
    definitions.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    if (!selectedDefinition.value || !definitions.value.some((item) => definitionUlid(item) === definitionUlid(selectedDefinition.value))) {
      selectedDefinition.value = definitions.value[0] || null
    }
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.definitionsLoadFailed)
  } finally {
    definitionsLoading.value = false
  }
}

async function check() {
  if (!canCheck.value) {
    toast.error(copy.value.toasts.checkRequired)
    return
  }
  const targetCandidateUlid = candidateUlid.value.trim()
  const targetCredDefUlid = credDefUlid.value
  loading.value = true
  try {
    const result = await apiClient<JsonRecord>(
      `/api/permissions/check?candidate_ulid=${encodeURIComponent(targetCandidateUlid)}&cred_def_ulid=${encodeURIComponent(targetCredDefUlid)}`,
    )
    if (candidateUlid.value.trim() !== targetCandidateUlid || credDefUlid.value !== targetCredDefUlid) return
    checkResult.value = result
    detailOpen.value = true
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.checkFailed))
  } finally {
    loading.value = false
  }
}

async function runAction(action: { key: PermissionAction; endpoint: string }) {
  if (!canCheck.value) {
    toast.error(copy.value.toasts.actionRequired)
    return
  }
  if (!reason.value.trim()) {
    toast.error(copy.value.toasts.reasonRequired)
    return
  }
  activeAction.value = action.key
  loading.value = true
  try {
    await apiClient(action.endpoint, {
      method: "POST",
      body: JSON.stringify({
        candidate_ulid: candidateUlid.value.trim(),
        cred_def_ulid: credDefUlid.value,
        reason: reason.value.trim(),
      }),
    })
    toast.success(copy.value.toasts.actionSuccess)
    reason.value = ""
    await check()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.actionFailed))
  } finally {
    activeAction.value = null
    loading.value = false
  }
}

onMounted(loadDefinitions)
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" :disabled="definitionsLoading" @click="loadDefinitions">
            <Loader2 v-if="definitionsLoading" class="h-4 w-4 animate-spin" />
            <RefreshCw v-else class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.refreshDefinitions }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 查询目标 -->
      <section class="ui-card mb-4 p-4 md:p-5">
        <h2 class="text-[15px] font-semibold text-ink">{{ copy.targetTitle }}</h2>
        <div class="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <label class="grid gap-1.5">
            <span class="ui-label">{{ copy.candidateUlid }}</span>
            <div class="relative">
              <input v-model="candidateUlid" class="ui-input tnum pr-9" maxlength="64" :placeholder="copy.candidatePlaceholder" />
              <button
                v-if="candidateUlid"
                class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                type="button"
                :aria-label="clearInputLabel"
                :title="clearInputLabel"
                @click="clearCandidate"
              >
                <X class="h-3.5 w-3.5" />
              </button>
            </div>
          </label>
          <button class="ui-btn ui-btn-primary" type="button" :disabled="loading || !canCheck" @click="check">
            <Loader2 v-if="loading && !activeAction" class="h-4 w-4 animate-spin" />
            <Search v-else class="h-4 w-4" />
            {{ copy.checkPermission }}
          </button>
        </div>
      </section>

      <!-- 资格定义 -->
      <section class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.definitionsTitle }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.definitionsDescription }}</p>
            </div>
            <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ definitions.length }}</span>
          </div>
        </div>
        <div v-if="definitionsLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!definitions.length" class="ui-empty">
          <div class="ui-empty-icon">
            <ShieldCheck class="h-5 w-5" />
          </div>
          <p class="text-sm font-medium text-slate-600">{{ copy.emptyDefinitions }}</p>
        </div>
        <div v-else class="divide-y divide-slate-100">
          <div
            v-for="definition in definitions"
            :key="definitionUlid(definition)"
            class="grid cursor-pointer gap-3 px-4 py-4 transition-colors duration-150 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:px-5"
            :class="definitionUlid(selectedDefinition) === definitionUlid(definition) ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
            @click="selectDefinition(definition)"
          >
            <div class="min-w-0">
              <div class="break-words text-sm font-medium text-ink">{{ definitionName(definition) }}</div>
              <div class="mt-0.5 text-xs text-slate-500">{{ definition.category || "-" }}</div>
              <div class="tnum mt-1 break-all text-xs text-slate-400">ID: {{ definitionUlid(definition) || "-" }}</div>
            </div>
            <button class="ui-btn ui-btn-secondary md:justify-self-end" type="button" @click.stop="openDetail(definition)">
              {{ viewDetailLabel }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- 权限详情弹窗 -->
    <Transition name="fade">
      <div v-if="detailOpen" class="ui-modal-mask" @click.self="detailOpen = false">
        <Transition name="pop" appear>
          <div class="ui-modal-panel max-w-4xl" role="dialog" aria-modal="true">
            <div class="ui-modal-head">
              <div class="min-w-0">
                <h3 class="text-[15px] font-semibold text-ink">{{ detailDialogTitle }}</h3>
                <p class="mt-0.5 truncate text-xs text-slate-400">{{ definitionName(selectedDefinition) }}</p>
              </div>
              <button
                class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                type="button"
                :aria-label="closeLabel"
                @click="detailOpen = false"
              >
                <X class="h-4 w-4" />
              </button>
            </div>

            <div class="ui-modal-body">
              <div class="space-y-5">
                <!-- 当前对象 -->
                <section>
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="min-w-0">
                      <h4 class="text-[15px] font-semibold text-ink">{{ copy.currentTarget }}</h4>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.currentTargetDescription }}</p>
                    </div>
                    <span v-if="checkResult" class="ui-badge shrink-0" :class="badgeClass(resultStatus())">
                      {{ resultStatus() || "UNKNOWN" }}
                    </span>
                  </div>
                  <div class="mt-3 grid gap-3 md:grid-cols-2">
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="ui-label">{{ copy.candidate }}</div>
                      <div class="tnum mt-1.5 break-all text-sm font-medium text-ink">{{ candidateUlid || "-" }}</div>
                    </div>
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="ui-label">{{ copy.credentialDefinition }}</div>
                      <div class="mt-1.5 break-all text-sm font-medium text-ink">{{ definitionName(selectedDefinition) }}</div>
                      <div class="tnum mt-1 break-all text-xs text-slate-400">{{ credDefUlid || "-" }}</div>
                    </div>
                  </div>
                </section>

                <section class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
                  <!-- 检查结果 -->
                  <div class="min-w-0">
                    <h4 class="text-[15px] font-semibold text-ink">{{ copy.resultTitle }}</h4>
                    <div v-if="!checkResult" class="ui-empty mt-3">
                      <div class="ui-empty-icon">
                        <Search class="h-5 w-5" />
                      </div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.emptyResult }}</p>
                    </div>
                    <div v-else class="mt-3 space-y-4">
                      <div class="grid gap-3 md:grid-cols-2">
                        <label v-for="(value, key) in resultFields" :key="key" class="grid gap-1.5">
                          <span class="ui-label break-all">{{ key }}</span>
                          <textarea
                            v-if="Array.isArray(value) || (value && typeof value === 'object')"
                            class="ui-textarea tnum min-h-24"
                            disabled
                            :value="JSON.stringify(value, null, 2)"
                          />
                          <input
                            v-else
                            class="ui-input tnum"
                            disabled
                            :value="String(value ?? '-')"
                          />
                        </label>
                      </div>
                      <JsonPreview
                        :title="copy.rawJson"
                        :value="checkResult"
                        :copy-label="copy.copyJson"
                        :copied-label="copy.copiedJson"
                        :copied-message="copy.toasts.jsonCopied"
                        :copy-error-message="copy.toasts.jsonCopyFailed"
                      />
                    </div>
                  </div>

                  <!-- 管理操作 -->
                  <aside class="h-fit rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <h4 class="text-[15px] font-semibold text-ink">{{ copy.actionTitle }}</h4>
                    <p class="mt-0.5 text-xs text-slate-400">{{ copy.actionDescription }}</p>
                    <label class="mt-4 grid gap-1.5">
                      <span class="ui-label">{{ copy.reason }}</span>
                      <textarea v-model="reason" class="ui-textarea min-h-24" maxlength="500" :placeholder="copy.reasonPlaceholder" />
                    </label>
                    <div class="mt-4 grid gap-2.5">
                      <button
                        v-for="item in actions"
                        :key="item.key"
                        class="rounded-lg px-3.5 py-3 text-left transition-all duration-150 select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
                        :class="item.tone"
                        type="button"
                        :disabled="loading || !canCheck"
                        @click="runAction(item)"
                      >
                        <div class="flex items-center gap-2 text-sm font-medium">
                          <Loader2 v-if="activeAction === item.key" class="h-4 w-4 animate-spin" />
                          <component :is="item.icon" v-else class="h-4 w-4" />
                          {{ item.title }}
                        </div>
                        <div class="mt-1 text-xs opacity-80">{{ item.desc }}</div>
                      </button>
                    </div>
                  </aside>
                </section>
              </div>
            </div>

            <div class="ui-modal-foot">
              <button class="ui-btn ui-btn-secondary" type="button" @click="detailOpen = false">{{ closeLabel }}</button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </main>
</template>
