import { fetch } from 'scripting'

export const storefronts = {
  cn: '中国大陆', us: '美国', jp: '日本', hk: '香港', tw: '台湾', tr: '土耳其', in: '印度',
  gb: '英国', de: '德国', fr: '法国', ca: '加拿大', au: '澳大利亚', kr: '韩国', sg: '新加坡',
  ph: '菲律宾', id: '印度尼西亚', my: '马来西亚', th: '泰国', vn: '越南', br: '巴西',
  mx: '墨西哥', za: '南非', ae: '阿联酋', sa: '沙特阿拉伯',
} as const
export type Region = keyof typeof storefronts
export function regionName(region: Region) {
  return storefronts[region]
}

export function regionLabel(region: Region) {
  const flagRegion = region === 'tw' ? 'cn' : region
  const flag = [...flagRegion.toUpperCase()].map(char => String.fromCodePoint(0x1F1E6 + char.charCodeAt(0) - 65)).join('')
  return `${flag} ${storefronts[region]}`
}

export const regions = Object.keys(storefronts) as Region[]
export const defaults: Region[] = ['cn', 'us', 'jp', 'hk', 'tw', 'tr', 'in']
export type App = { id: string; name: string; artist: string; icon?: string }
export type Price = { amount: number; currency: string; formatted?: string }
export type Quote = { region: Region; at: number; price: Price | null }
export type Rates = { entries: Record<string, { rate: number; date: string }>; at: number }
export type Snapshot = { region: Region; at: number; price: Price; cny?: number; fxDate?: string }
export type State = {
  searchRegion: Region; regions: Region[]; recent: App[]; favorites: App[]; alerts: boolean; rates?: Rates
}
type StoreItem = {
  trackId: number; trackName: string; artistName: string; artworkUrl100?: string
  price?: number; currency?: string; formattedPrice?: string
}

export function isRegion(code: string): code is Region {
  return Object.prototype.hasOwnProperty.call(storefronts, code)
}

export function appReference(input: string): { id: string; region?: Region } | undefined {
  const value = input.trim()
  if (/^\d{5,20}$/.test(value)) return { id: value }
  const link = /^(?:https?:\/\/|itms-apps:\/\/)?(?:apps|itunes)\.apple\.com\/([^\s?#]+)/i.exec(value)
  if (!link) return
  const id = /(?:^|\/)id(\d{5,20})(?:\/|$)/i.exec(link[1])?.[1]
  if (!id) return
  const first = link[1].split('/')[0].toLowerCase()
  return { id, region: isRegion(first) ? first : undefined }
}

export function storeURL(id: string, region: Region) {
  return `https://apps.apple.com/${region}/app/id${id}`
}

export function readState(): State {
  const saved = Storage.get<Partial<State>>('state-v1') ?? {}
  return { searchRegion: 'cn', regions: [...defaults], recent: [], favorites: [], alerts: false, ...saved }
}

export function changeState(update: (state: State) => State): State {
  const next = update(readState())
  if (!Storage.set('state-v1', next)) throw new Error('无法保存本地设置')
  return next
}

export async function requestJSON<T>(url: string): Promise<T> {
  const response = await fetch(url, { timeout: 10 })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return await response.json() as T
}

async function apple(path: string): Promise<StoreItem[]> {
  const body = await requestJSON<{ results?: StoreItem[] }>(`https://itunes.apple.com/${path}`)
  if (!Array.isArray(body.results)) throw new Error('Apple 返回了无效数据')
  return body.results
}

function toApp(item: StoreItem): App {
  return { id: String(item.trackId), name: item.trackName, artist: item.artistName, icon: item.artworkUrl100 }
}

export async function findApps(input: string, region: Region): Promise<App[]> {
  const ref = appReference(input)
  if (!ref) {
    if (/^(?:https?:\/\/|itms-apps:\/\/)|\.apple\.com\//i.test(input)) throw new Error('请输入有效的 App Store 应用链接')
    return (await apple(`search?term=${encodeURIComponent(input)}&country=${region}&entity=software&limit=20`)).map(toApp)
  }
  let failure: unknown
  for (const country of new Set([ref.region ?? region, region, 'us', 'jp', 'cn'])) {
    try {
      const item = (await apple(`lookup?id=${ref.id}&country=${country}`)).find(row => String(row.trackId) === ref.id)
      if (item) return [toApp(item)]
    } catch (error) { failure = error }
  }
  if (failure) throw failure
  return []
}

export async function fetchQuote(app: App, region: Region): Promise<Quote> {
  const item = (await apple(`lookup?id=${app.id}&country=${region}`)).find(row => String(row.trackId) === app.id)
  const at = Date.now()
  if (!item) return { region, at, price: null }
  const { price, currency, formattedPrice } = item
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || !currency || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error('Apple 未返回有效价格')
  }
  return { region, at, price: { amount: price, currency, formatted: formattedPrice } }
}

let pendingRates: Promise<Rates | undefined> | undefined
export async function fetchRates(force = false): Promise<Rates | undefined> {
  const saved = readState().rates
  if (!force && saved && Date.now() - saved.at < 4 * 3600_000) return saved
  if (!pendingRates) {
    pendingRates = (async () => {
      try {
        const rows = await requestJSON<{ date: string; quote: string; rate: number }[]>('https://api.frankfurter.dev/v2/rates?base=CNY')
        const entries: Rates['entries'] = {}
        for (const row of rows) {
          if (row.rate > 0 && Number.isFinite(row.rate) && row.date) entries[row.quote] = { rate: row.rate, date: row.date }
        }
        if (!entries.USD) throw new Error('汇率响应为空')
        const rates = { entries, at: Date.now() }
        changeState(state => ({ ...state, rates }))
        return rates
      } catch {
        return saved
      }
    })().finally(() => { pendingRates = undefined })
  }
  return pendingRates
}

export function toCNY(price: Price | null | undefined, rates?: Rates): number | undefined {
  if (!price) return undefined
  if (price.amount === 0 || price.currency === 'CNY') return price.amount
  const rate = rates?.entries[price.currency]?.rate
  return rate ? price.amount / rate : undefined
}

export function rawPrice(price: Price) {
  return price.formatted ? `${price.formatted} · ${price.currency}` : `${price.amount} ${price.currency}`
}

export function savedQuote(appId: string, region: Region) {
  return Storage.get<Quote>(`quote-${appId}-${region}`) ?? undefined
}

function historyKey(appId: string, region: Region, product?: string) {
  const base = `history-${appId}-${region}`
  return product ? `${base}-${product}` : base
}

export function history(appId: string, region: Region, product?: string): Snapshot[] {
  return Storage.get<Snapshot[]>(historyKey(appId, region, product)) ?? []
}

export function recordSnapshot(appId: string, quote: Quote, rates?: Rates, product?: string) {
  const { region, at, price } = quote
  if (!price) return
  const items = history(appId, region, product)
  const last = items[0]
  if (last && last.at >= at) return
  const cny = toCNY(price, rates)
  const fxDate = rates?.entries[price.currency]?.date
  if (!last || last.price.amount !== price.amount || last.price.currency !== price.currency || last.fxDate !== fxDate || at - last.at >= 24 * 3600_000) {
    Storage.set(historyKey(appId, region, product), [{ region, at, price, cny, fxDate }, ...items].slice(0, 60))
  }
}

export function isDrop(previous: Price | null | undefined, next: Price | null | undefined) {
  return previous != null && next != null && previous.currency === next.currency && next.amount < previous.amount
}

export function recordQuote(appId: string, quote: Quote, rates?: Rates): Price | undefined {
  const { region, at } = quote
  const previous = savedQuote(appId, region)
  if (previous && previous.at >= at) return
  recordSnapshot(appId, quote, rates)
  Storage.set(`quote-${appId}-${region}`, quote)
  return previous?.price ?? undefined
}

export async function eachLimited<T>(items: T[], concurrency: number, run: (item: T) => Promise<void>) {
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, async () => {
    while (cursor < items.length) await run(items[cursor++])
  }))
}
