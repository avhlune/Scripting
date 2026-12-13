/**
 * 小组件参数 → 账号绑定（纯函数，无 scripting 依赖，便于 node 单测）
 *
 * 匹配优先级：账号 id 精确（可写 `id:<uuid>` 或直接 `<uuid>`）> 供应商 id / 显示名精确 > 显示名包含。
 * 同名账号（例如两个 sub2api 都叫「自用」）只能靠 id 区分：id 命中时只置顶该账号，不会把同名的另一个带上。
 */
export interface BindableWidgetAccount {
  id: string
  provider: string
  displayName: string
}

export function parseWidgetParameter(param: string): string[] {
  return (param || "")
    .trim()
    .split(/[,，;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function normalizeToken(token: string): string {
  const t = token.toLowerCase()
  return t.startsWith("id:") ? t.slice(3) : t
}

/** 0 不匹配；3 id 精确；2 供应商或显示名精确；1 显示名包含 */
export function widgetAccountMatchRank(
  account: BindableWidgetAccount,
  rawToken: string,
  localizeName: (s: string) => string = (s) => s
): number {
  const token = normalizeToken(rawToken)
  if (!token) return 0
  if (account.id.toLowerCase() === token) return 3
  if (rawToken.toLowerCase().startsWith("id:")) return 0
  const names = [account.displayName.toLowerCase(), localizeName(account.displayName).toLowerCase()]
  if (account.provider.toLowerCase() === token || names.includes(token)) return 2
  if (names.some((n) => n.includes(token))) return 1
  return 0
}

export function orderWidgetAccountsByParameter<T extends BindableWidgetAccount>(
  accounts: T[],
  param: string,
  localizeName: (s: string) => string = (s) => s
): T[] {
  const tokens = parseWidgetParameter(param)
  if (tokens.length === 0) return accounts

  if (tokens.length === 1) {
    const ranks = accounts.map((a) => widgetAccountMatchRank(a, tokens[0], localizeName))
    // id 精确命中时只置顶该账号；否则沿用旧行为：所有匹配的账号/批次一起置顶
    const threshold = ranks.some((r) => r === 3) ? 3 : 1
    const matched = accounts.filter((_, i) => ranks[i] >= threshold)
    if (matched.length === 0) return accounts
    return [...matched, ...accounts.filter((_, i) => ranks[i] < threshold)]
  }

  // 多参数：每个参数依次认领一个卡片插槽，取剩余账号中匹配等级最高的那个（同级取靠前者）
  const remaining = [...accounts]
  const matched: T[] = []
  for (const token of tokens) {
    let bestIdx = -1
    let bestRank = 0
    remaining.forEach((a, i) => {
      const r = widgetAccountMatchRank(a, token, localizeName)
      if (r > bestRank) {
        bestRank = r
        bestIdx = i
      }
    })
    if (bestIdx !== -1) matched.push(...remaining.splice(bestIdx, 1))
  }
  return matched.length > 0 ? [...matched, ...remaining] : accounts
}
