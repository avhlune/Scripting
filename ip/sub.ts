// ============================================================
// 机场订阅卡片：数据层
// 全部数据来自订阅响应头，不用手填：
//   subscription-userinfo: upload / download / total / expire
//   content-disposition:   机场名字
// ============================================================
import { DEFAULT_SUB, SubCardData } from "./types"
import { fetchWithTimeout } from "./ipinfo"

export const SUB_NAME_KEY = "ipw_sub_name"
export const SUB_URL_KEY = "ipw_sub_url"
export const SUB_DATA_KEY = "ipw_sub_data"
export const SUB2_NAME_KEY = "ipw_sub2_name"
export const SUB2_URL_KEY = "ipw_sub2_url"
export const SUB2_DATA_KEY = "ipw_sub2_data"

/** 订阅槽位：1 = 第一条（原有），2 = 第二条（可选） */
export type SubSlot = 1 | 2

export interface SubSettings {
  name: string // 可选覆盖，留空用订阅里的名字
  url: string
}

/** 双订阅：primary 为第一条已配置的订阅，secondary 为第二条（未配置时为 null） */
export interface SubPair {
  primary: SubCardData | null
  secondary: SubCardData | null
}

interface SlotKeys {
  name: string
  url: string
  data: string
  daily: string
  file: string
}

const SLOT_KEYS: Record<SubSlot, SlotKeys> = {
  1: {
    name: SUB_NAME_KEY,
    url: SUB_URL_KEY,
    data: SUB_DATA_KEY,
    daily: "ipw_sub_daily",
    file: FileManager.appGroupDocumentsDirectory + "/ipw_sub_data.json",
  },
  2: {
    name: SUB2_NAME_KEY,
    url: SUB2_URL_KEY,
    data: SUB2_DATA_KEY,
    daily: "ipw_sub2_daily",
    file: FileManager.appGroupDocumentsDirectory + "/ipw_sub2_data.json",
  },
}

const SUB_FETCH_TIMEOUT_MS = 6000 // 单条订阅请求超时
const SUB_TOTAL_BUDGET_MS = 8000 // 两条并行刷新的整体上限

export function getSubSettings(slot: SubSlot = 1): SubSettings {
  const k = SLOT_KEYS[slot]
  const str = (key: string) => {
    try { return Keychain.contains(key) ? Keychain.get(key) || "" : "" } catch { return "" }
  }
  return { name: str(k.name), url: str(k.url) }
}

export function saveSubSettings(s: SubSettings, slot: SubSlot = 1) {
  const k = SLOT_KEYS[slot]
  try {
    Keychain.set(k.name, s.name || "", { accessibility: "first_unlock_this_device" })
    Keychain.set(k.url, s.url || "", { accessibility: "first_unlock_this_device" })
  } catch {}
}

export function isSubSlotConfigured(slot: SubSlot): boolean {
  return !!getSubSettings(slot).url.trim()
}

/** 已配置的槽位（按 1、2 顺序） */
export function configuredSubSlots(): SubSlot[] {
  return ([1, 2] as SubSlot[]).filter((s) => isSubSlotConfigured(s))
}

/** 任意一条订阅已配置 */
export function hasSubConfigured(): boolean {
  return configuredSubSlots().length > 0
}

/** 两条订阅都已配置 */
export function hasDualSubConfigured(): boolean {
  return configuredSubSlots().length >= 2
}

function saveSubSlotData(slot: SubSlot, d: SubCardData) {
  const k = SLOT_KEYS[slot]
  const json = JSON.stringify(d)
  try { FileManager.writeAsStringSync(k.file, json) } catch {}
  try {
    Storage.set(k.data, d, { shared: true })
    Storage.set(k.data, d)
  } catch {}
  try { Keychain.set(k.data, json, { accessibility: "first_unlock_this_device" }) } catch {}
}

/** 读某一条订阅的缓存（Storage / 文件 / Keychain 取最新） */
export function getSubSlotData(slot: SubSlot = 1): SubCardData {
  const k = SLOT_KEYS[slot]
  let best: SubCardData | null = null
  const better = (a: SubCardData | null, b: SubCardData | null) => {
    if (!a) return b
    if (!b) return a
    return (Date.parse(b.updatedAt || "") || 0) > (Date.parse(a.updatedAt || "") || 0) ? b : a
  }
  try {
    const d =
      Storage.get<SubCardData>(k.data, { shared: true }) ||
      Storage.get<SubCardData>(k.data)
    if (d && typeof d === "object" && "pct" in d) best = d
  } catch {}
  try {
    if (FileManager.existsSync(k.file)) {
      const raw = FileManager.readAsStringSync(k.file)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && "pct" in f) best = better(best, f)
      }
    }
  } catch {}
  try {
    if (Keychain.contains(k.data)) {
      const raw = Keychain.get(k.data) || ""
      if (raw) {
        const kc = JSON.parse(raw)
        if (kc && "pct" in kc) best = better(best, kc)
      }
    }
  } catch {}
  return best ? { ...DEFAULT_SUB, ...best } : DEFAULT_SUB
}

function toPair(list: SubCardData[]): SubPair {
  return { primary: list[0] || null, secondary: list[1] || null }
}

/** 同步读取全部已配置订阅的缓存；只配一条时 secondary 为 null */
export function getSubData(): SubPair {
  return toPair(configuredSubSlots().map((s) => getSubSlotData(s)))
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
function readDaily(key: string): { date: string; used: number } | null {
  try {
    const raw = Storage.get<any>(key, { shared: true }) || Storage.get<any>(key)
    if (raw && typeof raw === "object" && raw.date) return raw
  } catch {}
  return null
}

function writeDaily(key: string, d: { date: string; used: number }) {
  try {
    Storage.set(key, d, { shared: true })
    Storage.set(key, d)
  } catch {}
}

/** 刷新某一条订阅（单条 6 秒超时），失败时返回上次缓存 */
export async function refreshSubSlot(slot: SubSlot = 1): Promise<SubCardData> {
  const k = SLOT_KEYS[slot]
  const s = getSubSettings(slot)
  const prev = getSubSlotData(slot)

  if (!s.url.trim()) {
    const d: SubCardData = { ...DEFAULT_SUB, name: s.name || "机场订阅", updatedAt: new Date().toISOString() }
    saveSubSlotData(slot, d)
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
      SUB_FETCH_TIMEOUT_MS,
    )

    const info = parseUserInfo(headerValue(res, "subscription-userinfo"))
    if (!res.ok || !info) {
      const d: SubCardData = { ...prev, name: s.name || prev.name, updatedAt: new Date().toISOString() }
      saveSubSlotData(slot, d)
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
    let daily = readDaily(k.daily)
    if (!daily || daily.date !== tk) {
      daily = { date: tk, used: usedBytes }
      writeDaily(k.daily, daily)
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
    saveSubSlotData(slot, d)
    return d
  } catch (e) {
    console.log("机场订阅刷新失败:", e)
    return { ...prev, updatedAt: new Date().toISOString() }
  }
}

/** 带整体预算的单条刷新：超出预算直接回落缓存，不拖慢小组件 */
function refreshSlotWithBudget(slot: SubSlot, ms: number): Promise<SubCardData> {
  let timer: any = null
  return Promise.race([
    refreshSubSlot(slot).catch(() => getSubSlotData(slot)),
    new Promise<SubCardData>((resolve) => {
      timer = setTimeout(() => resolve(getSubSlotData(slot)), ms)
    }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

/** 并行刷新全部已配置订阅（各自缓存、各自 6 秒超时，整体不超过 8 秒） */
const SUB_FETCH_DATE_KEY = "ipw_sub_fetch_date"
const SUB_FETCH_DATE_FILE = FileManager.appGroupDocumentsDirectory + "/ipw_sub_fetch_date.txt"

/** 今天是否已经自动拉取过机场订阅（每日一次刷新的兜底标记） */
export function subFetchedToday(): boolean {
  const tk = todayKey()
  if (!tk) return false
  try {
    const s1 = Storage.get<string>(SUB_FETCH_DATE_KEY, { shared: true }) || Storage.get<string>(SUB_FETCH_DATE_KEY) || ""
    if (s1 === tk) return true
  } catch {}
  try {
    if (FileManager.existsSync(SUB_FETCH_DATE_FILE)) {
      return (FileManager.readAsStringSync(SUB_FETCH_DATE_FILE) || "").trim() === tk
    }
  } catch {}
  return false
}

function markSubFetchedToday() {
  const tk = todayKey()
  try { FileManager.writeAsStringSync(SUB_FETCH_DATE_FILE, tk) } catch {}
  try {
    Storage.set(SUB_FETCH_DATE_KEY, tk, { shared: true })
    Storage.set(SUB_FETCH_DATE_KEY, tk)
  } catch {}
}

export async function refreshSubData(force = false): Promise<SubPair> {
  const slots = configuredSubSlots()
  if (!slots.length) return { primary: null, secondary: null }
  // 自动刷新每日仅一次：零点后首次渲染拉取，当天其余渲染直接读缓存（机场限频保护）
  if (!force && subFetchedToday()) return getSubData()
  const list = await Promise.all(slots.map((s) => refreshSlotWithBudget(s, SUB_TOTAL_BUDGET_MS)))
  if (!force) markSubFetchedToday()
  return toPair(list)
}
  const slots = configuredSubSlots()
  if (!slots.length) return { primary: null, secondary: null }
  const list = await Promise.all(slots.map((s) => refreshSlotWithBudget(s, SUB_TOTAL_BUDGET_MS)))
  return toPair(list)
}
