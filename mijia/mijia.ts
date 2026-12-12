// ============================================================
// 米家小组件 · 数据层
// 设备选择（最多 4 个、排序、改名）存 Storage（mj_ 前缀）
// 状态缓存三通道：Storage 共享 / 本地 + App Group 文件（同 magpie）
// 刷新：批量 prop/get，蓝牙传感器用 get_user_device_data 兜底
// ============================================================

import {
  MiCloudError, hasAuth, getDeviceList, getProps, getUserDeviceData, setProps,
  MiDevice, PropParam,
} from "./mi_cloud"
import { DeviceMapping, getCachedMapping, lastReason, resolveMapping } from "./miot_spec"

export const ST_SELECTED = "mj_selected"
export const ST_DEVICES = "mj_devices"
export const ST_STATE = "mj_state"
const ST_BLEKEY_PREFIX = "mj_blekey_"
const STATE_FILE = FileManager.appGroupDocumentsDirectory + "/mj_state.json"
export const MAX_SELECTED = 4

export interface SelectedDevice {
  did: string
  name: string
  model: string
  specType?: string
}

export interface TileState {
  did: string
  name: string
  /** 设备 model，用于跳转链接 {model} 占位符（1.0.6 起写入，旧缓存可能缺失） */
  model?: string
  kind: "sensor" | "switch" | "unknown"
  icon: string
  online: boolean
  temperature?: number | null
  humidity?: number | null
  battery?: number | null
  on?: boolean | null
  power?: number | null
  updatedAt: string
  error?: string
}

export type MijiaStatus = "ok" | "unauthenticated" | "token_expired" | "error" | "empty"

export interface MijiaData {
  status: MijiaStatus
  tiles: TileState[]
  updatedAt: string
  message?: string
}

export const EMPTY_DATA: MijiaData = {
  status: "empty",
  tiles: [],
  updatedAt: "",
  message: "打开脚本登录并选择设备",
}

// ── 选择与设备列表 ──

export function getSelected(): SelectedDevice[] {
  try {
    const list = Storage.get<SelectedDevice[]>(ST_SELECTED, { shared: true }) || Storage.get<SelectedDevice[]>(ST_SELECTED)
    return Array.isArray(list) ? list.slice(0, MAX_SELECTED) : []
  } catch {
    return []
  }
}

export function saveSelected(list: SelectedDevice[]) {
  const v = list.slice(0, MAX_SELECTED)
  Storage.set(ST_SELECTED, v, { shared: true })
  Storage.set(ST_SELECTED, v)
}

export function getCachedDevices(): MiDevice[] {
  try {
    const list = Storage.get<MiDevice[]>(ST_DEVICES, { shared: true }) || Storage.get<MiDevice[]>(ST_DEVICES)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export async function refreshDeviceList(): Promise<MiDevice[]> {
  const list = await getDeviceList()
  try {
    Storage.set(ST_DEVICES, list, { shared: true })
    Storage.set(ST_DEVICES, list)
  } catch {}
  return list
}

// ── 状态缓存 ──

export function saveState(data: MijiaData) {
  try {
    Storage.set(ST_STATE, data, { shared: true })
    Storage.set(ST_STATE, data)
  } catch {}
  try { FileManager.writeAsStringSync(STATE_FILE, JSON.stringify(data)) } catch {}
}

export function getState(): MijiaData {
  let best: MijiaData | null = null
  try {
    const d = Storage.get<MijiaData>(ST_STATE, { shared: true }) || Storage.get<MijiaData>(ST_STATE)
    if (d && Array.isArray(d.tiles)) best = d
  } catch {}
  try {
    if (FileManager.existsSync(STATE_FILE)) {
      const raw = FileManager.readAsStringSync(STATE_FILE)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && Array.isArray(f.tiles)) {
          if (!best || (Date.parse(f.updatedAt || "") || 0) > (Date.parse(best.updatedAt || "") || 0)) best = f
        }
      }
    }
  } catch {}
  if (!best) return EMPTY_DATA
  if (!hasAuth()) return { ...best, status: "unauthenticated", message: "打开脚本重新登录" }
  return best
}

// ── 图标 ──

function iconFor(m: DeviceMapping | null): string {
  if (!m) return "questionmark.circle"
  if (m.kind === "sensor") return "thermometer.medium"
  if (m.kind === "switch") return m.onService === "light" ? "lightbulb.fill" : "powerplug.fill"
  return "questionmark.circle"
}

// ── 蓝牙事件值解析 ──

/** 事件 value 可能是 "[23.5]"、"23.5"、"[\"e809\"]"（BLE 原始十六进制） */
export function parseEventValue(raw: any, kind: "temperature" | "humidity" | "battery"): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null
  let v: any = raw
  if (typeof raw === "string") {
    try { v = JSON.parse(raw) } catch { v = raw }
  }
  if (Array.isArray(v)) v = v[0]
  if (typeof v === "number") return Number.isFinite(v) ? v : null
  if (typeof v !== "string") return null
  const s = v.trim()
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s)
    const range: [number, number] = kind === "temperature" ? [-60, 150] : [0, 100]
    if (n >= range[0] && n <= range[1]) return n
    // 超量程的纯数字可能是 BLE 十六进制（如 "6400"），继续往下试
  }
  if (kind === "battery" && /^[0-9a-f]{2}$/i.test(s)) {
    const b = parseInt(s, 16)
    return b >= 0 && b <= 100 ? b : null
  }
  if (/^[0-9a-f]{4}$/i.test(s)) {
    // 小端 sint16；不同固件精度 0.1 / 0.01，用合理量程挑选
    const lo = parseInt(s.slice(0, 2), 16)
    const hi = parseInt(s.slice(2, 4), 16)
    let n = (hi << 8) | lo
    if (n & 0x8000) n -= 0x10000
    const range: [number, number] = kind === "temperature" ? [-40, 80] : [0, 100]
    for (const div of [100, 10, 1]) {
      const x = n / div
      if (x >= range[0] && x <= range[1]) return Math.round(x * 10) / 10
    }
  }
  return null
}

interface BleKeys { temp?: string; hum?: string; bat?: string }

function getBleKeys(did: string): BleKeys {
  try {
    return Storage.get<BleKeys>(ST_BLEKEY_PREFIX + did, { shared: true }) ||
      Storage.get<BleKeys>(ST_BLEKEY_PREFIX + did) || {}
  } catch {
    return {}
  }
}

function saveBleKeys(did: string, k: BleKeys) {
  try {
    Storage.set(ST_BLEKEY_PREFIX + did, k, { shared: true })
    Storage.set(ST_BLEKEY_PREFIX + did, k)
  } catch {}
}

const BLE_KEY_CANDIDATES: Record<"temp" | "hum" | "bat", string[]> = {
  temp: ["prop.temperature", "temperature", "4100"],
  hum: ["prop.humidity", "prop.relative-humidity", "humidity", "4102"],
  bat: ["prop.battery-level", "battery-level", "4106"],
}

/** 蓝牙兜底：按候选键读最近一条事件，命中后缓存键名 */
async function bleRead(did: string, which: "temp" | "hum" | "bat"): Promise<number | null> {
  const keys = getBleKeys(did)
  const cachedKey = keys[which]
  const candidates = cachedKey ? [cachedKey] : BLE_KEY_CANDIDATES[which]
  const kind = which === "temp" ? "temperature" : which === "hum" ? "humidity" : "battery"
  for (const key of candidates) {
    try {
      const rows = await getUserDeviceData(did, key, 1)
      if (!rows.length) continue
      const val = parseEventValue(rows[0]?.value, kind)
      if (val !== null) {
        if (cachedKey !== key) saveBleKeys(did, { ...keys, [which]: key })
        return val
      }
    } catch (e) {
      if (e instanceof MiCloudError && e.tokenExpired) throw e
    }
  }
  return null
}

// ── 刷新 ──

export async function refreshMijiaData(): Promise<MijiaData> {
  if (!hasAuth()) {
    const d: MijiaData = { ...getState(), status: "unauthenticated", message: "打开脚本重新登录" }
    saveState(d)
    return d
  }
  const selected = getSelected()
  if (!selected.length) {
    const d: MijiaData = { status: "empty", tiles: [], updatedAt: new Date().toISOString(), message: "打开脚本选择设备" }
    saveState(d)
    return d
  }

  const prev = getState()
  const prevByDid: Record<string, TileState> = {}
  for (const t of prev.tiles) prevByDid[t.did] = t

  try {
    // 1. 映射（缺失时拉 spec）
    const mappings: Record<string, DeviceMapping | null> = {}
    for (const s of selected) {
      const c = getCachedMapping(s.did)
      const st = s.specType || getCachedDevices().find((d) => d.did === s.did)?.specType
      mappings[s.did] = c && c.kind !== "unknown" ? c : await resolveMapping(s.did, s.model, false, st).catch(() => null)
    }

    // 2. 批量 prop/get
    const params: PropParam[] = []
    for (const s of selected) {
      const m = mappings[s.did]
      if (!m) continue
      for (const ref of [m.temperature, m.humidity, m.battery, m.on, m.power]) {
        if (ref) params.push({ did: s.did, siid: ref.siid, piid: ref.piid })
      }
    }
    const values: Record<string, any> = {}
    if (params.length) {
      // 批量读失败（非 token 失效）不中断刷新：蓝牙传感器仍可走事件兜底
      try {
        const results = await getProps(params)
        for (const r of results) {
          if (Number(r?.code) === 0 && r.value !== undefined && r.value !== null) {
            values[`${r.did}:${r.siid}:${r.piid}`] = r.value
          }
        }
      } catch (e) {
        if (e instanceof MiCloudError && e.tokenExpired) throw e
      }
    }
    const readRef = (did: string, ref?: { siid: number; piid: number }): any =>
      ref ? values[`${did}:${ref.siid}:${ref.piid}`] : undefined

    // 3. 组装磁贴（传感器缺值时走蓝牙事件兜底）
    const tiles: TileState[] = []
    const now = new Date().toISOString()
    for (const s of selected) {
      const m = mappings[s.did]
      const old = prevByDid[s.did]
      const tile: TileState = {
        did: s.did,
        name: s.name,
        model: s.model,
        kind: m?.kind || "unknown",
        icon: iconFor(m),
        online: true,
        updatedAt: now,
      }
      if (!m || m.kind === "unknown") {
        tile.error = `未识别：${lastReason[s.model] || "原因未知"} · ${s.model}`
        tile.online = old?.online ?? true
        tiles.push(tile)
        continue
      }
      if (m.kind === "sensor") {
        let t = readRef(s.did, m.temperature)
        let h = readRef(s.did, m.humidity)
        let b = readRef(s.did, m.battery)
        if (t === undefined || h === undefined) {
          if (t === undefined) t = await bleRead(s.did, "temp")
          if (h === undefined) h = await bleRead(s.did, "hum")
          if (b === undefined && m.battery === undefined) b = await bleRead(s.did, "bat")
        }
        tile.temperature = t ?? old?.temperature ?? null
        tile.humidity = h ?? old?.humidity ?? null
        tile.battery = b ?? old?.battery ?? null
        if (tile.temperature === null && tile.humidity === null) {
          tile.error = "无数据"
          tile.updatedAt = old?.updatedAt || now
        } else if (t === undefined && h === undefined && old?.updatedAt) {
          tile.updatedAt = old.updatedAt
        }
      } else {
        const on = readRef(s.did, m.on)
        const power = readRef(s.did, m.power)
        tile.on = typeof on === "boolean" ? on : old?.on ?? null
        tile.power = typeof power === "number" ? power : old?.power ?? null
        if (on === undefined) {
          tile.online = false
          tile.error = "离线"
          tile.updatedAt = old?.updatedAt || now
        }
      }
      tiles.push(tile)
    }
    const d: MijiaData = { status: "ok", tiles, updatedAt: now }
    saveState(d)
    return d
  } catch (e: any) {
    if (e instanceof MiCloudError && e.tokenExpired) {
      const d: MijiaData = { ...prev, status: "token_expired", message: "打开脚本重新登录" }
      saveState(d)
      return d
    }
    const d: MijiaData = { ...prev, status: "error", message: String(e?.message || e) }
    saveState(d)
    return d
  }
}

// ── 开关 ──

/** AppIntent 调用：取反 on 属性，乐观更新缓存 */
export async function toggleDevice(did: string): Promise<boolean> {
  const m = getCachedMapping(did)
  if (!m || !m.on) return false
  const state = getState()
  const tile = state.tiles.find((t) => t.did === did)
  let current = tile?.on
  if (typeof current !== "boolean") {
    const results = await getProps([{ did, siid: m.on.siid, piid: m.on.piid }])
    const r = results.find((x: any) => Number(x?.code) === 0)
    current = typeof r?.value === "boolean" ? r.value : false
  }
  const target = !current
  await setProps([{ did, siid: m.on.siid, piid: m.on.piid, value: target }])
  // 乐观更新 + 功率清零（关闭时功率归零，开启时保留旧值待下次刷新）
  const tiles = state.tiles.map((t) =>
    t.did === did ? { ...t, on: target, power: target ? t.power : 0, updatedAt: new Date().toISOString(), error: undefined, online: true } : t,
  )
  saveState({ ...state, status: "ok", tiles, updatedAt: new Date().toISOString() })
  return true
}