import { fetch } from "scripting"
import {
  ProviderCredentialEnvelope,
  ProviderId,
  ProviderLoginProgress,
  ProviderLoginSession,
} from "../models/types"
import {
  buildCredentialEnvelope,
  computeCredentialFingerprint,
} from "../utils/credential_store"
import {
  KIRO_AUTH_BASE,
  KIRO_AUTH_UA,
  KIRO_CLIENT_ID,
  KiroSocialProvider,
  parseKiroDeviceAuthorization,
  parseKiroPoll,
} from "../providers/kiro_core"
import { refreshKiroCredential } from "../providers/kiro"
import { refreshSub2APIUserCredential } from "../providers/sub2api_user"

// 全部登录均为设备码：脚本只显示 URL + 用户码，用户在任意浏览器完成授权，脚本轮询取 token。
// 不使用 WebViewController / Safari.present / localhost 回调 / Cookie 提取。

export function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length < 2) return null
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4)
    const rawData = Data.fromBase64String(padded)
    const decoded = rawData?.toRawString()
    if (!decoded) return null
    return JSON.parse(decoded) as Record<string, unknown>
  } catch {
    return null
  }
}

export const CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"
export const CODEX_DEVICE_VERIFICATION_URL = "https://auth.openai.com/codex/device"
const CODEX_DEVICE_REDIRECT_URI = "https://auth.openai.com/deviceauth/callback"

export const DEVICE_LOGIN_PROVIDERS: ProviderId[] = ["codex", "kiro"]

export function supportsDeviceLogin(provider: ProviderId): boolean {
  return DEVICE_LOGIN_PROVIDERS.includes(provider)
}

/**
 * 发起设备码登录
 * - codex：POST auth.openai.com/api/accounts/deviceauth/usercode
 * - kiro：POST prod.us-east-1.auth.desktop.kiro.dev/oauth/device/authorization（Google / Github）
 */
export async function beginDeviceOrPollLogin(
  provider: ProviderId,
  localAccountID: string,
  options: { kiroLoginProvider?: KiroSocialProvider } = {}
): Promise<ProviderLoginSession> {
  const now = Date.now()

  if (provider === "codex") {
    const resp = await fetch("https://auth.openai.com/api/accounts/deviceauth/usercode", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ client_id: CODEX_CLIENT_ID }),
      timeout: 15,
      handleRedirect: async () => null,
    })
    if (!resp.ok) {
      throw new Error(`OpenAI Codex 设备码申请失败 (HTTP ${resp.status})`)
    }
    const json = (await resp.json()) as Record<string, unknown>
    const deviceAuthId = String(json.device_auth_id ?? "")
    const userCode = String(json.user_code ?? json.usercode ?? "")
    const interval = Number(json.interval ?? 5)
    if (!deviceAuthId || !userCode) {
      throw new Error("OpenAI 未返回有效的设备码")
    }
    return {
      provider,
      authorizationURL: CODEX_DEVICE_VERIFICATION_URL,
      userCode,
      deviceCode: deviceAuthId,
      pollingInterval: Math.max(Number.isFinite(interval) ? interval : 5, 5),
      expiresAt: new Date(now + 900 * 1000).toISOString(),
      metadata: { localAccountID, clientID: CODEX_CLIENT_ID },
    }
  }

  if (provider === "kiro") {
    const loginProvider: KiroSocialProvider = options.kiroLoginProvider === "Github" ? "Github" : "Google"
    const resp = await fetch(`${KIRO_AUTH_BASE}/oauth/device/authorization`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": KIRO_AUTH_UA },
      body: JSON.stringify({ clientId: KIRO_CLIENT_ID, loginProvider }),
      timeout: 15,
      handleRedirect: async () => null,
    })
    if (!resp.ok) {
      throw new Error(`Kiro 设备码申请失败 (HTTP ${resp.status})`)
    }
    const auth = parseKiroDeviceAuthorization((await resp.json()) as Record<string, unknown>, now)
    return {
      provider,
      authorizationURL: auth.verificationUriComplete,
      userCode: auth.userCode,
      deviceCode: auth.deviceCode,
      pollingInterval: auth.intervalSecs,
      expiresAt: new Date(auth.expiresAtMs).toISOString(),
      metadata: { localAccountID, loginProvider, verificationUri: auth.verificationUri },
    }
  }

  throw new Error("该平台不支持设备码登录")
}

/** 轮询一次；pending 时 retryAfter 为建议的下一次间隔（秒，已处理 slow_down） */
export async function pollDeviceOrPollLogin(
  session: ProviderLoginSession
): Promise<ProviderLoginProgress> {
  if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) {
    throw new Error("登录授权已超时，请重新发起")
  }

  if (session.provider === "codex") {
    const resp = await fetch("https://auth.openai.com/api/accounts/deviceauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ device_auth_id: session.deviceCode, user_code: session.userCode }),
      timeout: 15,
      handleRedirect: async () => null,
    })
    if (resp.status === 403 || resp.status === 404) {
      return { status: "pending", retryAfter: session.pollingInterval }
    }
    if (resp.status === 429) {
      return { status: "pending", retryAfter: session.pollingInterval + 5 }
    }
    let json: Record<string, unknown> = {}
    try {
      json = (await resp.json()) as Record<string, unknown>
    } catch {
      if (!resp.ok) throw new Error(`OpenAI 设备码轮询失败 (HTTP ${resp.status})`)
    }
    const err = String(json.error ?? "")
    if (err === "slow_down") return { status: "pending", retryAfter: session.pollingInterval + 5 }
    if (err === "authorization_pending") return { status: "pending", retryAfter: session.pollingInterval }
    if (err === "expired_token" || err === "access_denied") {
      throw new Error(err === "expired_token" ? "设备码已过期，请重新发起" : "授权已被拒绝")
    }
    const authCode = String(json.authorization_code ?? "")
    const codeVerifier = String(json.code_verifier ?? "")
    if (!authCode) {
      if (!resp.ok) throw new Error(`OpenAI 设备码轮询失败 (HTTP ${resp.status})`)
      return { status: "pending", retryAfter: session.pollingInterval }
    }
    const tokenBody = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: session.metadata.clientID || CODEX_CLIENT_ID,
      code: authCode,
      code_verifier: codeVerifier,
      redirect_uri: CODEX_DEVICE_REDIRECT_URI,
    }).toString()
    const tokenResp = await fetch("https://auth.openai.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: tokenBody,
      timeout: 15,
      handleRedirect: async () => null,
    })
    if (!tokenResp.ok) {
      throw new Error(`OpenAI Token 换取失败 (HTTP ${tokenResp.status})`)
    }
    const tokenJson = (await tokenResp.json()) as Record<string, unknown>
    const accessToken = String(tokenJson.access_token ?? "")
    if (!accessToken) throw new Error("OpenAI 未返回有效的 access_token")
    const refreshToken = typeof tokenJson.refresh_token === "string" ? tokenJson.refresh_token : undefined
    const expiresIn = Number(tokenJson.expires_in ?? 3600)
    const idToken = typeof tokenJson.id_token === "string" ? tokenJson.id_token : ""

    let email: string | undefined
    let accountID: string | undefined
    let planType: string | undefined
    const accessClaims = parseJwtPayload(accessToken)
    const claims = (idToken ? parseJwtPayload(idToken) : null) || accessClaims
    if (claims) {
      if (typeof claims.email === "string" && claims.email.trim()) email = claims.email.trim()
      const authInfo = (claims["https://api.openai.com/auth"] ||
        accessClaims?.["https://api.openai.com/auth"]) as Record<string, unknown> | undefined
      if (authInfo) {
        if (typeof authInfo.chatgpt_account_id === "string") accountID = authInfo.chatgpt_account_id
        if (typeof authInfo.chatgpt_plan_type === "string") planType = authInfo.chatgpt_plan_type
      }
    }
    const extraMetadata: Record<string, string> = {}
    if (email) {
      extraMetadata.accountEmail = email
      extraMetadata.email = email
    }
    if (planType) extraMetadata.planType = planType
    const envelope = buildCredentialEnvelope({
      provider: "codex",
      rawInput: accessToken,
      refreshToken,
      expiresAt: new Date(Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000).toISOString(),
      accountID,
      extraMetadata,
    })
    return { status: "completed", credential: JSON.stringify(envelope) }
  }

  if (session.provider === "kiro") {
    const resp = await fetch(`${KIRO_AUTH_BASE}/oauth/device/poll`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": KIRO_AUTH_UA },
      body: JSON.stringify({ deviceCode: session.deviceCode, clientId: KIRO_CLIENT_ID }),
      timeout: 15,
      handleRedirect: async () => null,
    })
    if (resp.status === 429) return { status: "pending", retryAfter: session.pollingInterval + 5 }
    if (!resp.ok) {
      // KiroCrew 对非 200 视为瞬时错误继续轮询
      return { status: "pending", retryAfter: session.pollingInterval }
    }
    const result = parseKiroPoll((await resp.json()) as Record<string, unknown>, Date.now())
    if (result.status === "pending") return { status: "pending", retryAfter: session.pollingInterval }
    const extraMetadata: Record<string, string> = {
      profileArn: result.profileArn,
      loginProvider: session.metadata.loginProvider || "Google",
    }
    if (result.identityProvider) extraMetadata.identityProvider = result.identityProvider
    const envelope = buildCredentialEnvelope({
      provider: "kiro",
      rawInput: result.accessToken,
      refreshToken: result.refreshToken,
      expiresAt: new Date(result.expiresAtMs).toISOString(),
      extraMetadata,
    })
    return { status: "completed", credential: JSON.stringify(envelope) }
  }

  throw new Error("该平台不支持设备码登录")
}

/**
 * 查询前自动检查并续期令牌：
 * - OAuth（codex / kiro）：剩余不足 5 分钟时续期
 * - sub2api 站长账号：剩余不足 10 分钟时续期；refresh 失败回退邮箱 + 密码重登
 */
export async function refreshCredentialIfNeeded(
  envelope: ProviderCredentialEnvelope
): Promise<ProviderCredentialEnvelope | null> {
  if (envelope.provider === "sub2apiUser") {
    try {
      return await refreshSub2APIUserCredential(envelope)
    } catch {
      return null // 交给查询阶段 401 → 重登一次 / 报错
    }
  }
  if (!envelope.refreshToken || !envelope.expiresAt) return null
  const expiresTime = new Date(envelope.expiresAt).getTime()
  if (Number.isNaN(expiresTime)) return null
  if (expiresTime - Date.now() > 5 * 60 * 1000) return null

  if (envelope.provider === "codex") {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: CODEX_CLIENT_ID,
      refresh_token: envelope.refreshToken,
    }).toString()
    const resp = await fetch("https://auth.openai.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body,
      timeout: 15,
      handleRedirect: async () => null,
    })
    if (!resp.ok) return null
    const json = (await resp.json()) as Record<string, unknown>
    if (typeof json.access_token === "string" && json.access_token) {
      const updated: ProviderCredentialEnvelope = {
        ...envelope,
        accessToken: json.access_token,
        refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : envelope.refreshToken,
        expiresAt: new Date(Date.now() + Number(json.expires_in ?? 3600) * 1000).toISOString(),
        metadata: { ...envelope.metadata },
      }
      updated.metadata.sourceCredentialFingerprint = computeCredentialFingerprint(updated)
      return updated
    }
    return null
  }

  if (envelope.provider === "kiro") {
    try {
      return await refreshKiroCredential(envelope)
    } catch {
      return null // 交给查询阶段 401 → 刷新重试 / 报错
    }
  }

  return null
}

// ---------- 未完成登录会话持久化（切到浏览器后脚本可能被挂起，回来时续轮询） ----------

const PENDING_LOGIN_KEY = "aiq_pending_device_login_v1"

export interface PendingDeviceLogin {
  session: ProviderLoginSession
  context: string // 发起位置，如 "add" 或 "reauth:<accountId>"
  savedAt: string
}

export function savePendingDeviceLogin(session: ProviderLoginSession, context: string): void {
  const all = loadAllPending().filter((p) => !(p.session.provider === session.provider && p.context === context))
  all.push({ session, context, savedAt: new Date().toISOString() })
  Storage.set(PENDING_LOGIN_KEY, all)
}

function loadAllPending(): PendingDeviceLogin[] {
  const list = Storage.get<PendingDeviceLogin[]>(PENDING_LOGIN_KEY)
  if (!Array.isArray(list)) return []
  const now = Date.now()
  return list.filter((p) => p && p.session && (!p.session.expiresAt || new Date(p.session.expiresAt).getTime() > now))
}

export function loadPendingDeviceLogin(provider: ProviderId, context: string): ProviderLoginSession | null {
  const found = loadAllPending().find((p) => p.session.provider === provider && p.context === context)
  return found ? found.session : null
}

export function clearPendingDeviceLogin(provider: ProviderId, context: string): void {
  const rest = loadAllPending().filter((p) => !(p.session.provider === provider && p.context === context))
  Storage.set(PENDING_LOGIN_KEY, rest)
}
