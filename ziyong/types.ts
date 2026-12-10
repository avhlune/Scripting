import { Script } from "scripting"

// ============================================================
// 各看板数据模型定义
// ============================================================

// WorkBuddy 独立吉祥物图标
export const WORKBUDDY_ICON_IMAGE = loadIcon(
  "assets/workbuddy-icon.png",
  "assets/workbuddy-icon-dark.png",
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
  serviceId: "workbuddy" | "magpie"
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

// 机场订阅卡片数据
export interface SubCardData {
  ok: boolean
  name: string
  usedBytes: number
  totalBytes: number
  remainBytes: number
  pct: number
  todayBytes: number
  dailyBytes: number
  expireText: string
  nextResetText: string
  daysToReset: number
  resetDay: number
  iconPath: string
  updatedAt: string
}

export const DEFAULT_SUB: SubCardData = {
  ok: false,
  name: "机场订阅",
  usedBytes: 0,
  totalBytes: 0,
  remainBytes: 0,
  pct: 0,
  todayBytes: 0,
  dailyBytes: 0,
  expireText: "",
  nextResetText: "",
  daysToReset: 0,
  resetDay: 0,
  iconPath: "",
  updatedAt: "",
}

export type PuritySource = "ippure" | "ipapi" | "mismatch" | "fallback" | ""
export type PurityLevel = "safe" | "warn" | "orange" | "danger" | "muted"

// IP 检测卡片数据（与 NetworkInfo.sgmodule 逻辑对齐）
export interface IpCardData {
  ok: boolean
  ip: string
  country: string
  city: string
  countryCode: string
  isp: string
  asn: string
  policyName: string
  vpnStatus: string
  vpnOn: boolean
  // 纯净度统一字段
  puritySource: PuritySource
  purityLabel: string
  purityLevel: PurityLevel
  lineType: string
  originTag: string
  // 兼容旧缓存字段
  isNative: string
  isHomeBroadband: string
  riskValue: number
  // 国内直连（中号卡片展示）
  directIp: string
  directPlace: string
  directIsp: string
  // 代理入口（Surge API 可用且与落地不同时展示）
  entranceIp: string
  entrancePlace: string
  entranceIsp: string
  // 提示信息（如 IPPure 出口不同 / Key 无效）
  ippureMismatchIp: string
  note: string
  updatedAt: string
}

export const DEFAULT_IP_DATA: IpCardData = {
  ok: false,
  ip: "--",
  country: "",
  city: "",
  countryCode: "",
  isp: "",
  asn: "",
  policyName: "",
  vpnStatus: "检测中",
  vpnOn: false,
  puritySource: "",
  purityLabel: "--",
  purityLevel: "muted",
  lineType: "--",
  originTag: "--",
  isNative: "--",
  isHomeBroadband: "--",
  riskValue: -1,
  directIp: "",
  directPlace: "",
  directIsp: "",
  entranceIp: "",
  entrancePlace: "",
  entranceIsp: "",
  ippureMismatchIp: "",
  note: "",
  updatedAt: "",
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

// 支持在桌面小组件参数 (Widget.parameter) 中识别的 key 与列表
export const WIDGET_OPTIONS = [
  { id: "calendar", name: "日历", desc: "当月/两周日期 + 农历 / 节日 / 节气", defaultFamily: "systemMedium" },
  { id: "magpie", name: "Magpie", desc: "今日用量看板（总 Tokens / 缓存命中率 / 请求 / 成功率 / 费用）", defaultFamily: "systemSmall" },
  { id: "sub", name: "机场订阅", desc: "已用流量 / 总量 / 剩余 / 重置日看板", defaultFamily: "systemSmall" },
  { id: "workbuddy", name: "WorkBuddy", desc: "账号池积分剩余看板（合计积分 / 总额度百分比 / 账号数）", defaultFamily: "systemSmall" },
  { id: "ip", name: "IP 检测", desc: "支持小号/中号：真实落地、国内直连、Surge 策略名、IPPure / ipapi.is 纯净度", defaultFamily: "systemSmall" },
]
