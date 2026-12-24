// ip 小组件数据模型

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
export interface LoonStatus {
  seconds: number
  mode: string
  total: number
  proxy: number
  direct: number
}

export interface IpCardData {
  delayMs?: number
  loon?: LoonStatus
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
  // 国内直连 IP（仅后台用于分流/直连判定，不再在卡片上展示）
  directIp: string
  // 代理入口（中号卡片左栏展示）
  entranceIp: string
  entranceCountry: string
  entranceCountryCode: string
  entrancePlace: string
  entranceIsp: string
  entranceAsn: string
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
  entranceIp: "",
  entranceCountry: "",
  entranceCountryCode: "",
  entrancePlace: "",
  entranceIsp: "",
  entranceAsn: "",
  ippureMismatchIp: "",
  note: "",
  updatedAt: "",
}
