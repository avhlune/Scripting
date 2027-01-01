import { cacheGet, cacheSet, type WidgetConfig } from "./config"

export interface HourlyTempItem {
  datetime: string
  value: number
}

export interface HourlyRainItem {
  datetime: string
  value: number
}

export interface DailyTempItem {
  date: string
  max: number
  min: number
}

export interface DailySkyconItem {
  date: string
  value: string
}

export interface AstroItem {
  date: string
  sunrise: { time: string }
  sunset: { time: string }
}

export interface CaiyunAlertItem {
  title: string
  description?: string
}

export interface CaiyunResponse {
  status?: string
  result?: {
    alert?: {
      content?: CaiyunAlertItem[]
    }
    realtime?: {
      temperature: number
      skycon: string
      life_index?: {
        comfort?: {
          index: number
          desc: string
        }
      }
      air_quality?: {
        aqi?: {
          chn: number
          usa: number
        }
        description?: {
          chn: string
          usa?: string
        }
      }
    }
    minutely?: {
      probability?: number[]
    }
    hourly?: {
      temperature?: HourlyTempItem[]
      precipitation?: HourlyRainItem[]
    }
    daily?: {
      temperature?: DailyTempItem[]
      skycon?: DailySkyconItem[]
      astro?: AstroItem[]
    }
    forecast_keypoint?: string
  }
}

export interface LunarInfo {
  infoLunarText: string
  holidayText: string
}

export interface HitokotoData {
  hitokoto: string
  from: string
  from_who: string | null
}

export interface CalendarItemModel {
  id: string
  title: string
  timeText: string
  isSoon: boolean
  color: string
}

export interface LocationAreaModel {
  city: string
  district: string
  street: string
}

export interface HourlyDisplayItem {
  label: string
  temp: number
  ratio: number
  isRain: boolean
}

export interface DailyDisplayItem {
  weekday: string
  symbol: string
  min: number
  max: number
}

export interface WidgetModel {
  isNight: boolean
  locationArea: LocationAreaModel | null
  dateTitle: string
  weekDayText: string
  lunarText: string
  realtimeSymbol: string
  currentTemp: number
  todayMin: number
  todayMax: number
  tempProgress: number
  aqiValue: number
  aqiDesc: string
  aqiColor: string
  showYY: boolean
  events: CalendarItemModel[]
  hitokoto: HitokotoData | null
  hourly: HourlyDisplayItem[]
  daily: DailyDisplayItem[]
  bottomText: string
  isAlert: boolean
  updatedAt: string
  weatherStale?: boolean
  errorMessage?: string
}

export function provideSymbol(cond: string, night = false): string {
  const symbols: Record<string, string> = {
    CLEAR_DAY: "sun.max.fill",
    CLEAR_NIGHT: "moon.stars.fill",
    PARTLY_CLOUDY_DAY: "cloud.sun.fill",
    PARTLY_CLOUDY_NIGHT: "cloud.moon.fill",
    CLOUDY: "cloud.fill",
    LIGHT_HAZE: night ? "cloud.fog.fill" : "sun.haze.fill",
    MODERATE_HAZE: night ? "cloud.fog.fill" : "sun.haze.fill",
    HEAVY_HAZE: night ? "cloud.fog.fill" : "sun.haze.fill",
    LIGHT_RAIN: "cloud.drizzle.fill",
    MODERATE_RAIN: "cloud.rain.fill",
    HEAVY_RAIN: "cloud.rain.fill",
    STORM_RAIN: "cloud.heavyrain.fill",
    FOG: "cloud.fog.fill",
    LIGHT_SNOW: "cloud.sleet.fill",
    MODERATE_SNOW: "cloud.snow.fill",
    HEAVY_SNOW: "cloud.snow.fill",
    STORM_SNOW: "snowflake",
    DUST: night ? "cloud.fog.fill" : "sun.dust.fill",
    SAND: night ? "cloud.fog.fill" : "sun.dust.fill",
    WIND: "wind",
  }
  return symbols[cond] ?? "cloud.fill"
}

export function getAqiColor(aqi: number): string {
  if (aqi <= 50) return "#00E400"
  if (aqi <= 100) return "#F8C50A"
  if (aqi <= 150) return "#FF7E00"
  if (aqi <= 200) return "#FF0000"
  if (aqi <= 300) return "#BA0033"
  return "#7E0023"
}

function formatMonthDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function getWeekOfYear(date: Date): number {
  const beginDate = new Date(date.getFullYear(), 0, 1)
  const days = Math.floor((date.getTime() - beginDate.getTime()) / (24 * 60 * 60 * 1000))
  return Math.ceil((days + 1 + beginDate.getDay()) / 7)
}

function getLocalChineseLunar(date: Date): LunarInfo {
  try {
    const df = new DateFormatter()
    df.calendar = "chinese"
    df.locale = "zh_CN"
    df.dateFormat = "MMMd"
    const raw = df.string(date).trim()
    return {
      infoLunarText: raw || "农历",
      holidayText: "",
    }
  } catch {
    return { infoLunarText: "", holidayText: "" }
  }
}

export async function getLocationString(config: WidgetConfig): Promise<string | null> {
  const cached = cacheGet<string>("mylocation", 120)
  if (config.lockLocation) {
    const locked = config.lockLocationData.trim() || cacheGet<string>("mylocation")
    if (locked) return locked
  }
  if (cached) return cached

  try {
    const loc = await Location.requestCurrent()
    if (loc) {
      const str = `${loc.longitude},${loc.latitude}`
      cacheSet("mylocation", str)
      return str
    }
  } catch (e) {
    console.error("获取定位失败:", e)
  }

  return cacheGet<string>("mylocation")
}

export async function getLocationArea(
  locationStr: string,
  config: WidgetConfig
): Promise<LocationAreaModel | null> {
  if (!config.isShowLocation) return null

  const cached = cacheGet<LocationAreaModel>("areaCache", 120)
  if (cached) return cached

  const parts = locationStr.split(",")
  if (parts.length !== 2) return cacheGet<LocationAreaModel>("areaCache")

  const lon = parts[0].trim()
  const lat = parts[1].trim()

  try {
    const url = `https://api.map.baidu.com/reverse_geocoding/v3/?ak=${encodeURIComponent(
      config.baiduApiKey
    )}&output=json&coordtype=wgs84ll&location=${encodeURIComponent(lat)},${encodeURIComponent(lon)}`
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (resp.ok) {
      const json = await resp.json()
      const comp = json?.result?.addressComponent
      if (comp) {
        const area: LocationAreaModel = {
          city: comp.city || "",
          district: comp.district || comp.city || "",
          street: comp.street || comp.town || "",
        }
        cacheSet("areaCache", area)
        return area
      }
    }
  } catch (e) {
    console.error("百度逆地理编码失败，尝试系统地理编码:", e)
  }

  try {
    const placemarks = await Location.reverseGeocode({
      latitude: Number(lat),
      longitude: Number(lon),
      locale: "zh_CN",
    })
    const first = placemarks?.[0]
    if (first) {
      const area: LocationAreaModel = {
        city: first.locality || first.administrativeArea || "",
        district: first.subLocality || first.locality || "",
        street: first.thoroughfare || first.name || "",
      }
      cacheSet("areaCache", area)
      return area
    }
  } catch (e) {
    console.error("系统逆地理编码失败:", e)
  }

  return cacheGet<LocationAreaModel>("areaCache")
}

export async function getCaiyunData(
  locationStr: string,
  config: WidgetConfig,
  onFailure?: (message: string) => void
): Promise<CaiyunResponse | null> {
  const cached = cacheGet<CaiyunResponse>("CaiyunCache", 120)
  if (cached?.result) return cached

  let reason = "天气请求失败，请检查网络或彩云密钥"
  try {
    const url = `https://api.caiyunapp.com/v2.5/${encodeURIComponent(
      config.caiyunApiKey
    )}/${encodeURIComponent(locationStr)}/weather.json?alert=true&dailysteps=7&lang=zh_CN`
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) })
    if (resp.ok) {
      const data = (await resp.json()) as CaiyunResponse
      if (data?.result?.realtime && data.result.daily) {
        cacheSet("CaiyunCache", data)
        return data
      }
    }
  } catch (e) {
    if (/证书|證書|certificate|NSURLErrorDomain.*-120[1-6]/i.test(String(e))) {
      reason = "证书异常，请检查日期和网络"
    }
  }

  onFailure?.(reason)
  console.warn(reason)
  return cacheGet<CaiyunResponse>("CaiyunCache", 3 * 3600)
}

export async function getLunarInfo(date: Date): Promise<LunarInfo> {
  const todayKey = formatMonthDayKey(date)
  const cacheKey = `lunar_${todayKey}`
  const cached = cacheGet<LunarInfo>(cacheKey, 6 * 3600)
  if (cached?.infoLunarText) return cached

  // 先尝试抓取万年历网页中对应的农历与节假日字段，失败则回退到系统中国农历 DateFormatter
  try {
    const dayIndex = date.getDate() - 1
    const resp = await fetch("https://wannianrili.bmcx.com/", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      },
      signal: AbortSignal.timeout(5000),
    })
    if (resp.ok) {
      const html = await resp.text()
      if (!html.includes(`${date.getFullYear()}年 ${todayKey.slice(5, 7)}月`)) {
        return getLocalChineseLunar(date)
      }
      const nongliMatch = html.match(
        new RegExp(`id=["']wnrl_k_you_id_${dayIndex}["'][\\s\\S]*?wnrl_k_you_id_wnrl_nongli[^>]*>([^<]+)<`)
      )
      const bzlMatches = [...html.matchAll(/class=["'][^"']*wnrl_td_bzl[^"']*["'][^>]*>([^<]*)</g)]
      const infoLunarText = nongliMatch?.[1]?.trim() ?? ""
      let holidayText = bzlMatches[dayIndex]?.[1]?.trim() ?? ""
      if (infoLunarText && holidayText && infoLunarText.includes(holidayText)) {
        holidayText = ""
      }
      if (infoLunarText) {
        const result: LunarInfo = { infoLunarText, holidayText }
        cacheSet(cacheKey, result)
        return result
      }
    }
  } catch (e) {
    console.warn("万年历网页解析失败，改用本地农历计算:", e)
  }

  const localLunar = getLocalChineseLunar(date)
  if (localLunar.infoLunarText) {
    cacheSet(cacheKey, localLunar)
  }
  return localLunar
}

export async function getHitokoto(): Promise<HitokotoData | null> {
  const cached = cacheGet<HitokotoData>("yiyan", 300)
  try {
    const resp = await fetch("https://v1.hitokoto.cn/?c=i&encode=json&max_length=40", {
      signal: AbortSignal.timeout(6000),
    })
    if (resp.ok) {
      const data = (await resp.json()) as HitokotoData
      if (data?.hitokoto) {
        cacheSet("yiyan", data)
        return data
      }
    }
  } catch (e) {
    console.error("一言获取失败:", e)
  }
  return cached ?? cacheGet<HitokotoData>("yiyan")
}

function parseIgnoredCalendars(ignoreCal: string): string[] {
  return ignoreCal
    .split(/[,，]/)
    .map(s => s.trim())
    .filter(Boolean)
}

function startOfDayTimestamp(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export async function getUpcomingEvents(
  now: Date,
  config: WidgetConfig
): Promise<CalendarItemModel[]> {
  if (config.showYY || config.numberOfEvents <= 0) return []

  try {
    const endDate = new Date(now.getTime() + config.targetDate * 24 * 60 * 60 * 1000)
    const allEvents = await CalendarEvent.getAll(now, endDate)
    const ignored = parseIgnoredCalendars(config.ignoreCal)

    const todayStart = startOfDayTimestamp(now)
    const dfShortTime = new DateFormatter()
    dfShortTime.locale = "zh_CN"
    dfShortTime.dateFormat = "HH:mm"

    const dfLong = new DateFormatter()
    dfLong.locale = "zh_CN"
    dfLong.dateFormat = "d日HH:mm"

    const dfWeek = new DateFormatter()
    dfWeek.locale = "zh_CN"
    dfWeek.dateFormat = "EEE"

    const dfDay = new DateFormatter()
    dfDay.locale = "zh_CN"
    dfDay.dateFormat = "MMMd日"

    const futureEvents = allEvents
      .filter(ev => {
        if (ev.endDate.getTime() <= now.getTime()) return false
        if (ev.title?.startsWith("Canceled:")) return false
        const calTitle = ev.calendar?.title ?? ""
        if (ignored.includes(calTitle)) return false
        return true
      })
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
      .slice(0, config.numberOfEvents)

    return futureEvents.map((ev, index) => {
      const eventStartDay = startOfDayTimestamp(ev.startDate)
      const timeLeft = Math.round((eventStartDay - todayStart) / (1000 * 60 * 60 * 24))

      let timeText = ""
      let isSoon = false

      if (timeLeft === 0) {
        isSoon = true
        timeText = ev.isAllDay ? "今天全天" : `今天 ${dfShortTime.string(ev.startDate)}`
      } else if (timeLeft < 0) {
        isSoon = true
        timeText = `${dfLong.string(ev.startDate)}-${dfLong.string(ev.endDate)}`
      } else if (timeLeft === 1) {
        isSoon = true
        timeText = ev.isAllDay ? "明天全天" : `明天 ${dfShortTime.string(ev.startDate)}`
      } else {
        const eee = dfWeek.string(ev.startDate)
        const ddd = dfDay.string(ev.startDate)
        const detailTimes = `${dfShortTime.string(ev.startDate)}-${dfShortTime.string(ev.endDate)}`
        timeText = ev.isAllDay
          ? `${eee} ${ddd} · ${timeLeft}天后`
          : `${eee} ${ddd} ${detailTimes} · ${timeLeft}天后`
      }

      const calColor = (ev.calendar?.color as string) || "#38BDF8"

      return {
        id: ev.identifier || `${index}-${ev.title}`,
        title: ev.title || "(无标题日程)",
        timeText,
        isSoon,
        color: calColor,
      }
    })
  } catch (e) {
    console.error("读取日历日程失败:", e)
    return []
  }
}

function parseAstroDate(isoDateStr: string, hhmm: string): Date {
  // 彩云返回的 date 如 "2026-12-04T00:00+08:00"
  const replaced = isoDateStr.replace("00:00", hhmm)
  const parsed = new Date(replaced)
  if (!Number.isNaN(parsed.getTime())) return parsed
  const [h, m] = hhmm.split(":").map(Number)
  const d = new Date()
  d.setHours(h || 6, m || 0, 0, 0)
  return d
}

export async function buildWidgetModel(config: WidgetConfig): Promise<WidgetModel> {
  const now = new Date()
  const dfWeek = new DateFormatter()
  dfWeek.locale = "zh_CN"
  dfWeek.dateFormat = "EEE"

  const dfDate = new DateFormatter()
  dfDate.locale = "zh_CN"
  dfDate.dateFormat = "MMMd日"

  const dfHourly = new DateFormatter()
  dfHourly.locale = "zh_CN"
  dfHourly.dateFormat = "E"

  const dfUpdated = new DateFormatter()
  dfUpdated.locale = "zh_CN"
  dfUpdated.dateFormat = "HH:mm"

  const weekNum = getWeekOfYear(now)
  const dateTitle = `${now.getFullYear()}年${dfDate.string(now)} 第${weekNum}周`
  const weekDayText = dfWeek.string(now)

  const locationStr = await getLocationString(config)
  if (!locationStr) {
    return {
      isNight: now.getHours() >= 19 || now.getHours() < 6,
      locationArea: null,
      dateTitle,
      weekDayText,
      lunarText: getLocalChineseLunar(now).infoLunarText,
      realtimeSymbol: "location.slash.fill",
      currentTemp: 0,
      todayMin: 0,
      todayMax: 0,
      tempProgress: 0.5,
      aqiValue: 0,
      aqiDesc: "--",
      aqiColor: "#64748B",
      showYY: config.showYY || config.numberOfEvents <= 0,
      events: [],
      hitokoto: null,
      hourly: [],
      daily: [],
      bottomText: "未能获取定位，请在主脚本中授权定位或设置锁定坐标",
      isAlert: true,
      updatedAt: dfUpdated.string(now),
      errorMessage: "定位失败",
    }
  }

  const showYY = config.showYY || config.numberOfEvents <= 0

  let weatherIssue = ""
  const [caiyun, locationArea, lunar, events, hitokoto] = await Promise.all([
    getCaiyunData(locationStr, config, message => { weatherIssue = message }),
    getLocationArea(locationStr, config),
    getLunarInfo(now),
    showYY ? Promise.resolve([]) : getUpcomingEvents(now, config),
    showYY ? getHitokoto() : Promise.resolve(null),
  ])

  const result = caiyun?.result
  if (!result || !result.realtime || !result.daily) {
    return {
      isNight: now.getHours() >= 19 || now.getHours() < 6,
      locationArea,
      dateTitle,
      weekDayText,
      lunarText: [lunar.infoLunarText, lunar.holidayText].filter(Boolean).join(" "),
      realtimeSymbol: "exclamationmark.triangle.fill",
      currentTemp: 0,
      todayMin: 0,
      todayMax: 0,
      tempProgress: 0.5,
      aqiValue: 0,
      aqiDesc: "--",
      aqiColor: "#64748B",
      showYY,
      events,
      hitokoto,
      hourly: [],
      daily: [],
      bottomText: weatherIssue || "未加载到天气数据，请检查彩云天气 API Key 或网络",
      isAlert: true,
      updatedAt: dfUpdated.string(now),
      errorMessage: weatherIssue || "未加载到天气数据",
    }
  }

  const astro0 = result.daily.astro?.[0]
  let isNight = now.getHours() >= 19 || now.getHours() < 6
  if (astro0) {
    const sunrise = parseAstroDate(astro0.date, astro0.sunrise.time)
    const sunset = parseAstroDate(astro0.date, astro0.sunset.time)
    isNight = now.getTime() > sunset.getTime() || now.getTime() < sunrise.getTime()
  }

  const dailyTemp = result.daily.temperature ?? []
  const todayMin = Math.round(dailyTemp[0]?.min ?? result.realtime.temperature)
  const todayMax = Math.round(dailyTemp[0]?.max ?? result.realtime.temperature)
  const currentTemp = Math.round(result.realtime.temperature)

  let tempProgress = 0.5
  if (todayMax > todayMin) {
    tempProgress = Math.max(0.08, Math.min(1, (currentTemp - todayMin) / (todayMax - todayMin)))
  }

  const chnAqi = result.realtime.air_quality?.aqi?.chn ?? 0
  const usaAqi = result.realtime.air_quality?.aqi?.usa ?? chnAqi
  const aqiValue = config.aqiStandard === "usa" ? usaAqi : chnAqi
  const rawAqiDesc = result.realtime.air_quality?.description?.chn ?? "良"
  const aqiDesc = rawAqiDesc.length > 2 ? rawAqiDesc.slice(0, 2) : rawAqiDesc
  const aqiColor = getAqiColor(aqiValue)

  const hourlyTemps = result.hourly?.temperature ?? []
  const hourlyRain = result.hourly?.precipitation ?? []
  const hourly: HourlyDisplayItem[] = []
  const stepCount = 6

  for (let i = 0; i < stepCount; i++) {
    const idx = i * 2
    const tItem = hourlyTemps[idx]
    if (!tItem) break
    const temp = Math.round(tItem.value)
    const rainVal = hourlyRain[idx]?.value ?? 0
    const rawHour = tItem.datetime.slice(11, 13)
    const hourNum = rawHour.startsWith("0") ? rawHour.slice(1) : rawHour
    const label = i === 0 ? "现在" : `${hourNum}时`

    let ratio = 0.2
    if (temp <= todayMin) {
      ratio = 0.2
    } else if (temp >= todayMax) {
      ratio = 1
    } else if (todayMax > todayMin) {
      ratio = 0.2 + ((temp - todayMin) * 0.8) / (todayMax - todayMin)
    }

    hourly.push({
      label,
      temp,
      ratio,
      isRain: rainVal >= 0.06,
    })
  }

  const skycons = result.daily.skycon ?? []
  const daily: DailyDisplayItem[] = []
  for (let i = 1; i <= 3; i++) {
    const dTemp = dailyTemp[i]
    const dSky = skycons[i]
    if (!dTemp || !dSky) break
    const wDate = new Date(now.getTime() + i * 24 * 60 * 60 * 1000)
    daily.push({
      weekday: dfHourly.string(wDate),
      symbol: provideSymbol(dSky.value, false),
      min: Math.round(dTemp.min),
      max: Math.round(dTemp.max),
    })
  }

  const alertInfo = result.alert?.content?.[0]
  const bottomText = alertInfo
    ? `注意：${alertInfo.title}`
    : result.forecast_keypoint || `${result.realtime.life_index?.comfort?.desc ?? ""}`
  const isAlert = Boolean(alertInfo)

  return {
    isNight,
    locationArea,
    dateTitle,
    weekDayText,
    lunarText: [lunar.infoLunarText, lunar.holidayText].filter(Boolean).join(" "),
    realtimeSymbol: provideSymbol(result.realtime.skycon, isNight),
    currentTemp,
    todayMin,
    todayMax,
    tempProgress,
    aqiValue,
    aqiDesc,
    aqiColor,
    showYY,
    events,
    hitokoto,
    weatherStale: Boolean(weatherIssue),
    hourly: weatherIssue ? [] : hourly,
    daily: weatherIssue ? [] : daily,
    bottomText: weatherIssue ? `缓存 · ${weatherIssue}` : bottomText,
    isAlert: isAlert || Boolean(weatherIssue),
    updatedAt: dfUpdated.string(now),
  }
}
