import { fetch } from 'scripting'

export type FxPoint = { date: string; rate: number; price: number; cny: number }
export type FxStats = { current: FxPoint; low: FxPoint; high: FxPoint }
export type FxSeries = {
  currency: string; localPrice: number; from: string; to: string
  points: FxPoint[]; stats: FxStats
}
export type FxRange = { from: string; to: string }
export type FxPreset = 7 | 30 | 90 | 365
export const fxPresets: { days: FxPreset; label: string }[] = [
  { days: 7, label: '近 7 天' },
  { days: 30, label: '近 30 天' },
  { days: 90, label: '近 90 天' },
  { days: 365, label: '近 1 年' },
]
const DAY = 86400_000
const MAX_DAYS = 366
const CACHE_TTL = 4 * 3600_000
const rateCache = new Map<string, { at: number; rates: { date: string; rate: number }[] }>()
const MIN_DATE = new Date(2000, 0, 1).getTime()

export function startOfDay(value: number | Date) {
  const date = new Date(value)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}
export function formatFxDate(value: number | Date) {
  const date = new Date(value)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mm}-${dd}`
}
export function parseFxDate(text: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return NaN
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]) ? date.getTime() : NaN
}
export function fxMinDate() { return MIN_DATE }
export function todayStart() { return startOfDay(Date.now()) }
export function presetRange(days: number, now = new Date()): FxRange {
  const end = startOfDay(now)
  return { from: formatFxDate(startOfDay(end - (days - 1) * DAY)), to: formatFxDate(end) }
}
export function validateFxRange(from: string, to: string): string | undefined {
  const start = parseFxDate(from)
  const end = parseFxDate(to)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '请选择有效的起止日期'
  if (start > end) return '开始日期不能晚于结束日期'
  if (start < MIN_DATE) return '开始日期不能早于 2000 年'
  if (end > todayStart()) return '结束日期不能晚于今天'
  if (Math.round((end - start) / DAY) + 1 > MAX_DAYS) return '时间范围最长为 1 年'
  return undefined
}

async function fetchRates(currency: string, from: string, to: string) {
  const key = `${currency}|${from}|${to}`
  const cached = rateCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.rates
  const url = `https://api.frankfurter.dev/v2/rates?base=${encodeURIComponent(currency)}&quotes=CNY&from=${from}&to=${to}`
  let response
  try { response = await fetch(url, { timeout: 12 }) }
  catch { throw new Error('无法连接汇率服务') }
  if (response.status === 404) throw new Error('暂无该币种的历史汇率数据')
  if (!response.ok) throw new Error(`汇率服务返回 HTTP ${response.status}`)
  let data: unknown
  try { data = await response.json() } catch { throw new Error('汇率返回数据格式无效') }
  if (!Array.isArray(data)) throw new Error('汇率返回数据格式无效')
  const byDate = new Map<string, number>()
  for (const row of data as { date?: unknown; rate?: unknown; quote?: unknown }[]) {
    if (typeof row?.date !== 'string' || !Number.isFinite(parseFxDate(row.date))) continue
    if (typeof row.rate !== 'number' || !Number.isFinite(row.rate) || row.rate <= 0) continue
    if (row.quote !== undefined && row.quote !== 'CNY') continue
    byDate.set(row.date, row.rate)
  }
  const rates = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, rate]) => ({ date, rate }))
  if (!rates.length) throw new Error('所选时间范围没有可用汇率')
  if (rateCache.size >= 24) rateCache.delete(rateCache.keys().next().value!)
  rateCache.set(key, { at: Date.now(), rates })
  return rates
}

function yuanRates(from: string, to: string) {
  const rates: { date: string; rate: number }[] = []
  const end = parseFxDate(to)
  for (let cursor = parseFxDate(from); cursor <= end && rates.length < MAX_DAYS; cursor += DAY) {
    rates.push({ date: formatFxDate(cursor), rate: 1 })
  }
  return rates
}

export async function loadFxSeries(amount: number, currency: string, from: string, to: string): Promise<FxSeries> {
  const invalid = validateFxRange(from, to)
  if (invalid) throw new Error(invalid)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('该地区暂无可用原价')
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('该地区币种暂无法折算')
  const rates = currency === 'CNY' ? yuanRates(from, to) : await fetchRates(currency, from, to)
  const points: FxPoint[] = rates.map(row => ({ date: row.date, rate: row.rate, price: amount, cny: amount * row.rate }))
  if (!points.length) throw new Error('所选时间范围没有可用汇率')
  let low = points[0]
  let high = points[0]
  for (const point of points) {
    if (point.cny < low.cny) low = point
    if (point.cny > high.cny) high = point
  }
  return { currency, localPrice: amount, from: points[0].date, to: points[points.length - 1].date, points,
    stats: { current: points[points.length - 1], low, high } }
}
