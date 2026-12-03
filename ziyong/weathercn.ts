// ============================================================
// 天气卡片：中国天气网数据源（免 Key）
// 接口与解析参考 Aswoth/Egern--Widget 的 WeatherWdg
// ============================================================
import { fetch } from "scripting"
import { DEFAULT_WEATHER, WeatherCardData, WeatherDay } from "./types"

export const WEATHER_CITY_KEY = "{{SECRET_jr7nyple}}"
export const WEATHER_CACHE_KEY = "dashboard_kit_weathercn_cache_v1"
const TTL_MS = 20 * 60 * 1000

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
const WC_HEADERS = { Referer: "https://www.weather.com.cn/", "User-Agent": UA }

const CODE_TEXT: Record<string, string> = {
  "00": "晴", "01": "多云", "02": "阴", "03": "阵雨", "04": "雷阵雨", "05": "雷阵雨伴冰雹",
  "06": "雨夹雪", "07": "小雨", "08": "中雨", "09": "大雨", "10": "暴雨", "11": "大暴雨",
  "12": "特大暴雨", "13": "阵雪", "14": "小雪", "15": "中雪", "16": "大雪", "17": "暴雪",
  "18": "雾", "19": "冻雨", "19_": "冻雨", "20": "沙尘暴", "21": "小到中雨", "22": "中到大雨",
  "23": "大到暴雨", "24": "暴雨到大暴雨", "25": "大暴雨到特大暴雨", "26": "小到中雪",
  "27": "中到大雪", "28": "大到暴雪", "29": "浮尘", "30": "扬沙", "31": "强沙尘暴",
  "53": "霾", "32": "浓雾", "301": "雨", "302": "雪",
}

const CODE_ICON: Record<string, string> = {
  "00": "sun.max.fill", "01": "cloud.sun.fill", "02": "cloud.fill",
  "03": "cloud.drizzle.fill", "04": "cloud.bolt.rain.fill", "05": "cloud.bolt.rain.fill",
  "06": "cloud.sleet.fill", "07": "cloud.drizzle.fill", "08": "cloud.rain.fill",
  "09": "cloud.heavyrain.fill", "10": "cloud.heavyrain.fill", "11": "cloud.heavyrain.fill",
  "12": "cloud.heavyrain.fill", "13": "cloud.snow.fill", "14": "cloud.snow.fill",
  "15": "cloud.snow.fill", "16": "cloud.snow.fill", "17": "cloud.snow.fill",
  "18": "cloud.fog.fill", "19": "cloud.sleet.fill", "20": "sun.dust.fill", "21": "cloud.rain.fill",
  "22": "cloud.rain.fill", "23": "cloud.heavyrain.fill", "24": "cloud.heavyrain.fill",
  "25": "cloud.heavyrain.fill", "26": "cloud.snow.fill", "27": "cloud.snow.fill",
  "28": "cloud.snow.fill", "29": "sun.dust.fill", "30": "sun.dust.fill", "31": "sun.dust.fill",
  "32": "cloud.fog.fill", "53": "cloud.fog.fill", "301": "cloud.rain.fill", "302": "cloud.snow.fill",
}

function codeText(code: string): string {
  const c = String(code || "").replace(/^[dn]/i, "")
  return CODE_TEXT[c] || ""
}

function codeIcon(code: string): string {
  const c = String(code || "").replace(/^[dn]/i, "")
  return CODE_ICON[c] || "cloud.fill"
}

function aqiText(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return ""
  if (v <= 50) return "优"
  if (v <= 100) return "良"
  if (v <= 150) return "轻度污染"
  if (v <= 200) return "中度污染"
  if (v <= 300) return "重度污染"
  return "严重污染"
}

export function getWeatherCitySetting(): string {
  try {
    return Keychain.contains(WEATHER_CITY_KEY) ? Keychain.get(WEATHER_CITY_KEY) || "" : ""
  } catch {
    return ""
  }
}

export function setWeatherCitySetting(v: string) {
  try {
    Keychain.set(WEATHER_CITY_KEY, (v || "").trim(), { accessibility: "first_unlock_this_device" })
  } catch {}
}

export function getWeatherData(): WeatherCardData {
  let best: WeatherCardData | null = null
  try {
    const d =
      Storage.get<WeatherCardData>(WEATHER_CACHE_KEY, { shared: true }) ||
      Storage.get<WeatherCardData>(WEATHER_CACHE_KEY)
    if (d && typeof d === "object" && "temp" in d) best = d
  } catch {}
  try {
    if (Keychain.contains(WEATHER_CACHE_KEY)) {
      const raw = Keychain.get(WEATHER_CACHE_KEY) || ""
      if (raw) {
        const k = JSON.parse(raw)
        if (k && "temp" in k) {
          const tk = Date.parse(k.updatedAt || "") || 0
          const tb = Date.parse(best?.updatedAt || "") || 0
          if (!best || tk > tb) best = k
        }
      }
    }
  } catch {}
  return best ? { ...DEFAULT_WEATHER, ...best } : DEFAULT_WEATHER
}

function save(d: WeatherCardData) {
  const json = JSON.stringify(d)
  try {
    Storage.set(WEATHER_CACHE_KEY, d, { shared: true })
    Storage.set(WEATHER_CACHE_KEY, d)
  } catch {}
  try {
    Keychain.set(WEATHER_CACHE_KEY, json, { accessibility: "first_unlock_this_device" })
  } catch {}
}

/** 从 JS 文本里提 `var name = {...}` 的 JSON */
function pickVarJSON(text: string, name: string): any | null {
  const idx = text.indexOf(`var ${name}`)
  if (idx < 0) return null
  const start = text.indexOf("{", idx)
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inStr) {
      if (esc) {
        esc = false
        continue
      }
      if (ch === "\\") {
        esc = true
        continue
      }
      if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') {
      inStr = true
      continue
    }
    if (ch === "{") depth++
    if (ch === "}") {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1))
        } catch {
          return null
        }
      }
    }
  }
  return null
}

async function cityByIP(): Promise<string> {
  try {
    const r: any = await fetch("https://api.live.bilibili.com/ip_service/v1/ip_service/get_ip_addr", { timeout: 6 })
    if (r.ok) {
      const j: any = await r.json()
      const c = j?.data?.city || j?.data?.province || ""
      if (c) return String(c).replace(/(省|市|自治区|特别行政区)$/g, "")
    }
  } catch {}
  try {
    const r: any = await fetch("https://ipapi.co/json/", { timeout: 6 })
    if (r.ok) {
      const j: any = await r.json()
      if (j?.city) return String(j.city)
    }
  } catch {}
  return ""
}

async function cityCode(name: string): Promise<string> {
  const r: any = await fetch(
    `https://toy1.weather.com.cn/search?cityname=${encodeURIComponent(name)}&_=${Date.now()}`,
    { headers: WC_HEADERS, timeout: 8 }
  )
  const text = await r.text()
  const m = text.match(/"([0-9]{9})~/)
  return m ? m[1] : ""
}

function numStr(v: any): string {
  const n = Number(v)
  return Number.isFinite(n) ? String(n) : "--"
}

export async function refreshWeatherData(force = false): Promise<WeatherCardData> {
  const prev = getWeatherData()
  const age = Date.now() - (Date.parse(prev.updatedAt || "") || 0)
  if (!force && prev.ok && age < TTL_MS) return prev

  try {
    let city = getWeatherCitySetting().trim()
    if (!city || city === "自动") city = await cityByIP()
    if (!city) {
      if (prev.ok) return { ...prev, statusText: "定位失败" }
      return { ...DEFAULT_WEATHER, statusText: "定位失败", city: "定位失败", updatedAt: new Date().toISOString() }
    }

    const code = await cityCode(city)
    if (!code) {
      if (prev.ok) return { ...prev, statusText: "没找到城市" }
      return { ...DEFAULT_WEATHER, statusText: "没找到城市", city, updatedAt: new Date().toISOString() }
    }

    const r2: any = await fetch(`https://d1.weather.com.cn/weather_index/${code}.html?_=${Date.now()}`, {
      headers: WC_HEADERS,
      timeout: 10,
    })
    const text = await r2.text()
    const dz = pickVarJSON(text, "cityDZ")?.weatherinfo || {}
    const sk = pickVarJSON(text, "dataSK") || {}
    const fcList: any[] = pickVarJSON(text, "fc")?.f || []

    if (!sk.temp && !dz.temp && !fcList.length) {
      if (prev.ok) return { ...prev, statusText: "数据不可用" }
      return { ...DEFAULT_WEATHER, statusText: "数据不可用", city, updatedAt: new Date().toISOString() }
    }

    const today = fcList[0] || {}
    const tempNum = (() => {
      const raw = String(sk.temp || "").trim()
      const n = Number(raw)
      if (raw && Number.isFinite(n) && n > -60 && n < 60) return Math.round(n)
      const dzn = Number(dz.temp)
      if (Number.isFinite(dzn) && dzn > -60 && dzn < 60) return Math.round(dzn)
      const fcn = Number(today.fc)
      return Number.isFinite(fcn) ? Math.round(fcn) : NaN
    })()

    const days: WeatherDay[] = fcList.slice(1, 6).map((f: any) => ({
      week: String(f.fj || "").replace("周", "周"),
      text: codeText(f.fa) || codeText(f.fb) || "",
      icon: codeIcon(f.fa || f.fb),
      high: numStr(f.fc),
      low: numStr(f.fd),
    }))

    const aqiNum = Number(sk.aqi)

    const d: WeatherCardData = {
      ok: true,
      statusText: "在线",
      city: String(dz.city || sk.cityname || city),
      condition: String(dz.weather || sk.weather || codeText(today.fa) || "--"),
      symbolName: codeIcon(today.fa || sk.weathercode || dz.weathercode),
      temp: Number.isFinite(tempNum) ? String(tempNum) : "--",
      high: numStr(today.fc || dz.temp),
      low: numStr(today.fd || dz.tempn),
      wind: `${sk.WD || "--"} ${sk.WS || ""}`.trim(),
      humidity: String(sk.SD || "--"),
      aqi: Number.isFinite(aqiNum) && aqiNum > 0 ? String(aqiNum) : "--",
      aqiText: aqiText(aqiNum),
      visibility: sk.njd ? String(sk.njd) : "--",
      rain: sk.rain != null ? `${sk.rain}mm` : "--",
      days,
      updatedAt: new Date().toISOString(),
    }
    save(d)
    return d
  } catch (e) {
    console.log("天气刷新失败:", e)
    if (prev.ok) return { ...prev, statusText: "用缓存" }
    return { ...DEFAULT_WEATHER, statusText: "获取失败", city: "天气不可用", updatedAt: new Date().toISOString() }
  }
}
