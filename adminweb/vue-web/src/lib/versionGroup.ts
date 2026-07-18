export type LineageGroup<T> = {
  stem: string
  primary: T
  history: T[]
}

/**
 * 去掉名称尾部所有 " (Copy)" / "（副本）" / " (副本)" 后缀（可叠加），得到名称主干。
 * 例："CFtA Pipeline (Copy)(Copy)" -> "CFtA Pipeline"；"认证配置（副本）（副本）" -> "认证配置"。
 */
const COPY_SUFFIX_RE = /(?:\s*\(Copy\)|\s*（副本）|\s*\(副本\))+$/i

export function lineageStem(name: string): string {
  return (name || "").replace(COPY_SUFFIX_RE, "").trim()
}

/**
 * 按名称主干（可选叠加 getKey 提供的额外维度，如分类）将版本族聚组。
 * 约定 items 已按更新时间倒序：每组第一个出现的元素即 primary（最新版本），其余进 history。
 * 纯函数，不修改入参。
 */
export function groupByLineage<T>(
  items: T[],
  getName: (item: T) => string,
  getKey?: (item: T) => string,
): LineageGroup<T>[] {
  const groups: LineageGroup<T>[] = []
  const index = new Map<string, LineageGroup<T>>()

  for (const item of items) {
    const stem = lineageStem(getName(item))
    const groupKey = getKey ? `${getKey(item)}::${stem}` : stem
    const existing = index.get(groupKey)
    if (existing) {
      existing.history.push(item)
    } else {
      const group: LineageGroup<T> = { stem, primary: item, history: [] }
      index.set(groupKey, group)
      groups.push(group)
    }
  }

  return groups
}
