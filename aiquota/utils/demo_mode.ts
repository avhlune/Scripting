import {
  APIKeySummary,
  ProviderId,
  QuotaSnapshot,
  QuotaUsageSummary,
  QuotaWindow,
  SubscriptionAccount,
} from "../models/types"

// 演示模式：只覆盖 AI Quota 保留的 5 家供应商，数值为虚构样例

const DEMO_DEFAULT_PROVIDERS: {
  id: string
  provider: ProviderId
  displayName: string
  serverAddress?: string
  region?: string
  widgetOrder?: number
}[] = [
  { id: "demo-codex-01", provider: "codex", displayName: "OpenAI Codex" },
  { id: "demo-kiro-01", provider: "kiro", displayName: "Kiro" },
  { id: "demo-bailian-01", provider: "alibabaTokenPlan", displayName: "阿里百炼 Token Plan", region: "cn-beijing" },
  { id: "demo-newapi-01", provider: "newAPI", displayName: "New API", serverAddress: "https://newapi.example.com" },
  { id: "demo-sub2api-01", provider: "sub2api", displayName: "sub2api", serverAddress: "http://192.168.1.20:8080" },
  { id: "demo-sub2api-user-01", provider: "sub2apiUser", displayName: "sub2api 站点", serverAddress: "https://api.avhlune.xyz" },
]

export function createDefaultDemoAccounts(): SubscriptionAccount[] {
  const nowIso = new Date().toISOString()
  return DEMO_DEFAULT_PROVIDERS.map((item) => ({
    id: item.id,
    provider: item.provider,
    displayName: item.displayName,
    credentialKeychainKey: `demo.credential.${item.id}`,
    createdAt: nowIso,
    lastSuccessAt: nowIso,
    isEnabled: true,
    preferssynchronizableKeychain: false,
    serverAddress: item.serverAddress,
    region: item.region,
    widgetOrder: item.widgetOrder,
  }))
}

export function generateDemoSnapshot(
  accountID: string,
  provider: ProviderId,
  region?: string
): QuotaSnapshot {
  const now = Date.now()
  const iso = (ms: number) => new Date(now + ms).toISOString()
  const h = 3600 * 1000
  const d = 24 * h
  let planName = "Demo"
  let identity: string | undefined
  let windows: QuotaWindow[] = []
  let usageSummary: QuotaUsageSummary | undefined
  let apiKeys: APIKeySummary[] | undefined

  switch (provider) {
    case "codex":
      planName = "Plus"
      identity = "demo@example.com"
      windows = [
        { id: "codex.primary", name: "5 小时额度", period: "fiveHour", usedPercentage: 32, resetsAt: iso(3 * h), resetSemantics: "resets" },
        { id: "codex.secondary", name: "每周额度", period: "weekly", usedPercentage: 58, resetsAt: iso(5 * d), resetSemantics: "resets" },
      ]
      break
    case "kiro":
      planName = "KIRO PRO"
      identity = "demo@gmail.com"
      windows = [
        { id: "kiro.credits", name: "月度 Credits", period: "monthly", usedPercentage: 41.5, exactCounts: { used: 415, remaining: 585, total: 1000 }, unit: "credits", resetsAt: iso(22 * d), resetSemantics: "resets" },
        { id: "kiro.bonus.0", name: "Welcome Bonus", period: "other", usedPercentage: 10, exactCounts: { used: 50, remaining: 450, total: 500 }, unit: "credits", expiresAt: iso(12 * d), resetSemantics: "nonResettingAllowance" },
      ]
      break
    case "alibabaTokenPlan":
      planName = "Token Plan"
      windows = [
        { id: "alibabaTokenPlan.per5Hour", name: "5 小时额度", period: "fiveHour", usedPercentage: 12, unit: "%", resetsAt: iso(3 * h), resetSemantics: "resets" },
        { id: "alibabaTokenPlan.per1Week", name: "每周额度", period: "weekly", usedPercentage: 37, unit: "%", resetsAt: iso(5 * d), resetSemantics: "resets" },
        { id: "alibabaTokenPlan.per1Month", name: "月度额度", period: "monthly", usedPercentage: 50, unit: "%", resetsAt: iso(22 * d), resetSemantics: "resets" },
      ]
      break
    case "newAPI":
      planName = "default"
      identity = "demo_user"
      windows = [
        { id: "newapi.user.quota", name: "总额配额", usedPercentage: 23.6, exactCounts: { used: 11.8, remaining: 38.2, total: 50 }, unit: "USD", resetSemantics: "nonResettingAllowance" },
      ]
      break
    case "sub2api":
      planName = "限额令牌"
      windows = [
        { id: "sub2api.quota", name: "令牌总额度", usedPercentage: 30, exactCounts: { used: 30, remaining: 70, total: 100 }, unit: "USD", resetSemantics: "nonResettingAllowance" },
        { id: "sub2api.rate.5h", name: "5 小时限额", period: "fiveHour", usedPercentage: 45, exactCounts: { used: 4.5, remaining: 5.5, total: 10 }, unit: "USD", resetsAt: iso(2 * h), resetSemantics: "resets" },
      ]
      // /v1/usage 的 usage.today / usage.total 摘要（演示数值为虚构）
      usageSummary = {
        todayTokens: 1284000,
        todayRequests: 286,
        todayCost: 1.92,
        totalTokens: 38400000,
        totalCost: 63.25,
        totalRequests: 11482,
      }
      break
    case "sub2apiUser":
      planName = "站长账号"
      identity = "owner@example.com"
      windows = [
        { id: "sub2apiUser.wallet", name: "钱包余额", unit: "USD", wallet: { currency: "USD", total: 42.86, isMonetary: true } },
      ]
      usageSummary = {
        todayTokens: 1234567,
        todayRequests: 321,
        todayCost: 1.86,
        todayInputTokens: 823456,
        todayOutputTokens: 411111,
        totalTokens: 48200000,
        totalCost: 76.42,
        totalRequests: 12034,
        keyCount: 3,
        activeKeyCount: 2,
      }
      apiKeys = [
        {
          id: "101",
          name: "工位主力",
          maskedKey: "sk-demo1••••••••a1b2",
          status: "active",
          quotaUSD: 50,
          quotaUsedUSD: 18.4,
          remainingUSD: 31.6,
          lastUsedAt: iso(-6 * 60 * 1000),
          groupName: "claude",
        },
        {
          id: "102",
          name: "笔记本",
          maskedKey: "sk-demo2••••••••c3d4",
          status: "active",
          quotaUSD: 0,
          quotaUsedUSD: 0,
          lastUsedAt: iso(-3 * h),
          groupName: "codex",
        },
        {
          id: "103",
          name: "备用（已停用）",
          maskedKey: "sk-demo3••••••••e5f6",
          status: "disabled",
          quotaUSD: 20,
          quotaUsedUSD: 20,
          remainingUSD: 0,
          expiresAt: iso(30 * d),
          groupName: "claude",
        },
      ]
      break
  }

  return {
    accountID,
    windows,
    collectedAt: new Date(now).toISOString(),
    providerPlanName: planName,
    accountIdentity: identity,
    sourceCredentialFingerprint: `demo-fp-${provider}`,
    region,
    ...(usageSummary ? { usageSummary } : {}),
    ...(apiKeys ? { apiKeys } : {}),
  }
}

export interface DemoAPIKeyUsage {
  todayTokens: number
  todayRequests: number
  todayCost: number
  todayInputTokens: number
  todayOutputTokens: number
  totalTokens: number
  totalRequests: number
  totalCost: number
}

/** 演示模式：面板内点击某个密钥时返回的虚构用量（按 keyId 稳定派生，便于演示加载与展开） */
export function generateDemoAPIKeyUsage(keyID: string): DemoAPIKeyUsage {
  let seed = 0
  for (let i = 0; i < keyID.length; i++) seed = (seed * 31 + keyID.charCodeAt(i)) % 9973
  const todayTokens = 12000 + (seed % 900) * 1000 + (seed % 7) * 137
  const totalTokens = todayTokens * (18 + (seed % 23))
  return {
    todayTokens,
    todayRequests: 20 + (seed % 180),
    todayCost: Math.round((todayTokens / 1000000) * 1.5 * 100) / 100,
    todayInputTokens: Math.round(todayTokens * 2 / 3),
    todayOutputTokens: todayTokens - Math.round(todayTokens * 2 / 3),
    totalTokens,
    totalRequests: Math.round(20 + (seed % 180) + totalTokens / 4000),
    totalCost: Math.round((totalTokens / 1000000) * 1.5 * 100) / 100,
  }
}
