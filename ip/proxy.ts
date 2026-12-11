// ============================================================
// 代理软件对接：读取最终节点名与入口地址
//   - Surge：HTTP API（/v1/requests/recent + 策略组展开），节点名 + 入口 IP
//   - Clash / Stash / Mihomo：REST API（/connections + /proxies），节点名 + 入口（节点 server）
//   - Loon：配合 Module 仓库的 IPWidgetBridge 插件（本地假域名拦截），节点名 + 入口（需长按节点记录）
// 配置只存本机 Keychain，键名前缀 ipw_
// ============================================================
import { fetch } from "scripting"

export type ProxyClient = "none" | "surge" | "clash" | "loon"

export const PROXY_CLIENT_KEY = "ipw_proxy_client"
export const PROXY_ENDPOINT_KEY = "ipw_proxy_endpoint"
export const PROXY_SECRET_KEY = "ipw_proxy_secret"

export const LOON_BRIDGE_URL = "http://ip-widget.local/loon-meta"
export const LOON_PLUGIN_URL =
  "https://raw.githubusercontent.com/avhlune/Module/main/loon/IPWidgetBridge.plugin"

export const CLIENT_LABEL: Record<ProxyClient, string> = {
  none: "未对接",
  surge: "Surge",
  clash: "Stash / Clash",
  loon: "Loon",
}

export const DEFAULT_ENDPOINT: Record<ProxyClient, string> = {
  none: "",
  surge: "http://127.0.0.1:6171",
  clash: "http://127.0.0.1:9090",
  loon: "",
}

export interface ProxySettings {
  client: ProxyClient
  endpoint: string
  secret: string
}

export interface ProxyMeta {
  policyName: string
  /** 入口：可能是 IP，也可能是节点服务器域名 */
  entrance: string
}

function kGet(k: string): string {
  try {
    return Keychain.contains(k) ? Keychain.get(k) || "" : ""
  } catch {
    return ""
  }
}

export function getProxySettings(): ProxySettings {
  const raw = kGet(PROXY_CLIENT_KEY) as ProxyClient
  const client: ProxyClient = ["surge", "clash", "loon"].includes(raw) ? raw : "none"
  return {
    client,
    endpoint: kGet(PROXY_ENDPOINT_KEY) || DEFAULT_ENDPOINT[client],
    secret: kGet(PROXY_SECRET_KEY),
  }
}

export function saveProxySettings(s: ProxySettings) {
  const opt = { accessibility: "first_unlock_this_device" } as any
  try {
    Keychain.set(PROXY_CLIENT_KEY, s.client, opt)
    if ((s.endpoint || "").trim()) Keychain.set(PROXY_ENDPOINT_KEY, s.endpoint.trim(), opt)
    else Keychain.remove(PROXY_ENDPOINT_KEY)
    if ((s.secret || "").trim()) Keychain.set(PROXY_SECRET_KEY, s.secret.trim(), opt)
    else Keychain.remove(PROXY_SECRET_KEY)
  } catch {}
}

export function clearProxySettings() {
  try {
    Keychain.remove(PROXY_CLIENT_KEY)
    Keychain.remove(PROXY_ENDPOINT_KEY)
    Keychain.remove(PROXY_SECRET_KEY)
  } catch {}
}

export function hasProxyConfigured(): boolean {
  const s = getProxySettings()
  if (s.client === "none") return false
  if (s.client === "surge") return !!s.secret.trim()
  return true
}

function normalizeEndpoint(raw: string, fallback: string): string {
  let base = (raw || "").trim() || fallback
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`
  return base.replace(/\/+$/, "")
}

async function getJson(url: string, headers: Record<string, string>, timeoutMs: number): Promise<any> {
  let timer: any = null
  try {
    const req = fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", ...headers },
      timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
      allowInsecureRequest: url.startsWith("http://"),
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

const isBuiltin = (n: string) => /^(DIRECT|REJECT|REJECT-DROP|REJECT-TINYGIF|PASS|COMPATIBLE|GLOBAL)$/i.test(n)
const builtinZh = (n: string) => (/^DIRECT$/i.test(n) ? "直连" : /^REJECT/i.test(n) ? "拒绝" : n)

// ─────────────────────────── Surge ───────────────────────────
async function surgeMeta(s: ProxySettings): Promise<ProxyMeta | null> {
  const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.surge)
  const h = { "X-Key": s.secret.trim() }
  const recent = await getJson(`${base}/v1/requests/recent`, h, 1800)
  const list: any[] = recent && Array.isArray(recent.requests) ? recent.requests.slice(0, 30) : []
  const hit =
    list.find((r) => /ip-api\.com\/json/i.test(String(r?.URL || ""))) ||
    list.find((r) => /ip-api\.com/i.test(String(r?.URL || "")))
  if (!hit) return null

  let entrance = ""
  const remote = String(hit.remoteAddress || "").trim()
  if (/\(Proxy\)/i.test(remote)) entrance = remote.replace(/\s*\(Proxy\)\s*/i, "").trim()

  const notes: string[] = Array.isArray(hit.notes) ? hit.notes.map((n: any) => String(n || "")) : []
  let cur = String(hit.policyName || "").trim()
  let groups: any = undefined
  const seen = new Set<string>()
  for (let d = 0; d < 4 && cur && !isBuiltin(cur) && !seen.has(cur); d++) {
    seen.add(cur)
    const sel = await getJson(
      `${base}/v1/policy_groups/select?group_name=${encodeURIComponent(cur)}`,
      h,
      1000,
    )
    const next = sel && typeof sel.policy === "string" ? sel.policy.trim() : ""
    if (next && next !== cur) {
      cur = next
      continue
    }
    if (groups === undefined) groups = (await getJson(`${base}/v1/policy_groups`, h, 1200)) || null
    const members: string[] = (groups && Array.isArray(groups[cur]) ? groups[cur] : [])
      .map((m: any) => (typeof m === "string" ? m : m?.name ? String(m.name) : ""))
      .filter((n: string) => n && n !== cur)
      .sort((a: string, b: string) => b.length - a.length)
    let matched = ""
    for (let i = notes.length - 1; i >= 0 && !matched; i--) {
      matched = members.find((n) => notes[i].includes(n)) || ""
    }
    if (!matched) break
    cur = matched
  }
  return { policyName: builtinZh(cur), entrance }
}

// ─────────────────────── Clash / Stash / Mihomo ───────────────────────
async function clashMeta(s: ProxySettings): Promise<ProxyMeta | null> {
  const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.clash)
  const h: Record<string, string> = s.secret.trim() ? { Authorization: `Bearer ${s.secret.trim()}` } : {}

  const [conns, proxies] = await Promise.all([
    getJson(`${base}/connections`, h, 1800),
    getJson(`${base}/proxies`, h, 1800),
  ])
  const pmap: Record<string, any> = (proxies && proxies.proxies) || {}

  let leaf = ""
  // 1) 最近命中 ip-api.com 的连接：chains[0] 即最终节点
  const list: any[] = conns && Array.isArray(conns.connections) ? conns.connections : []
  const hit = list
    .filter((c) => /ip-api\.com/i.test(String(c?.metadata?.host || "")))
    .sort((a, b) => (Date.parse(b?.start || "") || 0) - (Date.parse(a?.start || "") || 0))[0]
  if (hit && Array.isArray(hit.chains) && hit.chains.length > 0) leaf = String(hit.chains[0] || "")

  // 2) 兜底：从 GLOBAL / 常见入口组沿 now 字段递归展开
  if (!leaf && Object.keys(pmap).length > 0) {
    const preferred = ["GLOBAL", "Proxy", "PROXY", "节点选择", "🚀 节点选择", "代理"]
    let cur = preferred.find((n) => pmap[n]) || ""
    const seen = new Set<string>()
    for (let d = 0; d < 6 && cur && !seen.has(cur); d++) {
      seen.add(cur)
      const now = String(pmap[cur]?.now || "")
      if (!now || now === cur) break
      cur = now
    }
    if (cur && !preferred.includes(cur)) leaf = cur
  }
  if (!leaf) return null

  // 节点 server（Stash / 部分 Mihomo 会返回）
  const node = pmap[leaf] || {}
  const entrance = String(node.server || node.address || "").replace(/:\d+$/, "").trim()
  return { policyName: builtinZh(leaf), entrance }
}

// ─────────────────────────── Loon ───────────────────────────
async function loonMeta(): Promise<ProxyMeta | null> {
  const j = await getJson(`${LOON_BRIDGE_URL}?t=${Date.now()}`, {}, 1800)
  if (!j || j.client !== "loon") return null
  return {
    policyName: String(j.policyName || "").trim(),
    entrance: String(j.entranceHost || "").trim(),
  }
}

/** 统一入口：按设置的客户端查询节点名与入口 */
export async function queryProxyMeta(): Promise<ProxyMeta | null> {
  const s = getProxySettings()
  try {
    if (s.client === "surge") return s.secret.trim() ? await surgeMeta(s) : null
    if (s.client === "clash") return await clashMeta(s)
    if (s.client === "loon") return await loonMeta()
  } catch {}
  return null
}

/** 设置页连通性测试 */
export async function probeProxy(): Promise<string> {
  const s = getProxySettings()
  if (s.client === "none") return "未选择代理软件"
  if (s.client === "surge") {
    if (!s.secret.trim()) return "没有填 Surge HTTP API key"
    const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.surge)
    const j = await getJson(`${base}/v1/requests/recent`, { "X-Key": s.secret.trim() }, 4000)
    return j ? `✓ Surge 连接正常（最近请求 ${Array.isArray(j.requests) ? j.requests.length : 0} 条）` : "连不上 Surge HTTP API，检查地址与 key"
  }
  if (s.client === "clash") {
    const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.clash)
    const h: Record<string, string> = s.secret.trim() ? { Authorization: `Bearer ${s.secret.trim()}` } : {}
    const j = await getJson(`${base}/version`, h, 4000)
    return j ? `✓ 连接正常（${j.meta ? "Mihomo" : "Clash API"} ${j.version || ""}）` : "连不上 API，检查地址、端口与 Secret"
  }
  const j = await getJson(`${LOON_BRIDGE_URL}?t=${Date.now()}`, {}, 4000)
  if (!j || j.client !== "loon") return "没收到 Loon 桥接响应：确认已安装 IP 小组件桥接插件且 Loon 已开启"
  const rec: string[] = Array.isArray(j.recorded) ? j.recorded : []
  return [
    "✓ Loon 桥接正常",
    `追踪策略组：${j.group || "-"}`,
    `当前节点：${j.policyName || "未知"}`,
    `入口：${j.entranceHost || "未匹配到记录"}`,
    `已记录节点：${rec.length ? rec.join("、") : "无"}`,
  ].join("\n")
}
