<script setup lang="ts">
import { Loader2, Search, X } from "lucide-vue-next"
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { apiClient } from "@/lib/apiClient"
import { useAdminLanguage } from "@/lib/language"
import UlidChip from "@/components/UlidChip.vue"

type CandidateUser = {
  id: string
  candidate_ulid?: string
  name: string
  email: string
}

type CandidateSearchData = {
  users: CandidateUser[]
}

type SelectedCandidate = {
  name: string
  email: string
  ulid: string
}

const props = defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  (e: "update:modelValue", value: string): void
}>()

const { t } = useAdminLanguage()
const copy = computed(() => t.value.common)

const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/i

const rootEl = ref<HTMLElement | null>(null)
const keyword = ref("")
const results = ref<CandidateUser[]>([])
const searching = ref(false)
const searched = ref(false)
const open = ref(false)
const activeIndex = ref(-1)
const selected = ref<SelectedCandidate | null>(null)

let debounceTimer: number | undefined
let requestSeq = 0

const isRawUlid = computed(() => ULID_RE.test(keyword.value.trim()))

watch(
  () => props.modelValue,
  (value) => {
    if (!value) {
      selected.value = null
      return
    }
    if (selected.value?.ulid !== value) {
      selected.value = { name: "", email: "", ulid: value }
    }
  },
  { immediate: true },
)

function scheduleSearch() {
  activeIndex.value = -1
  if (debounceTimer) window.clearTimeout(debounceTimer)
  const kw = keyword.value.trim()
  if (!kw) {
    open.value = false
    searched.value = false
    results.value = []
    return
  }
  debounceTimer = window.setTimeout(() => {
    void runSearch(kw)
  }, 250)
}

async function runSearch(kw: string) {
  const seq = ++requestSeq
  searching.value = true
  try {
    const params = new URLSearchParams({
      user_keyword: kw,
      user_page: "1",
      user_page_size: "8",
    })
    const data = await apiClient<CandidateSearchData>(`/api/dashboard/ops?${params}`)
    if (seq !== requestSeq) return
    results.value = (data?.users || []).filter((user) => Boolean(user.candidate_ulid))
    searched.value = true
    open.value = true
  } catch (err) {
    console.error(err)
  } finally {
    if (seq === requestSeq) searching.value = false
  }
}

function selectUser(user: CandidateUser) {
  const ulid = (user.candidate_ulid || "").trim()
  if (!ulid) return
  selected.value = { name: user.name || "", email: user.email || "", ulid }
  emit("update:modelValue", ulid)
  closeDropdown()
  keyword.value = ""
  results.value = []
  searched.value = false
}

function selectRawUlid() {
  const ulid = keyword.value.trim().toUpperCase()
  selected.value = { name: "", email: "", ulid }
  emit("update:modelValue", ulid)
  closeDropdown()
  keyword.value = ""
  results.value = []
  searched.value = false
}

function clearSelection() {
  selected.value = null
  emit("update:modelValue", "")
}

function closeDropdown() {
  open.value = false
  activeIndex.value = -1
}

function moveActive(delta: number) {
  if (!open.value || !results.value.length) return
  const count = results.value.length
  activeIndex.value = (activeIndex.value + delta + count) % count
}

function onEnter() {
  if (open.value && activeIndex.value >= 0 && activeIndex.value < results.value.length) {
    selectUser(results.value[activeIndex.value])
    return
  }
  if (isRawUlid.value) {
    selectRawUlid()
    return
  }
  if (open.value && results.value.length === 1) {
    selectUser(results.value[0])
  }
}

function onFocus() {
  if (results.value.length || searched.value) open.value = true
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!open.value) return
  if (rootEl.value && !rootEl.value.contains(event.target as Node)) {
    closeDropdown()
  }
}

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown)
  if (debounceTimer) window.clearTimeout(debounceTimer)
})
</script>

<template>
  <div ref="rootEl" class="relative">
    <!-- 已选卡片 -->
    <div
      v-if="selected"
      class="flex min-h-9 items-center justify-between gap-2 rounded-lg bg-slate-50 py-1.5 pl-3 pr-1.5 ring-1 ring-slate-900/5"
    >
      <div class="flex min-w-0 items-center gap-2">
        <span v-if="selected.name" class="truncate text-sm font-medium text-ink">{{ selected.name }}</span>
        <UlidChip :value="selected.ulid" />
      </div>
      <button
        type="button"
        class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
        :aria-label="copy.clearSelection"
        :title="copy.clearSelection"
        @click.stop="clearSelection"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <!-- 搜索输入 -->
    <template v-else>
      <div class="relative">
        <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          v-model="keyword"
          class="ui-input pl-9 pr-9"
          type="text"
          :placeholder="copy.searchCandidate"
          role="combobox"
          :aria-expanded="open"
          autocomplete="off"
          @input="scheduleSearch"
          @focus="onFocus"
          @keydown.down.prevent="moveActive(1)"
          @keydown.up.prevent="moveActive(-1)"
          @keydown.enter.prevent="onEnter"
          @keydown.escape="closeDropdown"
        />
        <Loader2
          v-if="searching"
          class="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-accent-500"
        />
      </div>

      <Transition name="pop">
        <div
          v-if="open"
          class="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-lg bg-white py-1 shadow-card ring-1 ring-slate-900/5"
        >
          <ul v-if="results.length" role="listbox">
            <li v-for="(user, index) in results" :key="user.id" role="option" :aria-selected="index === activeIndex">
              <button
                type="button"
                class="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-150"
                :class="index === activeIndex ? 'bg-accent-50/60' : 'hover:bg-slate-50'"
                @pointerenter="activeIndex = index"
                @click.stop="selectUser(user)"
              >
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-medium text-ink">{{ user.name || "-" }}</div>
                  <div class="truncate text-xs text-slate-400">{{ user.email || "-" }}</div>
                </div>
                <span class="tnum shrink-0 font-mono text-xs text-slate-400">
                  {{ (user.candidate_ulid || "").slice(0, 6) }}…{{ (user.candidate_ulid || "").slice(-5) }}
                </span>
              </button>
            </li>
          </ul>
          <div v-else-if="searched" class="px-3 py-4 text-center text-xs text-slate-400">
            {{ copy.noResults }}
          </div>
        </div>
      </Transition>
    </template>
  </div>
</template>
