// ============================================================
// 米家小组件 · miot-spec 解析与缓存
// model → urn（instances?status=released）→ instance?type=urn
// 自动识别：温湿度 / 电池 / 灯与插座的 on / 插座功率
// 缓存全部走 Storage（键前缀 mj_），小组件与 Intent 直接读映射。
// ============================================================

import { fetch } from "scripting"

const SPEC_BASE = "https://miot-spec.org/miot-spec-v2"
const ST_URN_MAP = "mj_urn_map"          // { at, map: { [model]: urn } }
const ST_SPEC_PREFIX = "mj_spec_"        // mj_spec_<model> → 精简 spec
const ST_MAP_PREFIX = "mj_map_"          // mj_map_<did> → DeviceMapping
const URN_MAP_TTL = 7 * 24 * 3600 * 1000
const SPEC_TTL = 30 * 24 * 3600 * 1000

export interface PropRef { siid: number; piid: number }

export interface DeviceMapping {
  did: string
  model: string
  kind: "sensor" | "switch" | "unknown"
  /** 传感器 */
  temperature?: PropRef
  humidity?: PropRef
  battery?: PropRef
  /** 开关（灯 / 插座） */
  on?: PropRef
  onService?: string
  power?: PropRef
  /** 蓝牙事件兜底是否已验证可用 */
  bleFallback?: boolean
  resolvedAt: number
}

interface SlimProp {
  iid: number
  name: string        // urn 里的属性名，如 temperature / on
  access: string[]
  format: string
}

interface SlimService {
  iid: number
  name: string        // urn 里的服务名，如 light / switch
  props: SlimProp[]
}

interface SlimSpec {
  at: number
  services: SlimService[]
}

function urnName(urn: string): string {
  // urn:miot-spec-v2:property:temperature:0000780F → temperature
  const parts = (urn || "").split(":")
  return parts.length >= 4 ? parts[2] : ""
}

async function fetchJson(url: string, ms: number): Promise<any> {
  let timer: any = null
  try {
    const res: any = await Promise.race([
      fetch(url, { method: "GET", timeout: Math.max(1, Math.ceil(ms / 1000)) }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), ms) }),
    ])
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/** model → urn 映射（全量列表缓存 7 天） */
async function urnForModel(model: string): Promise<string | null> {
  let cached: { at: number; map: Record<string, string> } | null = null
  try { cached = Storage.get<any>(ST_URN_MAP, { shared: true }) || Storage.get<any>(ST_URN_MAP) } catch {}
  if (!cached || Date.now() - Number(cached.at || 0) > URN_MAP_TTL || !cached.map?.[model]) {
    try {
      const json = await fetchJson(`${SPEC_BASE}/instances?status=released`, 20000)
      const instances: any[] = json?.instances || []
      const map: Record<string, string> = {}
      const versions: Record<string, number> = {}
      for (const inst of instances) {
        const m = String(inst.model || "")
        const v = Number(inst.version || 0)
        if (!m || !inst.type) continue
        if (versions[m] === undefined || v >= versions[m]) {
          versions[m] = v
          map[m] = String(inst.type)
        }
      }
      cached = { at: Date.now(), map }
      try {
        Storage.set(ST_URN_MAP, cached, { shared: true })
        Storage.set(ST_URN_MAP, cached)
      } catch {}
    } catch {
      // 拉取失败时用旧缓存兜底
    }
  }
  return cached?.map?.[model] || null
}

export const lastReason: Record<string, string> = {}

/** 拉取并精简 instance spec，缓存 30 天 */
async function specForModel(model: string, specType?: string): Promise<SlimSpec | null> {
  const key = ST_SPEC_PREFIX + model
  try {
    const cached = Storage.get<SlimSpec>(key, { shared: true }) || Storage.get<SlimSpec>(key)
    if (cached && Date.now() - Number(cached.at || 0) < SPEC_TTL && Array.isArray(cached.services) && cached.services.length) return cached
  } catch {}
  const urn = specType || (await urnForModel(model))
  if (!urn) { lastReason[model] = specType === undefined ? "无型号信息" : "型号表查不到"; return null }
  try {
    const json = await fetchJson(`${SPEC_BASE}/instance?type=${encodeURIComponent(urn)}`, 15000)
    const services: SlimService[] = (json?.services || []).map((s: any) => ({
      iid: Number(s.iid),
      name: urnName(String(s.type || "")),
      props: (s.properties || []).map((p: any) => ({
        iid: Number(p.iid),
        name: urnName(String(p.type || "")),
        access: Array.isArray(p.access) ? p.access.map(String) : [],
        format: String(p.format || ""),
      })),
    }))
    if (!services.length) { lastReason[model] = "spec 为空"; return null }
    const slim: SlimSpec = { at: Date.now(), services }
    try {
      Storage.set(key, slim, { shared: true })
      Storage.set(key, slim)
    } catch {}
    return slim
  } catch (e: any) {
    lastReason[model] = "spec 拉取失败 " + String(e?.message || e).slice(0, 30)
    return null
  }
}

function findProp(spec: SlimSpec, propName: string, serviceNames?: string[], needWrite = false): PropRef | undefined {
  for (const s of spec.services) {
    if (serviceNames && !serviceNames.includes(s.name)) continue
    for (const p of s.props) {
      if (p.name !== propName) continue
      if (needWrite) {
        if (!p.access.includes("write")) continue
      } else if (!p.access.includes("read")) continue
      return { siid: s.iid, piid: p.iid }
    }
  }
  return undefined
}

/** 从 spec 自动识别设备能力 */
export function mappingFromSpec(did: string, model: string, spec: SlimSpec): DeviceMapping {
  const m: DeviceMapping = { did, model, kind: "unknown", resolvedAt: Date.now() }
  const temperature = findProp(spec, "temperature")
  const humidity = findProp(spec, "relative-humidity")
  if (temperature && humidity) {
    m.kind = "sensor"
    m.temperature = temperature
    m.humidity = humidity
    m.battery = findProp(spec, "battery-level")
    return m
  }
  // 灯 / 插座：优先 light 服务，其次 switch / outlet
  const on =
    findProp(spec, "on", ["light"], true) ||
    findProp(spec, "on", ["switch", "outlet"], true) ||
    findProp(spec, "on", undefined, true)
  if (on) {
    m.kind = "switch"
    m.on = on
    for (const s of spec.services) {
      if (s.iid === on.siid && s.props.some((p) => p.iid === on.piid && p.name === "on")) {
        m.onService = s.name
        break
      }
    }
    m.power = findProp(spec, "electric-power")
    return m
  }
  // 只有温度或只有湿度的设备也按传感器展示
  if (temperature || humidity) {
    m.kind = "sensor"
    m.temperature = temperature
    m.humidity = humidity
    m.battery = findProp(spec, "battery-level")
  }
  return m
}

/** 读取已缓存的映射（小组件 / Intent 用，不打网络） */
export function getCachedMapping(did: string): DeviceMapping | null {
  try {
    return Storage.get<DeviceMapping>(ST_MAP_PREFIX + did, { shared: true }) ||
      Storage.get<DeviceMapping>(ST_MAP_PREFIX + did)
  } catch {
    return null
  }
}

export function saveMapping(m: DeviceMapping) {
  try {
    Storage.set(ST_MAP_PREFIX + m.did, m, { shared: true })
    Storage.set(ST_MAP_PREFIX + m.did, m)
  } catch {}
}

/** 内置映射：spec 网站在手机上拉不到时直接用（数据来自 miot-spec.org 实测） */
const BUILTIN: Record<string, Partial<DeviceMapping>> = {
  "miaomiaoce.sensor_ht.t9": { kind: "sensor", temperature: { siid: 3, piid: 1001 }, humidity: { siid: 3, piid: 1002 }, battery: { siid: 2, piid: 1003 }, bleFallback: true },
  "miaomiaoce.sensor_ht.t2": { kind: "sensor", temperature: { siid: 3, piid: 1001 }, humidity: { siid: 3, piid: 1002 }, battery: { siid: 2, piid: 1003 }, bleFallback: true },
  "lumi.acpartner.mcn02": { kind: "switch", on: { siid: 2, piid: 1 }, onService: "air-conditioner", power: { siid: 5, piid: 1 } },
  "yeelink.light.lamp22": { kind: "switch", on: { siid: 2, piid: 1 }, onService: "light" },
}

/** 解析设备映射：优先缓存，缺失时拉 spec（设置页 / 刷新时调用） */
export async function resolveMapping(did: string, model: string, force = false, specType?: string): Promise<DeviceMapping | null> {
  if (!force) {
    const cached = getCachedMapping(did)
    if (cached && cached.model === model && cached.kind !== "unknown") return cached
  }
  const b = BUILTIN[model]
  if (b) {
    const m = { did, model, resolvedAt: Date.now(), ...b } as DeviceMapping
    saveMapping(m)
    return m
  }
  const spec = await specForModel(model, specType)
  if (!spec) {
    // spec 拉不到：蓝牙温湿度计常见，按传感器 + 事件兜底处理；其他设备不猜
    if (/\.(plug|outlet|switch|light|lamp|bulb)\b|\.plug\.|\.light\./i.test(model)) {
      const guess: DeviceMapping = { did, model, kind: "switch", on: { siid: 2, piid: 1 }, resolvedAt: Date.now() }
      return guess
    }
    if (/sensor_ht|thermo|hygro|weather|temp|humid/i.test(model)) {
      const guess: DeviceMapping = {
        did, model, kind: "sensor", resolvedAt: Date.now(), bleFallback: true,
      }
      saveMapping(guess)
      return guess
    }
    return null
  }
  const m = mappingFromSpec(did, model, spec)
  if (m.kind === "unknown") lastReason[model] = "spec 无开关/温湿度属性"
  if (m.kind !== "unknown") saveMapping(m)
  return m
}