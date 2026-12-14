// sub2api 站长账号模式（邮箱 + 密码登录，JWT 自动续期）
// 纯解析逻辑在 sub2api_user_core.ts（可 node 单测），本文件只负责网络请求与凭据落盘。
import { fetch } from "scripting"
import {
  APIKeySummary,
  ProviderCredentialEnvelope,
  ProviderQuotaHandler,
  QuotaSnapshot,
  QuotaUsageSummary,
  QuotaWindow,
  RefreshFailureCode,
} from "../models/types"
import {
  buildCredentialEnvelope,
  computeCredentialFingerprint,
  normalizeGatewayServerAddress,
} from "../utils/credential_store"
import { QuotaQueryError, fetchJsonStrict } from "./_shared/http"
import {
  SUB2API_USER_KEYS_MAX_PAGES,
  SUB2API_USER_KEYS_PAGE_SIZE,
  SUB2API_USER_KEY_USAGE_TTL_MS,
  Sub2APIUserKeyDailyUsage,
  Sub2APIUserKeyTotalUsage,
  Sub2APIUserParseError,
  applySub2APIUserTokenPair,
  buildSub2APIUserKeyDailyUsageURL,
  buildSub2APIUserKeyStatsURL,
  buildSub2APIUserKeysURL,
  buildSub2APIUserLoginURL,
  buildSub2APIUserProfileURL,
  buildSub2APIUserStatsURL,
  computeSub2APIExpiresAt,
  createTTLCache,
  describeSub2APIUserLoginFailure,
  mergeSub2APIUserKeysPages,
  parseSub2APIUserKeyDailyUsage,
  parseSub2APIUserKeyStats,
  parseSub2APIUserKeysPage,
  parseSub2APIUserProfile,
  parseSub2APIUserStats,
  parseSub2APIUserTokenPayload,
  runSub2APIUserSessionRefresh,
  shouldFetchNextKeysPage,
  Sub2APIUserKeysPage,
} from "./sub2api_user_core"

export { SUB2API_USER_STATS_PATH, SUB2API_USER_TIMEZONE } from "./sub2api_user_core"

export const SUB2API_USER_DEFAULT_NAME = "站长账号"

function insecureFor(url: string): boolean {
  try {
    return new URL(url).protocol === "http:"
  } catch {
    return false
  }
}

function parseErrorToQueryError(err: unknown): QuotaQueryError | null {
  if (err instanceof Sub2APIUserParseError) {
    const code: RefreshFailureCode =
      err.kind === "twoFactor"
        ? "invalidCredential"
        : err.kind === "missingField" || err.kind === "noData"
          ? "unreadableResponse"
          : "server"
    return new QuotaQueryError(code, err.message)
  }
  return null
}

async function readJsonResponse(resp: Response): Promise<Record<string, unknown> | undefined> {
  try {
    const json = await resp.json()
    if (json && typeof json === "object" && !Array.isArray(json)) {
      return json as Record<string, unknown>
    }
  } catch {
    // 忽略非 JSON 响应
  }
  return undefined
}

async function postJsonForSession(
  url: string,
  body: Record<string, unknown>
): Promise<{ status: number; json?: Record<string, unknown> }> {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    timeout: 15,
    allowInsecureRequest: insecureFor(url),
  })
  return { status: resp.status, json: await readJsonResponse(resp) }
}

/**
 * 邮箱 + 密码登录站长账号，返回可直接写入钥匙串的信封
 * （accessToken = JWT、refreshToken、expiresAt、metadata.email + metadata.password）
 */
export async function loginSub2APIUser(
  serverAddress: string,
  email: string,
  password: string
): Promise<{ envelope: ProviderCredentialEnvelope }> {
  const base = normalizeGatewayServerAddress(serverAddress)
  const trimmedEmail = email.trim()
  if (!trimmedEmail) throw new Error("请输入站长账号邮箱")
  if (!password) throw new Error("请输入站长账号密码")

  let resp: { status: number; json?: Record<string, unknown> }
  try {
    resp = await postJsonForSession(buildSub2APIUserLoginURL(base), {
      email: trimmedEmail,
      password,
    })
  } catch (err) {
    throw new Error(`无法连接到站点：${err instanceof Error ? err.message : "网络请求失败"}`)
  }
  if (resp.status < 200 || resp.status >= 300) {
    const message =
      typeof resp.json?.message === "string" ? (resp.json.message as string) : undefined
    throw new Error(describeSub2APIUserLoginFailure(resp.status, message))
  }
  if (!resp.json) throw new Error("站点返回了无法解析的响应")

  const pair = parseSub2APIUserTokenPayload(resp.json, "sub2api 登录")
  const extraMetadata: Record<string, string> = {
    email: trimmedEmail,
    accountEmail: trimmedEmail,
    password,
    displayName: trimmedEmail,
  }
  if (pair.user?.username) extraMetadata.username = pair.user.username
  if (pair.user?.id) extraMetadata.userId = pair.user.id

  const envelope = buildCredentialEnvelope({
    provider: "sub2apiUser",
    rawInput: pair.accessToken,
    serverAddress: base,
    refreshToken: pair.refreshToken,
    expiresAt: computeSub2APIExpiresAt(Date.now(), pair.expiresInSeconds),
    accountID: pair.user?.id,
    extraMetadata,
  })
  return { envelope }
}

/** 幂等续期：JWT 临期（<10 分钟）先 refresh，失败回退邮箱密码重登；不需要续期或失败返回 null */
export async function refreshSub2APIUserCredential(
  envelope: ProviderCredentialEnvelope
): Promise<ProviderCredentialEnvelope | null> {
  if (envelope.provider !== "sub2apiUser") return null
  if (!envelope.metadata.serverAddress) return null
  const result = await runSub2APIUserSessionRefresh(envelope, {
    now: () => Date.now(),
    computeFingerprint: computeCredentialFingerprint,
    postJson: (url, body) => postJsonForSession(url, body),
  })
  if (result.action === "refreshed" || result.action === "relogin") return result.envelope
  return null
}

/**
 * 401 后的重新登录：用 metadata 里保存的邮箱 + 密码换取新 JWT，
 * 成功后就地更新 envelope（queryProviderQuota 通过 JSON 序列化对比检测变更并回写钥匙串）。
 */
export async function reloginSub2APIUserInPlace(
  envelope: ProviderCredentialEnvelope
): Promise<boolean> {
  const email = envelope.metadata.email?.trim()
  const password = envelope.metadata.password ?? ""
  const base = envelope.metadata.serverAddress
  if (!email || !password || !base) return false
  try {
    const resp = await postJsonForSession(buildSub2APIUserLoginURL(base), { email, password })
    if (resp.status < 200 || resp.status >= 300 || !resp.json) return false
    const pair = parseSub2APIUserTokenPayload(resp.json, "sub2api 重新登录")
    const next = applySub2APIUserTokenPair(
      envelope,
      pair,
      Date.now(),
      computeCredentialFingerprint,
      "login"
    )
    Object.assign(envelope, next)
    return true
  } catch {
    return false
  }
}

/** 带一次 401 重登重试的请求包装 */
async function withSub2APIRelogin<T>(
  envelope: ProviderCredentialEnvelope,
  run: () => Promise<T>
): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (err instanceof QuotaQueryError && err.code === "invalidCredential") {
      if (await reloginSub2APIUserInPlace(envelope)) {
        return await run()
      }
    }
    throw err
  }
}

function authHeaders(envelope: ProviderCredentialEnvelope): Record<string, string> {
  return { Authorization: `Bearer ${envelope.accessToken.trim()}` }
}

async function getSub2APIUserJSON(
  url: string,
  envelope: ProviderCredentialEnvelope
): Promise<Record<string, unknown>> {
  return fetchJsonStrict(url, {
    headers: authHeaders(envelope),
    allowSameOriginRedirect: true,
  })
}

/**
 * 站长账号额度查询：
 * 1) dashboard stats（今日 token / 今日用量）
 * 2) user profile（钱包余额 USD + 邮箱身份）
 * 3) keys 分页（每页 100，按 total 取完）→ 打码后写入快照 apiKeys
 * 任一请求 401 → 用邮箱密码重登一次并重试
 */
export const querySub2APIUserQuota: ProviderQuotaHandler = async (
  accountID,
  envelope,
  collectedAt
) => {
  const base = normalizeGatewayServerAddress(envelope.metadata.serverAddress ?? "")
  if (!envelope.accessToken.trim()) {
    throw new QuotaQueryError("missingCredential")
  }

  try {
    const statsJson = await withSub2APIRelogin(envelope, () =>
      getSub2APIUserJSON(buildSub2APIUserStatsURL(base), envelope)
    )
    const profileJson = await withSub2APIRelogin(envelope, () =>
      getSub2APIUserJSON(buildSub2APIUserProfileURL(base), envelope)
    )

    const pages: Sub2APIUserKeysPage[] = []
    let page = 1
    let expectedTotal = 0
    while (page <= SUB2API_USER_KEYS_MAX_PAGES) {
      const pageJson = await withSub2APIRelogin(envelope, () =>
        getSub2APIUserJSON(buildSub2APIUserKeysURL(base, page), envelope)
      )
      const parsedPage = parseSub2APIUserKeysPage(pageJson)
      pages.push(parsedPage)
      expectedTotal = Math.max(expectedTotal, parsedPage.total)
      const merged = mergeSub2APIUserKeysPages(pages)
      if (
        !shouldFetchNextKeysPage({
          fetched: merged.items.length,
          total: expectedTotal,
          page,
          pageSize: parsedPage.pageSize || SUB2API_USER_KEYS_PAGE_SIZE,
        }) ||
        parsedPage.items.length === 0
      ) {
        break
      }
      page++
    }
    const mergedKeys = mergeSub2APIUserKeysPages(pages)
    const apiKeys: APIKeySummary[] = mergedKeys.items

    const stats = parseSub2APIUserStats(statsJson)
    const profile = parseSub2APIUserProfile(profileJson)

    const windows: QuotaWindow[] = [
      {
        id: "sub2apiUser.wallet",
        name: "钱包余额",
        unit: "USD",
        wallet: { currency: "USD", total: profile.balance, isMonetary: true },
      },
    ]

    const usageSummary: QuotaUsageSummary = {
      ...stats,
      keyCount: stats.keyCount ?? apiKeys.length,
    }

    const snapshot: QuotaSnapshot = {
      accountID,
      collectedAt,
      providerPlanName: SUB2API_USER_DEFAULT_NAME,
      accountIdentity:
        profile.email || profile.username || envelope.metadata.email || envelope.metadata.username,
      windows,
      usageSummary,
      apiKeys,
    }
    return snapshot
  } catch (err) {
    const mapped = parseErrorToQueryError(err)
    if (mapped) throw mapped
    throw err
  }
}

// ---------- 单密钥用量懒加载（TTL 10 分钟缓存） ----------

export interface Sub2APIUserKeyUsage extends Sub2APIUserKeyDailyUsage, Sub2APIUserKeyTotalUsage {
  loadedAt: string
}

const keyUsageCache = createTTLCache<Sub2APIUserKeyUsage>(SUB2API_USER_KEY_USAGE_TTL_MS)

/** 测试/调试用：清空单密钥用量缓存 */
export function clearSub2APIUserKeyUsageCache(): void {
  keyUsageCache.clear()
}

/**
 * 懒加载单个密钥的今日与累计用量（2 个请求：daily + stats），结果按 keyId 缓存 10 分钟。
 * envelope 若在请求过程中发生 401 重登，会就地在 envelope 上更新并由返回值的 envelope 字段给出。
 */
export async function loadSub2APIUserKeyUsage(params: {
  base: string
  envelope: ProviderCredentialEnvelope
  apiKeyID: string
  force?: boolean
}): Promise<{ usage: Sub2APIUserKeyUsage; envelope: ProviderCredentialEnvelope }> {
  const { envelope, apiKeyID, force = false } = params
  const base = normalizeGatewayServerAddress(params.base)
  const now = Date.now()
  if (!force) {
    const cached = keyUsageCache.get(apiKeyID, now)
    if (cached) return { usage: cached, envelope }
  }
  try {
    const dailyJson = await withSub2APIRelogin(envelope, () =>
      getSub2APIUserJSON(buildSub2APIUserKeyDailyUsageURL(base, apiKeyID), envelope)
    )
    const statsJson = await withSub2APIRelogin(envelope, () =>
      getSub2APIUserJSON(buildSub2APIUserKeyStatsURL(base, apiKeyID), envelope)
    )
    const usage: Sub2APIUserKeyUsage = {
      ...parseSub2APIUserKeyDailyUsage(dailyJson),
      ...parseSub2APIUserKeyStats(statsJson),
      loadedAt: new Date().toISOString(),
    }
    keyUsageCache.set(apiKeyID, usage, now)
    return { usage, envelope }
  } catch (err) {
    const mapped = parseErrorToQueryError(err)
    if (mapped) throw mapped
    throw err
  }
}
