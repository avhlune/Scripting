// ============================================================
// Surge HTTP API 客户端（给 IP 检测卡片查最终策略名与入口 IP）
// 默认 127.0.0.1:6171，X-Key 认证，配置只存本机 Keychain
// ============================================================
import { fetch } from "scripting"

export const SURGE_ENDPOINT_KEY = "dashboard_kit_surge_endpoint"
export const SURGE_KEY_KEY = "dashboard_kit_surge_key"

export interface SurgeSettings {
  endpoint: string
  apiKey: string
}

export interface SurgeLandingMeta {
  policyName: string
  entranceIP: string
}

export function getSurgeSettings(): SurgeSettings {
  const str = (k: string) => {
    try {
      return Keychain.contains(k) ? Keychain.get(k) || "" : ""
    } catch {
      return ""
    }
  }
  return {
    endpoint: str(SURGE_ENDPOINT_KEY) || "http://127.0.0.1:6171",
    apiKey: str(SURGE_KEY_KEY),
  }
}

export function saveSurgeSettings(s: SurgeSettings) {
  try {
    Keychain.set(SURGE_ENDPOINT_KEY, (s.endpoint || "").trim() || "http://127.0.0.1:6171", {
      accessibility: "first_unlock_this_device",
    })
    if ((s.apiKey || "").trim()) {
      Keychain.set(SURGE_KEY_KEY, s.apiKey.trim(), { accessibility: "first_unlock_this_device" })
    } else {
      Keychain.remove(SURGE_KEY_KEY)
    }
  } catch {}
}

export function clearSurgeSettings() {
  try {
    Keychain.remove(SURGE_ENDPOINT_KEY)
    Keychain.remove(SURGE_KEY_KEY)
  } catch {}
}

export function hasSurgeConfigured(): boolean {
  const s = getSurgeSettings()
  return !!s.apiKey.trim()
}

function normalizeEndpoint(raw: string): string {
  let base = (raw || "").trim() || "http://127.0.0.1:6171"
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`
  return base.replace(/\/+$/, "")
}

async function surgeGetJson(path: string, s: SurgeSettings, timeoutMs = 1800): Promise<any> {
  const base = normalizeEndpoint(s.endpoint)
  let timer: any = null
  try {
    const req = fetch(`${base}${path}`, {
      method: "GET",
      headers: { "X-Key": s.apiKey.trim(), Accept: "application/json" },
      timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
      allowInsecureRequest: base.startsWith("http://"),
    })
    const res: any = await Promise.race([
      req,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs)
      }),
    ])
    if (!res || !res.ok) return null
    return await res.json().catch(() => null)
  } catch {
    return null
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/** 递归展开策略组，拿到实际落地节点名（逻辑与 NetworkInfo.sgmodule 一致） */
async function resolveLeafPolicy(
  initialPolicy: string,
  notes: string[],
  s: SurgeSettings,
): Promise<string> {
  let cur = String(initialPolicy || "").trim()
  if (!cur) return ""
  let groupsCache: any = undefined
  const visited = new Set<string>()

  for (let depth = 0; depth < 4; depth++) {
    if (!cur || cur === "DIRECT" || cur === "REJECT" || visited.has(cur)) break
    visited.add(cur)

    // 1. 查询策略组当前选中项
    const sel = await surgeGetJson(
      `/v1/policy_groups/select?group_name=${encodeURIComponent(cur)}`,
      s,
      1000,
    )
    const nextSel = sel && typeof sel.policy === "string" ? sel.policy.trim() : ""
    if (nextSel && nextSel !== cur) {
      cur = nextSel
      continue
    }

    // 2. url-test / fallback / smart 等自动组，尝试从请求 notes 匹配子策略
    if (groupsCache === undefined) {
      groupsCache = (await surgeGetJson("/v1/policy_groups", s, 1200)) || null
    }
    const membersRaw = groupsCache && Array.isArray(groupsCache[cur]) ? groupsCache[cur] : null
    if (!membersRaw || notes.length === 0) break

    const members = membersRaw
      .map((item: any) =>
        typeof item === "string" ? item : item && item.name ? String(item.name) : "",
      )
      .filter((name: string) => name && name !== cur)
      .sort((a: string, b: string) => b.length - a.length)

    let matched = ""
    for (let i = notes.length - 1; i >= 0 && !matched; i--) {
      const line = notes[i]
      for (const name of members) {
        if (line.includes(name)) {
          matched = name
          break
        }
      }
    }
    if (matched) {
      cur = matched
      continue
    }
    break
  }

  return cur === "DIRECT" ? "直连" : cur
}

/** 查询最近一次 ip-api.com 请求命中的最终策略名与入口 IP */
export async function querySurgeLandingMeta(): Promise<SurgeLandingMeta | null> {
  const s = getSurgeSettings()
  if (!s.apiKey.trim()) return null

  const recent = await surgeGetJson("/v1/requests/recent", s, 1800)
  const list = recent && Array.isArray(recent.requests) ? recent.requests : []
  if (list.length === 0) return null

  const top = list.slice(0, 20)
  const hit =
    top.find((r: any) => r && /ip-api\.com\/json(\?|$)/i.test(String(r.URL || ""))) ||
    top.find((r: any) => r && /ip-api\.com/i.test(String(r.URL || "")))
  if (!hit) return null

  const rawPolicy = String(hit.policyName || "").trim()
  const notes = Array.isArray(hit.notes) ? hit.notes.map((n: any) => String(n || "")) : []
  let entranceIP = ""
  const remote = String(hit.remoteAddress || "").trim()
  if (/\(Proxy\)/i.test(remote)) {
    entranceIP = remote.replace(/\s*\(Proxy\)\s*/i, "").trim()
  }

  const policyName = rawPolicy ? await resolveLeafPolicy(rawPolicy, notes, s) : ""
  return { policyName, entranceIP }
}

/** 设置页诊断探测 */
export async function probeSurge(): Promise<string> {
  const s = getSurgeSettings()
  if (!s.apiKey.trim()) return "没有填 API key"
  const base = normalizeEndpoint(s.endpoint)
  let timer: any = null
  try {
    const req = fetch(`${base}/v1/requests/recent`, {
      method: "GET",
      headers: { "X-Key": s.apiKey.trim(), Accept: "application/json" },
      timeout: 5,
      allowInsecureRequest: base.startsWith("http://"),
    })
    const r: any = await Promise.race([
      req,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), 5000)
      }),
    ])
    if (!r.ok) return `接口返回 ${r.status}，检查地址与 key`
    const j: any = await r.json().catch(() => null)
    const n = Array.isArray(j?.requests) ? j.requests.length : 0
    return `✓ 连接正常（最近请求 ${n} 条）`
  } catch (e) {
    return `连不上：${String(e).slice(0, 60)}`
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}
