import { ProviderQuotaHandler } from "../models/types"
import { normalizeGatewayServerAddress } from "../utils/credential_store"
import { QuotaQueryError, fetchJsonStrict } from "./_shared/http"
import { GatewayParseError, parseSub2APIUsage } from "./gateway_core"

/** 404 多半是把 New API 网关错选成了 sub2api 类型 */
export const SUB2API_404_HINT = "HTTP 404，若为 New API 网关请改用 New API 类型"

export const querySub2APIQuota: ProviderQuotaHandler = async (accountID, envelope, collectedAt) => {
  const base = normalizeGatewayServerAddress(envelope.metadata.serverAddress ?? "")
  const token = envelope.accessToken.trim()
  let json: Record<string, unknown>
  try {
    json = await fetchJsonStrict(`${base}/v1/usage`, {
      // sub2api 中间件依次接受 Authorization: Bearer / x-api-key / x-goog-api-key
      headers: { Authorization: `Bearer ${token}`, "x-api-key": token },
      allowSameOriginRedirect: true,
    })
  } catch (err) {
    if (err instanceof QuotaQueryError && err.detail === "HTTP 404") {
      throw new QuotaQueryError(err.code, SUB2API_404_HINT)
    }
    throw err
  }
  try {
    const r = parseSub2APIUsage(json)
    return {
      accountID,
      collectedAt,
      providerPlanName: r.planName,
      windows: r.windows,
      ...(r.usageSummary ? { usageSummary: r.usageSummary } : {}),
    }
  } catch (err) {
    if (err instanceof GatewayParseError) {
      throw new QuotaQueryError(err.kind === "business" ? "invalidCredential" : "unreadableResponse", err.message)
    }
    throw err
  }
}
