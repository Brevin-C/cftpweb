<script setup lang="ts">
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { ApiError, apiClient } from "@/lib/apiClient"
import { setAuthSession } from "@/lib/authStorage"
import { useAdminLanguage } from "@/lib/language"

const route = useRoute()
const router = useRouter()
const status = ref<"loading" | "success" | "error">("loading")
const error = ref("")
const { t } = useAdminLanguage()
const copy = computed(() => t.value.callback)

function friendlyAuthError(err: unknown) {
  if (err instanceof ApiError) {
    const payload = err.payload as { error_code?: string; message?: string } | null
    const code = String(payload?.error_code || "").toUpperCase()
    const message = String(payload?.message || err.message || "")
    if (code === "AUTH_FAILED" || message.toLowerCase().includes("admin")) {
      return copy.value.notAdmin
    }
    if (code === "INVALID_TOKEN" || message.toLowerCase().includes("application")) {
      return copy.value.wrongApplication
    }
    return message || copy.value.authFailed
  }
  return err instanceof Error && err.message ? err.message : copy.value.authFailed
}

onMounted(async () => {
  const code = String(route.query.code || "")
  const state = String(route.query.state || "")
  if (!code || !state) {
    status.value = "error"
    error.value = copy.value.missingParams
    setTimeout(() => router.push("/login"), 2500)
    return
  }

  try {
    const payload = await apiClient<{ token?: string; user?: { name?: string } }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ code, state }),
    })
    if (!payload.token) {
      throw new Error("missing token")
    }

    setAuthSession(payload.token, payload.user?.name)
    status.value = "success"
    setTimeout(() => router.push("/lms"), 800)
  } catch (err) {
    console.error(err)
    status.value = "error"
    error.value = friendlyAuthError(err)
    setTimeout(() => router.push("/login"), 2500)
  }
})
</script>

<template>
  <div class="relative flex min-h-screen items-center justify-center overflow-hidden bg-sidebar px-6 text-white">
    <!-- 背景：细网格纹理 -->
    <div class="auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />
    <!-- 背景：accent / 青色光晕 -->
    <div class="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[560px] -translate-x-[70%] rounded-full bg-accent-500/20 blur-3xl" aria-hidden="true" />
    <div class="pointer-events-none absolute -bottom-40 right-0 h-[380px] w-[480px] translate-x-1/4 rounded-full bg-cyan-500/15 blur-3xl" aria-hidden="true" />

    <div class="auth-card relative w-full max-w-sm rounded-2xl bg-white/[0.06] p-8 text-center shadow-2xl shadow-slate-950/60 ring-1 ring-white/10 backdrop-blur-xl">
      <div
        class="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-xl shadow-lg transition-colors duration-300"
        :class="status === 'error'
          ? 'bg-red-500/15 text-red-400 shadow-red-500/10 ring-1 ring-red-400/20'
          : status === 'success'
            ? 'bg-gradient-to-br from-accent-500 to-[#0D9488] text-white shadow-accent-500/30'
            : 'bg-accent-500/15 text-accent-400 shadow-accent-500/10 ring-1 ring-accent-400/20'"
      >
        <Loader2 v-if="status === 'loading'" class="h-7 w-7 animate-spin" />
        <CheckCircle2 v-else-if="status === 'success'" class="h-7 w-7" />
        <ShieldAlert v-else class="h-7 w-7" />
      </div>
      <h1 class="text-xl font-semibold tracking-tight text-white">
        {{ status === "loading" ? copy.loadingTitle : status === "success" ? copy.successTitle : copy.errorTitle }}
      </h1>
      <p class="mt-3 text-sm leading-6 text-slate-400">
        {{ status === "loading" ? copy.loadingDescription : status === "success" ? copy.successDescription : error }}
      </p>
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
