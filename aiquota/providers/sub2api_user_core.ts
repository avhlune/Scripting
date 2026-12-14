// sub2api 站长账号模式纯逻辑（不发请求，便于 node 单测）
// 接口对照 Wei-Shaw/sub2api 后端源码：
//   POST /api/v1/auth/login      (handler/auth_handler.go Login)
//   POST /api/v1/auth/refresh    (handler/auth_handler.go RefreshToken)
//   GET  /api/v1/user/profile    (handler/user_handler.go GetProfile → dto.User 扁平字段)
//   GET  /api/v1/usage/dashboard/stats (handler/usage_handler.go DashboardStats)
//   GET  /api/v1/keys            (handler/api_key_handler.go List → {items,total,page,page_size,pages})
//   GET  /api/v1/user/api-keys/:id/usage/daily  (handler/usage_handler.go GetMyAPIKeyDailyUsage)
//   GET  /api/v1/usage/stats     (handler/usage_handler.go Stats)
import type {
  APIKeySummary,
  ProviderCredentialEnvelope,
  QuotaUsageSummary,
  RefreshFailureCode,
} from "../models/types"

export const SUB2API_USER_TIMEZONE = "Asia/Shanghai"
/** 站点 dashboard stats 路径（站内路径，拼接在网关地址之后） */
export const SUB2API_USER_STATS_PATH = "/api/v1/usage/dashboard/stats"
export const SUB2API_USER_REFRESH_AHEAD_MS = 10 * 60 * 1000
export const SUB2API_USER_KEYS_PAGE_SIZE = 100
export const SUB2API_USER_KEYS_MAX_PAGES = 50
export const DEFAULT_SUB2API_USER_EXPIRES_IN = 3600

export type Sub2APIUserErrorKind = "business" | "missingField" | "noData" | "twoFactor"

export class Sub2APIUserParseError extends Error {
  readonly kind: Sub2APIUserErrorKind
  constructor(kind: Sub2APIUserErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return undefined
}

function str(v: unknown): string | undefined {
  if (typeof v === "string" && v.trim() !== "") return v.trim()
  if (typeof v === "number" && Number.isFinite(v)) return String(v)
  return undefined
}

function obj(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
}

function arr(v: unknown): unknown[] | undefined {
  return Array.isArray(v) ? v : undefined
}

/** RFC3339 / 时间戳 → ISO 字符串；空值返回 undefined */
export function normalizeSub2APIUserTime(v: unknown): string | undefined {
  if (typeof v === "string") {
    const trimmed = v.trim()
    if (!trimmed) return undefined
    const parsed = new Date(trimmed)
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString()
  }
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    const ms = v >= 100_000_000_000 ? v : v * 1000
    return new Date(ms).toISOString()
  }
  return undefined
}

// ---------- URL 构造 ----------

export function joinSub2APIUserURL(base: string, path: string): string {
  const trimmedBase = base.replace(/\/+$/, "")
  const trimmedPath = path.startsWith("/") ? path : `/${path}`
  return `${trimmedBase}${trimmedPath}`
}

export function buildSub2APIUserLoginURL(base: string): string {
  return joinSub2APIUserURL(base, "/api/v1/auth/login")
}

export function buildSub2APIUserRefreshURL(base: string): string {
  return joinSub2APIUserURL(base, "/api/v1/auth/refresh")
}

export function buildSub2APIUserStatsURL(base: string): string {
  return `${joinSub2APIUserURL(base, SUB2API_USER_STATS_PATH)}?timezone=${encodeURIComponent(SUB2API_USER_TIMEZONE)}`
}

export function buildSub2APIUserProfileURL(base: string): string {
  return joinSub2APIUserURL(base, "/api/v1/user/profile")
}

export function buildSub2APIUserKeysURL(
  base: string,
  page = 1,
  pageSize = SUB2API_USER_KEYS_PAGE_SIZE
): string {
  return `${joinSub2APIUserURL(base, "/api/v1/keys")}?page=${page}&page_size=${pageSize}&sort_by=created_at&sort_order=desc`
}

export function buildSub2APIUserKeyDailyUsageURL(base: string, apiKeyID: string, days = 1): string {
  return `${joinSub2APIUserURL(base, `/api/v1/user/api-keys/${encodeURIComponent(apiKeyID)}/usage/daily`)}?days=${days}&timezone=${encodeURIComponent(SUB2API_USER_TIMEZONE)}`
}

/**
 * 单密钥用量统计。默认不带日期区间（站点按近 7 天统计）；
 * 需要真正「累计」时可传入 startDate/endDate（站点按 YYYY-MM-DD 解析，end_date 为闭区间）。
 */
export function buildSub2APIUserKeyStatsURL(
  base: string,
  apiKeyID: string,
  range?: { startDate?: string; endDate?: string }
): string {
  const query = [
    `api_key_id=${encodeURIComponent(apiKeyID)}`,
    `timezone=${encodeURIComponent(SUB2API_USER_TIMEZONE)}`,
  ]
  if (range?.startDate) query.push(`start_date=${encodeURIComponent(range.startDate)}`)
  if (range?.endDate) query.push(`end_date=${encodeURIComponent(range.endDate)}`)
  return `${joinSub2APIUserURL(base, "/api/v1/usage/stats")}?${query.join("&")}`
}

// ---------- 统一响应信封 ----------

/** 解包 { code, message, data }：code !== 0 视为业务错误；缺 data 视为字段缺失 */
export function unwrapSub2APIResponse(
  json: Record<string, unknown> | undefined,
  label: string
): Record<string, unknown> {
  if (!json || typeof json !== "object") {
    throw new Sub2APIUserParseError("missingField", `${label} 响应不是 JSON 对象`)
  }
  const code = num(json.code)
  const message = str(json.message) ?? ""
  if (code !== undefined && code !== 0) {
    throw new Sub2APIUserParseError(
      "business",
      `${label} 返回错误（code=${code}${message ? `: ${message}` : ""}）`
    )
  }
  const data = obj(json.data)
  if (!data) {
    throw new Sub2APIUserParseError("missingField", `${label} 响应缺少 data 字段`)
  }
  return data
}

// ---------- 登录 / 续期 ----------

export interface Sub2APIUserAccountInfo {
  id?: string
  email?: string
  username?: string
  balance?: number
}

export interface Sub2APIUserTokenPair {
  accessToken: string
  refreshToken?: string
  expiresInSeconds: number
  user?: Sub2APIUserAccountInfo
}

/** 解析 login / refresh 响应的 data；需要 2FA 时抛 twoFactor */
export function parseSub2APIUserTokenPayload(
  json: Record<string, unknown> | undefined,
  label = "sub2api 登录"
): Sub2APIUserTokenPair {
  const data = unwrapSub2APIResponse(json, label)
  if (data.requires_2fa === true || str(data.temp_token)) {
    throw new Sub2APIUserParseError(
      "twoFactor",
      "该 sub2api 账号已开启两步验证 (2FA)，脚本暂不支持 2FA 登录"
    )
  }
  const accessToken = str(data.access_token)
  if (!accessToken) {
    throw new Sub2APIUserParseError("missingField", `${label} 响应缺少 data.access_token 字段`)
  }
  const expiresIn = num(data.expires_in)
  const user = obj(data.user)
  return {
    accessToken,
    refreshToken: str(data.refresh_token),
    expiresInSeconds:
      expiresIn !== undefined && expiresIn > 0 ? expiresIn : DEFAULT_SUB2API_USER_EXPIRES_IN,
    user: user
      ? {
          id: str(user.id),
          email: str(user.email),
          username: str(user.username),
          balance: num(user.balance),
        }
      : undefined,
  }
}

export function computeSub2APIExpiresAt(nowMs: number, expiresInSeconds: number): string {
  const seconds = Number.isFinite(expiresInSeconds) && expiresInSeconds > 0 ? expiresInSeconds : DEFAULT_SUB2API_USER_EXPIRES_IN
  return new Date(nowMs + seconds * 1000).toISOString()
}

export type Sub2APIUserSessionAction = "none" | "refresh" | "relogin" | "unavailable"

/** 续期状态机决策：离过期不足 aheadMs（默认 10 分钟）才续期 */
export function sub2APIUserSessionAction(
  envelope: ProviderCredentialEnvelope,
  nowMs: number,
  aheadMs = SUB2API_USER_REFRESH_AHEAD_MS
): Sub2APIUserSessionAction {
  const expiresAtMs = envelope.expiresAt ? Date.parse(envelope.expiresAt) : NaN
  if (!Number.isFinite(expiresAtMs)) return "none"
  if (expiresAtMs - nowMs > aheadMs) return "none"
  if (str(envelope.refreshToken)) return "refresh"
  if (str(envelope.metadata.email) && str(envelope.metadata.password)) return "relogin"
  return "unavailable"
}

/** 与 providers/_shared/http.ts statusToFailure 保持同一语义（此处不依赖 scripting/fetch） */
export function sub2APIUserStatusFailure(status: number): RefreshFailureCode | null {
  if (status >= 200 && status < 300) return null
  if (status === 401 || status === 403) return "invalidCredential"
  if (status === 429) return "rateLimited"
  if (status === 402 || status === 404) return "subscriptionRequired"
  return "server"
}

/** 用新的 token 对生成新信封（保留原 metadata 的邮箱与密码），并刷新指纹 */
export function applySub2APIUserTokenPair(
  envelope: ProviderCredentialEnvelope,
  pair: Sub2APIUserTokenPair,
  nowMs: number,
  computeFingerprint: (envelope: ProviderCredentialEnvelope) => string,
  source: "refresh" | "login"
): ProviderCredentialEnvelope {
  const metadata: Record<string, string> = { ...envelope.metadata, tokenSource: source }
  if (pair.user?.email) {
    metadata.email = pair.user.email
    metadata.accountEmail = pair.user.email
  }
  if (pair.user?.username) metadata.username = pair.user.username
  if (pair.user?.id) metadata.userId = pair.user.id
  const next: ProviderCredentialEnvelope = {
    provider: envelope.provider,
    kind: envelope.kind ?? "session",
    accessToken: pair.accessToken,
    refreshToken: pair.refreshToken || envelope.refreshToken,
    expiresAt: computeSub2APIExpiresAt(nowMs, pair.expiresInSeconds),
    accountID: pair.user?.id ?? envelope.accountID,
    metadata,
  }
  next.metadata.sourceCredentialFingerprint = computeFingerprint(next)
  return next
}

export interface Sub2APIUserHttpResponse {
  status: number
  json?: Record<string, unknown>
}

export interface Sub2APIUserSessionDeps {
  now: () => number
  /** 注入的 POST（真实实现走 scripting fetch，单测用 mock） */
  postJson: (
    url: string,
    body: Record<string, unknown>,
    label: string
  ) => Promise<Sub2APIUserHttpResponse>
  computeFingerprint: (envelope: ProviderCredentialEnvelope) => string
  aheadMs?: number
}

export type Sub2APIUserSessionResult =
  | { action: "none"; envelope: ProviderCredentialEnvelope }
  | { action: "refreshed"; envelope: ProviderCredentialEnvelope }
  | { action: "relogin"; envelope: ProviderCredentialEnvelope }
  | {
      action: "failed"
      envelope: ProviderCredentialEnvelope
      failure: RefreshFailureCode
      message: string
    }

/**
 * 登录 / 续期状态机（纯逻辑）：
 * - 未临近过期 → none
 * - 临近过期且有 refresh_token → POST /api/v1/auth/refresh
 * - 续期失败（或没有 refresh_token）→ 用 metadata 里的邮箱 + 密码回退 POST /api/v1/auth/login
 */
export async function runSub2APIUserSessionRefresh(
  envelope: ProviderCredentialEnvelope,
  deps: Sub2APIUserSessionDeps
): Promise<Sub2APIUserSessionResult> {
  const nowMs = deps.now()
  const action = sub2APIUserSessionAction(envelope, nowMs, deps.aheadMs)
  if (action === "none") return { action: "none", envelope }
  if (action === "unavailable") {
    return {
      action: "failed",
      envelope,
      failure: "missingCredential",
      message: "缺少 refresh_token 与邮箱密码，无法续期",
    }
  }

  const base = envelope.metadata.serverAddress ?? ""
  let failure: RefreshFailureCode = "invalidCredential"
  let message = ""

  if (action === "refresh") {
    try {
      const resp = await deps.postJson(
        buildSub2APIUserRefreshURL(base),
        { refresh_token: envelope.refreshToken ?? "" },
        "sub2api 续期"
      )
      if (resp.status >= 200 && resp.status < 300 && resp.json) {
        const pair = parseSub2APIUserTokenPayload(resp.json, "sub2api 续期")
        return {
          action: "refreshed",
          envelope: applySub2APIUserTokenPair(envelope, pair, nowMs, deps.computeFingerprint, "refresh"),
        }
      }
      failure = sub2APIUserStatusFailure(resp.status) ?? "server"
      message = `sub2api 续期失败 (HTTP ${resp.status})`
    } catch (err) {
      failure = "network"
      message = err instanceof Error ? err.message : "sub2api 续期失败"
    }
    // 续期失败 → 回退邮箱密码重登
  }

  const email = str(envelope.metadata.email)
  const password = str(envelope.metadata.password)
  if (!email || !password) {
    return {
      action: "failed",
      envelope,
      failure,
      message: message || "缺少邮箱或密码，无法重新登录",
    }
  }
  try {
    const resp = await deps.postJson(
      buildSub2APIUserLoginURL(base),
      { email, password },
      "sub2api 登录"
    )
    if (resp.status >= 200 && resp.status < 300 && resp.json) {
      const pair = parseSub2APIUserTokenPayload(resp.json, "sub2api 登录")
      return {
        action: "relogin",
        envelope: applySub2APIUserTokenPair(envelope, pair, nowMs, deps.computeFingerprint, "login"),
      }
    }
    return {
      action: "failed",
      envelope,
      failure: sub2APIUserStatusFailure(resp.status) ?? "server",
      message: describeSub2APIUserLoginFailure(resp.status, str(resp.json?.message)),
    }
  } catch (err) {
    return {
      action: "failed",
      envelope,
      failure: "network",
      message: err instanceof Error ? err.message : "sub2api 登录失败",
    }
  }
}

/** 登录失败的用户可读文案（401 凭据错 / 429 限流 20 次每分钟） */
export function describeSub2APIUserLoginFailure(status: number, message?: string): string {
  if (status === 401 || status === 403) return "邮箱或密码错误，请检查后重试"
  if (status === 429) return "登录尝试过于频繁（限流 20 次/分钟），请稍后重试"
  const detail = message?.trim()
  return detail
    ? `站点返回错误 (HTTP ${status}: ${detail})`
    : `站点返回错误 (HTTP ${status})`
}

// ---------- dashboard stats / profile ----------

export function parseSub2APIUserStats(json: Record<string, unknown> | undefined): QuotaUsageSummary {
  const data = unwrapSub2APIResponse(json, "sub2api 用量统计")
  const summary: QuotaUsageSummary = {
    todayTokens: num(data.today_tokens),
    todayRequests: num(data.today_requests),
    todayCost: num(data.today_actual_cost) ?? num(data.today_cost),
    todayInputTokens: num(data.today_input_tokens),
    todayOutputTokens: num(data.today_output_tokens),
    totalTokens: num(data.total_tokens),
    totalCost: num(data.total_actual_cost) ?? num(data.total_cost),
    totalRequests: num(data.total_requests),
    keyCount: num(data.total_api_keys),
    activeKeyCount: num(data.active_api_keys),
  }
  const hasAny = Object.values(summary).some((v) => v !== undefined)
  if (!hasAny) {
    throw new Sub2APIUserParseError(
      "missingField",
      "sub2api 用量统计响应缺少 today_tokens / total_tokens 等字段"
    )
  }
  return summary
}

export interface Sub2APIUserProfile {
  balance: number
  email?: string
  username?: string
  userId?: string
}

export function parseSub2APIUserProfile(
  json: Record<string, unknown> | undefined
): Sub2APIUserProfile {
  const data = unwrapSub2APIResponse(json, "sub2api 用户资料")
  const balance = num(data.balance)
  if (balance === undefined) {
    throw new Sub2APIUserParseError("missingField", "sub2api 用户资料响应缺少 balance 字段")
  }
  return {
    balance,
    email: str(data.email),
    username: str(data.username),
    userId: str(data.id),
  }
}

// ---------- 密钥列表 ----------

/** 完整 sk- 密钥必须打码后再进入快照 / 界面，完整密钥不落盘 */
export function maskSub2APIKey(raw: string): string {
  const trimmed = (raw ?? "").trim()
  if (trimmed.length <= 10) return "••••••••"
  const prefixLength = Math.min(7, Math.floor(trimmed.length / 3))
  const prefix = trimmed.slice(0, prefixLength)
  const suffix = trimmed.slice(-4)
  return `${prefix}••••••••${suffix}`
}

export function parseSub2APIUserKeyItem(raw: unknown): APIKeySummary | null {
  const item = obj(raw)
  if (!item) return null
  const id = str(item.id)
  if (!id) return null
  const quotaUSD = num(item.quota) ?? 0
  const quotaUsedUSD = num(item.quota_used) ?? 0
  const group = obj(item.group)
  return {
    id,
    name: str(item.name) ?? `Key #${id}`,
    maskedKey: maskSub2APIKey(str(item.key) ?? ""),
    status: str(item.status) ?? "unknown",
    quotaUSD,
    quotaUsedUSD,
    remainingUSD: quotaUSD > 0 ? Math.max(quotaUSD - quotaUsedUSD, 0) : undefined,
    expiresAt: normalizeSub2APIUserTime(item.expires_at),
    lastUsedAt: normalizeSub2APIUserTime(item.last_used_at),
    groupName: group ? str(group.name) : undefined,
  }
}

export interface Sub2APIUserKeysPage {
  items: APIKeySummary[]
  total: number
  page: number
  pageSize: number
  pages: number
}

export function parseSub2APIUserKeysPage(
  json: Record<string, unknown> | undefined
): Sub2APIUserKeysPage {
  const data = unwrapSub2APIResponse(json, "sub2api 密钥列表")
  const rawItems = arr(data.items) ?? []
  const items: APIKeySummary[] = []
  for (const raw of rawItems) {
    const parsed = parseSub2APIUserKeyItem(raw)
    if (parsed) items.push(parsed)
  }
  const pageSize = num(data.page_size) ?? (items.length || SUB2API_USER_KEYS_PAGE_SIZE)
  const total = num(data.total) ?? items.length
  return {
    items,
    total,
    page: num(data.page) ?? 1,
    pageSize,
    pages: num(data.pages) ?? Math.max(1, Math.ceil(total / Math.max(1, pageSize))),
  }
}

/** 是否需要继续翻下一页（按 total 判断，并限制最大页数防死循环） */
export function shouldFetchNextKeysPage(input: {
  fetched: number
  total: number
  page: number
  pageSize: number
}): boolean {
  const { fetched, total, page, pageSize } = input
  if (!Number.isFinite(total) || !Number.isFinite(pageSize) || pageSize <= 0) return false
  if (total <= 0 || fetched <= 0) return false
  if (page >= SUB2API_USER_KEYS_MAX_PAGES) return false
  return fetched < total && page * pageSize < total
}

/** 合并多次分页结果：按 id 去重（保留首次出现顺序），total 取各页最大值 */
export function mergeSub2APIUserKeysPages(pages: Sub2APIUserKeysPage[]): {
  items: APIKeySummary[]
  total: number
} {
  const seen = new Set<string>()
  const items: APIKeySummary[] = []
  let total = 0
  for (const page of pages) {
    if (page.total > total) total = page.total
    for (const item of page.items) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      items.push(item)
    }
  }
  return { items, total: Math.max(total, items.length) }
}

// ---------- 单密钥用量（懒加载） ----------

export interface Sub2APIUserKeyDailyUsage {
  todayTokens: number
  todayRequests: number
  todayCost: number
  todayInputTokens: number
  todayOutputTokens: number
}

/** GET /api/v1/user/api-keys/:id/usage/daily?days=1 → data.items[]（今天没有用量时为空数组） */
export function parseSub2APIUserKeyDailyUsage(
  json: Record<string, unknown> | undefined
): Sub2APIUserKeyDailyUsage {
  const data = unwrapSub2APIResponse(json, "sub2api 密钥今日用量")
  const items = arr(data.items) ?? []
  const point = items.length > 0 ? obj(items[items.length - 1]) : undefined
  return {
    todayTokens: num(point?.total_tokens) ?? 0,
    todayRequests: num(point?.requests) ?? 0,
    todayCost: num(point?.actual_cost) ?? num(point?.cost) ?? 0,
    todayInputTokens: num(point?.input_tokens) ?? 0,
    todayOutputTokens: num(point?.output_tokens) ?? 0,
  }
}

export interface Sub2APIUserKeyTotalUsage {
  totalTokens: number
  totalRequests: number
  totalCost: number
}

/** GET /api/v1/usage/stats?api_key_id=  → data{total_requests,total_tokens,total_cost,total_actual_cost} */
export function parseSub2APIUserKeyStats(
  json: Record<string, unknown> | undefined
): Sub2APIUserKeyTotalUsage {
  const data = unwrapSub2APIResponse(json, "sub2api 密钥累计用量")
  return {
    totalTokens: num(data.total_tokens) ?? 0,
    totalRequests: num(data.total_requests) ?? 0,
    totalCost: num(data.total_actual_cost) ?? num(data.total_cost) ?? 0,
  }
}

// ---------- 懒加载结果 TTL 缓存 ----------

export interface TTLCache<V> {
  get: (key: string, now: number) => V | undefined
  set: (key: string, value: V, now: number) => void
  clear: () => void
}

export const SUB2API_USER_KEY_USAGE_TTL_MS = 10 * 60 * 1000

export function createTTLCache<V>(ttlMs: number): TTLCache<V> {
  const store = new Map<string, { value: V; at: number }>()
  return {
    get(key, now) {
      const entry = store.get(key)
      if (!entry) return undefined
      if (now - entry.at > ttlMs) {
        store.delete(key)
        return undefined
      }
      return entry.value
    },
    set(key, value, now) {
      store.set(key, { value, at: now })
    },
    clear() {
      store.clear()
    },
  }
}
