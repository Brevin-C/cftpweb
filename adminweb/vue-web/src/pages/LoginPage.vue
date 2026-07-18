<script setup lang="ts">
import { Loader2, ShieldCheck } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { apiClient } from "@/lib/apiClient"
import { useAdminLanguage } from "@/lib/language"

const error = ref("")
const { t } = useAdminLanguage()
const copy = computed(() => t.value.login)
const layoutCopy = computed(() => t.value.layout)

function reload() {
  window.location.reload()
}

onMounted(async () => {
  try {
    const callback = encodeURIComponent(`${window.location.origin}/callback`)
    const data = await apiClient<{ url?: string }>(`/api/auth/login-url?callback=${callback}`)
    if (data?.url) {
      window.location.href = data.url
      return
    }
    error.value = copy.value.missingUrl
  } catch (err) {
    console.error(err)
    error.value = copy.value.initFailed
  }
})
</script>

<template>
  <div class="flex min-h-screen bg-canvas">
    <!-- Brand panel — 编辑式深墨 petrol 分屏 -->
    <div
      class="relative hidden w-[46%] flex-col justify-between overflow-hidden p-12 text-white lg:flex"
      style="background: linear-gradient(158deg, var(--color-primary-700) 0%, var(--color-primary-900) 100%)"
    >
      <div class="animate-rise relative flex items-center gap-3" style="animation-delay: 60ms">
        <div class="flex h-11 w-11 items-center justify-center rounded-[10px] border border-white/20">
          <span class="font-display text-[22px] font-medium leading-none text-white">C</span>
        </div>
        <div class="leading-tight">
          <div class="font-display text-[19px] font-medium tracking-tight">CFTP</div>
          <div class="text-xs text-white/60">{{ layoutCopy.systemName }}</div>
        </div>
      </div>

      <div class="animate-rise relative" style="animation-delay: 160ms">
        <div class="mb-6 h-px w-14 bg-brass-500/80" aria-hidden="true" />
        <h2 class="max-w-md font-display text-[44px] font-medium leading-[1.12] tracking-tight">
          CFTP
          <span class="mt-3 block text-white/80">{{ layoutCopy.systemName }}</span>
        </h2>
      </div>

      <div class="animate-rise relative text-xs tracking-wide text-white/45" style="animation-delay: 260ms">
        CFTP · {{ layoutCopy.systemName }}
      </div>
    </div>

    <!-- Auth panel -->
    <div class="flex flex-1 items-center justify-center px-6 py-12">
      <div class="animate-rise w-full max-w-sm">
        <div class="ui-card p-8 text-center">
          <div class="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-[10px] border border-edge bg-surface lg:hidden">
            <span class="font-display text-[22px] font-medium leading-none text-primary-700">C</span>
          </div>
          <div
            class="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border"
            :class="error ? 'border-danger-200 bg-danger-50 text-danger-600' : 'border-primary-200 bg-primary-50 text-primary-600'"
          >
            <ShieldCheck v-if="error" class="h-7 w-7" />
            <Loader2 v-else class="h-7 w-7 animate-spin" />
          </div>
          <h1 class="font-display text-[22px] font-medium tracking-tight text-ink">
            {{ error ? copy.errorTitle : copy.loadingTitle }}
          </h1>
          <p class="mt-3 text-sm leading-6 text-slate-500">
            {{ error || copy.loadingDescription }}
          </p>
          <button
            v-if="error"
            class="ui-btn ui-btn-primary mt-6 w-full"
            type="button"
            @click="reload"
          >
            {{ copy.retry }}
          </button>
        </div>
        <p class="mt-6 text-center text-xs text-faint">CFTP · {{ layoutCopy.systemName }}</p>
      </div>
    </div>
  </div>
</template>
