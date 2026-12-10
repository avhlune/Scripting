// ============================================================
// IP 检测卡片：数据层
// 逻辑来自 ip-check（riccilnl），原样复用 utils/ip.ts 的判定
// ============================================================
import { DEFAULT_IP_DATA, IpCardData } from "./types"
import { fetchIPInfo, fetchChinaIP, calculateRiskValue, shortCountry, shortCity, shortIsp } from "./ipinfo"
import { getSurgeSettings } from "./surge"

export const IP_CACHE_KEY = "dashboard_kit_ip_cache_v1"

export function getIpData(): IpCardData {
  try {
    const d =
      Storage.get<IpCardData>(IP_CACHE_KEY, { shared: true }) ||
      Storage.get<IpCardData>(IP_CACHE_KEY)
    if (d && typeof d === "object" && "vpnStatus" in d) {
      return { ...DEFAULT_IP_DATA, ...d }
    }
  } catch {}
  return DEFAULT_IP_DATA
}

export function saveIpData(d: IpCardData) {
  try {
    Storage.set(IP_CACHE_KEY, d, { shared: true })
    Storage.set(IP_CACHE_KEY, d)
  } catch {}
}

/**
 * 从 Surge 的请求日志里翻出代理入口：找最近访问 IP 查询服务的请求，
 * 它的 remoteAddress 带 (Proxy) 标记时，括号前的 IP 就是节点入口。
 * 这是唯一能拿到「真实代理入口」的路子（DNS / traceroute 都不行）。
 */
async function entranceFromSurge(): Promise<string> {
  try {
    const s = getSurgeSettings()
    if (!s.apiKey) return ""
    const r: any = await fetch(`${s.endpoint.replace(/\/+$/, "")}/v1/requests/recent`, {
      headers: { "X-Key": s.apiKey, Accept: "application/json" },
      timeout: 5,
    })
    if (!r.ok) return ""
    const j: any = await r.json().catch(() => null)
    const list: any[] = Array.isArray(j?.requests) ? j.requests : []
    for (const req of list.slice(0, 20)) {
      const url = String(req?.URL || "")
      if (!/ippure|ipinfo|ip-api|ipapi|ip\.sb|ip\.im/i.test(url)) continue
      const addr = String(req?.remoteAddress || "")
      if (!addr.includes("(Proxy)")) continue
      const ip = addr.replace(/\s*\(Proxy\)\s*/, "").trim()
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip
    }
  } catch {}
  return ""
}

const ENTRANCE_CACHE_KEY = "dashboard_kit" + "_ip_entrance_cache"
const ENTRANCE_TTL = 30 * 60 * 1000

/** 入口 IP 对应的国家缓存：入口不会频繁变，省掉一次 ip-api 查询 */
function readEntranceCache(ip: string): { c: string; k: string } | null {
  try {
    const box: any =
      Storage.get<any>(ENTRANCE_CACHE_KEY, { shared: true }) || Storage.get<any>(ENTRANCE_CACHE_KEY)
    const e = box && box[ip]
    if (e && Date.now() - (box.at || 0) < ENTRANCE_TTL) {
      // 兼容旧格式（纯字符串）
      if (typeof e === "string") return { c: e, k: "" }
      return { c: String(e.c || ""), k: String(e.k || "") }
    }
  } catch {}
  return null
}

function writeEntranceCache(ip: string, country: string, code: string): void {
  try {
    const box: any =
      Storage.get<any>(ENTRANCE_CACHE_KEY, { shared: true }) || Storage.get<any>(ENTRANCE_CACHE_KEY) || {}
    box[ip] = { c: country || "", k: code || "" }
    box.at = Date.now()
    Storage.set(ENTRANCE_CACHE_KEY, box, { shared: true })
    Storage.set(ENTRANCE_CACHE_KEY, box)
  } catch {}
}

/** 查一个 IP 的国家（中文简称） */
async function countryOf(ip: string): Promise<{ c: string; k: string }> {
  try {
    const r: any = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN`, {
      timeout: 4,
      allowInsecureRequest: true,
    })
    if (r.ok) {
      const j: any = await r.json().catch(() => null)
      const c = String(j?.country || "")
      const k = String(j?.countryCode || "")
      if (c) return { c: c.includes("中国") ? "中国" : c, k }
    }
  } catch {}
  return { c: "", k: "" }
}

/** 拉取出口 IP + 国内探针，算出 VPN 状态与风险值。 */
export async function refreshIpData(): Promise<IpCardData> {
  try {
    // 出口、国内探针、Surge 入口三件事并行；串行最坏 8+2.5+5=15 秒，容易顶满时限
    const [info, chinaIP, surgeEntrance] = await Promise.all([
      fetchIPInfo(),
      fetchChinaIP().catch(() => null),
      entranceFromSurge().catch(() => null),
    ])
    if (!info) {
      const fail: IpCardData = {
        ...DEFAULT_IP_DATA,
        vpnStatus: "获取失败",
        isp: "检查网络后重试",
        updatedAt: new Date().toISOString(),
      }
      saveIpData(fail)
      return fail
    }

    // 入口国家：Surge 日志优先，退回国内探针；结果按入口 IP 缓存半小时
    const entranceIp =
      surgeEntrance && surgeEntrance !== info.query
        ? surgeEntrance
        : chinaIP && chinaIP !== info.query
          ? chinaIP
          : ""
    let entranceCountry = ""
    let entranceCode = ""
    if (entranceIp) {
      const cached = readEntranceCache(entranceIp)
      if (cached) {
        entranceCountry = cached.c
        entranceCode = cached.k
      } else {
        const got = await countryOf(entranceIp)
        entranceCountry = got.c
        entranceCode = got.k
        writeEntranceCache(entranceIp, got.c, got.k)
      }
    }

    let verdict = calculateRiskValue(info, chinaIP)
    // ip-api 的 org 有时是 IP 段持有方（土耳其公司），会把机房掩盖成「未知」。
    // 判不出来时补查一次 ipapi.is 的 company 字段（那里通常直接写着 XXX Hosting Ltd）。
    if (verdict.isNative === "未知" && info.query) {
      try {
        const r: any = await fetch(`https://api.ipapi.is/?q=${encodeURIComponent(info.query)}`, { timeout: 6 })
        if (r.ok) {
          const j: any = await r.json().catch(() => null)
          const company = String(j?.company || "").trim()
          if (company) {
            verdict = calculateRiskValue({ ...info, org: `${info.org} ${company}` }, chinaIP)
          }
        }
      } catch {}
    }
    const { riskValue, isHomeBroadband, isNative, vpnStatus } = verdict
    let countryCode = info.countryCode || ""
    if ((info.country || "").includes("台湾") && countryCode === "CN") countryCode = "TW"

    const data: IpCardData = {
      ok: true,
      ip: info.query || "--",
      country: shortCountry(info),
      city: shortCity(info),
      countryCode,
      isp: shortIsp(info),
      vpnStatus,
      vpnOn: vpnStatus !== "未连接" && vpnStatus !== "未知",
      isNative,
      isHomeBroadband,
      riskValue,
      entranceCountry,
      entranceCode,
      updatedAt: new Date().toISOString(),
    }
    saveIpData(data)
    return data
  } catch (e) {
    console.log("IP 检测刷新失败:", e)
    return getIpData()
  }
}

/** 国家代码转 emoji 国旗，小组件里省掉下载 PNG。 */
export function flagEmoji(code: string): string {
  const cc = (code || "").trim().toUpperCase()
  if (cc.length !== 2) return ""
  const base = 0x1f1e6
  const a = cc.charCodeAt(0) - 65
  const b = cc.charCodeAt(1) - 65
  if (a < 0 || a > 25 || b < 0 || b > 25) return ""
  return String.fromCodePoint(base + a, base + b)
}
