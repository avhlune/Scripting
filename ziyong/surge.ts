// ============================================================
// Surge 面板卡片：数据层
// 走 Surge 的 HTTP API（默认 127.0.0.1:6171，X-Key 认证）
// ============================================================
import { fetch } from "scripting"

export const SURGE_ENDPOINT_KEY = "dashboard_kit_surge_endpoint"
export const SURGE_KEY_KEY = "dashboard_kit_surge_key"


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
  try {
    const r: any = await fetch(`${s.endpoint.replace(/\/+$/, "")}/v1/requests/recent`, {
      method: "GET",
      headers: { "X-Key": s.apiKey, Accept: "application/json" },
      timeout: 6,
    })
    if (!r.ok) return `接口返回 ${r.status}，检查地址与 key`
    const j: any = await r.json().catch(() => null)
    const n = Array.isArray(j?.requests) ? j.requests.length : 0
    return `✓ 连接正常（最近请求 ${n} 条）`
  } catch (e) {
    return `连不上：${String(e).slice(0, 60)}`
  }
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
