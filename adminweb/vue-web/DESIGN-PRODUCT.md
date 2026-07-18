# DESIGN-PRODUCT.md — Graphite「石墨翡翠」产品配方补编（Phase 3）

> 面向模块 Agent。视觉 token 与 `.ui-*` 配方仍以 `DESIGN.md` 为唯一依据，本文只补充产品级
> 新组件用法与新结构配方。所有 class 字符串可直接复制。
> 铁律：只调用页面已有 API 与字段；文案只用页面既有 key 与 `t.value.common.*`；
> 不得编辑 `src/lib/locales/`；lg 以下退化为单栏；不新增依赖。

`t.value.common.*` 可用 key（负责人已定稿，直接引用）：
`moreActions / historyVersions / dangerZone / searchCandidate / selectedCount / clearSelection /
expand / collapse / copied / noResults / selectTypeFirst / viewFiles / deprecatedMuted /
todayTodos / progress / openLink / reasonUnavailable / unsaved / backToList / advancedFilters`

---

## (a) 共享组件用法

### UlidChip（全站裸 ULID / 确认号 / Object Key 一律替换）

```vue
<script setup lang="ts">
import UlidChip from "@/components/UlidChip.vue"
</script>

<template>
  <!-- 默认中间截断（前6…后5，长度≤14 不截断），点击复制，Copy→Check 反馈 1.2s -->
  <UlidChip :value="row.candidate_ulid" />

  <!-- 审计类页面需要完整值：不截断 -->
  <UlidChip :value="log.object_key" :truncate="false" />

  <!-- 空值自动渲染 "-"，可直接放在表格 ui-td / 定义列表值位 -->
  <td class="ui-td"><UlidChip :value="row.confirmation_no" /></td>
</template>
```

要点：组件自带 `@click.stop`，放在可点行内不会触发行点击；`title` 悬浮显示完整值；
不要再在外层包 `tnum text-xs` 灰字，直接用组件即可。

### CandidatePicker（替换所有"裸 ULID 输入框"筛选：考试/认证/订单/考生权限）

```vue
<script setup lang="ts">
import CandidatePicker from "@/components/CandidatePicker.vue"
const candidateUlid = ref("")   // 直接绑定页面已有的筛选字段
</script>

<template>
  <label class="grid gap-1.5">
    <span class="ui-label">{{ copy.candidateLabel /* 用页面既有 key */ }}</span>
    <CandidatePicker v-model="candidateUlid" />
  </label>
</template>
```

行为：输入姓名/邮箱 250ms debounce 搜索（用已有 `/api/dashboard/ops`，8 条）；
键盘 ↑/↓ 移动、Enter 选中；直接粘贴 26 位 ULID 回车即选；选中后显示已选卡片
（姓名 + UlidChip + 清除按钮），清除后 v-model 置空。父页面拿到 v-model 值后照旧走
自己已有的查询函数——组件不发起任何业务查询。deep-link 预填时把 query 值写进
v-model 绑定的 ref 即可（卡片会以 UlidChip 形式显示）。

### RowMenu（列表行「⋯ 更多」菜单，危险操作收敛的唯一入口）

```vue
<script setup lang="ts">
import RowMenu from "@/components/RowMenu.vue"
import { CopyPlus, Eye, Trash2 } from "lucide-vue-next"

const rowMenuItems = computed(() => [
  { key: "detail", label: copy.value.viewDetail, icon: Eye },            // 页面既有 key
  { key: "clone", label: copy.value.clone, icon: CopyPlus },
  { key: "delete", label: copy.value.delete, icon: Trash2, danger: true }, // danger 项自动红字+上方分隔线
])

function onRowMenuSelect(row: Row, key: string) {
  if (key === "detail") openDetail(row)      // 全部调用页面已有函数
  if (key === "clone") cloneRow(row)
  if (key === "delete") confirmDelete(row)   // 确认弹窗保留
}
</script>

<template>
  <td class="ui-td">
    <div class="flex items-center justify-end gap-1">
      <button class="ui-btn ui-btn-secondary" type="button" @click.stop="editRow(row)">{{ copy.edit }}</button>
      <RowMenu :items="rowMenuItems" @select="(key) => onRowMenuSelect(row, key)" />
    </div>
  </td>
</template>
```

要点：触发按钮与菜单项均已 `@click.stop`，可放进可点行；`disabled: true` 项灰显不可点，
需要说明原因时在行外用 `:title="t.value.common.reasonUnavailable"`。

### groupByLineage（版本族分组，纯 computed，不改请求）

```ts
import { groupByLineage } from "@/lib/versionGroup"

// 列表已按更新时间倒序 → 每组第一个即 primary
const groups = computed(() =>
  groupByLineage(rows.value, (r) => r.name, (r) => r.category /* 可选：叠加分类维度 */),
)
// groups: Array<{ stem: string; primary: Row; history: Row[] }>
const expandedStems = ref<Set<string>>(new Set())  // 展开状态本地 ref
```

---

## (b) 实体链接配方与 deep-link 约定

### 链接样式（正文里的跨模块活链接）

```html
<RouterLink
  :to="{ path: '/prog', query: { candidate: row.candidate_ulid } }"
  class="inline-flex items-center gap-1 text-slate-700 underline decoration-dashed decoration-slate-300 underline-offset-4 transition-colors duration-150 hover:text-accent-700 hover:decoration-accent-400"
  @click.stop
>
  {{ copy.someExistingLabel }}
  <ArrowUpRight class="h-3.5 w-3.5 text-slate-400" />
</RouterLink>
```

图标用 `ArrowUpRight`（站内跳转）或 `ExternalLink`（新开资源），统一 `h-3.5 w-3.5`。
按钮形态的跳转（详情弹窗头部等）用 `ui-btn ui-btn-secondary` + 图标，label 用
`t.value.common.openLink` 或页面既有 key。

### deep-link 约定表（双方 Agent 都要遵守）

| 目标路由 | query 参数 | 发起方示例 | 接收方义务 |
|---|---|---|---|
| `/prog` | `candidate=<考生ULID>` | 考试详情「认证实例」 | onMounted 读 query → 预填已有考生筛选字段 → 调用已有查询函数 |
| `/exams` | `candidate=<考生ULID>` | 认证详情 hero「查看考试」 | 同上（预填考生筛选） |
| `/pipelines` | `category=<分类值>` | 商品配置「绑定认证」 | 预填已有分类筛选 → 已有查询 |
| `/resource-pack-files` | `pack=<资源包ID>` | 资源包行「查看文件」 | 预填已有资源包筛选 → 已有查询 |

接收方模板（只用已有字段与函数，不发明接口）：

```ts
import { useRoute } from "vue-router"
const route = useRoute()

onMounted(() => {
  const candidate = typeof route.query.candidate === "string" ? route.query.candidate : ""
  if (candidate) filterCandidateUlid.value = candidate   // 页面已有筛选字段
  void loadList()                                        // 页面已有查询函数（原本 onMounted 就会调）
})
```

---

## (c) 竖向时间线（状态流转 / 状态日志）

```html
<ol class="relative ml-1.5 border-l border-slate-200 pl-5">
  <li v-for="(event, index) in events" :key="index" class="relative pb-5 last:pb-0">
    <!-- 圆点：当前(第一条)主色实心+光环，历史灰点 -->
    <span
      class="absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white"
      :class="index === 0 ? 'bg-accent-500 shadow-[0_0_0_3px_var(--color-accent-50)]' : 'bg-slate-300'"
    />
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-sm font-medium" :class="index === 0 ? 'text-ink' : 'text-slate-600'">{{ event.title }}</span>
      <span class="ui-badge" :class="badgeClass(event.status)">{{ statusLabel(event.status) }}</span>
    </div>
    <p class="tnum mt-0.5 text-xs text-slate-400">{{ formatDate(event.created_at) }}</p>
    <div v-if="event.hash" class="mt-1"><UlidChip :value="event.hash" /></div>
  </li>
</ol>
```

要点：最新事件在最上（数据倒序则 index 0 即当前态）；徽章可省；空列表用 `ui-empty` 配方。

---

## (d) 横向 Stepper（认证阶段三态）

```html
<ol class="flex items-start overflow-x-auto pb-1">
  <li v-for="(step, index) in steps" :key="index" class="flex min-w-24 flex-1 flex-col items-center">
    <div class="flex w-full items-center">
      <!-- 左连线（首个隐藏） -->
      <div class="h-0.5 flex-1 rounded-full" :class="index === 0 ? 'bg-transparent' : (index <= currentIndex ? 'bg-accent-500' : 'bg-slate-200')" />
      <!-- 节点：done=实心勾 / current=主色描边 / todo=灰描边 -->
      <div
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-colors duration-150"
        :class="index < currentIndex
          ? 'bg-accent-600 text-white'
          : index === currentIndex
            ? 'bg-accent-50 text-accent-700 ring-2 ring-accent-500'
            : 'bg-white text-slate-400 ring-1 ring-slate-200'"
      >
        <Check v-if="index < currentIndex" class="h-3.5 w-3.5" />
        <span v-else class="tnum">{{ index + 1 }}</span>
      </div>
      <!-- 右连线（末个隐藏） -->
      <div class="h-0.5 flex-1 rounded-full" :class="index === steps.length - 1 ? 'bg-transparent' : (index < currentIndex ? 'bg-accent-500' : 'bg-slate-200')" />
    </div>
    <p class="mt-1.5 max-w-28 truncate px-1 text-center text-xs" :class="index === currentIndex ? 'font-medium text-accent-700' : index < currentIndex ? 'text-slate-600' : 'text-slate-400'" :title="step.name">
      {{ step.name }}
    </p>
  </li>
</ol>
```

`currentIndex` 从页面已有阶段数据 computed 得出。移动端整条 `overflow-x-auto` 横滑，不换行。
迷你进度（列表卡片右侧）：`<span class="tnum text-xs text-slate-500">{{ current }}/{{ total }}</span>` +
DESIGN.md 进度条配方（h-1.5）。

---

## (e) 危险区卡片（详情/编辑器底部集中区）

```html
<section class="rounded-xl bg-white p-4 shadow-card ring-1 ring-red-200 md:p-5">
  <h3 class="flex items-center gap-2 text-[15px] font-semibold text-red-700">
    <TriangleAlert class="h-4 w-4" />
    {{ t.common.dangerZone }}
  </h3>
  <div class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50/60 px-3.5 py-2.5">
    <div class="min-w-0">
      <p class="text-sm font-medium text-ink">{{ copy.someExistingActionLabel }}</p>
      <p class="mt-0.5 text-xs text-slate-500">{{ copy.someExistingHint /* 有既有 key 才放 */ }}</p>
    </div>
    <button class="ui-btn ui-btn-danger shrink-0" type="button" @click="confirmDangerAction">
      {{ copy.someExistingActionLabel }}
    </button>
  </div>
  <!-- 多个危险操作时纵向堆叠多个 bg-red-50/60 行 -->
</section>
```

要点：这是白卡加 `ring-1 ring-red-200` 的唯一例外场景（危险语义描边）；确认弹窗
（DESIGN.md「确认框」配方）必须保留；danger 按钮点击只打开确认，不直接执行。

---

## (f) 状态 chips 行（高频状态筛选，点击即查）

```html
<div class="flex flex-wrap items-center gap-2" role="tablist">
  <button
    v-for="chip in statusChips"
    :key="chip.value"
    type="button"
    role="tab"
    :aria-selected="statusFilter === chip.value"
    class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
    :class="statusFilter === chip.value
      ? 'bg-accent-600 text-white shadow-sm'
      : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
    @click="selectStatusChip(chip.value)"
  >
    {{ chip.label }}
    <span v-if="chip.count !== undefined" class="tnum rounded-full px-1.5 text-[11px]" :class="statusFilter === chip.value ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'">{{ chip.count }}</span>
  </button>
</div>
```

- active：`bg-accent-600 text-white shadow-sm`
- inactive：`bg-white text-slate-600 ring-1 ring-slate-200 ring-inset`
- hover（仅 inactive）：`hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300`

`selectStatusChip` = 设置页面已有的状态筛选字段 + 调用已有查询函数。chips 行放筛选区最上方；
低频条件收进「更多筛选」折叠区（`ui-btn ui-btn-ghost` + `Filter` 图标，label 用
`t.value.common.advancedFilters`，展开区就是原有输入/下拉的 grid）。
chips 是圆点即查的筛选控件，允许 `rounded-full`（状态徽章仍禁止 rounded-full）。

---

## (g) 版本族分组行 / 展开行（配 groupByLineage）

```html
<tbody class="divide-y divide-slate-100">
  <template v-for="group in groups" :key="group.stem">
    <!-- 主行：正常权重，整行可点进详情/编辑 -->
    <tr class="cursor-pointer transition-colors duration-150 hover:bg-slate-50" @click="openPrimary(group.primary)">
      <td class="ui-td">
        <div class="flex items-center gap-2">
          <span class="font-medium text-ink">{{ group.stem }}</span>
          <span class="ui-badge" :class="badgeClass(group.primary.status)">{{ statusLabel(group.primary.status) }}</span>
          <!-- 历史版本切换钮：仅当有历史 -->
          <button
            v-if="group.history.length"
            type="button"
            class="tnum inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2 text-xs font-medium text-slate-500 transition-colors duration-150 hover:bg-slate-200 hover:text-slate-700"
            :aria-expanded="expandedStems.has(group.stem)"
            :title="expandedStems.has(group.stem) ? t.common.collapse : t.common.expand"
            @click.stop="toggleStem(group.stem)"
          >
            {{ t.common.historyVersions }} {{ group.history.length }}
            <ChevronDown class="h-3 w-3 transition-transform duration-200" :class="expandedStems.has(group.stem) ? 'rotate-180' : ''" />
          </button>
        </div>
        <div class="mt-0.5"><UlidChip :value="group.primary.id" /></div>
      </td>
      <!-- 其余列 + 行尾 编辑按钮 + RowMenu -->
    </tr>
    <!-- 历史子行：降权显示（已下架/已废弃更弱） -->
    <template v-if="expandedStems.has(group.stem)">
      <tr v-for="old in group.history" :key="old.id" class="bg-slate-50/60 transition-colors duration-150 hover:bg-slate-100/60">
        <td class="ui-td">
          <div class="flex items-center gap-2 pl-6" :class="isDeprecated(old) ? 'opacity-60' : ''">
            <CornerDownRight class="h-3.5 w-3.5 shrink-0 text-slate-300" />
            <span class="text-sm text-slate-500">{{ old.name }}</span>
            <span class="ui-badge" :class="badgeClass(old.status)">{{ statusLabel(old.status) }}</span>
            <span v-if="isDeprecated(old)" class="text-xs text-slate-400">{{ t.common.deprecatedMuted }}</span>
          </div>
          <div class="mt-0.5 pl-11"><UlidChip :value="old.id" /></div>
        </td>
        <!-- 历史行仍保留原有行操作（编辑/RowMenu），不减配 -->
      </tr>
    </template>
  </template>
</tbody>
```

```ts
const expandedStems = ref<Set<string>>(new Set())
function toggleStem(stem: string) {
  const next = new Set(expandedStems.value)
  if (next.has(stem)) next.delete(stem)
  else next.add(stem)
  expandedStems.value = next
}
```

移动端（`md:hidden` 卡片形态）：主卡片底部放同款「历史版本 N」按钮，展开后子卡片
`bg-slate-50/60` 缩进列表。保留页面原有筛选；筛选后仍走同一 groups computed。

---

## (h) 吸底操作条（编辑器 / split-view 详情底部）

```html
<!-- 放在编辑器滚动内容之后，父容器无 overflow 裁切 -->
<div class="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-slate-200/70 bg-white/90 px-4 backdrop-blur md:-mx-6 md:px-6">
  <div class="flex items-center gap-2 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
    <button class="ui-btn ui-btn-primary" type="button" :disabled="saving" @click="save">
      <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
      <Save v-else class="h-4 w-4" />
      {{ copy.save }}
    </button>
    <button class="ui-btn ui-btn-secondary" type="button" :disabled="saving" @click="publish">{{ copy.publish }}</button>
    <!-- 未保存提示：有未保存修改时显示，key 用 common.unsaved -->
    <span v-if="dirty" class="hidden text-xs text-amber-600 sm:inline">{{ t.common.unsaved }}</span>
    <!-- 危险操作靠右远离 -->
    <button class="ui-btn ui-btn-danger ml-auto" type="button" @click="confirmDelete">{{ copy.delete }}</button>
  </div>
</div>
```

要点：`pb-[calc(0.75rem+env(safe-area-inset-bottom))]` 兜住 iOS 安全区；`-mx-4 md:-mx-6`
抵消内容容器左右 padding 使其通栏；审核工作台的吸底操作条同结构（通过=primary、
驳回=`ui-btn ui-btn-secondary !text-red-600 !ring-red-200 hover:!bg-red-50` 危险描边、
要求重传=secondary），意见输入放操作条上方卡内。危险按钮一律先弹确认框。

---

## 自查清单（每页改完过一遍）

1. 无裸 ULID 直排（全部 UlidChip 或审计场景 mono 次级色）。
2. 无并排红字删除链接（危险项进 RowMenu / 危险区卡片）。
3. 详情无假表单（定义列表瓦片 / 时间线 / Stepper / JsonPreview）。
4. deep-link 发起方与接收方按 (b) 表对齐；接收方只预填已有筛选并调已有查询。
5. lg 以下退化为单栏，所有功能可达；确认弹窗、toast、键盘可达性不减配。
6. 文案全部来自页面既有 key 或 `t.value.common.*`，locale 文件零改动。
