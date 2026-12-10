import { Script } from "scripting"

// ============================================================
// 各看板数据模型定义（预留接入接口，当前内置标准 Mock 数据）
// ============================================================

// 官方 DeepSeek 蓝色小鲸鱼矢量 SVG（64x64）

// 官方 CPA-Manager-Plus 矢量六边形棱镜 Logo SVG

// Quantumult X 官方三色风车图标（来自 App Store 官方图标资源）

// Loon 官方热气球图标

// 中国联通官方红色中国结图标

// 中国移动官方蓝色双环图标

// qBittorrent 官方图标

// WorkBuddy 独立吉祥物图标
export const WORKBUDDY_ICON_IMAGE = loadIcon("assets/workbuddy-icon.png", "assets/workbuddy-icon-dark.png")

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


// 默认内置的精美 Mock 数据，与截图完全对齐


export const DEFAULT_WORKBUDDY: MetricBalanceData = {
  serviceId: "workbuddy",
  brandTitle: "WorkBuddy",
  iconImage: WORKBUDDY_ICON_IMAGE,
  wordmarkImage: loadIcon("assets/workbuddy.png", "assets/workbuddy-dark.png"),
  statusText: "就绪",
  mainLabel: "积分剩余（开启）",
  mainValue: "0",
  progressPct: 0,
  subLabel1: "已签",
  subValue1: "--",
  subLabel2: "已用",
  subValue2: "--",
  footerLeft: "未配置",
  updatedAt: new Date().toISOString(),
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

// IP 检测卡片数据（集成自 ip-check）
export interface IpCardData {
  ok: boolean
  ip: string
  country: string
  city: string
  countryCode: string
  isp: string
  vpnStatus: string
  vpnOn: boolean
  isNative: string
  isHomeBroadband: string
  riskValue: number
  /** 分流入口（国内探针）与落地出口的归属国家 */
  entranceCountry: string
  landingCountry: string
  updatedAt: string
}

export const DEFAULT_IP_DATA: IpCardData = {
  ok: false,
  ip: "--",
  country: "",
  city: "",
  countryCode: "",
  isp: "",
  vpnStatus: "检测中",
  vpnOn: false,
  isNative: "--",
  isHomeBroadband: "--",
  riskValue: 0,
  entranceCountry: "",
  landingCountry: "",
  updatedAt: "",
}

// Magpie 账号池积分看板：数据来自 Magpie 网关的 /api/usage/quotas（WorkBuddy 账号合计）
// serviceId 沿用 workbuddy 以继承绿色主色与 WorkBuddy 图标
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
  { id: "calendar", name: "日历", desc: "两周日期 + 农历 / 节日 / 节气", defaultFamily: "systemMedium" },
  { id: "magpie", name: "Magpie", desc: "今日用量看板（总 Tokens / 缓存命中率 / 请求 / 成功率 / 费用 / 供应商数）", defaultFamily: "systemSmall" },
  { id: "sub", name: "机场订阅", desc: "已用流量 / 总量 / 剩余 / 重置日看板", defaultFamily: "systemSmall" },
  { id: "workbuddy", name: "WorkBuddy", desc: "账号池积分剩余看板（合计积分 / 总额度百分比 / 账号数）", defaultFamily: "systemSmall" },
  { id: "ip", name: "IP 检测", desc: "出口 IP / 归属地 / VPN 状态 / 风险值看板", defaultFamily: "systemSmall" },
]
