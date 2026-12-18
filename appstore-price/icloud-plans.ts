import { fetch } from 'scripting'
import type { Region } from './prices'
import type { SubscriptionOffer } from './subscriptions'

const PAGE_URL = 'https://support.apple.com/en-us/108047'
const CACHE_TTL = 10 * 60_000

type Tier = { id: string; name: string; label: string }
const tiers: Tier[] = [
  { id: 'icloud-50gb', name: '50 GB', label: '50 GB' },
  { id: 'icloud-200gb', name: '200 GB', label: '200 GB' },
  { id: 'icloud-2tb', name: '2 TB', label: '2 TB' },
  { id: 'icloud-6tb', name: '6 TB', label: '6 TB' },
  { id: 'icloud-12tb', name: '12 TB', label: '12 TB' },
]

const regionRows: Partial<Record<Region, string[]>> = {
  cn: ['China mainland', 'China'],
  us: ['United States', 'United States of America'],
  jp: ['Japan'],
  hk: ['Hong Kong'],
  tw: ['Taiwan'],
  tr: ['Türkiye', 'Turkey'],
  in: ['India'],
  gb: ['United Kingdom', 'UK'],
  de: ['Germany', 'Euro'],
  fr: ['France', 'Euro'],
  ca: ['Canada'],
  au: ['Australia'],
  kr: ['Republic of Korea', 'South Korea', 'Korea'],
  sg: ['Singapore'],
  ph: ['Philippines'],
  id: ['Indonesia'],
  my: ['Malaysia'],
  th: ['Thailand'],
  vn: ['Vietnam', 'Viet Nam'],
  br: ['Brazil'],
  mx: ['Mexico'],
  za: ['South Africa'],
  ae: ['United Arab Emirates', 'UAE'],
  sa: ['Saudi Arabia'],
}

type ParsedRow = { name: string; currency: string; amounts: Array<number | undefined> }
type ParsedPage = { at: number; rows: Map<string, ParsedRow> }

let cached: ParsedPage | undefined
let pending: Promise<ParsedPage> | undefined

const namedEntities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  sup1: '¹', sup2: '²', sup3: '³',
  uuml: 'ü', Uuml: 'Ü', eacute: 'é', Eacute: 'É', egrave: 'è', ccedil: 'ç', Ccedil: 'Ç',
  ocirc: 'ô', Ocirc: 'Ô', auml: 'ä', Auml: 'Ä', ouml: 'ö', Ouml: 'Ö', szlig: 'ß',
  yen: '¥', euro: '€', pound: '£', cent: '¢', copy: '©', reg: '®', trade: '™',
  mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
}

function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X'
      const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10)
      if (Number.isFinite(point) && point > 0 && point <= 0x10ffff) {
        try { return String.fromCodePoint(point) } catch { return match }
      }
      return match
    }
    return namedEntities[code] ?? namedEntities[code.toLowerCase()] ?? match
  })
}

function cellText(html: string) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function key(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

function normalizeCurrency(raw: string): string | undefined {
  const value = raw.trim()
  if (/^[A-Za-z]{3}$/.test(value)) return value.toUpperCase()
  const lower = key(value)
  if (lower === 'euro' || lower === 'euros') return 'EUR'
  return undefined
}

function parseCountryCell(text: string): { name: string; currency: string } | undefined {
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(text)
  if (!match) return undefined
  let name = match[1]
    .replace(/[\u00b2\u00b3\u00b9\u2070-\u207f]/g, ' ')
    .replace(/\u{1d11e}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  name = name.replace(/(?:\s*\d+)+\s*$/, '').trim()
  const currency = normalizeCurrency(match[2])
  if (!name || !currency) return undefined
  return { name, currency }
}

const zeroDecimalCurrencies = new Set([
  'JPY', 'KRW', 'VND', 'IDR', 'CLP', 'COP', 'HUF', 'TZS', 'NGN', 'ISK',
  'PYG', 'RWF', 'UGX', 'XAF', 'XOF', 'XPF', 'KMF', 'DJF', 'GNF', 'VUV', 'BIF',
])

function parseAmount(text: string, currency: string): number | undefined {
  const match = /\d[\d\s.,\u00a0\u202f']*/.exec(text)
  if (!match) return undefined
  const raw = match[0].replace(/[\s\u00a0\u202f']/g, '').replace(/[.,]+$/, '')
  if (!raw) return undefined

  const hasComma = raw.includes(',')
  const hasDot = raw.includes('.')
  let normalized: string
  if (hasComma && hasDot) {
    normalized = raw.lastIndexOf(',') > raw.lastIndexOf('.')
      ? raw.replace(/\./g, '').replace(/,/g, '.')
      : raw.replace(/,/g, '')
  } else if (hasComma || hasDot) {
    const separator = hasComma ? ',' : '.'
    const parts = raw.split(separator)
    if (parts.length > 2) {
      normalized = parts.join('')
    } else {
      const [left, right] = parts
      if (zeroDecimalCurrencies.has(currency)) normalized = `${left}${right}`
      else if (right.length === 2) normalized = `${left}.${right}`
      else if (right.length === 3) normalized = `${left}${right}`
      else normalized = `${left}.${right}`
    }
  } else {
    normalized = raw
  }

  const amount = Number(normalized)
  if (!Number.isFinite(amount) || amount <= 0) return undefined
  return amount
}

function parsePage(html: string): Map<string, ParsedRow> {
  const rows = new Map<string, ParsedRow>()
  let columns: number[] | undefined
  let tableFound = false
  const rowPattern = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
  let rowMatch: RegExpExecArray | null

  while ((rowMatch = rowPattern.exec(html)) !== null) {
    const cells: string[] = []
    const cellPattern = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi
    let cellMatch: RegExpExecArray | null
    while ((cellMatch = cellPattern.exec(rowMatch[1])) !== null) cells.push(cellText(cellMatch[1]))
    if (cells.length !== tiers.length + 1) continue

    const labels = cells.slice(1).map(label => tiers.findIndex(tier => key(tier.label) === key(label)))
    if (labels.every(index => index >= 0)) {
      columns = labels
      tableFound = true
      continue
    }
    if (!tableFound || !columns) continue

    const heading = parseCountryCell(cells[0])
    if (!heading) continue
    const amounts: Array<number | undefined> = new Array(tiers.length).fill(undefined)
    for (let column = 0; column < columns.length; column++) {
      amounts[columns[column]] = parseAmount(cells[column + 1], heading.currency)
    }
    rows.set(key(heading.name), { name: heading.name, currency: heading.currency, amounts })
  }

  if (!tableFound) throw new Error('Apple 未返回可识别的 iCloud+ 价格表')
  if (!rows.size) throw new Error('Apple iCloud+ 价格表为空')
  return rows
}

async function loadPage(): Promise<ParsedPage> {
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached
  if (!pending) {
    pending = (async () => {
      const response = await fetch(PAGE_URL, { timeout: 10 })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const html = await response.text()
      const parsed: ParsedPage = { at: Date.now(), rows: parsePage(html) }
      cached = parsed
      return parsed
    })().finally(() => { pending = undefined })
  }
  return pending
}

export async function loadICloudPlans(region: Region): Promise<SubscriptionOffer[]> {
  const aliases = regionRows[region]
  if (!aliases) return []
  const { rows } = await loadPage()
  const row = aliases.map(alias => rows.get(key(alias))).find((item): item is ParsedRow => item !== undefined)
  if (!row) return []

  const offers: SubscriptionOffer[] = []
  for (let index = 0; index < tiers.length; index++) {
    const tier = tiers[index]
    const amount = row.amounts[index]
    if (amount === undefined) throw new Error(`Apple 未返回可识别的 iCloud+ ${tier.name} 月费`)
    offers.push({
      id: tier.id,
      name: tier.name,
      period: 'P1M',
      amount,
      currency: row.currency,
      sourceUrl: PAGE_URL,
      isSubscription: true,
    })
  }
  return offers
}
