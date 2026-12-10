// ============================================================
// IP 探测与纯净度解析层（与 NetworkInfo.sgmodule 逻辑完全对齐）
//   1. 真实落地：ip-api.com（含 hosting/proxy/mobile/as 中文地区）
//   2. 国内直连：myip4.ipip.net/json（纯 IPv4，失败降级 speedtest.cn）
//   3. 纯净度主源：my.ippure.com/v1/info + RIPEstat ASN 持有者（30 天缓存）
//   4. 纯净度互补：当 IPPure 出口与真实落地不同（或超时）且配置了 ipapi.is Key，
//      用 Authorization: Bearer <key> 查询 api.ipapi.is/?q=<落地IP>（同 IP 缓存 10 分钟）
// ============================================================
import { fetch, Device } from "scripting"
import type { PurityLevel } from "./types"

const DIRECT_URL = "https://myip4.ipip.net/json"
const SPEEDTEST_IP_URL = "https://api-v3.speedtest.cn/ip"
const IPAPI_FIELDS = "status,country,countryCode,regionName,city,isp,org,as,hosting,proxy,mobile,query"
const IPPURE_URL = "https://my.ippure.com/v1/info"
const IPAPI_IS_URL = "https://api.ipapi.is/?q="
const ASN_URL = "https://stat.ripe.net/data/as-overview/data.json?resource=AS"

const ASN_TTL = 30 * 24 * 3600 * 1000
const ASN_RETRY = 3600 * 1000
const IPAPI_IS_TTL = 10 * 60 * 1000
const IPAPI_IS_CACHE_KEY = "dashboard_kit_ipapi_is_cache_v1"
const IPAPI_IS_CACHE_FILE =
  FileManager.appGroupDocumentsDirectory + "/dashboard_kit_ipapi_is_cache.json"

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

export interface IpApiInfo {
  ip: string
  country: string
  countryCode: string
  regionName: string
  city: string
  isp: string
  org: string
  asn: string
  hosting: boolean
  proxy: boolean
  mobile: boolean
}

export interface DirectInfo {
  ip: string
  countryCode: string
  place: string
  isp: string
}

export interface IpPureInfo {
  ip: string
  isV6: boolean
  score: number | null
  bandName: string
  bandLevel: PurityLevel
  asnNum: number
  asn: string
  org: string
  country: string
  countryCode: string
  city: string
  residential: boolean | null
  broadcast: boolean | null
  error?: string
}

export interface IpapiIsInfo {
  ip: string
  isDatacenter: boolean
  isVpn: boolean
  isProxy: boolean
  isTor: boolean
  isAbuser: boolean
  isMobile: boolean
  companyType: string
  asnType: string
  companyScore: string
  asnScore: string
  org: string
  asn: string
  error?: string
}

// IPPure 官网 6 档映射
const IPPURE_BANDS: { max: number; name: string; level: PurityLevel }[] = [
  { max: 15, name: "极度纯净", level: "safe" },
  { max: 25, name: "纯净", level: "safe" },
  { max: 40, name: "中性", level: "safe" },
  { max: 50, name: "轻度风险", level: "warn" },
  { max: 70, name: "中度风险", level: "orange" },
  { max: 100, name: "极度风险", level: "danger" },
]

// ipapi.is abuser_score 分级映射
const IPAPI_RISK_LEVELS: Record<string, { rank: number; name: string; level: PurityLevel }> = {
  "very low": { rank: 1, name: "极低风险", level: "safe" },
  low: { rank: 2, name: "低风险", level: "safe" },
  elevated: { rank: 3, name: "轻度风险", level: "warn" },
  high: { rank: 4, name: "高风险", level: "orange" },
  "very high": { rank: 5, name: "极高风险", level: "danger" },
}

const IPAPI_TYPE_ZH: Record<string, string> = {
  hosting: "机房",
  isp: "家宽",
  business: "商宽",
  education: "教育网",
  government: "政府",
  banking: "金融",
}

const COUNTRY_ZH: Record<string, string> = {
  HK: "香港", MO: "澳门", TW: "台湾", CN: "中国", JP: "日本", KR: "韩国", SG: "新加坡", MY: "马来西亚",
  TH: "泰国", VN: "越南", PH: "菲律宾", ID: "印尼", IN: "印度", AU: "澳大利亚", NZ: "新西兰", US: "美国",
  CA: "加拿大", MX: "墨西哥", BR: "巴西", AR: "阿根廷", CL: "智利", GB: "英国", IE: "爱尔兰", DE: "德国",
  FR: "法国", NL: "荷兰", BE: "比利时", LU: "卢森堡", CH: "瑞士", AT: "奥地利", IT: "意大利", ES: "西班牙",
  PT: "葡萄牙", SE: "瑞典", NO: "挪威", DK: "丹麦", FI: "芬兰", PL: "波兰", CZ: "捷克", RO: "罗马尼亚",
  BG: "保加利亚", HU: "匈牙利", GR: "希腊", UA: "乌克兰", TR: "土耳其", IL: "以色列", AE: "阿联酋",
  SA: "沙特", QA: "卡塔尔", ZA: "南非", EG: "埃及", NG: "尼日利亚", KZ: "哈萨克斯坦", RU: "俄罗斯",
  PK: "巴基斯坦", BD: "孟加拉",
}

const CN_ISP_MAP: Record<string, string> = {
  电信: "中国电信",
  联通: "中国联通",
  移动: "中国移动",
  广电: "中国广电",
  铁通: "中国铁通",
  教育网: "中国教育网",
}

const CITY_ZH: Record<string, string> = {
  "kwai chung": "葵涌", "tseung kwan o": "将军澳", jordan: "佐敦", central: "中环",
  "tsim sha tsui": "尖沙咀", "mong kok": "旺角", "causeway bay": "铜锣湾", "wan chai": "湾仔",
  "sha tin": "沙田", kowloon: "九龙", "hong kong": "香港", aberdeen: "香港仔",
  "yau ma tei": "油麻地", "sham shui po": "深水埗", "kwun tong": "观塘", "tai po": "大埔",
  "tsuen wan": "荃湾", "tuen mun": "屯门", "yuen long": "元朗", "mantin heights": "何文田",
  taipei: "台北", "taipei city": "台北", "new taipei": "新北", taoyuan: "桃园",
  taichung: "台中", tainan: "台南", kaohsiung: "高雄", hsinchu: "新竹",
  tokyo: "东京", osaka: "大阪", nagoya: "名古屋", yokohama: "横滨", fukuoka: "福冈",
  sapporo: "札幌", kyoto: "京都", kobe: "神户", chiba: "千叶",
  singapore: "新加坡", jurong: "裕廊", woodlands: "兀兰", tampines: "淡滨尼",
  "los angeles": "洛杉矶", "san jose": "圣何塞", "san francisco": "旧金山",
  "new york": "纽约", seattle: "西雅图", chicago: "芝加哥", dallas: "达拉斯",
  miami: "迈阿密", ashburn: "阿什本", phoenix: "凤凰城", atlanta: "亚特兰大",
  denver: "丹佛", portland: "波特兰", "san diego": "圣迭戈", houston: "休斯顿",
  boston: "波士顿", washington: "华盛顿", "las vegas": "拉斯维加斯", fremont: "弗里蒙特",
  seoul: "首尔", busan: "釜山", incheon: "仁川",
}

/** 带硬超时与定时器清理的 fetch：防止任何慢请求拖死小组件 */
export async function fetchWithTimeout(url: string, opts: any = {}, ms = 4000): Promise<any> {
  let timer: any = null
  const merged = {
    ...opts,
    timeout: Math.max(1, Math.ceil(ms / 1000)),
  }
  try {
    return await Promise.race([
      fetch(url, merged),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms)
      }),
    ])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

function readJsonStore(key: string, filePath?: string): any {
  try {
    const v = Storage.get<any>(key, { shared: true }) || Storage.get<any>(key)
    if (v && typeof v === "object") return v
  } catch {}
  if (filePath) {
    try {
      if (FileManager.existsSync(filePath)) {
        const raw = FileManager.readAsStringSync(filePath)
        if (raw) return JSON.parse(raw)
      }
    } catch {}
  }
  return null
}

function writeJsonStore(key: string, value: any, filePath?: string) {
  try {
    Storage.set(key, value, { shared: true })
    Storage.set(key, value)
  } catch {}
  if (filePath) {
    try {
      FileManager.writeAsStringSync(filePath, JSON.stringify(value))
    } catch {}
  }
}

export function extractASN(asField: string): string {
  const m = String(asField || "").match(/AS\d+/i)
  return m ? m[0].toUpperCase() : ""
}

function normalizeCnIsp(isp: string): string {
  const text = String(isp || "").trim()
  if (!text) return ""
  return CN_ISP_MAP[text] || text
}

function cleanCnPart(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^(中国|香港特别行政区|澳门特别行政区)\s*/, "")
    .replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$/, "")
    .trim()
}

export function shortCountry(countryCode: string, country?: string): string {
  let cc = String(countryCode || "").trim().toUpperCase()
  const raw = String(country || "").trim()
  if (raw.includes("台湾") && cc === "CN") cc = "TW"
  if (COUNTRY_ZH[cc]) return COUNTRY_ZH[cc]
  return raw || cc || "--"
}

export function shortCity(city: string, countryName?: string, regionName?: string): string {
  let raw = String(city || "").trim()
  if (!raw && regionName) raw = String(regionName).trim()
  if (!raw) return ""
  raw = raw.split(/\s+or\s+/i)[0].trim()
  const zh = CITY_ZH[raw.toLowerCase()] || raw
  if (countryName && (zh === countryName || zh.toLowerCase() === countryName.toLowerCase())) {
    return ""
  }
  return zh
}

export function shortIsp(isp: string, org?: string): string {
  const raw = String(isp || org || "").trim()
  if (!raw) return "--"
  if (/China Telecom|中国电信|Chinanet/i.test(raw)) return "中国电信"
  if (/China Unicom|中国联通/i.test(raw)) return "中国联通"
  if (/China Mobile|中国移动/i.test(raw)) return "中国移动"
  if (/China Broadcasting|中国广电/i.test(raw)) return "中国广电"
  return raw
}

export function maskIP(ip: string): string {
  const text = String(ip || "").trim()
  if (!text || text === "--") return text
  if (text.includes(":")) {
    const parts = text.split(":").filter(Boolean)
    return parts.length >= 3 ? `${parts[0]}:${parts[1]}:••:${parts[parts.length - 1]}` : text
  }
  const parts = text.split(".")
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.••.${parts[3]}` : text
}

export function flagEmoji(code: string): string {
  const cc = (code || "").trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(cc)) return ""
  const base = 0x1f1e6
  return String.fromCodePoint(base + cc.charCodeAt(0) - 65, base + cc.charCodeAt(1) - 65)
}

/** 查询 ip-api.com（空参数查真实落地，传 IP 查入口归属） */
export async function fetchIpApi(ip = "", timeoutMs = 4000): Promise<IpApiInfo | null> {
  const path = ip ? `/${encodeURIComponent(ip)}` : ""
  const url = `http://ip-api.com/json${path}?lang=zh-CN&fields=${IPAPI_FIELDS}`
  try {
    const res: any = await fetchWithTimeout(
      url,
      {
        allowInsecureRequest: true,
        headers: { "User-Agent": MOBILE_UA, Accept: "application/json" },
      },
      timeoutMs,
    )
    if (!res || !res.ok) return null
    const d: any = await res.json().catch(() => null)
    if (!d || d.status !== "success" || !d.query) return null
    let cc = String(d.countryCode || "").trim().toUpperCase()
    const countryStr = String(d.country || "").trim()
    if (countryStr.includes("台湾") && cc === "CN") cc = "TW"
    return {
      ip: String(d.query).trim(),
      country: countryStr,
      countryCode: cc,
      regionName: String(d.regionName || "").trim(),
      city: String(d.city || "").trim(),
      isp: String(d.isp || d.org || "").trim(),
      org: String(d.org || d.isp || "").trim(),
      asn: extractASN(String(d.as || "")),
      hosting: Boolean(d.hosting),
      proxy: Boolean(d.proxy),
      mobile: Boolean(d.mobile),
    }
  } catch {
    return null
  }
}

/** 用 speedtest.cn 查询国内本机或国内入口 IP 精准归属 */
export async function fetchSpeedtestIp(ip = "", timeoutMs = 2600): Promise<DirectInfo | null> {
  const url = ip ? `${SPEEDTEST_IP_URL}?ip=${encodeURIComponent(ip)}` : SPEEDTEST_IP_URL
  try {
    const res: any = await fetchWithTimeout(
      url,
      { headers: { "User-Agent": MOBILE_UA, Accept: "application/json" } },
      timeoutMs,
    )
    if (!res || !res.ok) return null
    const json: any = await res.json().catch(() => null)
    const data = json && json.data
    if (!data || (!ip && !data.ip)) return null
    const cc = String(data.countryCode || "CN").trim().toUpperCase()
    const prov = cleanCnPart(data.province || "")
    const city = cleanCnPart(data.city || "")
    const parts = [prov, city && city !== prov ? city : ""].filter(Boolean)
    return {
      ip: ip || String(data.ip).trim(),
      countryCode: cc,
      place: parts.join(" ") || shortCountry(cc, data.country),
      isp: normalizeCnIsp(data.operator || data.isp || ""),
    }
  } catch {
    return null
  }
}

/** 国内直连 IPv4：优先纯 IPv4 的 myip4.ipip.net/json，失败降级 speedtest.cn */
export async function fetchDirectInfo(): Promise<DirectInfo | null> {
  try {
    const res: any = await fetchWithTimeout(
      DIRECT_URL,
      { headers: { Accept: "application/json" } },
      2800,
    )
    if (res && res.ok) {
      const json: any = await res.json().catch(() => null)
      const data = json && json.data
      if (data && data.ip) {
        const loc = Array.isArray(data.location) ? data.location : []
        const country = String(loc[0] || "").trim()
        const prov = cleanCnPart(String(loc[1] || ""))
        const city = cleanCnPart(String(loc[2] || ""))
        const rawIsp = String(loc[4] || loc[3] || "").trim()
        const cc = country === "中国" || !country ? "CN" : ""
        const parts = [prov, city && city !== prov ? city : ""].filter(Boolean)
        return {
          ip: String(data.ip).trim(),
          countryCode: cc,
          place: parts.join(" ") || country,
          isp: normalizeCnIsp(rawIsp),
        }
      }
    }
  } catch {}
  return await fetchSpeedtestIp("", 2600)
}

/** 查询 IPPure 纯净度 */
export async function fetchIppure(timeoutMs = 3800): Promise<IpPureInfo> {
  try {
    const res: any = await fetchWithTimeout(
      IPPURE_URL,
      { headers: { "User-Agent": MOBILE_UA, Accept: "application/json" } },
      timeoutMs,
    )
    if (!res) return emptyIppureError("连接失败")
    if (res.status === 429) return emptyIppureError("请求频繁")
    if (res.status === 403) return emptyIppureError("请求被拒")
    if (!res.ok) return emptyIppureError(`HTTP ${res.status}`)

    const data: any = await res.json().catch(() => null)
    if (!data || !data.ip) return emptyIppureError("无返回数据")

    const ip = String(data.ip).trim()
    const rawScore = data.fraudScore
    const numScore =
      rawScore !== null && rawScore !== undefined && rawScore !== "" && Number.isFinite(Number(rawScore))
        ? Math.min(100, Math.max(0, Number(rawScore)))
        : null
    const band =
      numScore === null
        ? null
        : IPPURE_BANDS.find((b) => Math.round(numScore) <= b.max) ||
          IPPURE_BANDS[IPPURE_BANDS.length - 1]
    const asnNum = Number(data.asn) > 0 ? Number(data.asn) : 0
    return {
      ip,
      isV6: ip.includes(":"),
      score: numScore,
      bandName: band ? band.name : "",
      bandLevel: band ? band.level : "muted",
      asnNum,
      asn: asnNum > 0 ? `AS${asnNum}` : "",
      org: String(data.asOrganization || "").trim(),
      country: String(data.country || "").trim(),
      countryCode: String(data.countryCode || "").trim().toUpperCase(),
      city: String(data.city || data.region || "").trim(),
      residential: typeof data.isResidential === "boolean" ? data.isResidential : null,
      broadcast: typeof data.isBroadcast === "boolean" ? data.isBroadcast : null,
    }
  } catch (e: any) {
    const msg = String(e?.message || e || "")
    return emptyIppureError(/timeout/i.test(msg) ? "超时" : "连接失败")
  }
}

function emptyIppureError(error: string): IpPureInfo {
  return {
    ip: "",
    isV6: false,
    score: null,
    bandName: "",
    bandLevel: "muted",
    asnNum: 0,
    asn: "",
    org: "",
    country: "",
    countryCode: "",
    city: "",
    residential: null,
    broadcast: null,
    error,
  }
}

function cleanHolderName(holder: string): string {
  const text = String(holder || "").replace(/\s+/g, " ").trim()
  if (!text) return ""
  const dash = text.indexOf(" - ")
  if (dash > 0) return text.slice(dash + 3).trim()
  const parts = text.match(/^([A-Z0-9][A-Z0-9_-]*) (.+)$/)
  const rest = parts ? parts[2] : ""
  const name =
    rest && (/[a-z]/.test(rest) || rest.toUpperCase().includes(parts![1])) ? rest : text
  return /\d\s*,|^No\.?\s*\d/i.test(name) ? "" : name
}

/** RIPEstat ASN 持有者查询（30 天缓存，解决 IPPure 返回 Private Customer） */
export async function fetchAsHolder(asnNum: number): Promise<string> {
  if (!(asnNum > 0)) return ""
  const key = `ippure_as_holder_${asnNum}`
  const now = Date.now()
  const cached = readJsonStore(key)
  const known = cached && typeof cached === "object" ? String(cached.name || "") : ""
  if (cached && now - Number(cached.ts || 0) < (cached.failed ? ASN_RETRY : ASN_TTL)) {
    return known
  }
  try {
    const res: any = await fetchWithTimeout(
      ASN_URL + asnNum,
      { headers: { Accept: "application/json" } },
      2200,
    )
    const holder = res && res.ok ? (await res.json().catch(() => null))?.data : null
    if (!holder) {
      writeJsonStore(key, { name: known, ts: now, failed: true })
      return known
    }
    const name = cleanHolderName(holder.holder || "")
    writeJsonStore(key, { name, ts: now })
    return name
  } catch {
    writeJsonStore(key, { name: known, ts: now, failed: true })
    return known
  }
}

/** ipapi.is 按指定 IP 补查（Authorization: Bearer，同 IP 缓存 10 分钟） */
export async function fetchIpapiIs(
  ip: string,
  apiKey: string,
  skipCache = false,
): Promise<IpapiIsInfo | null> {
  const key = String(apiKey || "").trim()
  if (!ip || !key) return null

  const now = Date.now()
  if (!skipCache) {
    const cached = readJsonStore(IPAPI_IS_CACHE_KEY, IPAPI_IS_CACHE_FILE)
    if (cached && cached.ip === ip && cached.data && now - Number(cached.ts || 0) < IPAPI_IS_TTL) {
      return cached.data as IpapiIsInfo
    }
  }

  try {
    const res: any = await fetchWithTimeout(
      `${IPAPI_IS_URL}${encodeURIComponent(ip)}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${key}`,
        },
      },
      3800,
    )
    if (!res) return emptyIpapiError(ip, "连接失败")
    if (res.status === 401 || res.status === 403) return emptyIpapiError(ip, "Key 无效")
    if (res.status === 429) return emptyIpapiError(ip, "额度已满")
    if (!res.ok) return emptyIpapiError(ip, `HTTP ${res.status}`)

    const data: any = await res.json().catch(() => null)
    if (!data || typeof data !== "object") return emptyIpapiError(ip, "无返回数据")
    if (data.error) return emptyIpapiError(ip, String(data.error).slice(0, 28))
    if (typeof data.is_datacenter === "undefined" && typeof data.is_vpn === "undefined") {
      return emptyIpapiError(ip, "Key 未生效")
    }

    const company = data.company && typeof data.company === "object" ? data.company : null
    const asnObj = data.asn && typeof data.asn === "object" ? data.asn : null
    const parsed: IpapiIsInfo = {
      ip: String(data.ip || ip).trim(),
      isDatacenter: Boolean(data.is_datacenter),
      isVpn: Boolean(data.is_vpn),
      isProxy: Boolean(data.is_proxy),
      isTor: Boolean(data.is_tor),
      isAbuser: Boolean(data.is_abuser),
      isMobile: Boolean(data.is_mobile),
      companyType: company?.type ? String(company.type).toLowerCase() : "",
      asnType: asnObj?.type ? String(asnObj.type).toLowerCase() : "",
      companyScore: company?.abuser_score ? String(company.abuser_score) : "",
      asnScore: asnObj?.abuser_score ? String(asnObj.abuser_score) : "",
      org: String(company?.name || asnObj?.org || "").trim(),
      asn: asnObj && Number(asnObj.asn) > 0 ? `AS${Number(asnObj.asn)}` : "",
    }
    writeJsonStore(IPAPI_IS_CACHE_KEY, { ip, ts: now, data: parsed }, IPAPI_IS_CACHE_FILE)
    return parsed
  } catch (e: any) {
    const msg = String(e?.message || e || "")
    return emptyIpapiError(ip, /timeout/i.test(msg) ? "超时" : "连接失败")
  }
}

function emptyIpapiError(ip: string, error: string): IpapiIsInfo {
  return {
    ip,
    isDatacenter: false,
    isVpn: false,
    isProxy: false,
    isTor: false,
    isAbuser: false,
    isMobile: false,
    companyType: "",
    asnType: "",
    companyScore: "",
    asnScore: "",
    org: "",
    asn: "",
    error,
  }
}

function parseIpapiRisk(scoreText: string) {
  const m = String(scoreText || "").match(/\((Very Low|Low|Elevated|High|Very High)\)/i)
  if (!m) return null
  return IPAPI_RISK_LEVELS[m[1].toLowerCase()] || null
}

export function resolveIpapiSummary(item: IpapiIsInfo): {
  label: string
  level: PurityLevel
  lineType: string
  originTag: string
} {
  const r1 = parseIpapiRisk(item.companyScore)
  const r2 = parseIpapiRisk(item.asnScore)
  let best = r1 && r2 ? (r1.rank >= r2.rank ? r1 : r2) : r1 || r2
  if (!best) {
    if (item.isTor || item.isAbuser) best = IPAPI_RISK_LEVELS.high
    else if (item.isVpn || item.isProxy) best = IPAPI_RISK_LEVELS.elevated
    else best = IPAPI_RISK_LEVELS.low
  }
  if ((item.isTor || item.isAbuser) && best.rank < IPAPI_RISK_LEVELS.high.rank) {
    best = IPAPI_RISK_LEVELS.high
  }

  let lineType = ""
  if (item.isDatacenter || item.companyType === "hosting" || item.asnType === "hosting") {
    lineType = "机房"
  } else if (item.isMobile) {
    lineType = "移动网络"
  } else {
    lineType = IPAPI_TYPE_ZH[item.companyType] || IPAPI_TYPE_ZH[item.asnType] || "常规"
  }

  const tags = [
    item.isTor ? "Tor" : "",
    item.isVpn ? "VPN" : "",
    item.isProxy ? "代理" : "",
    item.isAbuser ? "滥用" : "",
  ].filter(Boolean)

  return {
    label: best.name,
    level: best.level,
    lineType,
    originTag: tags.length > 0 ? tags.join("·") : "ipapi.is",
  }
}

function hasVpnInterface(): boolean {
  try {
    const interfaces = Device.networkInterfaces()
    const keywords = ["utun", "ppp", "ipsec", "tun", "tap", "wireguard", "wg"]
    for (const [name, addresses] of Object.entries(interfaces || {})) {
      const lower = name.toLowerCase()
      if (!keywords.some((kw) => lower.includes(kw))) continue
      const list = Array.isArray(addresses) ? addresses : []
      if (list.some((addr: any) => !addr.isInternal && addr.family === "IPv4")) {
        return true
      }
    }
  } catch {}
  return false
}

/** 综合判断代理状态（海外出口 / 国内直连对比 / 隧道接口） */
export function detectVpnState(
  landingIp: string,
  countryCode: string,
  directIp: string,
): { vpnOn: boolean; vpnStatus: string } {
  const overseas = !!countryCode && countryCode.toUpperCase() !== "CN"
  const split = !!directIp && !!landingIp && directIp !== landingIp
  const hasTun = hasVpnInterface()

  if (split) return { vpnOn: true, vpnStatus: "分流代理" }
  if (overseas) {
    return { vpnOn: true, vpnStatus: directIp ? "全局代理" : hasTun ? "VPN 已连接" : "代理" }
  }
  if (hasTun) return { vpnOn: true, vpnStatus: "VPN 已连接" }
  return { vpnOn: false, vpnStatus: "直连" }
}
