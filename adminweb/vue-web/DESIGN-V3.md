# Meridian 子午 · V3 设计施工契约

> 本文件是写给 7 个 sweep Agent 的**唯一视觉标准**。所有页面的视觉工艺层必须对齐本契约。
> 铁律：**只改视觉表现层**。绝不改 API / 请求 / 路由 path / 鉴权 / 业务逻辑；不改 `src/lib/locales/*`（不新增/改 i18n key）；不硬编码用户可见文案；不新增依赖 / 不引外部资源（尤其禁 Google Fonts / 外部字体）；UTF-8 中文严禁乱码；保留全部交互 / 响应式双形态 / 可访问性（aria / 键盘 / focus）。

---

## (a) 立意

Aurora 旧版的问题不是"丑"，是"太 AI"：靛蓝→紫渐变徽标、冷灰画布、每卡蓬松投影、高饱和语义色、通篇无衬线零对比、图标统统塞进圆角方块——这些是"模型随手生成"的签名。

**Meridian 子午**是同一产品的**成熟化**：气质对标 Mercury / Ramp / Stripe 的数据密度 + 高端年报 / 私人银行的编辑排印。**暖象牙纸面**打底、**深孔雀蓝 petrol** 作结构主色、**黄铜 brass** 作唯一点睛、**发丝线**代替投影、**衬线大字**承担版面重量。整体印象：稳重、贵气、克制、可信，像"人精心设计的"。

产品结构（实体链接 / 版本族分组 / 审核工作台 / 课程 Tab / 时间线 / 步骤条 / 危险区 / CandidatePicker 等）**全部保留不动**，本次只做视觉工艺层跃升。

样板参照文件：**`src/pages/DashboardPage.vue`**（主 KPI + 账簿指标条 + 新表格 / 筛选 / 分页 / 空态 / 骨架 / 衬线数字 / 暖高光的完整示范）。

---

## (b) 完整 Token 清单

全部已在 `src/styles/globals.css` 的 `@theme` 中定义/覆盖。**页面里一律用 token 类名，不要写死 hex。**

### 暖灰 greige（覆盖整条 slate —— 最高杠杆）
覆盖后，全站所有 `text-slate-* / bg-slate-* / border-slate-*` **自动变暖**，无需逐个改。
```
slate-50  #F5F2EC   slate-100 #EDE8DE   slate-200 #E3DDD0   slate-300 #D0C8B8
slate-400 #A69E8C   slate-500 #78715F   slate-600 #585246   slate-700 #433E34
slate-800 #2B2820   slate-900 #1F1C16   slate-950 #14120D
```

### 主色 primary —— 深孔雀蓝 petrol（结构 / 主按钮 / 激活 / focus）
```
primary-50  #ECF1F1   primary-100 #D6E1E2   primary-200 #B4C9CC   primary-300 #8AA9AD
primary-400 #4F7F85   primary-500 #2E5C64   primary-600 #1E4A54   primary-700 #163A43
primary-800 #102D34   primary-900 #0B2126
```

### 黄铜 brass —— 唯一点睛（金额 / 关键数值 / 激活指示条 / 少量高光，克制）
```
brass-50 #F7F1E1   brass-100 #EFE4C8   brass-200 #E3D2A4
brass-500 #B48F3E  brass-600 #9C7A2E   brass-700 #7C6023
```

### 语义色（暖调、去饱和）
```
success 50 #EDF3ED / 100 #D9E7DC / 200 #C3D8C6 / 600 #3E6B4F / 700 #315740   森绿
warning 50 #F8F0DF / 100 #F0E3C4 / 200 #E8D3A0 / 600 #97701F / 700 #7A5A17   琥珀棕
danger  50 #F7ECE9 / 100 #EFD8D2 / 200 #E4C2BB / 600 #9E3B34 / 700 #822F29   砖红
info    50 #EAF0F3 / 100 #D3E0E7 / 200 #C0D3DC / 600 #2E5A72 / 700 #244A5E   暖蓝灰
```
**默认调色板也已被覆盖为暖调**（安全网，任何遗留写法都会落在暖色系）：
`red-* → danger 砖红`、`emerald-* → success 森绿`、`amber-* → warning 琥珀棕`、`sky-* / blue-* → info 暖蓝灰`。
> 因此遗留的 `bg-emerald-50 text-emerald-700`、`text-amber-600` 已自动变暖。sweep 时**优先**改写为语义 token（`success/warning/danger/info`）以统一语义，但即便漏改也不会出现亮色。

### 表面与文字
```
--color-canvas      #FAF8F3   暖象牙画布（页面底）
--color-surface     #FFFFFF   卡片纯白（靠暖画布 + 暖边框拉层次）
--color-paper-sunk  #F3EFE6   侧栏 / 浅底井 / 次级填充
--color-edge        #E4DDCE   卡片边框，发丝线主分隔
--color-hairline    #EEE9DD   更浅分隔线
--color-ink         #20201B   暖近黑标题
--color-body        #585246   正文
--color-faint       #8B8578   弱化文字 / 脚注
```
用法：`bg-canvas` `bg-surface` `bg-paper-sunk` `border-edge` `border-hairline` `text-ink` `text-body` `text-faint`。

### 字体（系统栈，禁外部字体）
```
--font-sans:    -apple-system, "SF Pro Text", "Segoe UI", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
--font-display: Georgia, "Times New Roman", "Noto Serif SC", "Source Han Serif SC", "Songti SC", STSong, "SimSun", serif;   /* 工具类 font-display */
--font-mono:    保留 Tailwind 默认
```

---

## (c) 组件配方（`.ui-*` 类名不变，已在 globals.css 重写；页面直接套类名即可）

| 类名 | 用途 | 已实现的等价 class |
| --- | --- | --- |
| `.ui-page` | 页面容器 | `mx-auto w-full max-w-[1440px] px-4 py-6 md:px-6 lg:px-8 lg:py-8` |
| `.ui-page-title` | 页面主标题 H1 | `font-display text-[26px] md:text-[30px] font-medium tracking-tight text-ink` |
| `.ui-page-subtitle` | 副标题 | `mt-1.5 text-sm text-slate-500` |
| `.ui-overline` | 区块微标签 | `text-[11px] font-medium uppercase tracking-[0.14em] text-brass-600` |
| `.ui-stat-value` | 统计大数字 | `font-display text-[30px] md:text-[34px] leading-none text-ink` + `tabular-nums` |
| `.ui-hairline` | 1px 暖分隔线元素 | `height:1px; width:100%; background:var(--color-hairline)`（用作 `<div class="ui-hairline" />`） |
| `.ui-btn` | 按钮基座 | `h-10 rounded-[9px] px-4 text-sm font-medium` + 200ms 过渡 + petrol focus ring |
| `.ui-btn-primary` | 主按钮 | petrol 实底 `bg-primary-600 hover:bg-primary-700 text-white` |
| `.ui-btn-secondary` | 次按钮 | `border-edge bg-surface text-slate-700 hover:bg-paper-sunk` |
| `.ui-btn-ghost` | 幽灵按钮 | `text-slate-600 hover:bg-slate-100 hover:text-slate-900` |
| `.ui-btn-danger` | 危险按钮 | `bg-danger-600 hover:bg-danger-700 text-white` |
| `.ui-btn-sm` | 小尺寸 | `h-8 rounded-[7px] px-3 text-xs` |
| `.ui-input` | 输入 / select | `h-10 rounded-[9px] border-edge bg-surface` + `focus:border-primary-400 focus:ring-2 focus:ring-primary-500/12` |
| `.ui-label` | 表单标签 | `text-sm font-medium text-slate-600` |
| `.ui-card` | 卡片 | `rounded-[14px] border-edge bg-surface shadow-[0_1px_2px_rgb(32_32_27/0.05)]` |
| `.ui-card-hover` | 卡片悬浮 | `hover:-translate-y-px hover:border-slate-300 hover:shadow-[0_2px_6px_rgb(32_32_27/0.07)]`（**不放大投影**） |
| `.ui-badge` | 状态药丸 | `rounded-full px-2.5 py-1 text-xs font-medium`（颜色在调用处：暖浅底 + 700 字，无边框） |
| `.ui-table-head` | 表头 | `bg-paper-sunk text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400` |
| `.ui-table-row` | 表格行 | `hover:bg-brass-50/40`（**暖高光**，替代冷靛蓝） |
| `.ui-tab` / `.ui-tab-active` | 下划线 Tab | active = `border-primary-600 text-primary-700` |
| `.ui-modal-mask` | 弹窗遮罩 | `bg-slate-950/40 backdrop-blur-[2px]` |
| `.ui-modal-panel` | 弹窗面板 | `rounded-[14px] bg-surface shadow-[0_24px_60px_-24px_rgb(32_32_27/0.35)]` |
| `.ui-empty` / `.ui-empty-icon` / `.ui-empty-title` / `.ui-empty-hint` | 空态 | icon = `h-12 w-12 rounded-full border border-edge bg-transparent text-slate-400`（**细线描边，非实心方块**） |
| `.skeleton` | 骨架屏 | 暖 shimmer（`hairline → canvas → hairline`） |

**金额 / 关键数值配方**：`ui-stat-value text-brass-700`（例：今日营收）。计数 / 普通指标用 `ui-stat-value`（ink）。

---

## (d) 排印规则（"去 AI"核心：制造衬线/无衬线、大/小强对比）

1. **衬线大字（`font-display`）只用于三处**：页面主标题(H1)、统计大数字 / 金额、品牌字标。**其余全部无衬线。** 衬线大字用 `font-normal` 或 `font-medium`——**衬线不要 bold**。
2. 页面主标题：直接用 `.ui-page-title`。
3. 统计大数字：用 `.ui-stat-value`；**金额加 `text-brass-700`**。可按语境改字号（`text-[28px]` ~ `text-[54px]`）。
4. **overline 微标签模式**：区块 / 卡片标签上方用 `.ui-overline`（默认 brass-600，是点睛）。**大量重复的小标签**（如指标条、列表项标签、侧栏分组）改用 `ui-overline text-slate-400` 以免稀释 brass 点睛——**全站 brass 保持克制，通常一屏只有 1~2 处 brass overline**。
5. 表头：已由 `.ui-table-head` 统一为 `text-[11px] uppercase tracking-[0.14em] text-slate-400`。
6. **数字 / 金额 / ID / 日期 / 页码一律 `tnum`**（等宽数字）。
7. **全站禁 `font-black`**；正文 `text-sm`；小节标题用 `text-[15px] font-semibold text-ink`（无衬线）。
8. 区块标题模式 = 可选的 `.ui-overline` 微标签 +（下一行）无衬线小节标题。overline 文案**必须来自现有 i18n**，不得硬编码。

---

## (e) AI 味清除清单（旧模式 → 新写法，至少 12 条，逐条 sweep）

1. **靛蓝 / 紫渐变徽标 `linear-gradient(#6366f1,#8b5cf6)` → 去除**，改精工字标：1px `border-edge` 小方内放 `font-display` 字母，petrol / ink 色。
2. **硬编码 `bg-[#....]` / `style="background:#..."` → token 类名**（`bg-primary-*` `bg-brass-*` `bg-paper-sunk` 等）。
3. **`rounded-2xl` / `rounded-3xl` → `rounded-[14px]`**（卡片）；控件 `rounded-[9px]`；小控件 `rounded-[7px]`；徽章 / 头像 `rounded-full`。
4. **蓬松多层投影 `shadow-lg` / `shadow-2xl` / `shadow-xl` → 发丝线 + 极克制阴影**：卡片 `border-edge` + `shadow-[0_1px_2px_rgb(32_32_27/0.05)]`；弹窗 `shadow-[0_24px_60px_-24px_rgb(32_32_27/0.35)]`。
5. **冷 slate 高光 `hover:bg-primary-50/40` / `hover:bg-slate-50`（表格行）→ `hover:bg-brass-50/40`**（暖点睛高光）。
6. **图标塞实心圆角方块的空态 `rounded-2xl bg-slate-100` → 细线描边空态**：`.ui-empty-icon`（`rounded-full border border-edge bg-transparent`）。
7. **大标题无衬线 `text-2xl font-semibold` → `.ui-page-title`（`font-display` 衬线）**。
8. **统计数字无衬线 `text-3xl font-bold` → `.ui-stat-value`（衬线 tnum，不 bold）**。
9. **默认高饱和红绿黄蓝 `emerald/amber/red/sky/blue-*` → 暖语义 `success/warning/danger/info-*`**（视觉已自动变暖，仍应改语义 token 统一）。
10. **`bg-white` → `bg-surface`；页面底 `bg-gray-50/#F7F8FC` → `bg-canvas`；次级填充 `bg-slate-50` → `bg-paper-sunk`**。
11. **`font-black` / 数字 `font-bold` → 去 bold**；衬线数字用 `.ui-stat-value`，正文粗细最多 `font-semibold`。
12. **金额用普通 ink 数字 → `ui-stat-value text-brass-700`**（brass 点睛，仅金额 / 关键钱数）。
13. **激活态冷靛蓝竖条 `bg-primary-600` 左缘条 → brass 竖条 `bg-brass-500`（2px）+ `bg-brass-50` 暖底 + ink 文字 + 图标 primary**（侧栏 / Tab 列表）。
14. **弹窗遮罩 `bg-slate-900/50` 冷色 → `bg-slate-950/40`**（暖近黑，已由 `.ui-modal-mask` 统一）。
15. **过渡 `duration-150` + `scale` 弹跳 / `active:scale-[0.98]` → `duration-200`（`cubic-bezier(0.2,0.6,0.2,1)`）+ 3~4px 位移，禁 scale 弹跳**。
16. **`border-slate-200` 冷边框 → `border-edge`（卡片）/ `border-hairline`（更浅内部分隔）**。

---

## (f) 编辑式空态 —— 细线插画内联 SVG（页面级空态可选用）

比 `.ui-empty-icon` 更"编辑化"的页面级空态插画。**纯发丝线、无填充**，`stroke: currentColor`，外层给 `text-slate-300`（描边）或 `text-brass-500`（点睛版）。直接粘贴，不引外部资源：

```html
<div class="ui-empty">
  <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"
       class="mb-3 h-16 w-16 text-slate-300" aria-hidden="true">
    <rect x="10" y="8" width="44" height="48" rx="3"
          stroke="currentColor" stroke-width="1.25" />
    <path d="M20 22h24M20 32h24M20 42h14"
          stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
    <circle cx="46" cy="46" r="9" fill="var(--color-canvas)"
            stroke="currentColor" stroke-width="1.25" />
    <path d="M46 42.5v7M42.5 46h7"
          stroke="var(--color-brass-500)" stroke-width="1.25" stroke-linecap="round" />
  </svg>
  <p class="ui-empty-title">{{ copy.emptyTitle }}</p>
  <p class="ui-empty-hint">{{ copy.emptyHint }}</p>
</div>
```
> 标题 / 提示文案必须来自 i18n（`copy.*`），禁硬编码。图标尺寸可用 `h-12 w-12` ~ `h-16 w-16`。

---

## (g) Do / Don't

**Do**
- 用 token 类名（`bg-surface` `border-edge` `text-ink` `bg-brass-50` `text-brass-700` `bg-paper-sunk`），层次靠"暖画布 + 纯白卡 + 发丝线"。
- 页面主标题、统计大数字 / 金额、品牌字标用 `font-display` 衬线（`font-medium`）。
- 数字 / ID / 日期 / 金额 / 页码加 `tnum`。
- 空态用细线描边（`.ui-empty-icon` 或本文 SVG）。
- 表格行悬浮 `hover:bg-brass-50/40`；卡片悬浮 `-translate-y-px` + 略深发丝线。
- 过渡 200~240ms `cubic-bezier(0.2,0.6,0.2,1)`，位移 3~4px。
- brass 极度克制——只用于金额、关键数值、单一激活指示。

**Don't**
- ❌ 任何靛蓝 / 紫渐变、彩虹渐变、glow 光晕、装饰性网格。
- ❌ 硬编码 hex（`bg-[#...]` / 内联 `style` 颜色）、硬编码用户可见文案。
- ❌ `rounded-2xl` / `rounded-3xl`、`shadow-lg` / `shadow-2xl` 蓬松投影、`active:scale` 弹跳。
- ❌ `font-black`、大标题 / 统计数字用无衬线粗体。
- ❌ 高饱和默认语义色、冷 slate 高光、图标塞实心圆角方块。
- ❌ 改 API / 路由 / 鉴权 / 业务逻辑 / i18n key；新增依赖或外部字体资源。
- ❌ 到处撒 brass（会毁掉"点睛"）。

---

### 附：过渡与纸感（已全局实现，无需页面处理）
- 路由过渡：fade + 4px 上移 240ms（`.page-*`）。
- 菜单 / 弹窗过渡：fade + 4px 位移，无 scale 弹跳。
- body 已叠极淡噪点纸纹（内联 SVG feTurbulence，`opacity 0.022`，固定不滚动）。
- 滚动条 / focus ring 已改暖灰 / petrol。
