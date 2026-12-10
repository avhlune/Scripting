// ============================================================
// IP 检测卡片：数据层
// 逻辑来自 ip-check（riccilnl），原样复用 utils/ip.ts 的判定
// ============================================================
import { DEFAULT_IP_DATA, IpCardData } from "./types"
import { fetchIPInfo, fetchChinaIP, calculateRiskValue, shortCountry } from "./ipinfo"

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

/** 拉取出口 IP + 国内探针，算出 VPN 状态与风险值。 */
export async function refreshIpData(): Promise<IpCardData> {
  try {
    const [info, chinaIP] = await Promise.all([
      fetchIPInfo(),
      fetchChinaIP().catch(() => null),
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

    // 入口国家：国内探针拿到的是分流入口 IP（家宽出口），落地就是实际出口 IP
    let entranceCountry = ""
    const landingCountry = shortCountry(info)
    if (chinaIP && chinaIP !== info.query) {
      try {
        const r: any = await fetch(`http://ip-api.com/json/${encodeURIComponent(chinaIP)}?lang=zh-CN`, {
          timeout: 4,
          allowInsecureRequest: true,
        })
        if (r.ok) {
          const j: any = await r.json().catch(() => null)
          const c = String(j?.country || "")
          if (c) entranceCountry = c.includes("中国") ? "中国" : c
        }
      } catch {}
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
      city: info.city || "",
      countryCode,
      isp: info.isp || info.org || "",
      vpnStatus,
      vpnOn: vpnStatus !== "未连接" && vpnStatus !== "未知",
      isNative,
      isHomeBroadband,
      riskValue,
      entranceCountry,
      landingCountry,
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
