// ============================================================
// 机场订阅卡片：数据层
// 全部数据来自订阅响应头，不用手填：
//   subscription-userinfo: upload / download / total / expire
//   content-disposition:   机场名字
// ============================================================
import { DEFAULT_SUB, SubCardData } from "./types"
import { fetchWithTimeout } from "./ipinfo"

export const SUB_NAME_KEY = "dashboard_kit_sub_name"
export const SUB_URL_KEY = "dashboard_kit_sub_url"
export const SUB_DATA_KEY = "dashboard_kit_sub_data"
const SUB_DAILY_KEY = "dashboard_kit_sub_daily"

export interface SubSettings {
  name: string // 可选覆盖，留空用订阅里的名字
  url: string
}

const SUB_CACHE_FILE = FileManager.appGroupDocumentsDirectory + "/dashboard_kit_sub_data.json"

export function getSubSettings(): SubSettings {
  const str = (k: string) => {
    try { return Keychain.contains(k) ? Keychain.get(k) || "" : "" } catch { return "" }
  }
  return { name: str(SUB_NAME_KEY), url: str(SUB_URL_KEY) }
}

export function saveSubSettings(s: SubSettings) {
  try {
    Keychain.set(SUB_NAME_KEY, s.name || "", { accessibility: "first_unlock_this_device" })
    Keychain.set(SUB_URL_KEY, s.url || "", { accessibility: "first_unlock_this_device" })
  } catch {}
}

export function hasSubConfigured(): boolean {
  return !!getSubSettings().url.trim()
}

function saveSubData(d: SubCardData) {
  const json = JSON.stringify(d)
  try { FileManager.writeAsStringSync(SUB_CACHE_FILE, json) } catch {}
  try {
    Storage.set(SUB_DATA_KEY, d, { shared: true })
    Storage.set(SUB_DATA_KEY, d)
  } catch {}
  try { Keychain.set(SUB_DATA_KEY, json, { accessibility: "first_unlock_this_device" }) } catch {}
}

export function getSubData(): SubCardData {
  let best: SubCardData | null = null
  const better = (a: SubCardData | null, b: SubCardData | null) => {
    if (!a) return b
    if (!b) return a
    return (Date.parse(b.updatedAt || "") || 0) > (Date.parse(a.updatedAt || "") || 0) ? b : a
  }
  try {
    const d =
      Storage.get<SubCardData>(SUB_DATA_KEY, { shared: true }) ||
      Storage.get<SubCardData>(SUB_DATA_KEY)
    if (d && typeof d === "object" && "pct" in d) best = d
  } catch {}
  try {
    if (FileManager.existsSync(SUB_CACHE_FILE)) {
      const raw = FileManager.readAsStringSync(SUB_CACHE_FILE)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && "pct" in f) best = better(best, f)
      }
    }
  } catch {}
  try {
    if (Keychain.contains(SUB_DATA_KEY)) {
      const raw = Keychain.get(SUB_DATA_KEY) || ""
      if (raw) {
        const k = JSON.parse(raw)
        if (k && "pct" in k) best = better(best, k)
      }
    }
  } catch {}
  return best ? { ...DEFAULT_SUB, ...best } : DEFAULT_SUB
}

function parseUserInfo(raw: string): { used: number; total: number; expire: number } | null {
  if (!raw) return null
  const get = (k: string) => {
    const m = raw.match(new RegExp(`${k}=([0-9]+)`, "i"))
    return m ? Number(m[1]) : 0
  }
  const up = get("upload")
  const down = get("download")
  const total = get("total")
  const expire = get("expire")
  if (!up && !down && !total) return null
  return { used: up + down, total, expire }
}

/** content-disposition 里的机场名：filename*=UTF-8''xxx 或 filename="xxx" */
function parseName(raw: string): string {
  if (!raw) return ""
  const star = raw.match(/filename\*=UTF-8''([^;]+)/i)
  if (star) {
    try { return decodeURIComponent(star[1]).trim() } catch { return star[1].trim() }
  }
  const plain = raw.match(/filename="?([^";]+)"?/i)
  if (plain) {
    try { return decodeURIComponent(plain[1]).trim() } catch { return plain[1].trim() }
  }
  return ""
}

function headerValue(res: any, name: string): string {
  try {
    const h = res?.headers || {}
    const lname = name.toLowerCase()
    if (h[lname] != null) return String(h[lname])
    if (h[name] != null) return String(h[name])
    const map = h.map || {}
    if (map[lname] != null) return String(map[lname])
    if (map[name] != null) return String(map[name])
    if (typeof h.get === "function") return String(h.get(name) || "")
  } catch {}
  return ""
}

export function fmtGB(bytes: number): string {
  const gb = bytes / 1024 / 1024 / 1024
  if (gb >= 100) return gb.toFixed(0)
  if (gb >= 10) return gb.toFixed(1)
  return gb.toFixed(2)
}

function todayKey(): string {
  try {
    const d = new Date()
    const p = (n: number) => (n < 10 ? "0" + n : String(n))
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  } catch {
    return ""
  }
}

/** 每天的用量基线，用来算「今日使用」 */
function readDaily(): { date: string; used: number } | null {
  try {
    const raw = Storage.get<any>(SUB_DAILY_KEY, { shared: true }) || Storage.get<any>(SUB_DAILY_KEY)
    if (raw && typeof raw === "object" && raw.date) return raw
  } catch {}
  return null
}

function writeDaily(d: { date: string; used: number }) {
  try {
    Storage.set(SUB_DAILY_KEY, d, { shared: true })
    Storage.set(SUB_DAILY_KEY, d)
  } catch {}
}

export async function refreshSubData(): Promise<SubCardData> {
  const s = getSubSettings()
  const prev = getSubData()

  if (!s.url.trim()) {
    const d: SubCardData = { ...DEFAULT_SUB, name: s.name || "机场订阅", updatedAt: new Date().toISOString() }
    saveSubData(d)
    return d
  }

  try {
    const subUrl = s.url.trim()
    const res = await fetchWithTimeout(
      subUrl,
      {
        method: "GET",
        headers: { "User-Agent": "clash-verge/v2.0.0", Accept: "*/*" },
        allowInsecureRequest: subUrl.startsWith("http://"),
      },
      6000,
    )

    const info = parseUserInfo(headerValue(res, "subscription-userinfo"))
    if (!res.ok || !info) {
      const d: SubCardData = { ...prev, name: s.name || prev.name, updatedAt: new Date().toISOString() }
      saveSubData(d)
      return d
    }

    // 名字：设置里的优先，否则用订阅 head 里的
    const headName = parseName(headerValue(res, "content-disposition"))
    const name = (s.name || "").trim() || headName || prev.name || "机场订阅"

    const totalBytes = info.total
    const usedBytes = Math.max(0, info.used)
    const remainBytes = Math.max(0, totalBytes - usedBytes)
    const pct = totalBytes > 0 ? Math.min(100, Math.max(0, (usedBytes / totalBytes) * 100)) : 0

    // 到期时间 / 重置日（取 expire 的「日」，机场一般按这个日子重置）
    let expireText = ""
    let resetDay = 0
    if (info.expire > 0) {
      const ed = new Date(info.expire * 1000)
      const p2 = (n: number) => (n < 10 ? "0" + n : String(n))
      expireText = `${ed.getFullYear()}-${p2(ed.getMonth() + 1)}-${p2(ed.getDate())}`
      resetDay = ed.getDate()
    }

    // 今日用量：每天第一次拉取时记基线
    const tk = todayKey()
    let daily = readDaily()
    if (!daily || daily.date !== tk) {
      daily = { date: tk, used: usedBytes }
      writeDaily(daily)
    }
    const todayBytes = Math.max(0, usedBytes - daily.used)

    // 日均可用 = 剩余流量 / 距离下次重置的天数
    let dailyBytes = 0
    let nextResetText = ""
    let daysToReset = 0
    if (resetDay > 0) {
      const now = new Date()
      let next = new Date(now.getFullYear(), now.getMonth(), resetDay)
      if (next.getTime() <= now.getTime()) next = new Date(now.getFullYear(), now.getMonth() + 1, resetDay)
      const days = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 86400000))
      daysToReset = days
      if (remainBytes > 0) dailyBytes = remainBytes / days
      const p3 = (n: number) => (n < 10 ? "0" + n : String(n))
      nextResetText = `${p3(next.getMonth() + 1)}-${p3(next.getDate())}`
    }

    const d: SubCardData = {
      ...DEFAULT_SUB,
      ok: true,
      name,
      usedBytes,
      totalBytes,
      remainBytes,
      pct: Math.round(pct * 10) / 10,
      todayBytes,
      dailyBytes,
      expireText,
      nextResetText,
      daysToReset,
      resetDay,
      iconPath: "",
      updatedAt: new Date().toISOString(),
    }
    saveSubData(d)
    return d
  } catch (e) {
    console.log("机场订阅刷新失败:", e)
    return { ...prev, updatedAt: new Date().toISOString() }
  }
}
