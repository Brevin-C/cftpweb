<script setup lang="ts">
import { Loader2, RefreshCw, Save, Shield, UserRound } from "lucide-vue-next"
import { computed, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { toast } from "vue-sonner"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { clearAuthSession, setAuthSession } from "@/lib/authStorage"
import type { JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"

type ProfileForm = {
  name: string
  display_name: string
  email: string
  affiliation: string
  title: string
  real_name: string
  bio: string
  gender: string
  birthday: string
  education: string
}

type SettingsSection = "profile" | "password"

const GENDER_MALE = "\u7537"
const GENDER_FEMALE = "\u5973"
const BIO_MAX_LENGTH = 1000

const router = useRouter()
const { t } = useAdminLanguage()
const copy = computed(() => t.value.settings)
const activeSection = ref<SettingsSection>("profile")
const profileLoading = ref(false)
const profileSaving = ref(false)
const passwordSaving = ref(false)

const profile = ref<ProfileForm>({
  name: "",
  display_name: "",
  email: "",
  affiliation: "",
  title: "",
  real_name: "",
  bio: "",
  gender: "",
  birthday: "",
  education: "",
})

const oldPassword = ref("")
const newPassword = ref("")
const confirmPassword = ref("")

const sections = computed(() => [
  {
    key: "profile" as const,
    title: copy.value.sections.profile.title,
    description: copy.value.sections.profile.description,
    count: profile.value.display_name || profile.value.name ? 1 : 0,
  },
  {
    key: "password" as const,
    title: copy.value.sections.password.title,
    description: copy.value.sections.password.description,
    count: 1,
  },
])

function normalizeGender(value: unknown) {
  const text = String(value || "").trim().toLowerCase()
  if (text === "male" || text === "m" || text === GENDER_MALE) return GENDER_MALE
  if (text === "female" || text === "f" || text === GENDER_FEMALE) return GENDER_FEMALE
  return ""
}

function normalizeBirthday(value: unknown) {
  const text = String(value || "").trim()
  if (!text) return ""
  return text.slice(0, 10)
}

function applyProfile(data: JsonRecord) {
  profile.value = {
    name: String(data.name || ""),
    display_name: String(data.display_name || ""),
    email: String(data.email || ""),
    affiliation: String(data.affiliation || ""),
    title: String(data.title || ""),
    real_name: String(data.real_name || ""),
    bio: String(data.bio || ""),
    gender: normalizeGender(data.gender),
    birthday: normalizeBirthday(data.birthday),
    education: String(data.education || ""),
  }
}

async function loadProfile() {
  profileLoading.value = true
  try {
    const data = await apiClient<JsonRecord>("/api/user/me")
    applyProfile(data || {})
  } catch (err) {
    console.error(err)
    toast.error(copy.value.toasts.profileLoadFailed)
  } finally {
    profileLoading.value = false
  }
}

async function saveProfile() {
  profileSaving.value = true
  try {
    await apiClient("/api/user/profile", {
      method: "PUT",
      body: JSON.stringify({
        display_name: profile.value.display_name.trim(),
        affiliation: profile.value.affiliation.trim(),
        title: profile.value.title.trim(),
        real_name: profile.value.real_name.trim(),
        bio: profile.value.bio.trim(),
        gender: profile.value.gender,
        birthday: profile.value.birthday,
        education: profile.value.education.trim(),
      }),
    })
    setAuthSession("", profile.value.display_name.trim() || profile.value.name || "Admin")
    window.dispatchEvent(new Event("storage"))
    toast.success(copy.value.toasts.profileSaved)
    await loadProfile()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.profileSaveFailed))
  } finally {
    profileSaving.value = false
  }
}

async function savePassword() {
  if (!oldPassword.value || !newPassword.value) {
    toast.error(copy.value.toasts.passwordRequired)
    return
  }
  if (newPassword.value.length < 8) {
    toast.error(copy.value.toasts.passwordTooShort)
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    toast.error(copy.value.toasts.passwordMismatch)
    return
  }

  passwordSaving.value = true
  try {
    await apiClient("/api/user/password", {
      method: "PUT",
      body: JSON.stringify({
        old_password: oldPassword.value,
        new_password: newPassword.value,
      }),
    })
    toast.success(copy.value.toasts.passwordUpdated)
    clearAuthSession()
    setTimeout(() => router.push("/login"), 800)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.passwordUpdateFailed))
  } finally {
    passwordSaving.value = false
  }
}

onMounted(() => {
  const params = new URLSearchParams(window.location.search)
  if (params.get("tab") === "password" || params.get("tab") === "account") activeSection.value = "password"
  void loadProfile()
})
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" :disabled="profileLoading" @click="loadProfile">
            <Loader2 v-if="profileLoading" class="h-4 w-4 animate-spin" />
            <RefreshCw v-else class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.reload }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
      <!-- 分段控件 Tabs -->
      <div class="ui-tabs" role="tablist">
        <button
          v-for="section in sections"
          :key="section.key"
          class="ui-tab"
          :class="activeSection === section.key ? 'ui-tab-active' : ''"
          type="button"
          role="tab"
          :aria-selected="activeSection === section.key"
          :title="section.description"
          @click="activeSection = section.key"
        >
          {{ section.title }}
          <span v-if="section.count" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ section.count }}</span>
        </button>
      </div>

      <!-- 内容卡片 -->
      <section class="ui-card mt-4 overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <h2 class="text-[15px] font-semibold text-ink">{{ activeSection === "profile" ? copy.sections.profile.title : copy.sections.password.title }}</h2>
              <p class="mt-0.5 text-xs text-slate-400">
                {{ activeSection === "profile" ? copy.sections.profile.detail : copy.sections.password.detail }}
              </p>
            </div>
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-600">
              <UserRound v-if="activeSection === 'profile'" class="h-4.5 w-4.5" />
              <Shield v-else class="h-4.5 w-4.5" />
            </div>
          </div>
        </div>

        <form v-if="activeSection === 'profile'" class="space-y-5 p-4 md:p-5" @submit.prevent="saveProfile">
          <div v-if="profileLoading" class="flex items-center justify-center gap-2 rounded-lg bg-slate-50 px-4 py-12 text-center text-sm text-slate-400 ring-1 ring-slate-900/5">
            <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
            {{ copy.loadingProfile }}
          </div>

          <div class="grid gap-4 md:grid-cols-2">
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.loginId }}</span>
              <input v-model="profile.name" class="ui-input" disabled />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.email }}</span>
              <input v-model="profile.email" class="ui-input" disabled />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.displayName }}</span>
              <input v-model.trim="profile.display_name" class="ui-input" maxlength="80" :placeholder="copy.placeholders.displayName" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.realName }}</span>
              <input v-model.trim="profile.real_name" class="ui-input" maxlength="80" :placeholder="copy.placeholders.realName" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.gender }}</span>
              <select v-model="profile.gender" class="ui-input">
                <option value="">{{ copy.placeholders.selectGender }}</option>
                <option :value="GENDER_MALE">{{ copy.genders.male }}</option>
                <option :value="GENDER_FEMALE">{{ copy.genders.female }}</option>
              </select>
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.birthday }}</span>
              <input v-model="profile.birthday" class="ui-input tnum" type="date" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.affiliation }}</span>
              <input v-model.trim="profile.affiliation" class="ui-input" maxlength="160" :placeholder="copy.placeholders.affiliation" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.labels.title }}</span>
              <input v-model.trim="profile.title" class="ui-input" maxlength="120" :placeholder="copy.placeholders.title" />
            </label>
            <label class="grid gap-1.5 md:col-span-2">
              <span class="ui-label">{{ copy.labels.education }}</span>
              <input v-model.trim="profile.education" class="ui-input" maxlength="200" :placeholder="copy.placeholders.education" />
            </label>
            <label class="grid gap-1.5 md:col-span-2">
              <span class="ui-label">{{ copy.labels.bio }}</span>
              <textarea v-model.trim="profile.bio" class="ui-textarea min-h-28" :maxlength="BIO_MAX_LENGTH" :placeholder="copy.placeholders.bio" />
              <span class="tnum block text-right text-xs text-slate-400">{{ copy.bioCount(profile.bio.length, BIO_MAX_LENGTH) }}</span>
            </label>
          </div>

          <button class="ui-btn ui-btn-primary w-full md:w-auto" :disabled="profileSaving" type="submit">
            <Loader2 v-if="profileSaving" class="h-4 w-4 animate-spin" />
            <Save v-else class="h-4 w-4" />
            {{ profileSaving ? copy.saving : copy.saveProfile }}
          </button>
        </form>

        <form v-else class="space-y-5 p-4 md:p-5" @submit.prevent="savePassword">
          <div class="grid gap-4 md:grid-cols-2">
            <label class="grid gap-1.5">
              <span class="ui-label inline-flex items-center">
                <span class="mr-1 text-red-500" aria-hidden="true">*</span>
                {{ copy.labels.oldPassword }}
              </span>
              <input v-model="oldPassword" autocomplete="current-password" class="ui-input" maxlength="128" required type="password" />
            </label>
            <label class="grid gap-1.5">
              <span class="ui-label inline-flex items-center">
                <span class="mr-1 text-red-500" aria-hidden="true">*</span>
                {{ copy.labels.newPassword }}
              </span>
              <input v-model="newPassword" autocomplete="new-password" class="ui-input" maxlength="128" minlength="8" required type="password" />
              <span class="text-xs text-slate-400">{{ copy.passwordHint }}</span>
            </label>
            <label class="grid gap-1.5 md:col-span-2">
              <span class="ui-label inline-flex items-center">
                <span class="mr-1 text-red-500" aria-hidden="true">*</span>
                {{ copy.labels.confirmPassword }}
              </span>
              <input v-model="confirmPassword" autocomplete="new-password" class="ui-input" maxlength="128" minlength="8" required type="password" />
            </label>
          </div>

          <button class="ui-btn ui-btn-primary w-full md:w-auto" :disabled="passwordSaving" type="submit">
            <Loader2 v-if="passwordSaving" class="h-4 w-4 animate-spin" />
            <Shield v-else class="h-4 w-4" />
            {{ passwordSaving ? copy.updating : copy.updatePassword }}
          </button>
        </form>
      </section>
    </div>
  </main>
</template>
