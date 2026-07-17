<script setup lang="ts">
import { GraduationCap, Loader2, ShieldCheck } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { apiClient } from "@/lib/apiClient"
import { useAdminLanguage } from "@/lib/language"

const error = ref("")
const { t } = useAdminLanguage()
const copy = computed(() => t.value.login)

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
  <div class="auth-scene relative flex min-h-screen items-center justify-center overflow-hidden bg-sidebar px-6 text-white">
    <!-- 背景：细网格纹理 -->
    <div class="auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />
    <!-- 背景：accent / 青色光晕 -->
    <div class="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[560px] -translate-x-[70%] rounded-full bg-accent-500/20 blur-3xl" aria-hidden="true" />
    <div class="pointer-events-none absolute -bottom-40 right-0 h-[380px] w-[480px] translate-x-1/4 rounded-full bg-cyan-500/15 blur-3xl" aria-hidden="true" />

    <div class="auth-card relative w-full max-w-sm rounded-2xl bg-white/[0.06] p-8 text-center shadow-2xl shadow-slate-950/60 ring-1 ring-white/10 backdrop-blur-xl">
      <div class="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-accent-500 to-[#0D9488] text-white shadow-lg shadow-accent-500/30">
        <GraduationCap class="h-7 w-7" />
      </div>
      <h1 class="text-xl font-semibold tracking-tight text-white">
        {{ error ? copy.errorTitle : copy.loadingTitle }}
      </h1>
      <p class="mt-3 text-sm leading-6 text-slate-400">
        {{ error || copy.loadingDescription }}
      </p>

      <div class="mt-7 flex items-center justify-center">
        <button
          v-if="error"
          class="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-accent-500 to-accent-600 px-5 text-sm font-medium text-white shadow-lg shadow-accent-500/25 transition-all duration-150 hover:from-accent-400 hover:to-accent-500 active:scale-[0.98]"
          type="button"
          @click="reload"
        >
          <ShieldCheck class="h-4 w-4" />
          {{ copy.retry }}
        </button>
        <Loader2 v-else class="h-5 w-5 animate-spin text-accent-400" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.auth-grid {
  background-image:
    linear-gradient(rgb(255 255 255 / 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 0.035) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: radial-gradient(ellipse 80% 65% at 50% 40%, black 30%, transparent 78%);
  -webkit-mask-image: radial-gradient(ellipse 80% 65% at 50% 40%, black 30%, transparent 78%);
}

.auth-card {
  animation: auth-rise 480ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes auth-rise {
  from {
    opacity: 0;
    transform: translateY(14px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
