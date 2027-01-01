import { DEFAULT_MAGPIE, DEFAULT_MAGPIE_WORKBUDDY, DEFAULT_RACCOON, WORKBUDDY_ICON_IMAGE, RACCOON_ICON_IMAGE, MetricBalanceData } from "./types"
import { snapshot, Snapshot } from "./gpt"
import { fetchWithTimeout } from "./http"

// ============================================================
// Magpie Web 今日用量总览
// 配置只存本机 Keychain；源码不内置任何地址或密钥。
// ============================================================

export const MAGPIE_ENDPOINT_KEY = "mgp_magpie_endpoint"
export const MAGPIE_KEY = "mgp_magpie_key"
// 保留旧键，方便升级时清理旧版手动路径设置
export const MAGPIE_QUOTA_PATH_KEY = "mgp_magpie_quota_path"
export const MAGPIE_CACHE_KEY = "mgp_magpie_cache_v1"
const MAGPIE_FILE_CACHE_PATH =
  FileManager.appGroupDocumentsDirectory + "/mgp_magpie_cache.json"
// Magpie 容器跑在 UTC 时区，"today" 默认按 UTC 算（北京时间少 8 小时），
// 显式带 tz 才能和后台「今天」对上。
const USAGE_PATH = "/api/usage/requests?period=today&tz=Asia%2FShanghai&limit=1"

export interface MagpieSettings {
  endpoint?: string
  apiKey?: string
  quotaPath?: string
}

export function getMagpieSettings(): MagpieSettings {
  const s: MagpieSettings = {}
  try {
    if (Keychain.contains(MAGPIE_ENDPOINT_KEY)) s.endpoint = Keychain.get(MAGPIE_ENDPOINT_KEY) || ""
    if (Keychain.contains(MAGPIE_KEY)) s.apiKey = Keychain.get(MAGPIE_KEY) || ""
    if (Keychain.contains(MAGPIE_QUOTA_PATH_KEY)) s.quotaPath = Keychain.get(MAGPIE_QUOTA_PATH_KEY) || ""
  } catch {}
  return s
}

export function hasMagpieConfigured(): boolean {
  const s = getMagpieSettings()
  return !!(s.endpoint || "").trim() && !!(s.apiKey || "").trim()
}

export function saveMagpieData(data: MetricBalanceData) {
  try {
    Storage.set(MAGPIE_CACHE_KEY, data, { shared: true })
    Storage.set(MAGPIE_CACHE_KEY, data)
    FileManager.writeAsStringSync(MAGPIE_FILE_CACHE_PATH, JSON.stringify(data))
  } catch {}
}

export function getMagpieData(): MetricBalanceData {
  try {
    const local =
      Storage.get<MetricBalanceData>(MAGPIE_CACHE_KEY, { shared: true }) ||
      Storage.get<MetricBalanceData>(MAGPIE_CACHE_KEY)
    let fromFile: MetricBalanceData | null = null
    if (FileManager.existsSync(MAGPIE_FILE_CACHE_PATH)) {
      try {
        const raw = FileManager.readAsStringSync(MAGPIE_FILE_CACHE_PATH)
        if (raw) fromFile = JSON.parse(raw)
      } catch {}
    }
    if (fromFile && fromFile.serviceId === "magpie") {
      const tf = Date.parse(fromFile.updatedAt || "") || 0
      const ts = Date.parse(local?.updatedAt || "") || 0
      if (!local || tf >= ts) return { ...DEFAULT_MAGPIE, ...fromFile, serviceId: "magpie" }
    }
    if (local && local.serviceId === "magpie") {
      return { ...DEFAULT_MAGPIE, ...local, serviceId: "magpie" }
    }
  } catch {}
  return DEFAULT_MAGPIE
}

/**
 * 解析用户粘贴的管理台链接，例如 http://host:port/?k=xxx。
 * 自动拆出根地址与密钥；也兼容裸地址和带 /v1 的地址。
 */
export function parseMagpieInput(input: string): { endpoint: string; apiKey: string } {
  let raw = (input || "").trim()
  if (!raw) return { endpoint: "", apiKey: "" }
  if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`

  const m = raw.match(/^(https?:\/\/[^/?#]+)/i)
  let endpoint = m ? m[1] : raw
  endpoint = endpoint.replace(/\/v1\/?$/i, "").replace(/\/+$/i, "")

  let apiKey = ""
  const q = raw.match(/[?&](?:k|key|token|api_key|auth)=([^&#]+)/i)
  if (q) {
    try { apiKey = decodeURIComponent(q[1]) } catch { apiKey = q[1] }
  }
  return { endpoint, apiKey }
}

function normalizeBase(input: string): string {
  let base = (input || "").trim()
  if (!base) return ""
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`
  return base.replace(/\/+$/i, "").replace(/\/v1\/?$/i, "").replace(/\/+$/i, "")
}

function withKeyParam(url: string, key: string): string {
  if (!key) return url
  return url + (url.includes("?") ? "&" : "?") + "k=" + encodeURIComponent(key)
}

/** 地址里的 host（小写），拿不到就返回空串。 */
function hostOf(u: string): string {
  const m = (u || "").match(/^https?:\/\/([^/?#]+)/i)
  return m ? m[1].toLowerCase() : ""
}

/**
 * 从 Scripting fetch 响应中取 Set-Cookie，只保留 name=value。
 * 反向代理 / CDN（阿里云 ESA 等）会在同一次响应里塞多个 cookie，
 * 有的实现把它们合并成「a=1; Path=/, b=2; Path=/」一整个字符串，
 * 所以这里要按「, 名字=」拆开，再挑出 magpie 自己的会话 cookie。
 */
function pickSetCookie(res: any): string {
  const parts: string[] = []
  try {
    const h = res?.headers || {}
    const map = h.map || {}
    const raw =
      map["set-cookie"] || map["Set-Cookie"] ||
      h.setCookieList || h["set-cookie"] || h.setCookieList || ""
    const list = Array.isArray(raw) ? raw : [String(raw || "")]
    for (const item of list) {
      for (const seg of String(item).split(/,(?=\s*[^;,=\s]+=)/)) {
        const pair = seg.split(";")[0].trim()
        if (pair && pair.includes("=") && !parts.includes(pair)) parts.push(pair)
      }
    }
  } catch {}

  // Magpie 自己的会话 cookie 才有效；WAF 的 acw_tc / cdn_sec_tc 只会干扰。
  const magpie = parts.filter((p) => /^magpie_web_\d+=/.test(p))
  if (magpie.length) return magpie.join("; ")
  const rest = parts.filter((p) => !/^(acw_tc|cdn_sec_tc)=/i.test(p))
  return rest.join("; ")
}

interface MagpieSession {
  cookie: string
  status: number
  location: string
}

/**
 * Magpie 的会话 cookie 名就是 magpie_web_<它自己监听的端口>，值就是 k 值。
 * 某些链路（CDN / WAF 抢先塞自己的 cookie）会让我们拿不到正确的 Set-Cookie，
 * 这时直接按这个规则拼一个，省掉一次握手。
 */
function fallbackCookie(base: string, apiKey: string): string {
  let port = "3430"
  const m = (base || "").match(/:(\d+)(?:\/|$)/)
  if (m) port = m[1]
  return `magpie_web_${port}=${apiKey}`
}

const SESSION_CACHE_KEY = "mgp_magpie_session_v1"
const SESSION_TTL = 15 * 60 * 1000

function getCachedCookie(base: string): string {
  try {
    const c = Storage.get<any>(SESSION_CACHE_KEY, { shared: true }) || Storage.get<any>(SESSION_CACHE_KEY)
    if (c && c.base === base && c.cookie && Date.now() - Number(c.at || 0) < SESSION_TTL) {
      return String(c.cookie)
    }
  } catch {}
  return ""
}

function saveCachedCookie(base: string, cookie: string) {
  if (!cookie) return
  try {
    const v = { base, cookie, at: Date.now() }
    Storage.set(SESSION_CACHE_KEY, v, { shared: true })
    Storage.set(SESSION_CACHE_KEY, v)
  } catch {}
}

function clearCachedCookie() {
  try {
    Storage.remove(SESSION_CACHE_KEY, { shared: true })
    Storage.remove(SESSION_CACHE_KEY)
  } catch {}
}

/**
 * Magpie Web 鉴权：GET /?k=KEY 返回 303 + Set-Cookie。
 * 必须取消自动重定向，否则最终 200 响应里看不到原始 Set-Cookie。
 * 顺带记录状态码与 Location，用来区分「key 不对」和「被前置网关拦去登录」。
 */
async function establishSession(base: string, apiKey: string): Promise<MagpieSession> {
  if (!apiKey) return { cookie: "", status: 0, location: "" }
  try {
    const r = await fetchWithTimeout(
      withKeyParam(`${base}/`, apiKey),
      {
        method: "GET",
        allowInsecureRequest: base.startsWith("http://"),
        handleRedirect: async () => null,
      },
      2500,
    )
    const h: any = r?.headers || {}
    const location = String(h.location || h.map?.location || h["Location"] || "")
    const cookie = pickSetCookie(r)
    if (cookie) saveCachedCookie(base, cookie)
    return { cookie, status: Number(r?.status ?? 0), location }
  } catch {
    return { cookie: "", status: 0, location: "" }
  }
}

async function resolveSessionCookie(base: string, apiKey: string): Promise<string> {
  const cached = getCachedCookie(base)
  if (cached) return cached
  const sess = await establishSession(base, apiKey)
  const cookie = sess.cookie || fallbackCookie(base, apiKey)
  if (cookie) saveCachedCookie(base, cookie)
  return cookie
}

function n(v: any): number {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

function compact(v: number): string {
  const x = Math.max(0, v)
  const trim = (s: string) => s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s
  if (x >= 1_000_000_000) return `${trim((x / 1_000_000_000).toFixed(2))}B`
  if (x >= 1_000_000) return `${trim((x / 1_000_000).toFixed(2))}M`
  if (x >= 1_000) return `${trim((x / 1_000).toFixed(1))}K`
  return Math.round(x).toLocaleString()
}

function parseUsage(json: any): MetricBalanceData | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null

  const calls = n(json.calls)
  const errors = n(json.errors)
  const input = n(json.input)
  const output = n(json.output)
  const cacheRead = n(json.cache_read)
  const cacheWrite = n(json.cache_write)
  const cacheUnknown = n(json.cache_unknown)
  const cost = n(json.cost)
  const totalTokens = input + output + cacheRead + cacheWrite

  // 与 Magpie Web 前端公式一致：缓存读取 / 可判定的总 prompt token。
  const prompt = Math.max(0, input + cacheRead + cacheWrite - cacheUnknown)
  const hitRate = prompt > 0 ? Math.max(0, Math.min(100, (cacheRead / prompt) * 100)) : 0
  const successRate = calls > 0 ? Math.max(0, Math.min(100, ((calls - errors) / calls) * 100)) : 100

  const providers = Array.isArray(json.providers)
    ? json.providers.length
    : Array.isArray(json?.by?.provider)
      ? json.by.provider.length
      : 0

  return {
    ...DEFAULT_MAGPIE,
    statusText: "在线",
    mainLabel: "今日 Tokens",
    mainValue: compact(totalTokens),
    prefix: "",
    progressPct: Math.round(hitRate * 10) / 10,
    subLabel1: "请求",
    subValue1: Math.round(calls).toLocaleString(),
    subLabel2: "成功率",
    subValue2: `${(Math.round(successRate * 10) / 10).toFixed(1)}%`,
    footerLeft: `$${cost.toFixed(2)} · ${providers}个供应商`,
    updatedAt: new Date().toISOString(),
  }
}

/** 刷新 Magpie 今日用量：Token、缓存命中率、请求数、成功率、费用、供应商数。 */
export async function refreshMagpieData(): Promise<MetricBalanceData | null> {
  const settings = getMagpieSettings()
  const base = normalizeBase(settings.endpoint || "")
  const apiKey = (settings.apiKey || "").trim()
  if (!base || !apiKey) return null

  const seed: MetricBalanceData = {
    ...DEFAULT_MAGPIE,
    statusText: "已配置",
    mainLabel: "正在连接网关",
    mainValue: "--",
    footerLeft: "等待首次用量同步",
    updatedAt: new Date().toISOString(),
  }
  const existing = getMagpieData()
  if (existing.statusText === "未配置" || existing.statusText === "等待更新") saveMagpieData(seed)

  let cookie = await resolveSessionCookie(base, apiKey)

  try {
    let res = await fetchWithTimeout(
      `${base}${USAGE_PATH}`,
      {
        method: "GET",
        headers: { Accept: "application/json", Cookie: cookie },
        allowInsecureRequest: base.startsWith("http://"),
      },
      5000,
    )
    // 缓存的 cookie 失效时重握手重试一次
    if (res && (res.status === 401 || (res.status >= 300 && res.status < 400))) {
      clearCachedCookie()
      const sess = await establishSession(base, apiKey)
      const freshCookie = sess.cookie || fallbackCookie(base, apiKey)
      if (freshCookie && freshCookie !== cookie) {
        cookie = freshCookie
        res = await fetchWithTimeout(
          `${base}${USAGE_PATH}`,
          {
            method: "GET",
            headers: { Accept: "application/json", Cookie: cookie },
            allowInsecureRequest: base.startsWith("http://"),
          },
          4500,
        )
      }
    }
    if (res.ok) {
      const json: any = await res.json().catch(() => null)
      const data = parseUsage(json)
      if (data) {
        saveMagpieData(data)
        return data
      }
    } else {
      // 保留旧的数值，只把状态写清楚，方便判断是 k 值错还是被网关挡住。
      const st = Number(res?.status ?? 0)
      const cur = getMagpieData()
      let text = ""
      let footer = cur.footerLeft
      if (st === 401) {
        text = "密钥无效"
        footer = "检查 k 值是否正确"
      } else if (st >= 300 && st < 400) {
        const h: any = res?.headers || {}
        const locHost = hostOf(String(h.location || h.map?.location || ""))
        text = "被网关拦截"
        footer = locHost && locHost !== hostOf(base) ? `跳转到 ${locHost}` : "前置网关要求登录"
      } else {
        text = `连接失败 ${st}`
      }
      saveMagpieData({ ...cur, statusText: text, footerLeft: footer })
      return { ...cur, statusText: text, footerLeft: footer }
    }
  } catch (e) {
    console.log("Magpie 今日用量刷新失败:", e)
  }
  return getMagpieData()
}

// ═════════════════════════════════════════════════════════════════
// WorkBuddy 账号池积分（数据来自 /api/usage/quotas）
// ═════════════════════════════════════════════════════════════════
export const MAGPIE_WB_CACHE_KEY = "mgp_magpie_wb_cache_v1"

const WB_FILE_CACHE_PATH =
  FileManager.appGroupDocumentsDirectory + "/mgp_wbquota_cache.json"
const QUOTAS_PATH = "/api/usage/quotas"

const WB_KEYCHAIN_KEY = "mgp_wbquota_data"

/**
 * 三条通道同时写：Storage（共享/本地）、App Group 文件、Keychain。
 * Keychain 是最稳的——配置就存在那儿，小组件读配置没问题，读数据也应该没问题。
 */
function saveWbQuotaData(d: MetricBalanceData) {
  const json = JSON.stringify(d)
  try {
    Storage.set(MAGPIE_WB_CACHE_KEY, d, { shared: true })
    Storage.set(MAGPIE_WB_CACHE_KEY, d)
  } catch {}
  try {
    FileManager.writeAsStringSync(WB_FILE_CACHE_PATH, json)
  } catch {}
  try {
    Keychain.set(WB_KEYCHAIN_KEY, json, { accessibility: "first_unlock_this_device" })
  } catch {}
}

function fmtInt(v: number): string {
  return Math.round(v).toLocaleString()
}

/** 读取缓存的账号池汇总（小组件渲染用，不打网络）。 */
export function getMagpieWorkBuddyData(): MetricBalanceData {
  let best: MetricBalanceData | null = null
  try {
    const d =
      Storage.get<MetricBalanceData>(MAGPIE_WB_CACHE_KEY, { shared: true }) ||
      Storage.get<MetricBalanceData>(MAGPIE_WB_CACHE_KEY)
    if (d && (d.brandTitle === "WorkBuddy" || d.brandTitle === "Magpie WorkBuddy")) best = d
  } catch {}
  // 文件兜底：小组件的 Storage 共享通道偶尔不给力，App Group 里的文件更稳。
  try {
    if (FileManager.existsSync(WB_FILE_CACHE_PATH)) {
      const raw = FileManager.readAsStringSync(WB_FILE_CACHE_PATH)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && (f.brandTitle === "WorkBuddy" || f.brandTitle === "Magpie WorkBuddy")) {
          if (!best) {
            best = f
          } else {
            const tb = Date.parse(best.updatedAt || "") || 0
            const tf = Date.parse(f.updatedAt || "") || 0
            if (tf > tb) best = f
          }
        }
      }
    }
  } catch {}
  // Keychain 兜底：配置就在 Keychain 里，小组件读得到配置就一定能读到这里
  try {
    if (Keychain.contains(WB_KEYCHAIN_KEY)) {
      const raw = Keychain.get(WB_KEYCHAIN_KEY) || ""
      if (raw) {
        const k = JSON.parse(raw)
        if (k && (k.brandTitle === "WorkBuddy" || k.brandTitle === "Magpie WorkBuddy")) {
          if (!best) {
            best = k
          } else {
            const tb = Date.parse(best.updatedAt || "") || 0
            const tk = Date.parse(k.updatedAt || "") || 0
            if (tk > tb) best = k
          }
        }
      }
    }
  } catch {}

  // 图标是 UI 对象，JSON 序列化后会丢，读回来时用常量补上
  return best
    ? { ...DEFAULT_MAGPIE_WORKBUDDY, ...best, iconImage: WORKBUDDY_ICON_IMAGE }
    : DEFAULT_MAGPIE_WORKBUDDY
}

/**
 * 汇总 Magpie 里所有 WorkBuddy 账号的积分：
 * 每个账号优先取 Total credits（基础额度 + 额外积分），没有就退回 Extra credits。
 * 剩余 = limit - amount，整体百分比按「剩余合计 / 额度合计」加权。
 */
const WB_LOGINS_CACHE_KEY = "mgp_wb_logins_cache"
const RACCOON_LOGINS_CACHE_KEY = "mgp_raccoon_logins_cache"
const WB_LOGINS_TTL = 5 * 60 * 1000

/** 读各账号的开启状态，带缓存。返回 user -> on（providerId 默认 workbuddy） */
async function loadEnabledMap(base: string, cookie: string, providerId = "workbuddy"): Promise<Map<string, boolean>> {
  const cacheKey = providerId === "workbuddy" ? WB_LOGINS_CACHE_KEY : RACCOON_LOGINS_CACHE_KEY
  let cached: any = null
  try {
    cached = Storage.get<any>(cacheKey, { shared: true }) || Storage.get<any>(cacheKey)
  } catch {}
  if (cached && cached.map && Date.now() - (cached.at || 0) < WB_LOGINS_TTL) {
    return new Map(Object.entries(cached.map as Record<string, boolean>))
  }
  try {
    const res: any = await fetchWithTimeout(
      `${base}/api/providers`,
      {
        method: "GET",
        headers: { Accept: "application/json", Cookie: cookie },
        allowInsecureRequest: base.startsWith("http://"),
      },
      4000,
    )
    if (res.ok) {
      const j: any = await res.json().catch(() => null)
      const prov = (j?.providers || []).find((x: any) => x?.id === providerId)
      const logins = prov?.account?.logins || []
      const map: Record<string, boolean> = {}
      for (const l of logins) {
        if (l?.user) map[String(l.user)] = l.on !== false
      }
      if (Object.keys(map).length > 0) {
        try {
          Storage.set(cacheKey, { at: Date.now(), map }, { shared: true })
          Storage.set(cacheKey, { at: Date.now(), map })
        } catch {}
        return new Map(Object.entries(map))
      }
    }
  } catch {}
  // 网络失败：用过期缓存兜底，总比当成全开启乱算强
  if (cached && cached.map) return new Map(Object.entries(cached.map as Record<string, boolean>))
  return new Map()
}

export async function refreshMagpieWorkBuddyData(): Promise<MetricBalanceData | null> {
  const settings = getMagpieSettings()
  const base = normalizeBase(settings.endpoint || "")
  const apiKey = (settings.apiKey || "").trim()
  const prev = getMagpieWorkBuddyData()
  const keepPrev = (status: string) =>
    prev.mainValue && prev.mainValue !== "--"
      ? { ...prev, statusText: status, updatedAt: prev.updatedAt }
      : null

  // 把状态写进缓存，小组件上就能直接看到卡在哪一步。
  const saveState = (statusText: string, footerLeft: string) => {
    const d: MetricBalanceData = {
      ...DEFAULT_MAGPIE_WORKBUDDY,
      statusText,
      footerLeft,
      updatedAt: new Date().toISOString(),
    }
    saveWbQuotaData(d)
    return d
  }

  if (!base || !apiKey) return saveState("未配置", "先配上面的 Magpie 网关")

  const cookie = await resolveSessionCookie(base, apiKey)

  try {
    // quotas / 今日用量 / 账号启用状态 三路并行，彻底避免串行叠加超时
    const [res, usageRes, enabledMap] = await Promise.all([
      fetchWithTimeout(
        `${base}${QUOTAS_PATH}`,
        {
          method: "GET",
          headers: { Accept: "application/json", Cookie: cookie },
          allowInsecureRequest: base.startsWith("http://"),
        },
        5000,
      ),
      fetchWithTimeout(
        `${base}/api/usage/requests?period=today&tz=Asia%2FShanghai&limit=1`,
        {
          method: "GET",
          headers: { Accept: "application/json", Cookie: cookie },
          allowInsecureRequest: base.startsWith("http://"),
        },
        5000,
      ).catch(() => null),
      loadEnabledMap(base, cookie).catch(() => new Map<string, boolean>()),
    ])

    if (!res.ok) {
      const st = Number(res?.status ?? 0)
      if (st === 401 || (st >= 300 && st < 400)) clearCachedCookie()
      if (st === 401) return saveState("密钥无效", "检查 Magpie 的 k 值")
      if (st >= 300 && st < 400) return saveState("被网关拦截", "前置网关要求登录")
      return saveState(`接口错误 ${st}`, "Magpie 接口异常")
    }

    const list: any = await res.json().catch(() => null)
    const rows = Array.isArray(list) ? list : []
    const accts = rows.filter((p: any) =>
      String(p?.provider || "").toLowerCase().includes("workbuddy"),
    )

    let remain = 0      // 只算已开启的账号
    let total = 0
    let used = 0
    let count = 0
    let enabledCount = 0
    for (const a of accts) {
      const wins = Array.isArray(a?.windows) ? a.windows : []
      const w =
        wins.find((x: any) => String(x?.name || "") === "Total credits") ||
        wins.find((x: any) => String(x?.name || "") === "Extra credits")
      if (!w) continue
      const limit = n(w.limit)
      if (!(limit > 0)) continue
      // amount 是已用量；个别窗口不给 amount 时用 used（百分比）折算。
      const amount = w.amount != null ? n(w.amount) : (limit * n(w.used)) / 100
      const left = Math.max(0, limit - amount)
      count += 1
      // 没在 providers 里出现过的账号按「开启」处理，避免接口异常时整块归零
      const isOn = enabledMap.get(String(a?.user || "")) !== false
      if (!isOn) continue
      enabledCount += 1
      total += limit
      used += amount
      remain += left
    }
    if (!count) {
      // 这次没读到账号，别把卡片清空，保留上次成功的数字
      const kept = keepPrev("刷新失败")
      if (kept) return kept
      return saveState("无账号数据", "Magpie 里没找到 WorkBuddy 账号")
    }

    // 今日积分：接口顶层就有 credits 汇总（各行明细有 500 条上限，靠 rows 累加会少算）
    let todayUsed = 0
    try {
      if (usageRes && usageRes.ok) {
        const j: any = await usageRes.json().catch(() => null)
        todayUsed = Number(j?.credits) || 0
        // 顶层没给就用 callerKeys 汇总兜底
        if (!todayUsed) {
          const ck = Array.isArray(j?.callerKeys) ? j.callerKeys : []
          for (const k of ck) todayUsed += Number(k?.credits || 0) || 0
        }
      }
    } catch {}


    const pct = total > 0 ? Math.max(0, Math.min(100, (remain / total) * 100)) : 0
    const data: MetricBalanceData = {
      ...DEFAULT_MAGPIE_WORKBUDDY,
      statusText: "在线",
      mainValue: fmtInt(remain),
      progressPct: Math.round(pct * 10) / 10,
      subLabel1: "今日",
      subValue1:
        todayUsed >= 100
          ? fmtInt(todayUsed)
          : String(Math.round(todayUsed * 10) / 10),
      subLabel2: "已用",
      subValue2: fmtInt(used),
      footerLeft: `${enabledCount}/${count} 启用`,
      updatedAt: new Date().toISOString(),
    }
    saveWbQuotaData(data)
    return data
  } catch (e) {
    console.log("Magpie WorkBuddy 刷新失败:", e)
    const kept = keepPrev("连接失败")
    if (kept) return kept
    return saveState("连接失败", "检查网络或 Magpie 地址")
  }
  return getMagpieWorkBuddyData()
}

// ═════════════════════════════════════════════════════════════════
// 商汤小浣熊账号积分（数据来自 /api/usage/quotas 的 raccoon）
// ═════════════════════════════════════════════════════════════════
export const MAGPIE_RC_CACHE_KEY = "mgp_magpie_rc_cache_v1"

const RC_FILE_CACHE_PATH =
  FileManager.appGroupDocumentsDirectory + "/mgp_rcquota_cache.json"

const RC_KEYCHAIN_KEY = "mgp_rcquota_data"

function isRaccoonData(d: any): boolean {
  return !!d && (d.brandTitle === "小浣熊" || d.brandTitle === "商汤小浣熊")
}

/** 三条通道同时写：Storage（共享/本地）、App Group 文件、Keychain。 */
function saveRcQuotaData(d: MetricBalanceData) {
  const json = JSON.stringify(d)
  try {
    Storage.set(MAGPIE_RC_CACHE_KEY, d, { shared: true })
    Storage.set(MAGPIE_RC_CACHE_KEY, d)
  } catch {}
  try {
    FileManager.writeAsStringSync(RC_FILE_CACHE_PATH, json)
  } catch {}
  try {
    Keychain.set(RC_KEYCHAIN_KEY, json, { accessibility: "first_unlock_this_device" })
  } catch {}
}

/** 读取缓存的小浣熊积分汇总（小组件渲染用，不打网络）。 */
export function getMagpieRaccoonData(): MetricBalanceData {
  let best: MetricBalanceData | null = null
  const newest = (a: MetricBalanceData, b: MetricBalanceData) =>
    (Date.parse(b.updatedAt || "") || 0) > (Date.parse(a.updatedAt || "") || 0) ? b : a
  try {
    const d =
      Storage.get<MetricBalanceData>(MAGPIE_RC_CACHE_KEY, { shared: true }) ||
      Storage.get<MetricBalanceData>(MAGPIE_RC_CACHE_KEY)
    if (isRaccoonData(d)) best = d
  } catch {}
  try {
    if (FileManager.existsSync(RC_FILE_CACHE_PATH)) {
      const raw = FileManager.readAsStringSync(RC_FILE_CACHE_PATH)
      if (raw) {
        const f = JSON.parse(raw)
        if (isRaccoonData(f)) best = best ? newest(best, f) : f
      }
    }
  } catch {}
  try {
    if (Keychain.contains(RC_KEYCHAIN_KEY)) {
      const raw = Keychain.get(RC_KEYCHAIN_KEY) || ""
      if (raw) {
        const k = JSON.parse(raw)
        if (isRaccoonData(k)) best = best ? newest(best, k) : k
      }
    }
  } catch {}

  // 图标是 UI 对象，JSON 序列化后会丢，读回来时用常量补上
  return best
    ? { ...DEFAULT_RACCOON, ...best, iconImage: RACCOON_ICON_IMAGE }
    : DEFAULT_RACCOON
}

/** 上海时区的今天 YYYY-MM-DD */
function shanghaiToday(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** 上海时区今天 00:00 对应的 UTC 毫秒时间戳 */
function shanghaiMidnightMs(): number {
  const d = new Date(Date.now() + 8 * 60 * 60 * 1000)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 8 * 60 * 60 * 1000
}

/**
 * 用 /api/usage/quotas/history 的读数算上海自然日「今日已用」。
 * quotas 里的 daily.days 是 Magpie 按容器本地时区（UTC）分桶的，
 * 和北京时间差 8 小时（00:00–08:00 会找不到当天桶，显示 0；08:00 之后也漏算凌晨），
 * 所以优先用读数：取上海零点前最后一次读数作基准，与最新读数求差。
 */
function rcHistoryTodayUsed(
  hist: any,
  targets: { user: string; window: string }[],
): number | null {
  if (!Array.isArray(hist) || !targets.length) return null
  const midnight = shanghaiMidnightMs()
  let sum = 0
  let hit = 0
  for (const t of targets) {
    const h = hist.find(
      (x: any) =>
        String(x?.provider || "").toLowerCase() === "raccoon" &&
        String(x?.user || "").toLowerCase() === t.user,
    )
    if (!h) continue
    const lines: any[] = Array.isArray(h.lines) ? h.lines : []
    const ln =
      lines.find((x: any) => String(x?.name || "") === t.window) ||
      lines.find((x: any) => String(x?.name || "") === "Credits")
    if (!ln || !Array.isArray(ln.points) || !ln.points.length) continue
    const pts = ln.points
      .map((p: any) => {
        const limit = n(p?.limit)
        const used = limit > 0 ? (limit * (100 - n(p?.left))) / 100 : NaN
        return { at: Date.parse(String(p?.at || "")) || 0, used }
      })
      .filter((p: any) => p.at > 0 && Number.isFinite(p.used))
      .sort((a: any, b: any) => a.at - b.at)
    if (!pts.length) continue
    hit += 1
    // 找跨过上海零点的那一次读数：零点前的最后一次读数作为基准；
    // 若零点后读数反而变小（额度重置），以重置后首个读数作为基准。
    let base: number | null = null
    let start: number | null = null
    for (const p of pts) {
      if (p.at < midnight) base = p.used
      else {
        start = base == null ? p.used : p.used >= base ? base : p.used
        break
      }
    }
    if (start == null) start = pts[0].used
    const last = pts[pts.length - 1].used
    sum += Math.max(0, last - start)
  }
  return hit ? sum : null
}

/**
 * 汇总 Magpie 里所有小浣熊账号的积分：
 * 每个账号优先取 Credits（总积分池），没有就退回 Total credits / Extra credits / Daily pool。
 * 剩余 = limit - amount，整体百分比按「剩余合计 / 额度合计」加权。
 */
export async function refreshMagpieRaccoonData(): Promise<MetricBalanceData | null> {
  const settings = getMagpieSettings()
  const base = normalizeBase(settings.endpoint || "")
  const apiKey = (settings.apiKey || "").trim()
  const prev = getMagpieRaccoonData()
  const keepPrev = (status: string) =>
    prev.mainValue && prev.mainValue !== "--"
      ? { ...prev, statusText: status, updatedAt: prev.updatedAt }
      : null

  const saveState = (statusText: string, footerLeft: string) => {
    const d: MetricBalanceData = {
      ...DEFAULT_RACCOON,
      statusText,
      footerLeft,
      updatedAt: new Date().toISOString(),
    }
    saveRcQuotaData(d)
    return d
  }

  if (!base || !apiKey) return saveState("未配置", "先配上面的 Magpie 网关")

  const cookie = await resolveSessionCookie(base, apiKey)

  try {
    const [res, enabledMap, hist] = await Promise.all([
      fetchWithTimeout(
        `${base}${QUOTAS_PATH}`,
        {
          method: "GET",
          headers: { Accept: "application/json", Cookie: cookie },
          allowInsecureRequest: base.startsWith("http://"),
        },
        5000,
      ),
      loadEnabledMap(base, cookie, "raccoon").catch(() => new Map<string, boolean>()),
      fetchWithTimeout(
        `${base}/api/usage/quotas/history?days=2`,
        {
          method: "GET",
          headers: { Accept: "application/json", Cookie: cookie },
          allowInsecureRequest: base.startsWith("http://"),
        },
        5000,
      )
        .then((r: any) => (r && r.ok ? r.json() : null))
        .catch(() => null),
    ])

    if (!res.ok) {
      const st = Number(res?.status ?? 0)
      if (st === 401 || (st >= 300 && st < 400)) clearCachedCookie()
      if (st === 401) return saveState("密钥无效", "检查 Magpie 的 k 值")
      if (st >= 300 && st < 400) return saveState("被网关拦截", "前置网关要求登录")
      return saveState(`接口错误 ${st}`, "Magpie 接口异常")
    }

    const list: any = await res.json().catch(() => null)
    const rows = Array.isArray(list) ? list : []
    const accts = rows.filter((p: any) => {
      const id = String(p?.provider || "").toLowerCase()
      return id === "raccoon" || id.includes("raccoon") || String(p?.name || "").includes("小浣熊")
    })

    let remain = 0
    let total = 0
    let used = 0
    let count = 0
    let enabledCount = 0
    const utcToday = new Date().toISOString().slice(0, 10)
    let todayUsed = 0
    const histTargets: { user: string; window: string }[] = []
    for (const a of accts) {
      const wins = Array.isArray(a?.windows) ? a.windows : []
      const w =
        wins.find((x: any) => String(x?.name || "") === "Credits") ||
        wins.find((x: any) => String(x?.name || "") === "Total credits") ||
        wins.find((x: any) => String(x?.name || "") === "Extra credits") ||
        wins.find((x: any) => String(x?.name || "") === "Daily pool") ||
        wins.find((x: any) => n(x?.limit) > 0)
      if (!w) continue
      const limit = n(w.limit)
      if (!(limit > 0)) continue
      const amount = w.amount != null ? n(w.amount) : (limit * n(w.used)) / 100
      const left = Math.max(0, limit - amount)
      count += 1
      // 没在 providers 里出现过的账号按「开启」处理，避免接口异常时整块归零
      const isOn = enabledMap.get(String(a?.user || "")) !== false
      if (!isOn) continue
      enabledCount += 1
      total += limit
      used += amount
      remain += left

      histTargets.push({
        user: String(a?.user || "").toLowerCase(),
        window: String(w?.name || ""),
      })

      // 兜底：history 拉不到时用 daily.days（Magpie 按 UTC 日分桶，取当前这一桶）
      const days = Array.isArray(a?.daily?.days) ? a.daily.days : []
      for (const d of days) {
        if (String(d?.day || "") === utcToday) todayUsed += n(d?.used)
      }
    }
    const histToday = rcHistoryTodayUsed(hist, histTargets)
    if (histToday != null) todayUsed = histToday
    if (!count) {
      const kept = keepPrev("刷新失败")
      if (kept) return kept
      return saveState("无账号数据", "Magpie 里没找到小浣熊账号")
    }

    const pct = total > 0 ? Math.max(0, Math.min(100, (remain / total) * 100)) : 0
    const data: MetricBalanceData = {
      ...DEFAULT_RACCOON,
      statusText: "在线",
      mainValue: fmtInt(remain),
      progressPct: Math.round(pct * 10) / 10,
      subLabel1: "今日",
      subValue1:
        todayUsed >= 100
          ? fmtInt(todayUsed)
          : String(Math.round(todayUsed * 10) / 10),
      subLabel2: "已用",
      subValue2: fmtInt(used),
      footerLeft: `${enabledCount}/${count} 启用`,
      updatedAt: new Date().toISOString(),
    }
    saveRcQuotaData(data)
    return data
  } catch (e) {
    console.log("Magpie 小浣熊刷新失败:", e)
    const kept = keepPrev("连接失败")
    if (kept) return kept
    return saveState("连接失败", "检查网络或 Magpie 地址")
  }
}

const GPT_CACHE = 'mgp_gpt_v1'
const GPT_FAILURE = 'mgp_gpt_manual_failure'
export function recentManualFailure(old: Snapshot | null): boolean {
  try {
    const at = Number(Storage.get<number>(GPT_FAILURE, { shared: true }) || 0)
    return at > (old?.fetched || 0) && Date.now() - at < 30000
  } catch { return false }
}
export function resetGPT() {
  Storage.remove(GPT_FAILURE, { shared: true })
  Storage.remove(GPT_CACHE, { shared: true })
  clearCachedCookie()
}
export function cachedGPT(): Snapshot | null {
  try { return Storage.get<Snapshot>(GPT_CACHE, { shared: true }) || null }
  catch { return null }
}
async function requestGPT(manual: boolean): Promise<Snapshot | null> {
  const { endpoint, apiKey } = getMagpieSettings()
  if (!endpoint || !apiKey) return null
  const base = normalizeBase(endpoint)
  const cookie = manual
    ? getCachedCookie(base) || fallbackCookie(base, apiKey)
    : await resolveSessionCookie(base, apiKey)
  const res = await fetchWithTimeout(`${base}${QUOTAS_PATH}`, {
    method: 'GET', headers: { Accept: 'application/json', Cookie: cookie },
    allowInsecureRequest: base.startsWith('http://'),
    handleRedirect: async () => null,
  }, manual ? 3000 : 5000)
  if (!res.ok) {
    if ([301,302,303,307,308,401,403].includes(res.status)) clearCachedCookie()
    return null
  }
  const rows = await res.json()
  if (!Array.isArray(rows)) return null
  const current = getMagpieSettings()
  return current.endpoint === endpoint && current.apiKey === apiKey ? snapshot(rows) : null
}

let pendingTap: Promise<Snapshot | null> | undefined
export function refreshGPT(manual = false): Promise<Snapshot | null> {
  if (pendingTap) return pendingTap
  if (!manual) return updateGPT(false)
  pendingTap = updateGPT(true).finally(() => { pendingTap = undefined })
  return pendingTap
}
async function updateGPT(manual: boolean): Promise<Snapshot | null> {
  const started = Date.now()
  let timer: any
  const job = requestGPT(manual).catch(() => null)
  // Only commit the winning result. A late response must not overwrite a newer tap.
  const data = manual ? await Promise.race([job, new Promise<null>(resolve => {
    timer = setTimeout(() => resolve(null), 3000)
  })]) : await job
  if (timer != null) clearTimeout(timer)
  try {
    if (data) {
      if ((cachedGPT()?.fetched || 0) > started) return cachedGPT()
      Storage.set(GPT_CACHE, data, { shared: true })
      Storage.remove(GPT_FAILURE, { shared: true })
    } else if (manual) Storage.set(GPT_FAILURE, Date.now(), { shared: true })
  } catch {}
  if (manual) console.log('GPT manual refresh', data ? 'ok' : 'failed', Date.now() - started, 'ms')
  return data
}
