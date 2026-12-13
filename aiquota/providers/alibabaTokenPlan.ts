import { fetch } from "scripting"
import { ProviderCredentialEnvelope, ProviderQuotaHandler, QuotaWindow } from "../models/types"
import { QuotaQueryError } from "./_shared/http"
import {
  BAILIAN_ACS_ACTION,
  BAILIAN_ACS_PATH,
  BAILIAN_ACS_VERSION,
  BAILIAN_TOKEN_API,
  BailianError,
  acsIsoDate,
  assertGatewaySuccess,
  bailianWindowName,
  buildGatewayRequest,
  extractCliAccessToken,
  modelStudioHost,
  parseBailianWindows,
  signAcs3,
  unwrapGatewayResponse,
} from "./bailian_core"

/**
 * 凭据约定（envelope）：
 * - metadata.authMode = "aksk"：accessToken = "<AccessKeyId>:<AccessKeySecret>"；
 *   metadata.cliAccessToken 为缓存的控制台 CLI token（TTL 未知，失效时自动重换）
 * - metadata.authMode = "cliToken"：accessToken = 用户手动粘贴的 CLI token（无法自动续期）
 * - metadata.region：cn-beijing（默认）/ ap-southeast-1
 */
export function splitAccessKey(raw: string): { id: string; secret: string } {
  const i = raw.indexOf(":")
  if (i <= 0 || i === raw.length - 1) throw new QuotaQueryError("invalidCredential", "AccessKey 凭据格式损坏")
  return { id: raw.slice(0, i).trim(), secret: raw.slice(i + 1).trim() }
}

export async function generateBailianCliToken(
  accessKeyId: string,
  accessKeySecret: string,
  region?: string
): Promise<string> {
  const host = modelStudioHost(region)
  const signed = signAcs3({
    accessKeyId,
    accessKeySecret,
    host,
    pathname: BAILIAN_ACS_PATH,
    action: BAILIAN_ACS_ACTION,
    version: BAILIAN_ACS_VERSION,
    body: "",
    date: acsIsoDate(new Date()),
    nonce: UUID.string(),
  })
  const headers: Record<string, string> = { Accept: "application/json" }
  for (const [k, v] of Object.entries(signed.headers)) {
    if (k === "host") continue // 由 URLSession 按 URL 自动填写，值与签名中的 host 一致
    headers[k] = v
  }
  let resp
  try {
    resp = await fetch(`https://${host}${BAILIAN_ACS_PATH}`, {
      method: "POST",
      headers,
      timeout: 15,
      handleRedirect: async () => null,
    })
  } catch (err) {
    throw new QuotaQueryError("network", err instanceof Error ? err.message : "网络请求失败")
  }
  let json: Record<string, unknown> = {}
  try {
    json = (await resp.json()) as Record<string, unknown>
  } catch {
    if (!resp.ok) throw new QuotaQueryError("server", `GenerateCLIAccessToken HTTP ${resp.status}`)
    throw new QuotaQueryError("unreadableResponse", "GenerateCLIAccessToken 响应不是 JSON")
  }
  if (!resp.ok) {
    const code = String(json.Code ?? "")
    const msg = String(json.Message ?? "")
    if (resp.status === 401 || resp.status === 403 || /InvalidAccessKey|SignatureDoesNotMatch|Forbidden|NoPermission/i.test(code)) {
      throw new QuotaQueryError("invalidCredential", `AccessKey 校验失败或无权限：${code || resp.status} ${msg}`.trim())
    }
    throw new QuotaQueryError("server", `GenerateCLIAccessToken 失败：${code || resp.status} ${msg}`.trim())
  }
  try {
    return extractCliAccessToken(json)
  } catch (err) {
    if (err instanceof BailianError) {
      throw new QuotaQueryError(err.kind === "permission" ? "invalidCredential" : "unreadableResponse", err.message)
    }
    throw err
  }
}

async function callUsageGateway(token: string, region?: string): Promise<Record<string, unknown>> {
  const req = buildGatewayRequest(BAILIAN_TOKEN_API, region)
  let resp
  try {
    resp = await fetch(req.url, {
      method: "POST",
      headers: {
        Accept: "*/*",
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Bearer ${token}`,
      },
      body: req.body,
      timeout: 15,
      handleRedirect: async () => null,
    })
  } catch (err) {
    throw new QuotaQueryError("network", err instanceof Error ? err.message : "网络请求失败")
  }
  if (resp.status === 401) throw new BailianError("notLoggedIn", "HTTP 401")
  if (!resp.ok) throw new QuotaQueryError(resp.status === 429 ? "rateLimited" : "server", `百炼网关 HTTP ${resp.status}`)
  let json: Record<string, unknown>
  try {
    json = (await resp.json()) as Record<string, unknown>
  } catch {
    throw new QuotaQueryError("unreadableResponse", "百炼网关响应不是 JSON")
  }
  assertGatewaySuccess(json)
  return unwrapGatewayResponse(json)
}

export function bailianPayloadToWindows(payload: Record<string, unknown>): QuotaWindow[] {
  const parsed = parseBailianWindows(payload)
  const withData = parsed.filter((w) => w.usedRatio !== undefined)
  if (withData.length === 0) {
    throw new QuotaQueryError("noQuotaWindows", "百炼返回中没有 per*Percentage 额度字段（可能未开通 Token Plan）")
  }
  return withData.map((w) => {
    const used = (w.usedRatio as number) * 100
    return {
      id: `alibabaTokenPlan.${w.key}`,
      name: bailianWindowName(w),
      period: w.unit === "Month" ? "monthly" : w.unit === "Week" ? "weekly" : w.unit === "Hour" && w.count === 5 ? "fiveHour" : "other",
      usedPercentage: Math.max(0, used),
      isExhausted: used >= 100,
      unit: "%",
      resetsAt: w.resetTimeMs && w.resetTimeMs > 0 ? new Date(w.resetTimeMs).toISOString() : undefined,
      resetSemantics: "resets",
    } as QuotaWindow
  })
}

export const queryAlibabaTokenPlanQuota: ProviderQuotaHandler = async (
  accountID,
  envelope,
  collectedAt
) => {
  const region = envelope.metadata.region
  const mode = envelope.metadata.authMode === "cliToken" ? "cliToken" : "aksk"
  let payload: Record<string, unknown>

  if (mode === "cliToken") {
    try {
      payload = await callUsageGateway(envelope.accessToken.trim(), region)
    } catch (err) {
      throw mapBailianError(err, "手动粘贴的 CLI token 已失效，请重新获取或改用 AccessKey 模式")
    }
  } else {
    const ak = splitAccessKey(envelope.accessToken.trim())
    let token = envelope.metadata.cliAccessToken || ""
    let fresh = false
    if (!token) {
      token = await generateBailianCliToken(ak.id, ak.secret, region)
      fresh = true
      storeToken(envelope, token)
    }
    try {
      payload = await callUsageGateway(token, region)
    } catch (err) {
      if (err instanceof BailianError && err.kind === "notLoggedIn" && !fresh) {
        // 缓存 token 失效：用 AK/SK 重新换取后重试一次
        token = await generateBailianCliToken(ak.id, ak.secret, region)
        storeToken(envelope, token)
        try {
          payload = await callUsageGateway(token, region)
        } catch (err2) {
          throw mapBailianError(err2, "新换取的 CLI token 仍被网关拒绝，请检查 AccessKey 所属账号是否开通百炼")
        }
      } else {
        throw mapBailianError(err, "新换取的 CLI token 被网关拒绝，请检查 AccessKey 所属账号是否开通百炼")
      }
    }
  }

  return {
    accountID,
    collectedAt,
    providerPlanName: "Token Plan",
    region: region || "cn-beijing",
    windows: bailianPayloadToWindows(payload),
  }
}

function storeToken(envelope: ProviderCredentialEnvelope, token: string) {
  envelope.metadata = { ...envelope.metadata, cliAccessToken: token, cliAccessTokenAt: new Date().toISOString() }
}

function mapBailianError(err: unknown, notLoggedInMsg: string): Error {
  if (err instanceof BailianError) {
    if (err.kind === "notLoggedIn") return new QuotaQueryError("invalidCredential", notLoggedInMsg)
    return new QuotaQueryError(err.kind === "unreadable" ? "unreadableResponse" : "server", err.message)
  }
  return err instanceof Error ? err : new Error(String(err))
}
