<script setup lang="ts">
import {
  BarChart3,
  BookOpen,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  CreditCard,
  FileBadge,
  FileText,
  GitBranch,
  GraduationCap,
  Languages,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Receipt,
  Settings,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-vue-next"
import { computed, onMounted, onUnmounted, ref } from "vue"
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router"
import { toast } from "vue-sonner"
import { apiClient } from "@/lib/apiClient"
import { clearAuthSession, getUserName } from "@/lib/authStorage"
import { useAdminLanguage } from "@/lib/language"

const router = useRouter()
const route = useRoute()
const collapsed = ref(false)
const mobileNavOpen = ref(false)
const userMenuOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)
const { lang, t, setAdminLanguage } = useAdminLanguage()
const copy = computed(() => t.value.layout)
const showSidebarText = computed(() => mobileNavOpen.value || !collapsed.value)
const redDots = ref<Record<string, number>>({})

function getDotCount(path: string): number {
  switch (path) {
    case "/applications": return redDots.value.applications || 0
    case "/exams": return redDots.value.exams || 0
    case "/prog": return redDots.value.prog || 0
    case "/orders": return redDots.value.orders || 0
    case "/invoices": return redDots.value.invoices || 0
    case "/messages": return redDots.value.messages || 0
    case "/mails": return redDots.value.messages || 0
    default: return 0
  }
}

async function fetchRedDots() {
  try {
    const res = await apiClient<any>("/api/system/reddots")
    redDots.value = res || {}
  } catch (err) {
    console.error("Failed to fetch red dots", err)
  }
}

const navGroups = computed(() => [
  {
    label: copy.value.groups.workbench,
    items: [
      { path: "/dashboard", label: copy.value.nav.dashboard, icon: BarChart3 },
    ],
  },
  {
    label: copy.value.groups.review,
    items: [
      { path: "/applications", label: copy.value.nav.applications, icon: ClipboardCheck },
      { path: "/exams", label: copy.value.nav.exams, icon: ClipboardCheck },
      { path: "/prog", label: copy.value.nav.prog, icon: GitBranch },
    ],
  },
  {
    label: copy.value.groups.config,
    items: [
      { path: "/lms", label: copy.value.nav.lms, icon: BookOpen },
      { path: "/pipelines", label: copy.value.nav.pipelines, icon: FileBadge },
      { path: "/bundles", label: copy.value.nav.bundles, icon: Boxes },
      { path: "/resource-packs", label: copy.value.nav.resourcePacks, icon: FileText },
      { path: "/resource-pack-files", label: copy.value.nav.resourcePackFiles, icon: FileText },
      { path: "/credentials", label: copy.value.nav.credentials, icon: ShieldCheck },
      { path: "/pdf-templates", label: copy.value.nav.pdfTemplates, icon: FileText },
    ],
  },
  {
    label: copy.value.groups.commerce,
    items: [
      { path: "/orders", label: copy.value.nav.orders, icon: CreditCard },
      { path: "/invoices", label: copy.value.nav.invoices, icon: Receipt },
    ],
  },
  {
    label: copy.value.groups.messages,
    items: [
      { path: "/messages", label: copy.value.nav.messages, icon: MessageSquare },
      { path: "/mails", label: copy.value.nav.mails, icon: Mail },
    ],
  },
  {
    label: copy.value.groups.operations,
    items: [
      { path: "/permissions", label: copy.value.nav.permissions, icon: GraduationCap },
      { path: "/admin-ops", label: copy.value.nav.adminOps, icon: Wrench },
      { path: "/audit/logs", label: copy.value.nav.auditLogs, icon: ShieldCheck },
      { path: "/pdf-requests", label: copy.value.nav.pdfRequests, icon: FileBadge },
    ],
  },
])

const userName = ref(getUserName())

function refreshUserName() {
  userName.value = getUserName()
}

function isActivePath(path: string) {
  return route.path === path || route.path.startsWith(`${path}/`)
}

function toggleLanguage() {
  setAdminLanguage(lang.value === "zh" ? "en" : "zh")
}

function closeUserMenuOnOutsideClick(event: PointerEvent) {
  if (!userMenuOpen.value) return
  const target = event.target
  if (target instanceof Node && userMenuRef.value?.contains(target)) return
  userMenuOpen.value = false
}

async function logout() {
  userMenuOpen.value = false
  try {
    await apiClient("/api/auth/logout", { method: "POST" })
  } catch {
    // Local logout should still succeed if the server session is already gone.
  } finally {
    clearAuthSession()
    toast.success(copy.value.logoutSuccess)
    router.push("/login")
  }
}

let redDotsTimer: ReturnType<typeof setInterval>

onMounted(() => {
  window.addEventListener("storage", refreshUserName)
  document.addEventListener("pointerdown", closeUserMenuOnOutsideClick)

  fetchRedDots()
  redDotsTimer = setInterval(fetchRedDots, 5 * 60 * 1000)
  router.afterEach(() => {
    fetchRedDots()
  })
})

onUnmounted(() => {
  window.removeEventListener("storage", refreshUserName)
  document.removeEventListener("pointerdown", closeUserMenuOnOutsideClick)
  if (redDotsTimer) clearInterval(redDotsTimer)
})
</script>

<template>
  <div class="min-h-screen bg-canvas text-ink">
    <!-- 移动端唤出菜单按钮：落在页面粘性顶栏 (h-14) 的左侧位 -->
    <button
      v-if="!mobileNavOpen"
      class="fixed left-3 top-2.5 z-30 flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-600 shadow-card ring-1 ring-slate-900/5 transition-colors hover:text-slate-900 md:hidden"
      type="button"
      aria-label="打开菜单"
      @click="mobileNavOpen = true"
    >
      <Menu class="h-4.5 w-4.5" />
    </button>

    <Transition name="fade">
      <button
        v-if="mobileNavOpen"
        class="fixed inset-0 z-30 bg-slate-950/55 backdrop-blur-[2px] md:hidden"
        type="button"
        aria-label="关闭菜单"
        @click="mobileNavOpen = false"
      />
    </Transition>

    <aside
      class="dark-scroll fixed inset-y-0 left-0 z-40 flex w-[280px] flex-col bg-sidebar text-slate-300 shadow-2xl shadow-slate-950/40 transition-all duration-200 md:z-30 md:shadow-none"
      :class="[
        mobileNavOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        collapsed ? 'md:w-[76px]' : 'md:w-[260px]',
      ]"
    >
      <!-- 品牌区 -->
      <div class="flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.06] px-4">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent-500 to-[#0D9488] text-white shadow-lg shadow-accent-500/25">
          <GraduationCap class="h-5 w-5" />
        </div>
        <div v-if="showSidebarText" class="min-w-0 leading-tight">
          <div class="text-[15px] font-semibold tracking-wide text-white">CFTP</div>
          <div class="truncate text-xs text-slate-500">{{ copy.systemName }}</div>
        </div>
        <button
          class="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white/5 hover:text-white md:hidden"
          type="button"
          aria-label="关闭菜单"
          @click="mobileNavOpen = false"
        >
          <X class="h-4.5 w-4.5" />
        </button>
      </div>

      <!-- 折叠开关（桌面端） -->
      <button
        class="absolute -right-3.5 top-[72px] z-10 hidden h-7 w-7 items-center justify-center rounded-full bg-white text-slate-500 shadow-card ring-1 ring-slate-900/10 transition-colors hover:text-slate-900 md:flex"
        type="button"
        @click="collapsed = !collapsed"
      >
        <ChevronLeft class="h-3.5 w-3.5 transition-transform duration-200" :class="collapsed ? 'rotate-180' : ''" />
      </button>

      <!-- 导航 -->
      <nav class="flex-1 overflow-y-auto px-3 py-4">
        <div v-for="group in navGroups" :key="group.label" class="mb-5 last:mb-0">
          <div v-if="showSidebarText" class="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">
            {{ group.label }}
          </div>
          <div v-else class="mx-auto mb-2 h-px w-7 bg-white/[0.08]" />
          <div class="space-y-0.5">
            <RouterLink
              v-for="item in group.items"
              :key="item.path"
              :to="item.path"
              class="group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150"
              :class="isActivePath(item.path)
                ? 'bg-white/[0.08] text-white'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'"
              :title="showSidebarText ? undefined : item.label"
              @click="mobileNavOpen = false"
            >
              <span
                v-if="isActivePath(item.path)"
                class="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-accent-400"
              />
              <component
                :is="item.icon"
                class="h-4.5 w-4.5 shrink-0 transition-colors duration-150"
                :class="isActivePath(item.path) ? 'text-accent-400' : 'text-slate-500 group-hover:text-slate-300'"
              />
              <span v-if="showSidebarText" class="flex-1 truncate">{{ item.label }}</span>
              <span
                v-if="showSidebarText && getDotCount(item.path) > 0"
                class="tnum flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500/90 px-1 text-[10px] font-semibold text-white"
              >
                {{ getDotCount(item.path) > 99 ? '99+' : getDotCount(item.path) }}
              </span>
              <span
                v-else-if="!showSidebarText && getDotCount(item.path) > 0"
                class="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-sidebar"
              />
            </RouterLink>
          </div>
        </div>
      </nav>

      <!-- 底部用户区 -->
      <div ref="userMenuRef" class="relative shrink-0 border-t border-white/[0.06] p-3">
        <button
          class="mb-2 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 ring-1 ring-white/10 ring-inset transition-colors duration-150 hover:bg-white/5 hover:text-slate-100"
          type="button"
          :title="copy.language"
          @click="toggleLanguage"
        >
          <Languages class="h-4 w-4 shrink-0" />
          <span v-if="showSidebarText">{{ copy.language }}</span>
        </button>

        <Transition name="pop">
          <div
            v-if="showSidebarText && userMenuOpen"
            class="absolute bottom-full left-3 right-3 z-10 mb-2 origin-bottom overflow-hidden rounded-xl bg-sidebar-elevated shadow-2xl shadow-slate-950/60 ring-1 ring-white/10"
          >
            <div class="flex items-center gap-3 px-4 py-3.5">
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-sm font-semibold text-accent-400">
                {{ userName.slice(0, 1).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="truncate text-sm font-semibold text-white">{{ userName }}</div>
                <div class="truncate text-xs text-slate-500">{{ copy.roleName }}</div>
              </div>
            </div>
            <RouterLink
              class="flex items-center gap-3 border-t border-white/[0.06] px-4 py-2.5 text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
              to="/settings"
              @click="userMenuOpen = false; mobileNavOpen = false"
            >
              <Settings class="h-4 w-4 text-slate-500" />
              {{ copy.accountSettings }}
            </RouterLink>
            <button
              class="flex w-full items-center gap-3 border-t border-white/[0.06] px-4 py-2.5 text-left text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
              type="button"
              @click="logout"
            >
              <LogOut class="h-4 w-4 text-slate-500" />
              {{ copy.logout }}
            </button>
          </div>
        </Transition>

        <button
          class="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-150"
          :class="userMenuOpen ? 'bg-white/[0.08]' : 'hover:bg-white/5'"
          type="button"
          @click="userMenuOpen = !userMenuOpen"
        >
          <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-sm font-semibold text-accent-400">
            {{ userName.slice(0, 1).toUpperCase() }}
          </div>
          <div v-if="showSidebarText" class="min-w-0">
            <div class="truncate text-[13px] font-semibold text-slate-100">{{ userName }}</div>
            <div class="truncate text-xs text-slate-500">{{ copy.roleName }}</div>
          </div>
          <ChevronDown
            v-if="showSidebarText"
            class="ml-auto h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200"
            :class="userMenuOpen ? 'rotate-180' : ''"
          />
        </button>
      </div>
    </aside>

    <main class="min-h-screen transition-all duration-200" :class="collapsed ? 'md:pl-[76px]' : 'md:pl-[260px]'">
      <RouterView v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>
  </div>
</template>
