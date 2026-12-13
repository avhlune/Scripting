import { fetch } from "scripting"
import { ProviderCredentialEnvelope, ProviderQuotaHandler, QuotaWindow } from "../models/types"
import { computeCredentialFingerprint } from "../utils/credential_store"
import { QuotaQueryError, statusToFailure } from "./_shared/http"
import {
  KIRO_AUTH_BASE,
  KIRO_AUTH_UA,
  KIRO_USAGE_TARGET,
  KIRO_USAGE_UA,
  kiroUsageEndpoint,
  parseKiroRefresh,
  parseKiroUsage,
} from "./kiro_core"

/** 社交 token 刷新：POST {auth}/refreshToken {refreshToken}；新 refreshToken 覆盖旧值 */
export async function refreshKiroCredential(
  envelope: ProviderCredentialEnvelope
): Promise<ProviderCredentialEnvelope> {
  if (!envelope.refreshToken) throw new QuotaQueryError("invalidCredential", "Kiro 凭据缺少 refreshToken，请重新登录")
  let resp
  try {
    resp = await fetch(`${KIRO_AUTH_BASE}/refreshToken`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": KIRO_AUTH_UA },
      body: JSON.stringify({ refreshToken: envelope.refreshToken }),
      timeout: 15,
      handleRedirect: async () => null,
    })
  } catch (err) {
    throw new QuotaQueryError("network", err instanceof Error ? err.message : "网络请求失败")
  }
  if (!resp.ok) {
    throw new QuotaQueryError(
      resp.status === 400 || resp.status === 401 || resp.status === 403 ? "invalidCredential" : "server",
      `Kiro 刷新令牌失败 (HTTP ${resp.status})，请重新登录`
    )
  }
  const json = (await resp.json()) as Record<string, unknown>
  const r = parseKiroRefresh(json, { refreshToken: envelope.refreshToken, profileArn: envelope.metadata.profileArn }, Date.now())
  const updated: ProviderCredentialEnvelope = {
    ...envelope,
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    expiresAt: new Date(r.expiresAtMs).toISOString(),
    metadata: { ...envelope.metadata, profileArn: r.profileArn },
  }
  updated.metadata.sourceCredentialFingerprint = computeCredentialFingerprint(updated)
  return updated
}

async function getUsageLimits(envelope: ProviderCredentialEnvelope): Promise<{ status: number; json?: Record<string, unknown> }> {
  const profileArn = envelope.metadata.profileArn
  if (!profileArn) throw new QuotaQueryError("invalidCredential", "Kiro 凭据缺少 profileArn，请重新登录")
  let resp
  try {
    resp = await fetch(kiroUsageEndpoint(profileArn), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${envelope.accessToken.trim()}`,
        "Content-Type": "application/x-amz-json-1.0",
        "X-Amz-Target": KIRO_USAGE_TARGET,
        "User-Agent": KIRO_USAGE_UA,
        Accept: "application/json",
      },
      body: JSON.stringify({ origin: "AI_EDITOR", profileArn, isEmailRequired: true }),
      timeout: 15,
      handleRedirect: async () => null,
    })
  } catch (err) {
    throw new QuotaQueryError("network", err instanceof Error ? err.message : "网络请求失败")
  }
  let json: Record<string, unknown> | undefined
  try {
    json = (await resp.json()) as Record<string, unknown>
  } catch {
    json = undefined
  }
  return { status: resp.status, json }
}

function isAuthRejected(status: number, json?: Record<string, unknown>): boolean {
  if (status === 401 || status === 403) return true
  if (status === 400 && json) {
    const t = String(json.__type ?? "")
    return /AccessDenied|UnauthorizedException|ExpiredToken|InvalidToken/i.test(t) || /Invalid token/i.test(String(json.message ?? ""))
  }
  return false
}

export const queryKiroQuota: ProviderQuotaHandler = async (accountID, envelope, collectedAt) => {
  let res = await getUsageLimits(envelope)
  if (isAuthRejected(res.status, res.json) && envelope.refreshToken) {
    const refreshed = await refreshKiroCredential(envelope)
    // 原地更新，providers/index.ts 检测到 token 变化后会回写钥匙串
    envelope.accessToken = refreshed.accessToken
    envelope.refreshToken = refreshed.refreshToken
    envelope.expiresAt = refreshed.expiresAt
    envelope.metadata = refreshed.metadata
    res = await getUsageLimits(envelope)
  }
  if (res.status < 200 || res.status >= 300) {
    const failure = isAuthRejected(res.status, res.json) ? "invalidCredential" : statusToFailure(res.status) ?? "server"
    const msg = res.json ? String(res.json.message ?? res.json.Message ?? "") : ""
    throw new QuotaQueryError(failure, `Kiro GetUsageLimits HTTP ${res.status}${msg ? `: ${msg}` : ""}`)
  }
  if (!res.json) throw new QuotaQueryError("unreadableResponse", "Kiro 用量响应不是 JSON")
  let usage
  try {
    usage = parseKiroUsage(res.json)
  } catch (err) {
    throw new QuotaQueryError("noQuotaWindows", err instanceof Error ? err.message : "Kiro 用量解析失败")
  }
  const resetsAt = usage.resetAtMs ? new Date(usage.resetAtMs).toISOString() : undefined
  const windows: QuotaWindow[] = [
    {
      id: "kiro.credits",
      name: "月度 Credits",
      period: "monthly",
      usedPercentage: Math.max(0, usage.usedPercentage),
      isExhausted: usage.used >= usage.limit,
      exactCounts: { used: usage.used, remaining: usage.remaining, total: usage.limit },
      unit: "credits",
      resetsAt,
      overageCount: usage.overages,
      resetSemantics: "resets",
    },
  ]
  usage.bonuses.forEach((b, i) => {
    windows.push({
      id: `kiro.bonus.${i}`,
      name: b.name,
      period: "other",
      usedPercentage: (b.used / b.total) * 100,
      isExhausted: b.used >= b.total,
      exactCounts: { used: b.used, remaining: Math.max(0, b.total - b.used), total: b.total },
      unit: "credits",
      expiresAt: b.expiresAtMs ? new Date(b.expiresAtMs).toISOString() : undefined,
      resetSemantics: "nonResettingAllowance",
    })
  })
  return {
    accountID,
    collectedAt,
    providerPlanName: usage.planName || "Kiro",
    accountIdentity: usage.email || envelope.metadata.accountEmail,
    windows,
  }
}
