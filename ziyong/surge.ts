// ============================================================
// Surge 面板卡片：数据层
// 走 Surge 的 HTTP API（默认 127.0.0.1:6171，X-Key 认证）
// ============================================================
import { fetch } from "scripting"
import { DEFAULT_SURGE, SurgeCardData } from "./types"

export const SURGE_ENDPOINT_KEY = "dashboard_kit_surge_endpoint"
export const SURGE_KEY_KEY = "dashboard_kit_surge_key"
export const SURGE_DATA_KEY = "dashboard_kit_surge_data"

const SURGE_CACHE_FILE = FileManager.appGroupDocumentsDirectory + "/dashboard_kit_surge_data.json"

export interface SurgeSettings {
  endpoint: string
  apiKey: string
}

export function getSurgeSettings(): SurgeSettings {
  const str = (k: string) => {
    try { return Keychain.contains(k) ? Keychain.get(k) || "" : "" } catch { return "" }
  }
  return {
    endpoint: str(SURGE_ENDPOINT_KEY) || "http://127.0.0.1:6171",
    apiKey: str(SURGE_KEY_KEY),
  }
}

export function saveSurgeSettings(s: SurgeSettings) {
  try {
    Keychain.set(SURGE_ENDPOINT_KEY, s.endpoint || "", { accessibility: "first_unlock_this_device" })
    Keychain.set(SURGE_KEY_KEY, s.apiKey || "", { accessibility: "first_unlock_this_device" })
  } catch {}
}

export function hasSurgeConfigured(): boolean {
  const s = getSurgeSettings()
  return !!s.apiKey.trim()
}

function saveSurgeData(d: SurgeCardData) {
  const json = JSON.stringify(d)
  try { FileManager.writeAsStringSync(SURGE_CACHE_FILE, json) } catch {}
  try {
    Storage.set(SURGE_DATA_KEY, d, { shared: true })
    Storage.set(SURGE_DATA_KEY, d)
  } catch {}
  try { Keychain.set(SURGE_DATA_KEY, json, { accessibility: "first_unlock_this_device" }) } catch {}
}

export function getSurgeData(): SurgeCardData {
  let best: SurgeCardData | null = null
  const better = (a: SurgeCardData | null, b: SurgeCardData | null) => {
    if (!a) return b
    if (!b) return a
    return (Date.parse(b.updatedAt || "") || 0) > (Date.parse(a.updatedAt || "") || 0) ? b : a
  }
  try {
    const d =
      Storage.get<SurgeCardData>(SURGE_DATA_KEY, { shared: true }) ||
      Storage.get<SurgeCardData>(SURGE_DATA_KEY)
    if (d && typeof d === "object" && "mode" in d) best = d
  } catch {}
  try {
    if (FileManager.existsSync(SURGE_CACHE_FILE)) {
      const raw = FileManager.readAsStringSync(SURGE_CACHE_FILE)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && "mode" in f) best = better(best, f)
      }
    }
  } catch {}
  try {
    if (Keychain.contains(SURGE_DATA_KEY)) {
      const raw = Keychain.get(SURGE_DATA_KEY) || ""
      if (raw) {
        const k = JSON.parse(raw)
        if (k && "mode" in k) best = better(best, k)
      }
    }
  } catch {}
  return best ? { ...DEFAULT_SURGE, ...best } : DEFAULT_SURGE
}

function api(path: string, s: SurgeSettings, timeout = 8): Promise<any> {
  return fetch(`${s.endpoint.replace(/\/+$/, "")}${path}`, {
    method: "GET",
    headers: { "X-Key": s.apiKey, Accept: "application/json" },
    timeout,
  }).then((r: any) => (r.ok ? r.json() : null))
}

/** 原始探测：给设置页的诊断用，返回各接口的返回摘要 */
export async function probeSurge(): Promise<string> {
  const s = getSurgeSettings()
  if (!s.apiKey.trim()) return "没有填 API key"
  const lines: string[] = []
  for (const p of ["/v1/policies", "/v1/traffic", "/v1/outbound", "/v1/requests/recent", "/v1/policies?policy=聚合"]) {
    try {
      const r: any = await fetch(`${s.endpoint.replace(/\/+$/, "")}${p}`, {
        method: "GET",
        headers: { "X-Key": s.apiKey },
        timeout: 6,
      })
      const text = await r.text().catch(() => "")
      lines.push(`${p} → ${r.status}`)
      lines.push(`  ${(text || "").slice(0, 160)}`)
    } catch (e) {
      lines.push(`${p} → 失败 ${String(e).slice(0, 40)}`)
    }
  }
  // 再单独读一次主策略组详情，看延迟字段叫什么
  try {
    const pol: any = await fetch(`${s.endpoint.replace(/\/+$/, "")}/v1/policies`, {
      method: "GET",
      headers: { "X-Key": s.apiKey },
      timeout: 6,
    }).then((r: any) => (r.ok ? r.json() : null))
    const groups: string[] = Array.isArray(pol?.["policy-groups"]) ? pol["policy-groups"] : []
    const first = groups[0] || ""
    if (first) {
      const r: any = await fetch(
        `${s.endpoint.replace(/\/+$/, "")}/v1/policies/${encodeURIComponent(first)}`,
        { method: "GET", headers: { "X-Key": s.apiKey }, timeout: 6 }
      )
      const text = await r.text().catch(() => "")
      lines.push(`/v1/policies/${first} → ${r.status}`)
      lines.push(`  ${(text || "").slice(0, 220)}`)
    }
  } catch (e) {
    lines.push(`策略组详情 → 失败 ${String(e).slice(0, 40)}`)
  }
  return lines.join("\n")
}

export function fmtRate(bytes: number): string {
  if (!bytes || bytes < 1) return "0 B/s"
  const units = ["B/s", "KB/s", "MB/s", "GB/s"]
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`
}

export function fmtSize(bytes: number): string {
  if (!bytes || bytes < 1) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`
}

function modeText(raw: string): string {
  const v = (raw || "").toLowerCase()
  if (v.includes("direct")) return "直连"
  if (v.includes("global")) return "全局"
  if (v.includes("rule")) return "规则"
  return raw || "--"
}

/** 拉 Surge 状态：模式、策略组、流量（实时速率用两次采样差值算） */
export async function refreshSurgeData(): Promise<SurgeCardData> {
  const s = getSurgeSettings()
  const prev = getSurgeData()

  if (!s.apiKey.trim()) {
    const d = { ...DEFAULT_SURGE, statusText: "未配置", updatedAt: new Date().toISOString() }
    saveSurgeData(d)
    return d
  }

  try {
    const [outbound, policies, traffic] = await Promise.all([
      api("/v1/outbound", s).catch(() => null),
      api("/v1/policies", s).catch(() => null),
      api("/v1/traffic", s).catch(() => null),
    ])

    if (!outbound && !policies && !traffic) {
      const d = { ...prev, statusText: "连不上", footerLeft: "检查 API 地址和 key", updatedAt: new Date().toISOString() }
      saveSurgeData(d)
      return d
    }

    // 模式
    const rawMode = String(outbound?.mode || outbound?.outboundMode || outbound?.type || "")

    // /v1/policies 实际返回 {"proxies":[],"policy-groups":["聚合","分组",...]}
    let group = ""
    let node = ""
    let groupCount = 0
    let delay = 0
    const names: string[] = Array.isArray(policies?.["policy-groups"])
      ? policies["policy-groups"].map((x: any) => String(x))
      : Array.isArray(policies?.policies)
        ? policies.policies.map((x: any) => String(x?.name || x))
        : []
    groupCount = names.length
    group = names[0] || ""

    // 当前节点：从 traffic 的 connector 里出现的名字里挑一个
    const connKeys = Object.keys(traffic?.connector || {})
    node = connKeys[0] || ""

    // Surge 这版 API 不提供单组详情（/v1/policies/组名 直接 404），
    // 当前节点改从 traffic 的 connector 名称里拿，延迟没有来源就留 0。

    // /v1/traffic 实际返回 {"connector":{"节点":{"in":累计","out":累计,"inCurrentSpeed":实时,...}}}
    let recv = 0
    let sent = 0
    let downRate = 0
    let upRate = 0
    const conns: any = traffic?.connector || {}
    for (const k of Object.keys(conns)) {
      const c = conns[k] || {}
      recv += Number(c.in ?? 0) || 0
      sent += Number(c.out ?? 0) || 0
      downRate += Number(c.inCurrentSpeed ?? 0) || 0
      upRate += Number(c.outCurrentSpeed ?? 0) || 0
    }
    // connector 为空时退回旧字段
    if (!recv && !sent) {
      recv = Number(traffic?.received ?? 0) || 0
      sent = Number(traffic?.sent ?? 0) || 0
    }

    const d: SurgeCardData = {
      ...DEFAULT_SURGE,
      ok: true,
      statusText: "在线",
      mode: modeText(rawMode) || prev.mode,
      group,
      node,
      upRate,
      downRate,
      groupCount,
      delay,
      totalUp: sent,
      totalDown: recv,
      footerLeft: group ? `${group} · ${node || "--"}` : "Surge",
      updatedAt: new Date().toISOString(),
    }
    saveSurgeData(d)
    return d
  } catch (e) {
    console.log("Surge 面板刷新失败:", e)
    return { ...prev, updatedAt: new Date().toISOString() }
  }
}
