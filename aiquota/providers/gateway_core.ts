// New API / sub2api 纯解析逻辑（不发请求，便于 node 单测）
import type { QuotaUsageSummary, QuotaWindow } from "../models/types"

export class GatewayParseError extends Error {
  readonly kind: "business" | "missingField" | "noData"
  constructor(kind: GatewayParseError["kind"], message: string) {
    super(message)
    this.kind = kind
  }
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return undefined
}

export const DEFAULT_QUOTA_PER_UNIT = 500000
export const DEFAULT_QUOTA_CURRENCY = "USD"

export function parseQuotaPerUnit(raw?: string): number {
  const n = raw ? Number(raw) : NaN
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_QUOTA_PER_UNIT
}

/** New API 用户模式 GET /api/user/self */
export function parseNewAPIUserSelf(
  json: Record<string, unknown>,
  opts: { quotaPerUnit: number; currency: string; userID: string }
): {
  identity: string
  group?: string
  window: QuotaWindow
} {
  if (json.success === false) {
    const msg = typeof json.message === "string" && json.message ? json.message : "success=false"
    throw new GatewayParseError("business", `New API 返回业务错误：${msg}`)
  }
  const data = (json.data && typeof json.data === "object" ? json.data : json) as Record<string, unknown>
  const quota = num(data.quota)
  const used = num(data.used_quota)
  const missing = [quota === undefined ? "quota" : "", used === undefined ? "used_quota" : ""].filter(Boolean)
  if (missing.length) {
    throw new GatewayParseError("missingField", `New API 响应字段缺失：${missing.join(", ")}`)
  }
  const remaining = (quota as number) / opts.quotaPerUnit
  const usedAmt = (used as number) / opts.quotaPerUnit
  const total = remaining + usedAmt
  return {
    identity: typeof data.username === "string" && data.username ? data.username : `User #${opts.userID}`,
    group: typeof data.group === "string" ? data.group : undefined,
    window: {
      id: "newapi.user.quota",
      name: "总额配额",
      usedPercentage: total > 0 ? (usedAmt / total) * 100 : 0,
      isExhausted: remaining <= 0,
      exactCounts: { used: usedAmt, remaining, total },
      unit: opts.currency,
      resetSemantics: "nonResettingAllowance",
    },
  }
}

/** New API 令牌用量接口：必须带尾斜杠（无尾斜杠会 301，而共享 fetch 拒绝跟随重定向） */
export function buildNewAPITokenUsageURL(base: string): string {
  return `${base.replace(/\/+$/, "")}/api/usage/token/`
}

/**
 * New API GET /api/usage/token/（Bearer sk-）：
 * 成功 { success: true, data: { user_quota: { total_available, total_used?, total_granted? } } }
 * 失败 { success: false, message }（无效 key 为 HTTP 401）
 * 数值为内部 quota 单位，除以 quota_per_unit 得到金额；缺失字段保持未知，不置 0。
 */
export function parseNewAPITokenUsage(
  json: Record<string, unknown>,
  opts: { quotaPerUnit: number; currency: string }
): { window: QuotaWindow } {
  if (json.success === false) {
    const msg = typeof json.message === "string" && json.message ? json.message : "success=false"
    throw new GatewayParseError("business", `New API 返回业务错误：${msg}`)
  }
  const data = json.data && typeof json.data === "object" ? (json.data as Record<string, unknown>) : undefined
  const uq = data && data.user_quota && typeof data.user_quota === "object"
    ? (data.user_quota as Record<string, unknown>)
    : undefined
  if (!uq) throw new GatewayParseError("missingField", "New API 响应缺少 data.user_quota 字段")
  const availRaw = num(uq.total_available)
  if (availRaw === undefined) throw new GatewayParseError("missingField", "New API 响应缺少 user_quota.total_available 字段")
  const usedRaw = num(uq.total_used)
  const grantedRaw = num(uq.total_granted)
  const u = opts.quotaPerUnit
  const remaining = availRaw / u
  const used = usedRaw !== undefined ? usedRaw / u : undefined
  const total = grantedRaw !== undefined && grantedRaw > 0
    ? grantedRaw / u
    : used !== undefined ? remaining + used : undefined
  const window: QuotaWindow = total !== undefined && total > 0
    ? {
        id: "newapi.token.usage",
        name: "令牌额度",
        usedPercentage: used !== undefined ? Math.min(Math.max((used / total) * 100, 0), 100) : Math.min(Math.max((1 - remaining / total) * 100, 0), 100),
        isExhausted: remaining <= 0,
        exactCounts: { used, remaining, total },
        unit: opts.currency,
        resetSemantics: "nonResettingAllowance",
      }
    : {
        id: "newapi.token.wallet",
        name: "令牌可用余额",
        unit: opts.currency,
        wallet: { currency: opts.currency, total: remaining, isMonetary: ["USD", "CNY", "EUR"].includes(opts.currency) },
      }
  return { window }
}

/**
 * 根据 /api/usage/token/ 的 HTTP 状态与响应体决定结果：
 * - 404 → 回退老路径（/v1/dashboard/billing/*）
 * - 401/403 → 凭据错误（带服务端 message）
 * - 其他非 2xx → 服务端错误
 * - 2xx → parseNewAPITokenUsage（success:false 报业务错误）
 */
export type NewAPITokenUsageDecision =
  | { kind: "fallback" }
  | { kind: "ok"; window: QuotaWindow }
  | { kind: "error"; failure: "invalidCredential" | "server" | "rateLimited" | "unreadableResponse"; message: string }

export function decideNewAPITokenUsage(
  status: number,
  json: Record<string, unknown> | undefined,
  opts: { quotaPerUnit: number; currency: string }
): NewAPITokenUsageDecision {
  if (status === 404) return { kind: "fallback" }
  const msg = json && typeof json.message === "string" && json.message ? json.message : ""
  if (status === 401 || status === 403) {
    return { kind: "error", failure: "invalidCredential", message: `New API 令牌无效（HTTP ${status}${msg ? `: ${msg}` : ""}）` }
  }
  if (status === 429) return { kind: "error", failure: "rateLimited", message: "HTTP 429" }
  if (status < 200 || status >= 300) {
    return { kind: "error", failure: "server", message: `New API HTTP ${status}${msg ? `: ${msg}` : ""}` }
  }
  if (!json) return { kind: "error", failure: "unreadableResponse", message: "New API /api/usage/token/ 响应不是 JSON" }
  try {
    return { kind: "ok", window: parseNewAPITokenUsage(json, opts).window }
  } catch (err) {
    if (err instanceof GatewayParseError) {
      return { kind: "error", failure: err.kind === "business" ? "server" : "unreadableResponse", message: err.message }
    }
    throw err
  }
}

/**
 * New API token 模式：subscription + usage（OpenAI 旧账单格式，total_usage 单位为美分）。
 * usageResult = undefined 表示 usage 请求失败（已用未知），不能当作 0。
 */
export function parseNewAPITokenBilling(
  sub: Record<string, unknown>,
  usageResult: { ok: true; json: Record<string, unknown> } | { ok: false; error: string },
  currency: string
): { planName: string; windows: QuotaWindow[] } {
  if (sub.success === false || (sub.error && typeof sub.error === "object")) {
    const errObj = sub.error as Record<string, unknown> | undefined
    const msg = (errObj && String(errObj.message ?? "")) || String(sub.message ?? "success=false")
    throw new GatewayParseError("business", `New API 订阅接口返回错误：${msg}`)
  }
  const hardLimit = num(sub.hard_limit_usd ?? sub.system_hard_limit_usd ?? sub.soft_limit_usd)
  if (hardLimit === undefined) {
    throw new GatewayParseError("missingField", "New API 订阅响应缺少 hard_limit_usd 字段")
  }
  const planName =
    sub.plan && typeof sub.plan === "object"
      ? String((sub.plan as Record<string, unknown>).title ?? "API")
      : "API"
  const expiresAtNum = num(sub.access_until)
  const expiresAt = expiresAtNum && expiresAtNum > 0
    ? new Date(expiresAtNum >= 1e11 ? expiresAtNum : expiresAtNum * 1000).toISOString()
    : undefined

  let usedAmt: number | undefined
  if (usageResult.ok) {
    if (usageResult.json.success === false) {
      throw new GatewayParseError("business", `New API 用量接口返回错误：${String(usageResult.json.message ?? "success=false")}`)
    }
    const cents = num(usageResult.json.total_usage)
    if (cents === undefined) throw new GatewayParseError("missingField", "New API 用量响应缺少 total_usage 字段")
    usedAmt = cents / 100
  }

  // New API 对无限额度令牌返回超大 hard_limit（如 100000000）；<=0 视为未配置额度
  if (hardLimit <= 0) {
    throw new GatewayParseError("noData", "New API 未返回正数额度上限（hard_limit_usd<=0），无法判断剩余额度")
  }
  if (hardLimit >= 100_000_000) {
    return {
      planName,
      windows: [{
        id: "newapi.token.unlimited",
        name: "无限额度令牌",
        isUnlimited: true,
        unit: currency,
        spentAmount: usedAmt,
        expiresAt,
        resetSemantics: "nonResettingAllowance",
      }],
    }
  }
  if (usedAmt === undefined) {
    return {
      planName,
      windows: [{
        id: "newapi.token.budget",
        name: "总额配额（已用未知）",
        exactCounts: { total: hardLimit },
        unit: currency,
        expiresAt,
        resetSemantics: "nonResettingAllowance",
      }],
    }
  }
  const remaining = Math.max(hardLimit - usedAmt, 0)
  return {
    planName,
    windows: [{
      id: "newapi.token.budget",
      name: "总额配额",
      usedPercentage: Math.min((usedAmt / hardLimit) * 100, 100),
      isExhausted: remaining <= 0,
      exactCounts: { used: usedAmt, remaining, total: hardLimit },
      unit: currency,
      expiresAt,
      resetSemantics: "nonResettingAllowance",
    }],
  }
}

/**
 * sub2api GET /v1/usage（Wei-Shaw/sub2api backend/internal/handler/gateway_handler.go Usage）
 * - mode=quota_limited：quota{limit,used,remaining,unit} + rate_limits[{window:5h|1d|7d,limit,used,remaining,reset_at}]
 * - mode=unrestricted 订阅：planName + subscription{daily/weekly/monthly_usage_usd, *_limit_usd, expires_at}
 * - mode=unrestricted 余额：planName=钱包余额 + balance
 * - 错误：{type:"error", error:{type,message}}
 */
/**
 * sub2api /v1/usage 的 usage 字段（gateway_handler.go buildUsageData）：
 * usage.today / usage.total = { requests, input_tokens, output_tokens, total_tokens, cost, actual_cost }
 * 旧快照 / 老版本站点可能没有该字段，缺失时返回 undefined（不当作 0）
 */
export function parseSub2APIUsageSummary(raw: unknown): QuotaUsageSummary | undefined {
  const usage = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : undefined
  if (!usage) return undefined
  const pick = (source: unknown, keys: string[]): number | undefined => {
    const row = source && typeof source === "object" ? (source as Record<string, unknown>) : undefined
    if (!row) return undefined
    for (const key of keys) {
      const v = num(row[key])
      if (v !== undefined) return v
    }
    return undefined
  }
  const summary: QuotaUsageSummary = {
    todayTokens: pick(usage.today, ["total_tokens"]),
    todayRequests: pick(usage.today, ["requests"]),
    todayCost: pick(usage.today, ["actual_cost", "cost"]),
    todayInputTokens: pick(usage.today, ["input_tokens"]),
    todayOutputTokens: pick(usage.today, ["output_tokens"]),
    totalTokens: pick(usage.total, ["total_tokens"]),
    totalRequests: pick(usage.total, ["requests"]),
    totalCost: pick(usage.total, ["actual_cost", "cost"]),
  }
  return Object.values(summary).some((v) => v !== undefined) ? summary : undefined
}

export function parseSub2APIUsage(json: Record<string, unknown>): {
  planName: string
  windows: QuotaWindow[]
  usageSummary?: QuotaUsageSummary
} {
  const core = parseSub2APIUsageCore(json)
  const usageSummary = parseSub2APIUsageSummary(json.usage)
  return usageSummary ? { ...core, usageSummary } : core
}

function parseSub2APIUsageCore(json: Record<string, unknown>): {
  planName: string
  windows: QuotaWindow[]
} {
  if (json.type === "error" || (json.error && typeof json.error === "object")) {
    const e = (json.error ?? {}) as Record<string, unknown>
    throw new GatewayParseError("business", `sub2api 返回错误：${String(e.message ?? e.type ?? "unknown")}`)
  }
  if (json.isValid === false) {
    throw new GatewayParseError("business", `sub2api 令牌不可用（status=${String(json.status ?? "unknown")}）`)
  }
  const unit = typeof json.unit === "string" && json.unit ? json.unit.toUpperCase() : "USD"
  const mode = String(json.mode ?? "")
  const windows: QuotaWindow[] = []
  const expiresTop = typeof json.expires_at === "string" ? json.expires_at : undefined

  if (mode === "quota_limited") {
    const q = json.quota as Record<string, unknown> | undefined
    if (q && typeof q === "object") {
      const limit = num(q.limit)
      const used = num(q.used)
      if (limit === undefined || used === undefined) {
        throw new GatewayParseError("missingField", "sub2api quota 缺少 limit/used 字段")
      }
      const remaining = num(q.remaining) ?? Math.max(0, limit - used)
      windows.push({
        id: "sub2api.quota",
        name: "令牌总额度",
        usedPercentage: limit > 0 ? Math.min((used / limit) * 100, 100) : 0,
        isExhausted: remaining <= 0,
        exactCounts: { used, remaining, total: limit },
        unit: typeof q.unit === "string" ? q.unit.toUpperCase() : unit,
        expiresAt: expiresTop,
        resetSemantics: "nonResettingAllowance",
      })
    }
    const rl = Array.isArray(json.rate_limits) ? (json.rate_limits as Record<string, unknown>[]) : []
    for (const r of rl) {
      const limit = num(r.limit)
      const used = num(r.used)
      if (limit === undefined || used === undefined || limit <= 0) continue
      const w = String(r.window ?? "")
      windows.push({
        id: `sub2api.rate.${w}`,
        name: w === "5h" ? "5 小时限额" : w === "1d" ? "每日限额" : w === "7d" ? "每周限额" : `${w} 限额`,
        period: w === "5h" ? "fiveHour" : w === "7d" ? "weekly" : "other",
        usedPercentage: Math.min((used / limit) * 100, 100),
        isExhausted: used >= limit,
        exactCounts: { used, remaining: num(r.remaining) ?? Math.max(0, limit - used), total: limit },
        unit,
        resetsAt: typeof r.reset_at === "string" ? r.reset_at : undefined,
        resetSemantics: "resets",
      })
    }
    if (windows.length === 0) throw new GatewayParseError("noData", "sub2api quota_limited 响应中没有可解析的额度")
    return { planName: "限额令牌", windows }
  }

  if (mode === "unrestricted") {
    const planName = typeof json.planName === "string" && json.planName ? json.planName : "sub2api"
    const sub = json.subscription as Record<string, unknown> | undefined
    if (sub && typeof sub === "object") {
      const defs: [string, string, QuotaWindow["period"]][] = [
        ["daily", "每日额度", "other"],
        ["weekly", "每周额度", "weekly"],
        ["monthly", "每月额度", "monthly"],
      ]
      for (const [k, name, period] of defs) {
        const limit = num(sub[`${k}_limit_usd`])
        const used = num(sub[`${k}_usage_usd`])
        if (limit === undefined || limit <= 0) continue
        if (used === undefined) throw new GatewayParseError("missingField", `sub2api subscription 缺少 ${k}_usage_usd 字段`)
        windows.push({
          id: `sub2api.sub.${k}`,
          name,
          period,
          usedPercentage: Math.min((used / limit) * 100, 100),
          isExhausted: used >= limit,
          exactCounts: { used, remaining: Math.max(0, limit - used), total: limit },
          unit,
          expiresAt: typeof sub.expires_at === "string" ? sub.expires_at : undefined,
          resetSemantics: "resets",
        })
      }
      if (windows.length === 0) {
        windows.push({ id: "sub2api.sub.unlimited", name: "订阅（无限额）", isUnlimited: true, unit })
      }
      return { planName, windows }
    }
    const balance = num(json.balance ?? json.remaining)
    if (balance !== undefined) {
      windows.push({
        id: "sub2api.wallet",
        name: "钱包余额",
        unit,
        wallet: { currency: unit, total: balance, isMonetary: ["USD", "CNY"].includes(unit) },
      })
      return { planName, windows }
    }
    throw new GatewayParseError("noData", "sub2api 未返回订阅用量明细或余额（subscription / balance 字段缺失）")
  }

  throw new GatewayParseError("missingField", `sub2api 响应 mode 字段未知（${mode || "缺失"}），无法解析`)
}
