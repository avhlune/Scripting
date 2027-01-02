// ip 小组件数据模型

// 机场订阅卡片数据
export interface SubCardData {
  vps?: boolean
  stale?: boolean
  pace?:'normal'|'fast'|'critical'
  mixedReset?:boolean
  devices?:{name:string;used:number;limit:number;days:number}[]
  issue?:string
  rev?: string
  ok: boolean
  name: string
  usedBytes: number
  totalBytes: number
  remainBytes: number
  pct: number
  todayBytes: number
  dailyBytes: number
  autoDay?: number
  autoAt?: number
  expireAt?: number
  resetLabel?: string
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


// IP 检测卡片数据（与 NetworkInfo.sgmodule 逻辑对齐）
export interface LoonStatus {
  seconds: number
  mode: string
  total: number
  proxy: number
  direct: number
}

export interface IpCardData {
  panel?: { page:string; title:string; alert:string; level:'none'|'warn'|'danger'; peak:string; bars:number[]; checkedAt:string; stale:boolean }
  usageDay?: number
  usageFailed?: boolean
  change?: string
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
  lineType: string
  originTag: string
  // 兼容旧缓存字段
  isNative: string
  isHomeBroadband: string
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
  lineType: "--",
  originTag: "--",
  isNative: "--",
  isHomeBroadband: "--",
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
