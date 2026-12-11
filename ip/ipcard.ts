// ============================================================
// IP 检测卡片：数据与配置层（对齐 NetworkInfo.sgmodule）
//   - 配置只存本机 Keychain（ipapi.is Key + IP 打码开关）
//   - 缓存双通道写入（Storage + App Group 文件），防止沙盒丢数据
//   - 全并行探测 + 硬超时，确保小组件不超时
// ============================================================
import { DEFAULT_IP_DATA, IpCardData } from "./types"
import {
  fetchIpApi,
  fetchDirectInfo,
  fetchSpeedtestIp,
  fetchIppure,
  fetchAsHolder,
  fetchIpapiIs,
  resolveIpapiSummary,
  detectVpnState,
  shortCountry,
  shortCity,
  shortIsp,
  flagEmoji,
} from "./ipinfo"
import { hasProxyConfigured, queryProxyMeta } from "./proxy"

export const IP_CACHE_KEY = "ipw_ip_cache_v1"
export const IPAPI_KEY_KEY = "ipw_ipapi_key"
export const IP_MARK_KEY = "ipw_ip_mark"
export const IP_HIDE_DIRECT_PLACE_KEY = "ipw_ip_hide_direct_place"

const IP_CACHE_FILE = FileManager.appGroupDocumentsDirectory + "/ipw_ip_cache.json"

export interface IpSettings {
  ipapiKey: string
  markIP: boolean
  hideDirectPlace?: boolean
}

export function getIpSettings(): IpSettings {
  let ipapiKey = ""
  let markRaw = ""
  let hideDirectRaw = ""
  try {
    if (Keychain.contains(IPAPI_KEY_KEY)) ipapiKey = (Keychain.get(IPAPI_KEY_KEY) || "").trim()
  } catch {}
  try {
    markRaw =
      Storage.get<string>(IP_MARK_KEY, { shared: true }) ||
      Storage.get<string>(IP_MARK_KEY) ||
      ""
  } catch {}
  try {
    hideDirectRaw =
      Storage.get<string>(IP_HIDE_DIRECT_PLACE_KEY, { shared: true }) ||
      Storage.get<string>(IP_HIDE_DIRECT_PLACE_KEY) ||
      ""
  } catch {}
  return {
    ipapiKey,
    markIP: markRaw === "1" || markRaw === "true",
    hideDirectPlace: hideDirectRaw === "1" || hideDirectRaw === "true",
  }
}

export function saveIpSettings(s: IpSettings) {
  const key = (s.ipapiKey || "").trim()
  try {
    if (key) {
      Keychain.set(IPAPI_KEY_KEY, key, { accessibility: "first_unlock_this_device" })
    } else {
      Keychain.remove(IPAPI_KEY_KEY)
    }
  } catch {}
  const markVal = s.markIP ? "1" : "0"
  const hideDirectVal = s.hideDirectPlace ? "1" : "0"
  try {
    Storage.set(IP_MARK_KEY, markVal, { shared: true })
    Storage.set(IP_MARK_KEY, markVal)
    Storage.set(IP_HIDE_DIRECT_PLACE_KEY, hideDirectVal, { shared: true })
    Storage.set(IP_HIDE_DIRECT_PLACE_KEY, hideDirectVal)
  } catch {}
}

export function clearIpapiKey() {
  try {
    Keychain.remove(IPAPI_KEY_KEY)
  } catch {}
}

export function hasIpapiConfigured(): boolean {
  return !!getIpSettings().ipapiKey
}

/** 设置页诊断：测试 ipapi.is Key 是否有效 */
export async function probeIpapiKey(apiKey: string): Promise<string> {
  const key = (apiKey || "").trim()
  if (!key) return "未填写 Key，将仅使用 IPPure（出口不同时不补查）"
  const res = await fetchIpapiIs("1.1.1.1", key, true)
  if (!res) return "请求失败，请检查网络"
  if (res.error) return `校验失败：${res.error}`
  const sum = resolveIpapiSummary(res)
  return `✓ Key 有效（测试 1.1.1.1 → ${sum.label} · ${sum.lineType}）`
}

export function getIpData(): IpCardData {
  let best: IpCardData | null = null
  const pick = (a: IpCardData | null, b: IpCardData | null) => {
    if (!a) return b
    if (!b) return a
    return (Date.parse(b.updatedAt || "") || 0) > (Date.parse(a.updatedAt || "") || 0) ? b : a
  }
  try {
    const d =
      Storage.get<IpCardData>(IP_CACHE_KEY, { shared: true }) ||
      Storage.get<IpCardData>(IP_CACHE_KEY)
    if (d && typeof d === "object" && "vpnStatus" in d) best = d
  } catch {}
  try {
    if (FileManager.existsSync(IP_CACHE_FILE)) {
      const raw = FileManager.readAsStringSync(IP_CACHE_FILE)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && typeof f === "object" && "vpnStatus" in f) best = pick(best, f)
      }
    }
  } catch {}
  return best ? { ...DEFAULT_IP_DATA, ...best } : DEFAULT_IP_DATA
}

export function saveIpData(d: IpCardData) {
  try {
    Storage.set(IP_CACHE_KEY, d, { shared: true })
    Storage.set(IP_CACHE_KEY, d)
  } catch {}
  try {
    FileManager.writeAsStringSync(IP_CACHE_FILE, JSON.stringify(d))
  } catch {}
}

/** 刷新 IP 检测数据：阶段 1 三路并行，阶段 2 仅按需补查（总耗时 1.5–4s） */
export async function refreshIpData(): Promise<IpCardData> {
  const prev = getIpData()
  const settings = getIpSettings()

  try {
    // 阶段 1：真实落地(ip-api) + 纯净度(IPPure) + 国内直连(myip4) 三路并行
    const [landing, ippure, direct] = await Promise.all([
      fetchIpApi("", 3800),
      fetchIppure(3800),
      fetchDirectInfo(prev.directIp).catch(() => null),
    ])

    const hasLanding = Boolean(landing && landing.ip)
    const hasIppure = Boolean(ippure && !ippure.error && ippure.ip)

    if (!hasLanding && !hasIppure) {
      if (prev.ok) {
        return { ...prev, note: "刷新失败", updatedAt: prev.updatedAt }
      }
      const fail: IpCardData = {
        ...DEFAULT_IP_DATA,
        vpnStatus: "获取失败",
        isp: "检查网络后重试",
        updatedAt: new Date().toISOString(),
      }
      saveIpData(fail)
      return fail
    }

    const landingIp = hasLanding ? landing!.ip : ippure.ip
    const sameIP = hasLanding && hasIppure && landing!.ip === ippure.ip

    // 阶段 2：按需并行（代理软件节点名、ipapi.is 互补、RIPEstat ASN 持有者）
    const needIpapi = hasLanding && !sameIP && !!settings.ipapiKey
    const needHolder =
      (sameIP || !hasLanding) &&
      hasIppure &&
      ippure.asnNum > 0 &&
      (!ippure.org || /^(private customer|n\/?a|unknown|none)$/i.test(ippure.org))

    const [proxyMeta, ipapiRes, asHolder] = await Promise.all([
      hasProxyConfigured() ? queryProxyMeta().catch(() => null) : Promise.resolve(null),
      needIpapi ? fetchIpapiIs(landingIp, settings.ipapiKey).catch(() => null) : Promise.resolve(null),
      needHolder ? fetchAsHolder(ippure.asnNum).catch(() => "") : Promise.resolve(""),
    ])

    // 阶段 3（代理软件返回了入口地址时，短超时查入口归属；域名由 ip-api 解析）
    let entranceIp = ""
    let entrancePlace = ""
    let entranceIsp = ""
    if (proxyMeta && proxyMeta.entrance && proxyMeta.entrance !== landingIp) {
      entranceIp = proxyMeta.entrance
      const eInfo = await fetchIpApi(entranceIp, 2000)
      if (eInfo) {
        if (eInfo.ip && eInfo.ip !== landingIp) entranceIp = eInfo.ip
        if (eInfo.countryCode === "CN") {
          const cnE = await fetchSpeedtestIp(entranceIp, 1800)
          entrancePlace = cnE?.place || shortCity(eInfo.city, "中国", eInfo.regionName, "CN") || "中国"
          entranceIsp = cnE?.isp || shortIsp(eInfo.isp, eInfo.org)
        } else {
          const c = shortCountry(eInfo.countryCode, eInfo.country)
          const ct = shortCity(eInfo.city, c, eInfo.regionName, eInfo.countryCode)
          entrancePlace = [c, ct].filter(Boolean).join(" ")
          entranceIsp = shortIsp(eInfo.isp, eInfo.org)
        }
      }
    }

    // 组装基础地理位置与运营商
    const countryCode = hasLanding ? landing!.countryCode : ippure.countryCode
    const country = hasLanding
      ? shortCountry(landing!.countryCode, landing!.country)
      : shortCountry(ippure.countryCode, ippure.country)
    const city = hasLanding
      ? shortCity(landing!.city, country, landing!.regionName, countryCode)
      : shortCity(ippure.city, country, "", countryCode)

    const hasValidIpapi = Boolean(ipapiRes && !ipapiRes.error)
    const pureOrg = asHolder || ippure.org
    const isp =
      (sameIP && pureOrg ? shortIsp(pureOrg) : "") ||
      (hasLanding ? shortIsp(landing!.isp, landing!.org) : shortIsp(pureOrg)) ||
      (hasValidIpapi ? shortIsp(ipapiRes!.org) : "") ||
      "--"
    const asn =
      (sameIP && ippure.asn) ||
      (hasLanding ? landing!.asn : ippure.asn) ||
      (hasValidIpapi ? ipapiRes!.asn : "")

    // 组装纯净度字段（完全对标 NetworkInfo.js 的 4 种分支）
    let puritySource: IpCardData["puritySource"] = "fallback"
    let purityLabel = "未评分"
    let purityLevel: IpCardData["purityLevel"] = "muted"
    let lineType = "常规"
    let originTag = "--"
    let riskValue = -1
    let ippureMismatchIp = ""
    let note = ""

    if (sameIP || (!hasLanding && hasIppure)) {
      puritySource = "ippure"
      if (ippure.score !== null) {
        riskValue = Math.round(ippure.score)
        purityLabel = `${riskValue}% ${ippure.bandName}`
        purityLevel = ippure.bandLevel
      } else {
        purityLabel = ippure.isV6 ? "IPv6" : "暂无评分"
        purityLevel = "muted"
      }
      lineType = ippure.residential === null ? "未知" : ippure.residential ? "家宽" : "机房"
      originTag = ippure.broadcast === null ? "--" : ippure.broadcast ? "广播" : "原生"
    } else if (hasValidIpapi) {
      puritySource = "ipapi"
      const sum = resolveIpapiSummary(ipapiRes!, countryCode)
      purityLabel = sum.label
      purityLevel = sum.level
      lineType = sum.lineType
      originTag = sum.originTag
      note = sum.note
    } else if (hasIppure) {
      // 出口不同且未配 Key（或 Key 报错）
      puritySource = "mismatch"
      ippureMismatchIp = ippure.ip
      purityLabel = "出口不同"
      purityLevel = "warn"
      lineType = landing?.hosting ? "机房" : landing?.mobile ? "移动" : "常规"
      originTag = landing?.proxy ? "代理" : "出口分流"
      note = ipapiRes?.error ? `ipapi.is ${ipapiRes.error}` : "IPPure 出口不同"
    } else {
      // IPPure 失败且无可用 ipapi.is
      puritySource = "fallback"
      purityLabel = "未评分"
      purityLevel = "muted"
      lineType = landing?.hosting ? "机房" : landing?.mobile ? "移动" : "常规"
      originTag = landing?.proxy ? "代理" : "--"
      const errs = [
        ippure.error ? `IPPure ${ippure.error}` : "",
        ipapiRes?.error ? `ipapi.is ${ipapiRes.error}` : "",
      ].filter(Boolean)
      note = errs.join(" / ")
    }

    const directIp = direct?.ip || ""
    const { vpnOn, vpnStatus } = detectVpnState(landingIp, countryCode, directIp)

    const data: IpCardData = {
      ok: true,
      ip: landingIp || "--",
      country,
      city,
      countryCode,
      isp,
      asn,
      policyName: proxyMeta?.policyName || "",
      vpnStatus,
      vpnOn,
      puritySource,
      purityLabel,
      purityLevel,
      lineType,
      originTag,
      isNative: lineType,
      isHomeBroadband: originTag,
      riskValue,
      directIp,
      directPlace: direct?.place || (directIp && directIp === prev.directIp ? prev.directPlace : ""),
      directIsp: direct?.isp || (directIp && directIp === prev.directIp ? prev.directIsp : ""),
      entranceIp,
      entrancePlace,
      entranceIsp,
      ippureMismatchIp,
      note,
      updatedAt: new Date().toISOString(),
    }

    saveIpData(data)
    return data
  } catch (e) {
    console.log("IP 检测刷新失败:", e)
    return prev
  }
}

export { flagEmoji }
