import { ProviderQuotaHandler } from "../models/types"
import { normalizeGatewayServerAddress } from "../utils/credential_store"
import { QuotaQueryError, fetchJsonStrict } from "./_shared/http"
import {
  DEFAULT_QUOTA_CURRENCY,
  GatewayParseError,
  parseNewAPITokenBilling,
  parseNewAPIUserSelf,
  parseQuotaPerUnit,
} from "./gateway_core"

function mapParseError(err: unknown): never {
  if (err instanceof GatewayParseError) {
    throw new QuotaQueryError(err.kind === "business" ? "server" : "unreadableResponse", err.message)
  }
  throw err
}

export const queryNewAPIQuota: ProviderQuotaHandler = async (accountID, envelope, collectedAt) => {
  const base = normalizeGatewayServerAddress(envelope.metadata.serverAddress ?? "")
  const token = envelope.accessToken.trim()
  const currency = (envelope.metadata.quotaCurrency || DEFAULT_QUOTA_CURRENCY).toUpperCase()
  const colonIdx = token.indexOf(":")

  // 模式 A: user_id:system_access_token -> GET /api/user/self
  if (colonIdx > 0 && /^\d+$/.test(token.slice(0, colonIdx).trim())) {
    const userID = token.slice(0, colonIdx).trim()
    const sysToken = token.slice(colonIdx + 1).trim()
    const json = await fetchJsonStrict(`${base}/api/user/self`, {
      headers: { Authorization: `Bearer ${sysToken}`, "New-Api-User": userID },
      allowSameOriginRedirect: true,
    })
    try {
      const r = parseNewAPIUserSelf(json, {
        quotaPerUnit: parseQuotaPerUnit(envelope.metadata.quotaPerUnit),
        currency,
        userID,
      })
      return {
        accountID,
        collectedAt,
        accountIdentity: r.identity,
        providerPlanName: r.group || "默认分组",
        windows: [r.window],
      }
    } catch (err) {
      mapParseError(err)
    }
  }

  // 模式 B: OpenAI 兼容账单接口 /v1/dashboard/billing/subscription & usage
  const sub = await fetchJsonStrict(`${base}/v1/dashboard/billing/subscription`, {
    headers: { Authorization: `Bearer ${token}` },
    allowSameOriginRedirect: true,
  })
  let usage: { ok: true; json: Record<string, unknown> } | { ok: false; error: string }
  try {
    usage = {
      ok: true,
      json: await fetchJsonStrict(`${base}/v1/dashboard/billing/usage`, {
        headers: { Authorization: `Bearer ${token}` },
        allowSameOriginRedirect: true,
      }),
    }
  } catch (err) {
    // usage 失败 → 已用未知（不当作 0）；凭据失效类错误直接上抛
    if (err instanceof QuotaQueryError && err.code === "invalidCredential") throw err
    usage = { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  try {
    const r = parseNewAPITokenBilling(sub, usage, currency)
    return { accountID, collectedAt, providerPlanName: r.planName, windows: r.windows }
  } catch (err) {
    mapParseError(err)
  }
}
