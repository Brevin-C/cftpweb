<script setup lang="ts">
import { Check, Copy } from "lucide-vue-next"
import { computed, onBeforeUnmount, ref } from "vue"
import { copyTextToClipboard } from "@/lib/clipboard"

const props = withDefaults(defineProps<{
  value: string
  truncate?: boolean
}>(), {
  truncate: true,
})

const copied = ref(false)
let copiedTimer: number | undefined

const normalized = computed(() => (props.value || "").trim())

const displayValue = computed(() => {
  const raw = normalized.value
  if (!raw) return ""
  if (!props.truncate || raw.length <= 14) return raw
  return `${raw.slice(0, 6)}…${raw.slice(-5)}`
})

async function handleCopy() {
  const raw = normalized.value
  if (!raw) return
  try {
    await copyTextToClipboard(raw)
    copied.value = true
    if (copiedTimer) window.clearTimeout(copiedTimer)
    copiedTimer = window.setTimeout(() => {
      copied.value = false
    }, 1200)
  } catch (err) {
    console.error(err)
  }
}

onBeforeUnmount(() => {
  if (copiedTimer) window.clearTimeout(copiedTimer)
})
</script>

<template>
  <span v-if="!normalized" class="text-slate-400">-</span>
  <button
    v-else
    type="button"
    class="tnum inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100/80 px-1.5 py-0.5 font-mono text-xs text-slate-600 transition-colors duration-150 hover:bg-slate-200/70 hover:text-slate-800"
    :title="normalized"
    @click.stop="handleCopy"
  >
    <span class="truncate">{{ displayValue }}</span>
    <Check v-if="copied" class="h-3 w-3 shrink-0 text-accent-600" />
    <Copy v-else class="h-3 w-3 shrink-0 text-slate-400" />
  </button>
</template>
