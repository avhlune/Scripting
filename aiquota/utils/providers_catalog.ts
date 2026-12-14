import {
  ProviderId,
  ProviderMeta,
  ProviderRouteCategory,
} from "../models/types"

import { getDashboardLanguage, localize } from "./localization"

export const PROVIDERS_CATALOG: ProviderMeta[] = [
  {
    id: "newAPI",
    displayName: "New API",
    aliases: ["newapi", "oneapi", "voapi", "中转站"],
    routeCategory: "gateway",
    credentialKind: "apiKey",
    loginMethod: "apiKey",
    symbolName: "externaldrive.connected.to.line.below.fill",
    credentialLabel: "网关凭证 (支持 Token 或 UserID:AccessToken)",
    credentialPrompt: "粘贴 sk-... 或 user_id:system_token",
    credentialHelp:
      "sk- 令牌优先查询 /api/usage/token/，不支持时回退 /v1/dashboard/billing/*；或按 user_id:system_token 查询 /api/user/self 账户余额；内部 quota 折算单位可在下方配置",
    requiresGatewayAddress: true,
    gatewayDefaultPort: "3000",
    endpointSummary:
      "GET {baseURL}/api/usage/token/（404 回退 /v1/dashboard/billing/*）或 /api/user/self",
    authSummary: "Bearer Token + 可选 New-Api-User 请求头",
  },
  {
    id: "alibabaTokenPlan",
    displayName: "阿里百炼 Token Plan",
    aliases: ["alibaba", "aliyun", "阿里云", "百炼", "bailian", "token plan"],
    routeCategory: "direct_api",
    credentialKind: "apiKey",
    loginMethod: "apiKey",
    symbolName: "cloud.fill",
    credentialLabel: "控制台 CLI token（手动模式）",
    credentialPrompt: "粘贴 bl auth login 得到的 CLI token",
    credentialHelp: "默认使用 AccessKey ID + Secret 自动换取 CLI token；仅在无法提供 AccessKey 时使用手动 token",
    requiresRegion: true,
    regions: [
      { id: "cn-beijing", label: "中国内地 (北京 cn-beijing)" },
      { id: "ap-southeast-1", label: "国际 (新加坡 ap-southeast-1)" },
    ],
    endpointSummary: "GenerateCLIAccessToken → POST bailian-cs.console.aliyun.com/cli/api.json (tokenplan usage)",
    authSummary: "ACS3-HMAC-SHA256 签名换取 CLI token + Bearer 控制台网关",
  },
  {
    id: "kiro",
    displayName: "Kiro",
    aliases: ["kiro", "aws kiro"],
    routeCategory: "device_oauth",
    credentialKind: "oauth",
    loginMethod: "deviceCode",
    symbolName: "k.circle.fill",
    credentialLabel: "Kiro 授权凭据",
    credentialPrompt: "使用 Google / GitHub 设备码登录",
    endpointSummary: "POST https://management.us-east-1.kiro.dev/ (GetUsageLimits)",
    authSummary: "Kiro 社交设备码（Google / GitHub）+ refreshToken 自动续期",
  },
  {
    id: "sub2api",
    displayName: "sub2api",
    aliases: ["sub2api", "订阅转api"],
    routeCategory: "gateway",
    credentialKind: "apiKey",
    loginMethod: "apiKey",
    symbolName: "arrow.left.arrow.right.square.fill",
    credentialLabel: "sub2api 令牌",
    credentialPrompt: "粘贴 sub2api 密钥",
    requiresGatewayAddress: true,
    gatewayDefaultPort: "8080",
    endpointSummary: "GET {baseURL}/v1/usage (quota_limited / unrestricted)",
    authSummary: "Bearer Token + x-api-key 双重兼容头",
  },
  {
    id: "sub2apiUser",
    displayName: "sub2api 站点",
    aliases: ["sub2apiuser", "sub2api 站长", "sub2api 站长账号", "sub2api 账号", "站长账号", "站长模式"],
    routeCategory: "gateway",
    credentialKind: "session",
    loginMethod: "password",
    symbolName: "arrow.left.arrow.right.square.fill",
    credentialLabel: "站长账号邮箱 + 密码",
    credentialPrompt: "输入站长账号邮箱与密码（JWT 自动续期）",
    credentialHelp:
      "使用 sub2api 站点的站长账号邮箱 + 密码登录：脚本换取 JWT 并自动续期（密码仅保存在系统钥匙串）；面板可按密钥筛选查看每个密钥的用量与额度",
    requiresGatewayAddress: true,
    gatewayDefaultPort: "8080",
    endpointSummary:
      "POST /api/v1/auth/login + /api/v1/auth/refresh → 钱包余额 + 今日 token/费用 + /api/v1/keys 密钥列表",
    authSummary: "邮箱 + 密码登录换取 JWT（Bearer），到期前 10 分钟自动续期，失败回退重登",
  },
  {
    id: "codex",
    displayName: "Codex",
    aliases: ["codex", "chatgpt", "openai codex"],
    routeCategory: "device_oauth",
    credentialKind: "oauth",
    loginMethod: "deviceCode",
    symbolName: "sparkles",
    credentialLabel: "OpenAI 授权凭据",
    credentialPrompt: "推荐使用设备码登录，或手动输入 Access Token",
    endpointSummary: "GET https://chatgpt.com/backend-api/wham/usage",
    authSummary: "OpenAI 设备码授权（系统浏览器）+ refresh_token 自动续期",
  },
]

const PROVIDER_MAP = new Map<ProviderId, ProviderMeta>(
  PROVIDERS_CATALOG.map((item) => [item.id, item])
)

export function getProviderMeta(id: ProviderId): ProviderMeta {
  const found = PROVIDER_MAP.get(id)
  if (found) return found
  return {
    id,
    displayName: id,
    aliases: [id.toLowerCase()],
    routeCategory: "direct_api",
    credentialKind: "apiKey",
    loginMethod: "apiKey",
    symbolName: "cpu",
    credentialLabel: "API Key",
    credentialPrompt: "粘贴凭证",
    endpointSummary: "HTTPS API",
    authSummary: "Bearer Token",
  }
}

export function localizeAccountName(provider: ProviderId, name: string): string {
  const defaultName = getProviderMeta(provider).displayName
  if (name === defaultName) return localize(defaultName)
  if (name.startsWith(`${defaultName} (`) && name.endsWith(")")) {
    return localize(defaultName) + name.slice(defaultName.length)
  }
  return name
}

export function searchProviders(
  query: string,
  routeFilter?: ProviderRouteCategory | "all"
): ProviderMeta[] {
  const normalized = query.trim().toLowerCase()
  const traditional = getDashboardLanguage() === "zh-Hant"
  return PROVIDERS_CATALOG.filter((item) => {
    if (
      routeFilter &&
      routeFilter !== "all" &&
      item.routeCategory !== routeFilter
    ) {
      return false
    }
    if (!normalized) return true
    if (item.displayName.toLowerCase().includes(normalized)) return true
    if (localize(item.displayName).toLowerCase().includes(normalized)) return true
    if (item.id.toLowerCase().includes(normalized)) return true
    if (item.endpointSummary.toLowerCase().includes(normalized)) return true
    if (localize(item.endpointSummary).toLowerCase().includes(normalized)) return true
    if (localize(item.authSummary).toLowerCase().includes(normalized)) return true
    return item.aliases.some((alias) =>
      alias.toLowerCase().includes(normalized) ||
      (traditional && localize(alias).toLowerCase().includes(normalized))
    )
  }).sort((a, b) => traditional
    ? a.displayName.localeCompare(b.displayName, "en")
    : localize(a.displayName).localeCompare(localize(b.displayName), "en"))
}

const PINYIN_FIRST_LETTERS: Record<string, string> = {
  智: "Z",
  火: "H",
  阿: "A",
  小: "X",
  百: "B",
  腾: "T",
  微: "W",
  商: "S",
  月: "Y",
  阶: "J",
  零: "L",
  幻: "H",
  文: "W",
  昆: "K",
}

export function groupProvidersAlphabetically(
  providers: ProviderMeta[]
): { letter: string; items: ProviderMeta[] }[] {
  const language = getDashboardLanguage()
  const label = (provider: ProviderMeta) => language === "zh-Hant" ? provider.displayName : localize(provider.displayName)
  const buckets = new Map<string, ProviderMeta[]>()
  for (const provider of providers) {
    const rawChar = label(provider).trim().charAt(0)
    const upper = rawChar.toUpperCase()
    const mapped = PINYIN_FIRST_LETTERS[rawChar] ?? upper
    const letter = /^[A-Z]$/.test(mapped) ? mapped : "#"
    const list = buckets.get(letter) ?? []
    list.push(provider)
    buckets.set(letter, list)
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => {
      if (a === "#") return 1
      if (b === "#") return -1
      return a.localeCompare(b)
    })
    .map(([letter, items]) => ({
      letter,
      items: items.sort((a, b) =>
        label(a).localeCompare(label(b), language === "zh-Hant" ? "zh" : language)
      ),
    }))
}
