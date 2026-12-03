// ============================================================
// 日历卡片：农历 / 节气 / 节日
// 算法移植自 IBL3ND/module 的 CN_Cal.JS（双周日历小组件）
// ============================================================

const lunarInfo = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
]

function leapDays(y: number): number {
  if (lunarInfo[y - 1900] & 0xf) return lunarInfo[y - 1900] & 0x10000 ? 30 : 29
  return 0
}

function leapMonth(y: number): number {
  return lunarInfo[y - 1900] & 0xf
}

function monthDays(y: number, m: number): number {
  return lunarInfo[y - 1900] & (0x10000 >> m) ? 30 : 29
}

function lYearDays(y: number): number {
  let sum = 348
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += lunarInfo[y - 1900] & i ? 1 : 0
  return sum + leapDays(y)
}

export interface LunarDate {
  year: number
  month: number
  day: number
  isLeap: boolean
}

export function getLunarDate(d: Date): LunarDate {
  const baseDate = new Date(Date.UTC(1900, 0, 31))
  const objDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  let offset = Math.floor((objDate.getTime() - baseDate.getTime()) / 86400000)
  let y = 1900
  let days = 0
  for (y = 1900; y < 2050 && offset > 0; y++) {
    days = lYearDays(y)
    offset -= days
  }
  if (offset < 0) {
    offset += days
    y--
  }
  let leap = leapMonth(y)
  let isLeap = false
  let m = 1
  for (m = 1; m < 13 && offset > 0; m++) {
    if (leap > 0 && m === leap + 1 && !isLeap) {
      --m
      isLeap = true
      days = leapDays(y)
    } else {
      days = monthDays(y, m)
    }
    if (isLeap && m === leap + 1) isLeap = false
    offset -= days
  }
  if (offset === 0 && leap > 0 && m === leap + 1) {
    if (isLeap) isLeap = false
    else {
      isLeap = true
      --m
    }
  }
  if (offset < 0) {
    offset += days
    --m
  }
  return { year: y, month: m, day: offset + 1, isLeap }
}

const lunarMonths = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"]
const lunarDayNames = ["初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十", "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十", "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"]

export function lunarDayStr(d: Date): string {
  const l = getLunarDate(d)
  if (l.day === 1) return (l.isLeap ? "闰" : "") + lunarMonths[l.month - 1]
  return lunarDayNames[l.day - 1]
}

export function lunarFullStr(d: Date): string {
  const l = getLunarDate(d)
  return (l.isLeap ? "闰" : "") + lunarMonths[l.month - 1] + lunarDayNames[l.day - 1]
}

const TERM_NAMES = ["小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨", "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至"]
const TERM_OFFSETS = [0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551, 218072, 240693, 263343, 285989, 308563, 331033, 353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758]

function getSolarTerm(y: number, m: number, d: number): string | null {
  for (let i = 0; i < 24; i++) {
    const ms = Date.UTC(1900, 0, 6, 2, 5, 0) + 365.24219878 * 86400000 * (y - 1900) + TERM_OFFSETS[i] * 60000
    const t = new Date(ms)
    if (t.getUTCFullYear() === y && t.getUTCMonth() + 1 === m && t.getUTCDate() === d) return TERM_NAMES[i]
  }
  return null
}

const LUNAR_HOLIDAYS: Record<string, string> = {
  "1-1": "春节", "1-15": "元宵节", "5-5": "端午节", "7-7": "七夕节",
  "8-15": "中秋节", "9-9": "重阳节", "12-8": "腊八节",
}
const SOLAR_HOLIDAYS: Record<string, string> = {
  "1-1": "元旦", "3-8": "妇女节", "5-1": "劳动节", "6-1": "儿童节",
  "10-1": "国庆节", "10-24": "程序员节", "12-25": "圣诞节",
}

export type SubKind = "holiday" | "term" | "lunar"

export function getSubText(d: Date): { text: string; kind: SubKind } {
  const l = getLunarDate(d)
  const lk = `${l.month}-${l.day}`
  if (LUNAR_HOLIDAYS[lk]) return { text: LUNAR_HOLIDAYS[lk], kind: "holiday" }
  const sk = `${d.getMonth() + 1}-${d.getDate()}`
  if (SOLAR_HOLIDAYS[sk]) return { text: SOLAR_HOLIDAYS[sk], kind: "holiday" }
  const term = getSolarTerm(d.getFullYear(), d.getMonth() + 1, d.getDate())
  if (term) return { text: term, kind: "term" }
  return { text: lunarDayStr(d), kind: "lunar" }
}

export function getWeekNumber(date: Date): number {
  const target = new Date(date.valueOf())
  const dayNr = (date.getDay() + 6) % 7
  target.setDate(target.getDate() - dayNr + 3)
  const firstThursday = target.valueOf()
  target.setMonth(0, 1)
  if (target.getDay() !== 4) target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7)
  return 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000)
}

export interface DayCell {
  day: number
  sub: string
  kind: SubKind | "none"
  isToday: boolean
  isWeekend: boolean
  empty?: boolean
}

export interface CalendarData {
  monthLabel: string
  lunarFull: string
  year: number
  weekNo: number
  weeks: DayCell[][]
  monthGrid: DayCell[][]
}

const MONTH_NAMES = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"]

export function buildCalendar(now = new Date()): CalendarData {
  const todayY = now.getFullYear()
  const todayM = now.getMonth()
  const todayD = now.getDate()

  const mkCell = (d: Date): DayCell => {
    const s = getSubText(d)
    return {
      day: d.getDate(),
      sub: s.text,
      kind: s.kind,
      isToday: d.getFullYear() === todayY && d.getMonth() === todayM && d.getDate() === todayD,
      isWeekend: d.getDay() === 0 || d.getDay() === 6,
    }
  }

  // 两周（从本周日开始）
  const sunday = new Date(now)
  sunday.setDate(now.getDate() - now.getDay())
  const weeks: DayCell[][] = []
  for (let w = 0; w < 2; w++) {
    const row: DayCell[] = []
    for (let i = 0; i < 7; i++) {
      const d = new Date(sunday)
      d.setDate(sunday.getDate() + w * 7 + i)
      row.push(mkCell(d))
    }
    weeks.push(row)
  }

  // 当月网格（small 用）
  const firstDay = new Date(todayY, todayM, 1)
  const startWeekday = firstDay.getDay()
  const daysInMonth = new Date(todayY, todayM + 1, 0).getDate()
  const monthGrid: DayCell[][] = []
  let day = 1 - startWeekday
  while (day <= daysInMonth) {
    const row: DayCell[] = []
    for (let i = 0; i < 7; i++) {
      const n = day + i
      if (n > 0 && n <= daysInMonth) {
        const d = new Date(todayY, todayM, n)
        const cell = mkCell(d)
        cell.sub = ""
        cell.kind = "none"
        row.push(cell)
      } else {
        row.push({ day: 0, sub: "", kind: "none", isToday: false, isWeekend: false, empty: true })
      }
    }
    monthGrid.push(row)
    day += 7
  }

  return {
    monthLabel: MONTH_NAMES[todayM],
    lunarFull: lunarFullStr(now),
    year: todayY,
    weekNo: getWeekNumber(now),
    weeks,
    monthGrid,
  }
}
