// Kiro 社交登录（Google / GitHub 设备码）与 GetUsageLimits 解析：纯逻辑部分
// 参考 kirodotdev/KiroCrew@186043c：auth/login/device.py、endpoints.py、auth/refresh.py、
// dashboard/handlers/kiro_usage_api.py
export const KIRO_AUTH_BASE = "https://prod.us-east-1.auth.desktop.kiro.dev"
export const KIRO_CLIENT_ID = "Kiro-CLI"
export const KIRO_AUTH_UA = "Kiro-CLI"
export const KIRO_DEFAULT_TOKEN_TTL_SECS = 3600
export const KIRO_USAGE_ENDPOINTS: Record<string, string> = {
  "us-east-1": "https://management.us-east-1.kiro.dev/",
  "eu-central-1": "https://management.eu-central-1.kiro.dev/",
  "eu-west-1": "https://management.eu-central-1.kiro.dev/",
}
export const KIRO_USAGE_TARGET =
  "com.amazon.aws.codewhisperer.runtime.AmazonCodeWhispererService.GetUsageLimits"
/** 与 KiroCrew 相同的 CLI 风格 UA（末尾换成本脚本名） */
export const KIRO_USAGE_UA = "AmazonQ-For-CLI/1.24.0 ua/2.0 os/ios lang/js AIQuota"

export type KiroSocialProvider = "Google" | "Github"

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return undefined
}

function reqStr(data: Record<string, unknown>, key: string): string {
  const v = data[key]
  if (typeof v !== "string" || !v) throw new Error(`Kiro 认证服务响应缺少 ${key}`)
  return v
}

export interface KiroDeviceAuthorization {
  deviceCode: string
  userCode: string
  verificationUri: string
  verificationUriComplete: string
  expiresAtMs: number
  intervalSecs: number
}

/** /oauth/device/authorization 响应（时间单位为毫秒） */
export function parseKiroDeviceAuthorization(
  data: Record<string, unknown>,
  nowMs: number
): KiroDeviceAuthorization {
  const expiresMs = num(data.expiresInMilliseconds) ?? 300_000
  const intervalMs = num(data.intervalInMilliseconds) ?? 5_000
  return {
    deviceCode: reqStr(data, "deviceCode"),
    userCode: reqStr(data, "userCode"),
    verificationUri: reqStr(data, "verificationUri"),
    verificationUriComplete:
      typeof data.verificationUriComplete === "string" && data.verificationUriComplete
        ? data.verificationUriComplete
        : reqStr(data, "verificationUri"),
    expiresAtMs: nowMs + expiresMs,
    intervalSecs: Math.max(1, intervalMs / 1000),
  }
}

export type KiroPollResult =
  | { status: "pending" }
  | {
      status: "authorized"
      accessToken: string
      refreshToken: string
      profileArn: string
      expiresAtMs: number
      identityProvider?: string
    }

/** /oauth/device/poll：authorization_pending 继续；expired_token/invalid_token 终止；authorized 成功 */
export function parseKiroPoll(data: Record<string, unknown>, nowMs: number): KiroPollResult {
  const status = String(data.status ?? "")
  if (status === "authorization_pending" || status === "slow_down" || status === "") return { status: "pending" }
  if (status === "expired_token") throw new Error("Kiro 设备码已过期，请重新发起登录")
  if (status === "invalid_token") throw new Error("Kiro 设备码无效，请重新发起登录")
  if (status !== "authorized") return { status: "pending" }
  const expiresIn = num(data.expiresIn) || KIRO_DEFAULT_TOKEN_TTL_SECS
  return {
    status: "authorized",
    accessToken: reqStr(data, "accessToken"),
    refreshToken: reqStr(data, "refreshToken"),
    profileArn: reqStr(data, "profileArn"),
    expiresAtMs: nowMs + expiresIn * 1000,
    identityProvider: typeof data.identityProvider === "string" ? data.identityProvider : undefined,
  }
}

/** /refreshToken 响应：新 refreshToken 覆盖旧值，profileArn 缺失沿用旧值 */
export function parseKiroRefresh(
  data: Record<string, unknown>,
  previous: { refreshToken: string; profileArn?: string },
  nowMs: number
): { accessToken: string; refreshToken: string; profileArn: string; expiresAtMs: number } {
  const accessToken = reqStr(data, "accessToken")
  const profileArn =
    (typeof data.profileArn === "string" && data.profileArn) || previous.profileArn || ""
  if (!profileArn) throw new Error("Kiro 刷新响应缺少 profileArn")
  const refreshToken =
    (typeof data.refreshToken === "string" && data.refreshToken) || previous.refreshToken
  const expiresIn = num(data.expiresIn) || KIRO_DEFAULT_TOKEN_TTL_SECS
  return { accessToken, refreshToken, profileArn, expiresAtMs: nowMs + expiresIn * 1000 }
}

export function kiroUsageEndpoint(profileArn?: string): string {
  const m = profileArn ? /^arn:aws:[^:]+:([a-z0-9-]+):/.exec(profileArn) : null
  const region = m && KIRO_USAGE_ENDPOINTS[m[1]] ? m[1] : "us-east-1"
  return KIRO_USAGE_ENDPOINTS[region]
}

export interface KiroBonus {
  name: string
  used: number
  total: number
  expiresAtMs?: number
}

export interface KiroUsage {
  used: number
  limit: number
  remaining: number
  usedPercentage: number // 可超过 100（超额）
  planName?: string
  resetAtMs?: number // nextDateReset 为 epoch 秒
  overages?: number
  overageCharges?: number
  email?: string
  bonuses: KiroBonus[]
}

function poolUsed(p: Record<string, unknown>): number | undefined {
  return num(p.currentUsageWithPrecision) ?? num(p.currentUsage)
}
function poolLimit(p: Record<string, unknown>): number | undefined {
  return num(p.usageLimitWithPrecision) ?? num(p.usageLimit)
}

/** 解析 GetUsageLimits：取首个 resourceType=CREDIT 的套餐池；bonuses 单独列出，不并入套餐总量 */
export function parseKiroUsage(data: Record<string, unknown>): KiroUsage {
  const list = Array.isArray(data.usageBreakdownList)
    ? (data.usageBreakdownList as unknown[]).filter(
        (b): b is Record<string, unknown> => !!b && typeof b === "object"
      )
    : []
  const credit =
    list.find((b) => b.resourceType === "CREDIT") ?? list.find((b) => !b.resourceType)
  if (!credit) throw new Error("Kiro 用量响应中没有 CREDIT 额度条目")
  const used = poolUsed(credit)
  const limit = poolLimit(credit)
  if (used === undefined) throw new Error("Kiro 用量响应缺少 currentUsage 字段")
  if (limit === undefined || limit <= 0) throw new Error("Kiro 用量响应缺少有效的 usageLimit 字段")

  const sub = data.subscriptionInfo && typeof data.subscriptionInfo === "object"
    ? (data.subscriptionInfo as Record<string, unknown>)
    : {}
  const planRaw = sub.subscriptionTitle || sub.type
  const resetSec = num(data.nextDateReset ?? credit.nextDateReset)

  const bonuses: KiroBonus[] = []
  const nested = Array.isArray(credit.bonuses) ? (credit.bonuses as unknown[]) : []
  for (const g of nested) {
    if (!g || typeof g !== "object") continue
    const o = g as Record<string, unknown>
    if (o.status != null && String(o.status).toUpperCase() !== "ACTIVE") continue
    const bu = poolUsed(o)
    const bl = poolLimit(o)
    if (bu === undefined || bl === undefined || bl <= 0) continue
    const exp = num(o.expiresAt)
    bonuses.push({
      name: typeof o.displayName === "string" && o.displayName ? o.displayName : "Bonus",
      used: bu,
      total: bl,
      expiresAtMs: exp !== undefined ? exp * 1000 : undefined,
    })
  }
  const markers = ["FREE_TRIAL", "FREETRIAL", "TRIAL", "BONUS", "PROMO", "GIFT", "WELCOME"]
  for (const b of list) {
    if (b === credit) continue
    const rtype = String(b.resourceType ?? "").toUpperCase()
    if (!markers.some((m) => rtype.includes(m))) continue
    const bu = poolUsed(b)
    const bl = poolLimit(b)
    if (bu === undefined || bl === undefined || bl <= 0) continue
    bonuses.push({
      name: (typeof b.displayName === "string" && b.displayName) || rtype.replace(/_/g, " "),
      used: bu,
      total: bl,
    })
  }

  const userInfo = data.userInfo && typeof data.userInfo === "object"
    ? (data.userInfo as Record<string, unknown>)
    : undefined
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    usedPercentage: (used / limit) * 100,
    planName: typeof planRaw === "string" && planRaw ? planRaw.slice(0, 100) : undefined,
    resetAtMs: resetSec !== undefined && resetSec > 0
      ? (resetSec >= 1e11 ? resetSec : resetSec * 1000) // 规范为秒；防御性兼容毫秒
      : undefined,
    overages: num(credit.currentOverages),
    overageCharges: num(credit.overageCharges),
    email: userInfo && typeof userInfo.email === "string" ? userInfo.email : undefined,
    bonuses,
  }
}
