import { Path } from "scripting"

export interface WidgetConfig {
  caiyunApiKey: string
  baiduApiKey: string
  isShowLocation: boolean
  lockLocation: boolean
  lockLocationData: string
  showYY: boolean
  numberOfEvents: number
  targetDate: number
  ignoreCal: string
  dayColor: string
  nightColor: string
  globalColor: string
  useCustomBgImage: boolean
  useCalendarFallbackLunar: boolean
  aqiStandard: "chn" | "usa"
  refreshMinutes: number
}

export const DEFAULT_CONFIG: WidgetConfig = {
  caiyunApiKey: "UR8ASaplvIwavDfR",
  baiduApiKey: "DrDLvGPCsvhqPFtrXTSWkWqj3fWeRXbu",
  isShowLocation: true,
  lockLocation: false,
  lockLocationData: "",
  showYY: false,
  numberOfEvents: 3,
  targetDate: 360,
  ignoreCal: "",
  dayColor: "#3691BE",
  nightColor: "#23253C",
  globalColor: "#FFFFFF",
  useCustomBgImage: false,
  useCalendarFallbackLunar: true,
  aqiStandard: "chn",
  refreshMinutes: 30,
}

const CONFIG_KEY = "weather_widget_config_v1"
const CACHE_PREFIX = "weather_widget_cache_v1_"
const STORAGE_OPTS = { shared: true }

export const BG_IMAGE_PATH = Path.join(
  FileManager.appGroupDocumentsDirectory,
  "weather_widget_bg.jpg"
)

export function normalizeHex(hex: string, fallback = "#FFFFFF"): string {
  const raw = (hex || "").trim()
  if (!raw) return fallback
  const withHash = raw.startsWith("#") ? raw : `#${raw}`
  if (/^#[0-9a-fA-F]{6}$/.test(withHash) || /^#[0-9a-fA-F]{3}$/.test(withHash) || /^#[0-9a-fA-F]{8}$/.test(withHash)) {
    return withHash
  }
  return fallback
}

export function loadConfig(): WidgetConfig {
  try {
    const saved = Storage.get<Partial<WidgetConfig>>(CONFIG_KEY, STORAGE_OPTS)
    if (saved && typeof saved === "object") {
      return {
        ...DEFAULT_CONFIG,
        ...saved,
        dayColor: normalizeHex(saved.dayColor ?? DEFAULT_CONFIG.dayColor, DEFAULT_CONFIG.dayColor),
        nightColor: normalizeHex(saved.nightColor ?? DEFAULT_CONFIG.nightColor, DEFAULT_CONFIG.nightColor),
        globalColor: normalizeHex(saved.globalColor ?? DEFAULT_CONFIG.globalColor, DEFAULT_CONFIG.globalColor),
      }
    }
  } catch (e) {
    console.error("读取配置失败:", e)
  }
  return { ...DEFAULT_CONFIG }
}

export function saveConfig(config: WidgetConfig): void {
  const normalized: WidgetConfig = {
    ...config,
    dayColor: normalizeHex(config.dayColor, DEFAULT_CONFIG.dayColor),
    nightColor: normalizeHex(config.nightColor, DEFAULT_CONFIG.nightColor),
    globalColor: normalizeHex(config.globalColor, DEFAULT_CONFIG.globalColor),
    numberOfEvents: Math.max(0, Math.min(5, Math.round(config.numberOfEvents))),
    targetDate: Math.max(1, Math.min(365, Math.round(config.targetDate))),
    refreshMinutes: Math.max(5, Math.min(180, Math.round(config.refreshMinutes))),
  }
  Storage.set(CONFIG_KEY, normalized, STORAGE_OPTS)
}

export function cacheGet<T>(key: string, allowSeconds?: number): T | null {
  try {
    const entry = Storage.get<{ value: T; time: number }>(CACHE_PREFIX + key, STORAGE_OPTS)
    if (!entry || typeof entry !== "object") return null
    // 系统时间回调后，未来的缓存不能继续命中。
    const age = Date.now() - entry.time
    if (!Number.isFinite(entry.time) || age < 0) return null
    if (allowSeconds && allowSeconds > 0 && age > allowSeconds * 1000) return null
    return entry.value ?? null
  } catch {
    return null
  }
}

export function cacheSet<T>(key: string, value: T): void {
  if (value === undefined || value === null) return
  try {
    Storage.set(
      CACHE_PREFIX + key,
      {
        value,
        time: Date.now(),
      },
      STORAGE_OPTS
    )
  } catch (e) {
    console.error("写入缓存失败:", key, e)
  }
}

export function cacheDel(key: string): void {
  try {
    Storage.remove(CACHE_PREFIX + key, STORAGE_OPTS)
  } catch {}
}

export function hasCustomBgImage(): boolean {
  try {
    return FileManager.existsSync(BG_IMAGE_PATH)
  } catch {
    return false
  }
}

export function removeCustomBgImage(): boolean {
  try {
    if (FileManager.existsSync(BG_IMAGE_PATH)) {
      FileManager.removeSync(BG_IMAGE_PATH)
      return true
    }
  } catch (e) {
    console.error("删除背景图片失败:", e)
  }
  return false
}
