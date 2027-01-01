import { Script } from "scripting"

// ============================================================
// 各看板数据模型定义
// ============================================================

export const GPT_ICON_IMAGE = loadIcon("assets/gpt-icon.png")

// WorkBuddy 独立吉祥物图标
export const WORKBUDDY_ICON_IMAGE = loadIcon(
  "assets/workbuddy-icon.png",
  "assets/workbuddy-icon-dark.png",
)

// 商汤小浣熊图标
export const RACCOON_ICON_IMAGE = loadIcon(
  "assets/raccoon-icon.png",
  "assets/raccoon-icon-dark.png",
)

function loadIcon(relLight: string, relDark?: string) {
  try {
    const base = Script.directory
    const light = (globalThis as any).UIImage?.fromFile(`${base}/${relLight}`)
    const dark = relDark ? (globalThis as any).UIImage?.fromFile(`${base}/${relDark}`) : light
    if (light && dark) return { light, dark }
    return light || null
  } catch {
    return null
  }
}

export interface MetricBalanceData {
  serviceId: "workbuddy" | "magpie" | "raccoon"
  brandTitle: string
  brandTitleColor?: any
  wordmarkImage?: any
  iconName?: string
  iconColor?: any
  iconImage?: any
  svgCode?: string
  statusText: string
  mainLabel: string
  mainValue: string
  prefix?: string
  costStr?: string
  progressPct: number
  subLabel1: string
  subValue1: string
  subLabel2: string
  subValue2: string
  footerLeft: string
  updatedAt: string
}

// Magpie 账号池积分看板：数据来自 Magpie 网关的 /api/usage/quotas（WorkBuddy 账号合计）
export const DEFAULT_MAGPIE_WORKBUDDY: MetricBalanceData = {
  serviceId: "workbuddy",
  brandTitle: "WorkBuddy",
  iconImage: WORKBUDDY_ICON_IMAGE,
  statusText: "就绪",
  mainLabel: "积分剩余",
  mainValue: "--",
  progressPct: 0,
  subLabel1: "账号",
  subValue1: "--",
  subLabel2: "已用",
  subValue2: "--",
  footerLeft: "Magpie 网关",
  updatedAt: new Date().toISOString(),
}

// 商汤小浣熊积分看板：数据来自 Magpie 网关的 /api/usage/quotas（raccoon 账号合计）
export const DEFAULT_RACCOON: MetricBalanceData = {
  serviceId: "raccoon",
  brandTitle: "小浣熊",
  iconImage: RACCOON_ICON_IMAGE,
  statusText: "就绪",
  mainLabel: "积分剩余",
  mainValue: "--",
  progressPct: 0,
  subLabel1: "账号",
  subValue1: "--",
  subLabel2: "已用",
  subValue2: "--",
  footerLeft: "Magpie 网关",
  updatedAt: new Date().toISOString(),
}

// Magpie API 网关今日用量看板 —— 用户自行填写管理台链接，凭据只存本机 Keychain
export const DEFAULT_MAGPIE: MetricBalanceData = {
  serviceId: "magpie",
  brandTitle: "Magpie",
  iconName: "bird.fill",
  iconColor: "#8B5CF6",
  statusText: "未配置",
  mainLabel: "今日 Tokens",
  mainValue: "--",
  prefix: "",
  progressPct: 0,
  subLabel1: "请求",
  subValue1: "--",
  subLabel2: "成功率",
  subValue2: "--",
  footerLeft: "未连接网关",
  updatedAt: new Date().toISOString(),
}

// 支持在桌面小组件参数 (Widget.parameter) 中识别的 key 与列表（均支持小号 / 中号）
export const WIDGET_OPTIONS = [
  { id: "magpie", name: "Magpie", desc: "今日 Tokens、缓存命中率、请求数、成功率与费用", defaultFamily: "systemMedium" },
  { id: "gpt", name: "GPT", desc: "Plus 和 Team 的 5 小时、周剩余额度与重置时间", defaultFamily: "systemMedium" },
  { id: "workbuddy", name: "WorkBuddy", desc: "账号池剩余积分、今日消耗、已用与启用数", defaultFamily: "systemSmall" },
  { id: "raccoon", name: "小浣熊", desc: "商汤小浣熊积分剩余、今日消耗、已用与启用数", defaultFamily: "systemSmall" },
]
