<script setup lang="ts">
import { MoreHorizontal } from "lucide-vue-next"
import { computed, onBeforeUnmount, onMounted, ref, type Component } from "vue"
import { useAdminLanguage } from "@/lib/language"

export type RowMenuItem = {
  key: string
  label: string
  icon?: Component
  danger?: boolean
  disabled?: boolean
}

const props = defineProps<{
  items: RowMenuItem[]
}>()

const emit = defineEmits<{
  (e: "select", key: string): void
}>()

const { t } = useAdminLanguage()
const copy = computed(() => t.value.common)

const open = ref(false)
const rootEl = ref<HTMLElement | null>(null)

const firstDangerKey = computed(() => props.items.find((item) => item.danger)?.key)

function onDocumentPointerDown(event: PointerEvent) {
  if (!open.value) return
  if (rootEl.value && !rootEl.value.contains(event.target as Node)) {
    open.value = false
  }
}

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown)
})

function onSelect(item: RowMenuItem) {
  if (item.disabled) return
  open.value = false
  emit("select", item.key)
}
</script>

<template>
  <div ref="rootEl" class="relative inline-flex" @click.stop>
    <button
      type="button"
      class="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
      :class="open ? 'bg-slate-100 text-slate-700' : ''"
      :aria-label="copy.moreActions"
      :title="copy.moreActions"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click.stop="open = !open"
      @keydown.escape="open = false"
    >
      <MoreHorizontal class="h-4 w-4" />
    </button>

    <Transition name="pop">
      <div
        v-if="open"
        class="absolute right-0 top-full z-30 mt-1 min-w-36 overflow-hidden rounded-lg bg-white py-1 shadow-card ring-1 ring-slate-900/5"
        role="menu"
      >
        <template v-for="item in items" :key="item.key">
          <div v-if="item.key === firstDangerKey" class="my-1 border-t border-slate-100" role="separator" />
          <button
            type="button"
            role="menuitem"
            class="flex w-full items-center gap-2 whitespace-nowrap px-3 py-2 text-left text-sm transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50"
            :class="item.danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'"
            :disabled="item.disabled"
            @click.stop="onSelect(item)"
          >
            <component :is="item.icon" v-if="item.icon" class="h-3.5 w-3.5 shrink-0" />
            <span class="truncate">{{ item.label }}</span>
          </button>
        </template>
      </div>
    </Transition>
  </div>
</template>
