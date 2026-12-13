import { ProviderQuotaHandler } from "../models/types"
import { normalizeGatewayServerAddress } from "../utils/credential_store"
import { QuotaQueryError, fetchJsonStrict } from "./_shared/http"
import { GatewayParseError, parseSub2APIUsage } from "./gateway_core"

export const querySub2APIQuota: ProviderQuotaHandler = async (accountID, envelope, collectedAt) => {
  const base = normalizeGatewayServerAddress(envelope.metadata.serverAddress ?? "")
  const token = envelope.accessToken.trim()
  const json = await fetchJsonStrict(`${base}/v1/usage`, {
    // sub2api 中间件依次接受 Authorization: Bearer / x-api-key / x-goog-api-key
    headers: { Authorization: `Bearer ${token}`, "x-api-key": token },
    allowSameOriginRedirect: true,
  })
  try {
    const r = parseSub2APIUsage(json)
    return { accountID, collectedAt, providerPlanName: r.planName, windows: r.windows }
  } catch (err) {
    if (err instanceof GatewayParseError) {
      throw new QuotaQueryError(err.kind === "business" ? "invalidCredential" : "unreadableResponse", err.message)
    }
    throw err
  }
}
