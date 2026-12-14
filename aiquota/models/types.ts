export type ProviderId =
  | "newAPI"
  | "alibabaTokenPlan"
  | "kiro"
  | "sub2api"
  | "codex"

export type ProviderCredentialKind = "apiKey" | "oauth" | "session"

export type ProviderLoginMethodType =
  | "apiKey"
  | "deviceCode"
  | "authorizationCode"

/**
 * 对应《TokenPulse AI接入方式分析报告》中的 6 大接入路径分类
 */
export type ProviderRouteCategory =
  | "direct_api"
  | "gateway"
  | "device_oauth"

export interface ProviderCredentialEnvelope {
  provider: ProviderId
  kind: ProviderCredentialKind
  accessToken: string
  refreshToken?: string
  expiresAt?: string // ISO 8601
  accountID?: string
  metadata: Record<string, string>
}

export type QuotaPeriod = "fiveHour" | "weekly" | "monthly" | "other"

export type QuotaResetSemantics =
  | "resets"
  | "nonResettingAllowance"
  | "replenishes"

export interface WalletBalance {
  currency: string
  total: number
  granted?: number
  toppedUp?: number
  isMonetary: boolean
}

export interface DecimalQuotaCounts {
  used?: number
  remaining?: number
  total?: number
}

export interface QuotaWindow {
  id: string
  name: string
  scope?: string
  period?: QuotaPeriod
  isExhausted?: boolean
  isUnlimited?: boolean
  usedPercentage?: number
  remainingCount?: number
  totalCount?: number
  resetsAt?: string // ISO 8601
  cycleID?: string
  unit?: string
  expiresAt?: string // ISO 8601
  wallet?: WalletBalance
  overagePermitted?: boolean
  overageCount?: number
  exactCounts?: DecimalQuotaCounts
  spentAmount?: number // 周期内已花费金额，不能推断为剩余额度
  resetSemantics?: QuotaResetSemantics
}

/**
 * 今日 / 累计用量摘要（金额单位 USD）
 * - sub2api 站长账号模式：来自站点 dashboard stats（费用取 actual_cost）
 * - sub2api sk- 网关模式：来自 /v1/usage 的 usage.today / usage.total
 */
export interface QuotaUsageSummary {
  todayTokens?: number
  todayRequests?: number
  todayCost?: number
  todayInputTokens?: number
  todayOutputTokens?: number
  totalTokens?: number
  totalCost?: number
  totalRequests?: number
  keyCount?: number
  activeKeyCount?: number
}

/**
 * sub2api 站长账号的 API 密钥摘要（仅保存打码后的 key，完整密钥不落盘）
 */
export interface APIKeySummary {
  id: string
  name: string
  maskedKey: string
  status: string
  /** 额度上限（USD），0 表示不限 */
  quotaUSD: number
  /** 已用额度（USD） */
  quotaUsedUSD: number
  /** 剩余额度（USD），quotaUSD<=0 时不提供 */
  remainingUSD?: number
  expiresAt?: string // ISO 8601
  lastUsedAt?: string // ISO 8601
  groupName?: string
}

export interface QuotaSnapshot {
  accountID: string
  windows: QuotaWindow[]
  collectedAt: string // ISO 8601
  providerPlanName?: string
  accountIdentity?: string
  sourceCredentialFingerprint?: string
  region?: string
  /** 今日 / 累计用量摘要（可选，向后兼容旧快照） */
  usageSummary?: QuotaUsageSummary
  /** 站点 API 密钥摘要列表（可选，sub2api 站长账号模式） */
  apiKeys?: APIKeySummary[]
}

export type RefreshFailureCode =
  | "missingCredential"
  | "invalidCredential"
  | "unsupportedProvider"
  | "rateLimited"
  | "network"
  | "unreadableResponse"
  | "noQuotaWindows"
  | "subscriptionRequired"
  | "server"

export interface SubscriptionAccount {
  id: string
  provider: ProviderId
  displayName: string
  credentialKeychainKey: string
  createdAt: string // ISO 8601
  lastSuccessAt?: string // ISO 8601
  isEnabled: boolean
  preferssynchronizableKeychain: boolean
  serverAddress?: string
  region?: string
  widgetOrder?: number // 小组件合并与排序显示序号 (可选，从 1 起)
}

export type AccountQuotaState =
  | { type: "idle" }
  | { type: "loading"; previous?: QuotaSnapshot }
  | { type: "loaded"; snapshot: QuotaSnapshot }
  | {
      type: "failed"
      failure: RefreshFailureCode
      detail?: string
      previous?: QuotaSnapshot
    }

export interface ProviderQueryResult {
  snapshot: QuotaSnapshot
  updatedCredential?: ProviderCredentialEnvelope
}

/**
 * 每个独立平台脚本统一导出的额度查询处理函数签名
 */
export type ProviderQuotaHandler = (
  accountID: string,
  envelope: ProviderCredentialEnvelope,
  collectedAt: string
) => Promise<QuotaSnapshot>

export interface ProviderLoginSession {
  provider: ProviderId
  authorizationURL: string
  userCode?: string
  deviceCode?: string
  state?: string
  codeVerifier?: string
  callbackURL?: string
  pollingInterval: number
  expiresAt?: string // ISO 8601
  metadata: Record<string, string>
}

export type ProviderLoginProgress =
  | { status: "pending"; retryAfter: number }
  | { status: "completed"; credential: string }

export interface ProviderMeta {
  id: ProviderId
  displayName: string
  aliases: string[]
  routeCategory: ProviderRouteCategory
  credentialKind: ProviderCredentialKind
  loginMethod: ProviderLoginMethodType
  symbolName: string
  credentialLabel: string
  credentialPrompt: string
  credentialHelp?: string
  requiresGatewayAddress?: boolean
  gatewayDefaultPort?: string
  requiresRegion?: boolean
  regions?: { id: string; label: string }[]
  endpointSummary: string
  authSummary: string
}

export type WidgetProgressStyle = "auto" | "capsule" | "segmented" | "needle" | "pulse"

export type DashboardLanguagePreference = "system" | "zh" | "zh-Hant" | "en"

export interface DashboardSettings {
  languagePreference: DashboardLanguagePreference
  isDemoMode: boolean
  autoRefreshOnLaunch: boolean
  dashboardAnimationsEnabled: boolean
  prefersICloudKeychain: boolean
  groupByRouteCategory: boolean
  protectAccountIdentity: boolean
  widgetPrivacyEnabled?: boolean
  widgetRefreshIntervalMinutes?: number
  widgetProgressStyle: WidgetProgressStyle
  widgetProviderProgressStyles?: Partial<Record<ProviderId, WidgetProgressStyle>>
  widgetQuotaAdaptTransparent?: boolean
  widgetConnectionAdaptTransparent?: boolean
}
