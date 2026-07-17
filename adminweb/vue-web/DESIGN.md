# DESIGN.md — Graphite「石墨翡翠」设计系统契约

> 本文件是全站 UI 重构的唯一风格依据。所有页面 Agent 必须逐字使用本文的 class 配方，
> 禁止发明规范之外的颜色、圆角、阴影、字重。参照实现：`src/pages/DashboardPage.vue`（样板页）、
> `src/components/AdminLayout.vue`（壳层）、`src/pages/LoginPage.vue`（深色场景）。
> 所有 token 与组件类定义在 `src/styles/globals.css`。

---

## (a) 设计理念

深色石墨侧栏（#0B1220）与浅灰画布（#F6F7F9）形成强烈而克制的明暗对比，传达金融机构后台的沉稳与专业；
翡翠绿（Emerald）作为唯一品牌强调色，只出现在关键处——主按钮、激活态竖条、正向数值、进度——像深色西装上的一枚胸针。
内容区白卡**不用边框**，全靠两层极轻阴影分层，圆角利落（卡片 12px / 控件 8px / 徽章 6px），控件统一 h-9 紧凑密度，
数字一律 tabular-nums 对齐。整体气质参照 Vercel Dashboard 与 Mercury Bank：贵气、安静、数据密度友好。

---

## (b) Token 清单（globals.css `@theme` 已定义，直接当 Tailwind class 用）

| Token | 值 | 使用方式 |
|---|---|---|
| `--color-canvas` | `#F6F7F9` | `bg-canvas`（内容区画布，AdminLayout 已铺好） |
| `--color-sidebar` | `#0B1220` | `bg-sidebar`（侧栏 / 登录页 / JSON 深色面板） |
| `--color-sidebar-elevated` | `#111A2E` | `bg-sidebar-elevated`（深底上的浮层菜单） |
| `--color-accent-50…900` | Emerald 系（500=#10B981, 600=#059669, 700=#047857, 50=#ECFDF5, 400=#34D399） | `bg-accent-600`、`text-accent-700`、`bg-accent-50` 等 |
| `--color-ink` | `#101828` | `text-ink`（标题/重要文字） |
| `--color-body` | `#475467` | 正文（一般直接用 `text-slate-600/700`） |
| `--color-faint` | `#98A2B3` | 弱化文字（一般直接用 `text-slate-400`） |
| `--color-warning` | `#D97706` | 语义警告（徽章用 amber-50/200/700 组合） |
| `--color-danger` | `#DC2626` | 语义危险（`bg-red-600` 按钮 / red-50/200/700 徽章） |
| `--color-info` | `#0369A1` | 语义信息（徽章用 sky-50/200/700 组合） |
| `--shadow-card` | 双层轻阴影 | `shadow-card`（所有白卡） |
| `--shadow-card-hover` | 略深 | `hover:shadow-card-hover`（可点卡片） |

中性色只用 slate 系。边界线统一 `border-slate-200/70`（卡外）与 `border-slate-100`（卡内分隔）。
需要极轻描边时用 `ring-1 ring-slate-900/5`，**不要**用 `border border-slate-200` 包白卡。

工具类：`.tnum`（tabular-nums，所有数字/金额/ID/日期必加）、`.skeleton`（shimmer 骨架块）、
`.dark-scroll`（深底容器的滚动条）。
过渡类：`page-*`（RouterView，已由 AdminLayout 接管）、`pop-*`（下拉/弹窗面板）、`fade-*`（遮罩）。

---

## (c) 组件配方（可直接复制）

`.ui-*` 组件类已在 globals.css 定义，等价展开写在注释里，**优先用 `.ui-*` 类**。

### 页面骨架（每个页面的最外层，必须一致）
```html
<main class="min-h-screen">
  <!-- 粘性紧凑顶栏：pl-14 是给移动端汉堡按钮让位，md 起恢复 pl-6 -->
  <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
    <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
      <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
      <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
      <div class="ml-auto flex shrink-0 items-center gap-2"><!-- 操作按钮组 --></div>
    </div>
  </header>
  <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">
    <!-- 内容区块，区块之间 mb-4 / mt-6 -->
  </div>
</main>
```
顶栏按钮在移动端只显示图标：`<span class="hidden sm:inline">{{ label }}</span>`，按钮加 `px-2.5 sm:px-3.5`。

### 按钮（统一 h-9 rounded-lg，四态）
```html
<button class="ui-btn ui-btn-primary">…</button>    <!-- 主操作：翡翠实底 -->
<button class="ui-btn ui-btn-secondary">…</button>  <!-- 次操作：白底 ring -->
<button class="ui-btn ui-btn-ghost">…</button>      <!-- 幽灵：无底 -->
<button class="ui-btn ui-btn-danger">…</button>     <!-- 危险：红实底 -->
```
展开等价（禁止改动数值）：
- `ui-btn` = `inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-all duration-150 select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50`
- `ui-btn-primary` = `bg-accent-600 text-white shadow-sm hover:bg-accent-700`
- `ui-btn-secondary` = `bg-white text-slate-700 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:ring-slate-300`
- `ui-btn-ghost` = `text-slate-600 hover:bg-slate-900/5 hover:text-slate-900`
- `ui-btn-danger` = `bg-red-600 text-white shadow-sm hover:bg-red-700`
按钮内图标一律 `class="h-4 w-4"`；loading 时换 `<Loader2 class="h-4 w-4 animate-spin" />`。
小图标按钮（清除/关闭）：`inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700`。

### 输入 / 选择 / 搜索框
```html
<label class="grid gap-1.5">
  <span class="ui-label">{{ copy.xxx }}</span>
  <input v-model="x" class="ui-input" :placeholder="copy.xxx" />
</label>

<select v-model="x" class="ui-input">…</select>
<textarea v-model="x" class="ui-textarea" rows="4" />

<!-- 搜索框（内嵌图标 + 清除钮） -->
<div class="relative">
  <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
  <input v-model="keyword" class="ui-input pl-9 pr-9" :placeholder="copy.searchPlaceholder" />
  <button v-if="keyword" class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.clearInput" @click="keyword = ''">
    <X class="h-3.5 w-3.5" />
  </button>
</div>
```
- `ui-label` = `text-xs font-medium text-slate-500`
- `ui-input` = `h-9 w-full rounded-lg border-0 bg-white px-3 text-sm text-slate-900 ring-1 ring-slate-200 ring-inset placeholder:text-slate-400 focus:ring-2 focus:ring-accent-500/60 …`
筛选区布局：`<div class="grid gap-3 md:grid-cols-2 lg:grid-cols-4">`（或按需要的列数），放在区块卡头部内 `mt-4`。

### 卡片区块（无边框白卡）
```html
<section class="ui-card overflow-hidden">           <!-- 含表格的区块必须 overflow-hidden -->
  <div class="border-b border-slate-100 px-4 py-4 md:px-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-[15px] font-semibold text-ink">{{ copy.sectionTitle }}</h2>
        <p class="mt-0.5 text-xs text-slate-400">{{ copy.sectionHint }}</p>
      </div>
      <!-- 右侧动作或计数 pill： -->
      <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ countText }}</span>
    </div>
  </div>
  <!-- 主体 -->
</section>
```
普通留白卡片：`class="ui-card p-4 md:p-5"`。卡内二级灰块：`rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5`。

### 统计卡
```html
<section class="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-5">
  <article class="ui-card p-4 transition-shadow duration-150 hover:shadow-card-hover md:p-5">
    <div class="flex items-center justify-between gap-3">
      <p class="truncate text-[13px] font-medium text-slate-500">{{ card.label }}</p>
      <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-600">
        <component :is="card.icon" class="h-4.5 w-4.5" />
      </div>
    </div>
    <p class="tnum mt-3 text-[28px] font-semibold tracking-tight text-ink">{{ card.value }}</p>
  </article>
</section>
```
正向/金额数值可把 `text-ink` 换成 `text-accent-700`。趋势小字（可选）：`<p class="mt-1 text-xs text-slate-400">…</p>`。

### 表格
```html
<div class="hidden overflow-x-auto md:block">
  <table class="w-full min-w-[1120px] text-left text-sm">
    <thead class="ui-table-head">
      <tr>
        <th class="ui-th">{{ copy.table.colA }}</th>
        <th class="ui-th w-28 whitespace-nowrap">{{ copy.table.colB }}</th>
        <th class="ui-th tnum text-right">{{ copy.table.amount }}</th>  <!-- 金额列右对齐 -->
      </tr>
    </thead>
    <tbody class="divide-y divide-slate-100">
      <tr class="transition-colors duration-150 hover:bg-slate-50">      <!-- 可点行加 cursor-pointer；选中行加 bg-accent-50/60 -->
        <td class="ui-td">主文字 <div class="tnum text-xs text-slate-400">ID 副行</div></td>
        <td class="ui-td text-slate-600">…</td>
        <td class="ui-td tnum text-right">…</td>
      </tr>
    </tbody>
  </table>
</div>
```
- `ui-table-head` = `border-b border-slate-200/70 bg-slate-50 text-xs font-medium text-slate-500`（**不 uppercase**）
- `ui-th` = `px-4 py-3 text-left font-medium`；`ui-td` = `px-4 py-3`
- 单元格主文字 `font-medium text-ink`，次要 `text-slate-600`，ID/日期 `tnum text-xs text-slate-400` 或 `tnum text-slate-600`。

### 移动端卡片列表项（表格的 `md:hidden` 双形态）
```html
<div class="md:hidden">
  <div class="divide-y divide-slate-100">
    <article class="px-4 py-4">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="break-words text-sm font-medium text-ink">{{ 主标题 }}</div>
          <div class="tnum mt-0.5 break-all text-xs text-slate-400">{{ ID }}</div>
        </div>
        <span class="ui-badge shrink-0" :class="badgeClass(status)">{{ statusLabel }}</span>
      </div>
      <div class="mt-3 divide-y divide-slate-100 text-sm">
        <div class="flex items-start justify-between gap-3 py-2">
          <span class="ui-label shrink-0">{{ copy.table.field }}</span>
          <span class="break-all text-right text-slate-700">{{ value }}</span>
        </div>
        <!-- 每个字段一行；徽章值行用 items-center，徽章不加 text-right -->
      </div>
    </article>
  </div>
</div>
```

### 状态徽章
```html
<span class="ui-badge" :class="badgeClass(status)">{{ label }}</span>
```
- `ui-badge` = `inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap`
- 配色只允许四组（`src/lib/status.ts badgeClass` 已按此返回）：
  - 成功/完成：`border-emerald-200 bg-emerald-50 text-emerald-700`
  - 等待/警告：`border-amber-200 bg-amber-50 text-amber-700`
  - 失败/取消：`border-red-200 bg-red-50 text-red-700`
  - 中性/未知：`border-slate-200 bg-slate-50 text-slate-600`
  - 信息类（角色 admin 等）可加第五组：`border-sky-200 bg-sky-50 text-sky-700`
- 页面本地的 badge 辅助函数只返回配色三件套字符串，形状交给 `.ui-badge`。

### Tabs（胶囊分段控件）
```html
<div class="ui-tabs" role="tablist">
  <button v-for="tab in tabs" :key="tab.key" class="ui-tab" :class="activeTab === tab.key ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="activeTab === tab.key" @click="activeTab = tab.key">
    {{ tab.title }}
    <span v-if="tab.count" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ tab.count }}</span>
  </button>
</div>
```

### 弹窗（含头部/滚动主体/灰底操作区）
```html
<Transition name="fade">
  <div v-if="open" class="ui-modal-mask" @click.self="open = false">
    <Transition name="pop" appear>
      <div class="ui-modal-panel max-w-2xl" role="dialog" aria-modal="true">
        <div class="ui-modal-head">
          <h3 class="text-[15px] font-semibold text-ink">{{ copy.modalTitle }}</h3>
          <button class="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="open = false">
            <X class="h-4 w-4" />
          </button>
        </div>
        <div class="ui-modal-body"><!-- 内容 --></div>
        <div class="ui-modal-foot">
          <button class="ui-btn ui-btn-secondary" type="button" @click="open = false">{{ copy.cancel }}</button>
          <button class="ui-btn ui-btn-primary" type="button" @click="confirm">{{ copy.confirm }}</button>
        </div>
      </div>
    </Transition>
  </div>
</Transition>
```
尺寸档位：`max-w-md`（确认）/ `max-w-2xl`（表单）/ `max-w-4xl`（详情）。保留原有 `@keydown` 与 aria 属性。

### 确认框（内联危险确认，同弹窗结构 max-w-md）
主体：图标 `flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600` + 说明文字 `text-sm text-slate-600`；
操作区按钮：`ui-btn ui-btn-secondary` + `ui-btn ui-btn-danger`。

### 分页条（区块卡底部，紧凑右对齐）
```html
<div class="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:justify-end md:px-5">
  <span class="tnum text-xs text-slate-400">{{ copy.pageText(page) }}</span>
  <div class="flex items-center gap-2">
    <button class="ui-page-btn" type="button" :disabled="loading || !canPrev" @click="loadPage(page - 1)">{{ copy.prev }}</button>
    <button class="ui-page-btn" type="button" :disabled="loading || !canNext" @click="loadPage(page + 1)">{{ copy.next }}</button>
  </div>
</div>
```

### 空状态
```html
<div class="ui-empty">
  <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
  <p class="text-sm font-medium text-slate-600">{{ copy.emptyTitle }}</p>
  <p class="text-xs text-slate-400">{{ copy.emptyHint }}</p>   <!-- 可选 -->
</div>
```
表格内空状态：`<td :colspan="n">` 包同样结构。

### 加载
- 行内/表格 loading：`<Loader2 class="h-4 w-4 animate-spin text-accent-500" />` + `text-sm text-slate-400` 文案，容器 `py-12 text-center`。
- 骨架屏：`<div class="skeleton h-4 w-40" />`、`<div class="skeleton h-9 w-full" />`（shimmer 已内置）。

### 进度条
```html
<div class="h-1.5 overflow-hidden rounded-full bg-slate-100">
  <div class="h-full rounded-full bg-accent-500 transition-all duration-300" :style="{ width: pct + '%' }" />
</div>
```

---

## (d) 新旧映射表（旧代码 → 新配方）

| # | 旧模式（Aurora 旧代码常见） | 新配方（Graphite） |
|---|---|---|
| 1 | `font-black` / `font-bold`（标题、标签、按钮到处滥用） | 标题/强调 `font-semibold`；正文标签 `font-medium`；正文值不加字重 |
| 2 | `text-3xl md:text-4xl font-black` 页面大标题 + eyebrow 区块 | 整个 header 换成「页面骨架」的 h-14 粘性顶栏，标题 `text-lg font-semibold tracking-tight text-ink`，副标题 `hidden lg:block text-xs text-slate-400` |
| 3 | `text-xl font-black` 区块标题 | `text-[15px] font-semibold text-ink` |
| 4 | `rounded-3xl` / `rounded-2xl` 卡片 | `ui-card`（rounded-xl） |
| 5 | `border border-slate-200 bg-white shadow-sm` 白卡 | `ui-card`（无边框，`shadow-card` 分层） |
| 6 | `h-11` 按钮/输入框（含 `h-11 rounded-xl border …`） | 统一 `h-9`：按钮 `ui-btn ui-btn-*`，输入 `ui-input` |
| 7 | `bg-[#0b4ea2]` / `bg-[#0b7bdc]` / `bg-blue-700` / `bg-sky-500` 主色按钮 | `ui-btn ui-btn-primary`（bg-accent-600） |
| 8 | `border border-slate-200 bg-white … font-bold shadow-sm hover:border-slate-400` 次按钮 | `ui-btn ui-btn-secondary` |
| 9 | `rounded-full px-2.5 py-1 text-xs font-bold` 圆角胶囊徽章（bg-blue-100 等） | `ui-badge` + 四组语义配色（见徽章节；蓝系一律并入 sky 信息组或 emerald） |
| 10 | 表头 `bg-slate-50 text-xs font-black uppercase tracking-wide text-slate-500` + `px-6 py-4` | `ui-table-head` + `ui-th`（不 uppercase，px-4 py-3） |
| 11 | 表格行 `hover:bg-sky-50/60`，单元格 `px-6 py-4` | 行 `transition-colors duration-150 hover:bg-slate-50`，单元格 `ui-td`（px-4 py-3），选中行 `bg-accent-50/60` |
| 12 | 移动端字段行 `flex … rounded-2xl bg-slate-50 px-3 py-2` + `text-xs font-black text-slate-400` 标签 | 「移动端卡片列表项」配方：`divide-y divide-slate-100` + `py-2` 行 + `ui-label` 标签（去灰底胶囊） |
| 13 | `rounded-full bg-slate-100 px-3 py-1 text-xs font-black` 计数 pill | `tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500` |
| 14 | `text-3xl/text-4xl font-black` 统计大数字 | `tnum text-[28px] font-semibold tracking-tight text-ink`（正向/金额可 `text-accent-700`） |
| 15 | 分页 `rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold disabled:opacity-40` | `ui-page-btn`（h-8 紧凑，右对齐组） |
| 16 | 进度条 `h-2 … bg-blue-700` | `h-1.5 … bg-accent-500`（见进度条配方） |
| 17 | `grid gap-2 text-sm font-bold` 表单 label 包裹 | `grid gap-1.5` + `ui-label` + `ui-input` |
| 18 | 空状态 `px-6 py-10 text-center text-slate-400` 纯文字 | `ui-empty` + `ui-empty-icon` 结构 |
| 19 | 弹窗遮罩 `bg-slate-950/45 backdrop-blur-[1px]`、面板 `rounded-2xl/3xl` | `ui-modal-mask`（bg-slate-950/55）+ `ui-modal-panel/head/body/foot`，Transition `fade`/`pop` |
| 20 | Tabs 下划线式或 `rounded-full bg-…` 按钮组 | `ui-tabs` + `ui-tab` / `ui-tab-active` 分段控件 |
| 21 | `text-slate-950` 强调文字 | `text-ink`（#101828） |
| 22 | Loading `<Loader2 class="… text-slate-400/当前色">` | `<Loader2 class="h-4 w-4 animate-spin text-accent-500" />` |
| 23 | 金额/ID/日期列无对齐处理 | 一律加 `tnum`；金额列再加 `text-right`（表头同步 `text-right`） |
| 24 | `mx-auto max-w-[1600px] px-4 py-5 md:px-6 md:py-8` 页面容器 | 顶栏外 + `mx-auto max-w-[1500px] px-4 py-6 md:px-6` 内容容器（见页面骨架） |

**注意**：布局壳层已移除移动端 `pt-14` 顶部留白，改为页面顶栏自带 `pl-14 md:pl-6` 为汉堡按钮让位。
每个页面都**必须**采用「页面骨架」配方，否则移动端标题会被汉堡按钮遮住。

---

## (e) 动效规范

- 统一时长 **150–160ms**，缓动 `cubic-bezier(0.22,1,0.36,1)`（token `--ease-out-soft`）；进度条等尺寸变化可用 300ms。
- 页面切换：AdminLayout 的 RouterView 已带 `page` 过渡（fade + scale 0.995→1, 160ms），页面自身**不要**再加入场动画。
- 按钮：`transition-all duration-150` + `active:scale-[0.98]`（ui-btn 已含）。
- 悬停类（行 hover、链接、图标钮）：只过渡颜色 `transition-colors duration-150`。
- 卡片 hover 仅限可点击卡片：`transition-shadow duration-150 hover:shadow-card-hover`。
- 弹窗/下拉/用户菜单：面板 `<Transition name="pop">`（scale 0.97 + fade），遮罩 `<Transition name="fade">`。
- 折叠/抽屉位移：`transition-all duration-200`（AdminLayout 已定）。
- Chevron 旋转：`transition-transform duration-200` + `rotate-180`。
- 骨架屏：`.skeleton`（1.4s shimmer）。**不要**引入弹跳、长于 300ms、或 tw-animate-css 的花哨入场动画。

---

## (f) Do & Don't

**Do**
- 复用 `.ui-*` 组件类；页面级差异只体现在布局网格与文案。
- 所有数字/金额/ID/日期加 `.tnum`；金额列右对齐；金额正向强调用 `text-accent-700`。
- 状态色只从徽章四组 + sky 信息组里取；成功一律 emerald（与 accent 同体系）。
- 保留每一处 i18n（`copy.xxx`）、aria-label、`@keydown`、双形态响应式（`hidden md:block` / `md:hidden`）。
- 深色容器（侧栏、JSON 面板）加 `.dark-scroll`。
- 图标统一 lucide：按钮内 `h-4 w-4`，表格行内 `h-3.5 w-3.5`，统计卡容器内 `h-4.5 w-4.5`。

**Don't**
- 禁止 `font-black`、`uppercase` 表头、`rounded-2xl/3xl`（登录页玻璃卡 rounded-2xl 是唯一例外）。
- 禁止 blue/sky 作为主色（`#0b4ea2`、`#0b7bdc`、`bg-blue-*` 主按钮全部替换为 accent）；sky 只允许出现在信息类徽章。
- 禁止给白卡加 `border border-slate-200`；禁止自造阴影值（只用 `shadow-card` / `shadow-card-hover` / `shadow-sm`）。
- 禁止 `h-10/h-11` 控件、`px-6 py-4` 单元格、`rounded-full` 状态徽章。
- 禁止硬编码中文/英文文案、修改 i18n key、修改任何业务逻辑/API/路由。
- 禁止新增依赖、外部字体/CDN；禁止在页面里重复定义已存在的 keyframes。
- 禁止移除 loading / empty / error 分支，只能按新配方重画。
