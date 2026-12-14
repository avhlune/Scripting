import {
  ProviderCredentialEnvelope,
  ProviderId,
  ProviderQueryResult,
  ProviderQuotaHandler,
  SubscriptionAccount,
} from "../models/types"
import { refreshCredentialIfNeeded } from "../services/provider_auth"
import { computeCredentialFingerprint } from "../utils/credential_store"
import { tryExtractIdentityFromJWT } from "../utils/theme"
import { QuotaQueryError } from "./_shared/http"
import { queryAlibabaTokenPlanQuota } from "./alibabaTokenPlan"
import { queryCodexQuota } from "./codex"
import { queryKiroQuota } from "./kiro"
import { queryNewAPIQuota } from "./newAPI"
import { querySub2APIQuota } from "./sub2api"
import { querySub2APIUserQuota } from "./sub2api_user"

export { QuotaQueryError }

export const PROVIDER_HANDLERS: Record<ProviderId, ProviderQuotaHandler> = {
  newAPI: queryNewAPIQuota,
  alibabaTokenPlan: queryAlibabaTokenPlanQuota,
  kiro: queryKiroQuota,
  sub2api: querySub2APIQuota,
  sub2apiUser: querySub2APIUserQuota,
  codex: queryCodexQuota,
}

/**
 * 统一入口：根据供应商 ID 自动分派到 providers/ 目录下对应的独立平台脚本
 */
export async function queryProviderQuota(
  account: SubscriptionAccount,
  initialEnvelope: ProviderCredentialEnvelope
): Promise<ProviderQueryResult> {
  if (account.provider !== initialEnvelope.provider) {
    throw new QuotaQueryError("invalidCredential", "账号与钥匙串凭据的供应商不一致")
  }
  let envelope = initialEnvelope
  let updatedCredential: ProviderCredentialEnvelope | undefined
  if (!envelope.accessToken.trim()) {
    throw new QuotaQueryError("missingCredential")
  }

  const refreshed = await refreshCredentialIfNeeded(envelope)
  if (refreshed) {
    envelope = refreshed
    updatedCredential = refreshed
  }

  const handler = PROVIDER_HANDLERS[envelope.provider]
  if (!handler) {
    throw new QuotaQueryError("unsupportedProvider")
  }

  const collectedAt = new Date().toISOString()
  // handler 可能原地更新凭据（Kiro 401 后刷新、百炼缓存 cliAccessToken），以序列化比较检测
  const before = JSON.stringify(envelope)
  const snapshot = await handler(account.id, envelope, collectedAt)
  if (JSON.stringify(envelope) !== before) {
    envelope.metadata.sourceCredentialFingerprint = computeCredentialFingerprint(envelope)
    updatedCredential = envelope
  }
  snapshot.sourceCredentialFingerprint =
    envelope.metadata.sourceCredentialFingerprint ||
    computeCredentialFingerprint(envelope)

  if (!snapshot.accountIdentity) {
    const fromMeta =
      envelope.metadata.accountEmail ||
      envelope.metadata.email ||
      envelope.metadata.phone ||
      envelope.metadata.phoneNumber ||
      envelope.metadata.nickname ||
      envelope.metadata.username ||
      envelope.metadata.uid ||
      envelope.accountID
    const fromJwt = tryExtractIdentityFromJWT(envelope.accessToken)
    snapshot.accountIdentity = fromMeta || fromJwt || undefined
  }
  if (!snapshot.region && envelope.metadata.region) {
    snapshot.region = envelope.metadata.region
  }

  return {
    snapshot,
    updatedCredential,
  }
}
