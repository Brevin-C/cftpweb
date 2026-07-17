<script setup lang="ts">
import { Check, Copy } from "lucide-vue-next"
import { computed, ref } from "vue"
import { toast } from "vue-sonner"
import { copyTextToClipboard } from "@/lib/clipboard"

const props = withDefaults(defineProps<{
  title: string
  value?: unknown
  text?: string
  copyLabel: string
  copiedLabel: string
  copiedMessage?: string
  copyErrorMessage?: string
  maxHeight?: string
}>(), {
  maxHeight: "420px",
})

const copied = ref(false)
let copiedTimer: number | undefined

const previewText = computed(() => props.text ?? JSON.stringify(props.value ?? {}, null, 2))

async function copyJson() {
  try {
    await copyTextToClipboard(previewText.value)
    copied.value = true
    if (props.copiedMessage) toast.success(props.copiedMessage)
    if (copiedTimer) window.clearTimeout(copiedTimer)
    copiedTimer = window.setTimeout(() => {
      copied.value = false
    }, 1600)
  } catch (err) {
    console.error(err)
    if (props.copyErrorMessage) toast.error(props.copyErrorMessage)
  }
}
</script>

<template>
  <details class="ui-card p-4">
    <summary class="cursor-pointer select-none text-sm font-medium text-slate-700 transition-colors hover:text-ink">{{ title }}</summary>
    <div class="dark-scroll mt-3 overflow-hidden rounded-lg bg-sidebar ring-1 ring-white/10">
      <div class="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-2.5">
        <span class="text-xs font-medium uppercase tracking-wider text-slate-500">{{ title }}</span>
        <button class="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-300 ring-1 ring-white/10 ring-inset transition-colors duration-150 hover:bg-white/5 hover:text-white" type="button" @click="copyJson">
          <Check v-if="copied" class="h-3.5 w-3.5 text-accent-400" />
          <Copy v-else class="h-3.5 w-3.5" />
          {{ copied ? copiedLabel : copyLabel }}
        </button>
      </div>
      <pre class="tnum overflow-auto p-4 font-mono text-xs leading-6 text-slate-200" :style="{ maxHeight }">{{ previewText }}</pre>
    </div>
  </details>
</template>
