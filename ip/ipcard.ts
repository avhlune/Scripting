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
  fetchIppureForIp,
  fetchAsHolder,
  fetchIpapiIs,
  resolveIpapiSummary,
  detectVpnState,
  shortCountry,
  shortCity,
  shortIsp,
  flagEmoji,
} from "./ipinfo"
import { hasProxyConfigured, queryProxyMeta, ProxyMeta } from "./proxy"

export const IP_CACHE_KEY = "ipw_ip_cache_v1"
export const IPAPI_KEY_KEY = "ipw_ipapi_key"
export const IP_MARK_KEY = "ipw_ip_mark"
// 沿用旧键名，老用户的「隐藏省市」设置继续生效（语义改为隐藏入口省市）
export const IP_HIDE_PLACE_KEY = "ipw_ip_hide_direct_place"

const IP_CACHE_FILE = FileManager.appGroupDocumentsDirectory + "/ipw_ip_cache.json"

export interface IpSettings {
  ipapiKey: string
  markIP: boolean
  hideEntrancePlace?: boolean
}

export function getIpSettings(): IpSettings {
  let ipapiKey = ""
  let markRaw = ""
  let hidePlaceRaw = ""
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
    hidePlaceRaw =
      Storage.get<string>(IP_HIDE_PLACE_KEY, { shared: true }) ||
      Storage.get<string>(IP_HIDE_PLACE_KEY) ||
      ""
  } catch {}
  return {
    ipapiKey,
    markIP: markRaw === "1" || markRaw === "true",
    hideEntrancePlace: hidePlaceRaw === "1" || hidePlaceRaw === "true",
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
  const hidePlaceVal = s.hideEntrancePlace ? "1" : "0"
  try {
    Storage.set(IP_MARK_KEY, markVal, { shared: true })
    Storage.set(IP_MARK_KEY, markVal)
    Storage.set(IP_HIDE_PLACE_KEY, hidePlaceVal, { shared: true })
    Storage.set(IP_HIDE_PLACE_KEY, hidePlaceVal)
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

// ─────────────────── 代理入口归属（按入口地址缓存 30 分钟） ───────────────────
const ENTRANCE_CACHE_KEY = "ipw_entrance_cache_v1"
const ENTRANCE_TTL = 30 * 60 * 1000

interface EntranceGeo {
  key: string // 代理软件返回的原始入口（IP 或域名）
  ip: string
  country: string
  countryCode: string
  place: string
  isp: string
  asn: string
  ts: number
}

type EntranceFields = Pick<
  IpCardData,
  "entranceIp" | "entranceCountry" | "entranceCountryCode" | "entrancePlace" | "entranceIsp" | "entranceAsn"
>

const EMPTY_ENTRANCE: EntranceFields = {
  entranceIp: "",
  entranceCountry: "",
  entranceCountryCode: "",
  entrancePlace: "",
  entranceIsp: "",
  entranceAsn: "",
}

function getEntranceCache(key: string): EntranceGeo | null {
  try {
    const c =
      Storage.get<EntranceGeo>(ENTRANCE_CACHE_KEY, { shared: true }) ||
      Storage.get<EntranceGeo>(ENTRANCE_CACHE_KEY)
    if (c && c.key === key && c.ip) return c
  } catch {}
  return null
}

function saveEntranceCache(c: EntranceGeo) {
  try {
    Storage.set(ENTRANCE_CACHE_KEY, c, { shared: true })
    Storage.set(ENTRANCE_CACHE_KEY, c)
  } catch {}
}

function geoToFields(g: EntranceGeo): EntranceFields {
  return {
    entranceIp: g.ip,
    entranceCountry: g.country,
    entranceCountryCode: g.countryCode,
    entrancePlace: g.place,
    entranceIsp: g.isp,
    entranceAsn: g.asn,
  }
}

/**
 * 解析代理入口：ip-api.com/json/<入口>（lang=zh-CN，域名由 ip-api 解析成 IP）。
 * 命中 30 分钟缓存则零网络；查询失败退回过期缓存 / 上次结果；国内入口用 speedtest.cn 补省市。
 * budget() 受整体刷新预算约束，保证小组件不超时。
 */
async function resolveEntrance(
  meta: ProxyMeta | null,
  prev: IpCardData,
  budget: (ms: number) => number,
): Promise<EntranceFields> {
  const key = (meta?.entrance || "").trim()
  if (!key) return EMPTY_ENTRANCE
  const cached = getEntranceCache(key)
  if (cached && Date.now() - cached.ts < ENTRANCE_TTL) return geoToFields(cached)

  const eInfo = await fetchIpApi(key, budget(4000)).catch(() => null)
  if (!eInfo) {
    if (cached) return geoToFields(cached)
    if (prev.entranceIp === key && prev.entrancePlace) {
      return {
        entranceIp: prev.entranceIp,
        entranceCountry: prev.entranceCountry,
        entranceCountryCode: prev.entranceCountryCode,
        entrancePlace: prev.entrancePlace,
        entranceIsp: prev.entranceIsp,
        entranceAsn: prev.entranceAsn,
      }
    }
    // 归属查不到也显示入口本身（IP 或域名）
    return { ...EMPTY_ENTRANCE, entranceIp: key }
  }

  const ip = eInfo.ip || key
  const country = shortCountry(eInfo.countryCode, eInfo.country)
  let place = ""
  let isp = ""
  if (eInfo.countryCode === "CN") {
    const cnE = await fetchSpeedtestIp(ip, budget(1500)).catch(() => null)
    place = cnE?.place || shortCity(eInfo.city, "中国", eInfo.regionName, "CN") || "中国"
    isp = cnE?.isp || shortIsp(eInfo.isp, eInfo.org)
  } else {
    const ct = shortCity(eInfo.city, country, eInfo.regionName, eInfo.countryCode)
    place = [country, ct].filter(Boolean).join(" ")
    isp = shortIsp(eInfo.isp, eInfo.org)
  }
  const geo: EntranceGeo = {
    key,
    ip,
    country,
    countryCode: eInfo.countryCode,
    place,
    isp,
    asn: eInfo.asn || "",
    ts: Date.now(),
  }
  saveEntranceCache(geo)
  return geoToFields(geo)
}

/** 刷新 IP 检测数据：全并行探测 + 13s 总预算，确保小组件不超时 */
export async function refreshIpData(): Promise<IpCardData> {
  const prev = getIpData()
  const settings = getIpSettings()
  // 小组件整体硬超时约 7s：总预算约束在 6.4s 内，避免超时丢弃结果
  const startedAt = Date.now()
  const budget = (ms: number) =>
    Math.max(400, Math.min(ms, 6400 - (Date.now() - startedAt)))

  try {
    // 阶段 1：真实落地(ip-api) + 纯净度(IPPure) + 国内直连(myip4) 三路并行
    // 直连探测仅用于后台分流/直连判定（detectVpnState），不再在卡片上展示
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

    // 阶段 2：按需并行（代理软件节点名 → 入口归属、ipapi.is 互补、RIPEstat ASN 持有者）
    // 入口归属挂在 proxyMeta 之后与 ipapi.is / ASN 查询并行；30 分钟缓存命中时零网络
    // IPPure 官网接口按目标落地 IP 直查作为主源，ipapi.is 配 Key 时并行备好作回退
    const needIpapi = Boolean(landingIp && settings.ipapiKey)
    const needHolder =
      (sameIP || !hasLanding) &&
      hasIppure &&
      ippure.asnNum > 0 &&
      (!ippure.org || /^(private customer|n\/?a|unknown|none)$/i.test(ippure.org))

    const proxyPromise: Promise<ProxyMeta | null> = hasProxyConfigured()
      ? queryProxyMeta().catch(() => null)
      : Promise.resolve(null)
    const [proxyMeta, entrance, ipapiRes, asHolder, ippureTarget] = await Promise.all([
      proxyPromise,
      proxyPromise.then((m) => resolveEntrance(m, prev, budget).catch(() => EMPTY_ENTRANCE)),
      needIpapi
        ? fetchIpapiIs(landingIp, settings.ipapiKey, false, budget(3600)).catch(() => null)
        : Promise.resolve(null),
      needHolder ? fetchAsHolder(ippure.asnNum).catch(() => "") : Promise.resolve(""),
      fetchIppureForIp(landingIp, budget(3600)).catch(() => null),
    ])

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

    const hasPureTarget = Boolean(
      ippureTarget && !ippureTarget.error && ippureTarget.ip === landingIp,
    )

    if (hasPureTarget && ippureTarget) {
      puritySource = "ippure"
      if (ippureTarget.score !== null) {
        riskValue = Math.round(ippureTarget.score)
        purityLabel = `${riskValue}% ${ippureTarget.bandName}`
        purityLevel = ippureTarget.bandLevel
      } else {
        purityLabel = ippureTarget.isV6 ? "IPv6" : "暂无评分"
        purityLevel = "muted"
      }
      lineType =
        ippureTarget.residential === null ? "未知" : ippureTarget.residential ? "家宽" : "机房"
      originTag =
        ippureTarget.broadcast === null ? "--" : ippureTarget.broadcast ? "广播" : "原生"
      note = "IPPure"
    } else if (hasValidIpapi) {
      puritySource = "ipapi"
      const sum = resolveIpapiSummary(ipapiRes!, countryCode)
      purityLabel = sum.label
      purityLevel = sum.level
      lineType = sum.lineType
      originTag = sum.originTag
      note = sum.note
    } else if (sameIP || (!hasLanding && hasIppure)) {
      // IPPure 指定 IP 接口失败时的自身出口兜底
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
      ...entrance,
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
