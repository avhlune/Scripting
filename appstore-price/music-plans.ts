import { fetch } from 'scripting'
import type { Region } from './prices'
import type { SubscriptionOffer } from './subscriptions'

const plans = { individual: '个人', family: '家庭', student: '学生' }
const markets: Partial<Record<Region, { currency: string; price: RegExp }>> = {
  us: { currency: 'USD', price: /\$\s*(\d+(?:\.\d{2})?)\s*\/month/i },
  cn: { currency: 'CNY', price: /RMB\s*(\d+(?:\.\d{2})?)/i },
  jp: { currency: 'JPY', price: /月額\s*([\d,]+)\s*円/ },
  hk: { currency: 'HKD', price: /HK\$\s*(\d+(?:\.\d{2})?)/i },
  tw: { currency: 'TWD', price: /NT\$\s*(\d+(?:\.\d{2})?)/i },
  tr: { currency: 'TRY', price: /Ayda\s+(?:sadece\s+)?(\d+(?:,\d{2})?)\s*TL/i },
  in: { currency: 'INR', price: /₹\s*(\d+(?:\.\d{2})?)\s*\/month/i },
}

export function hasMusicPlans(region: Region) {
  return markets[region] !== undefined
}

export async function loadMusicPlans(region: Region): Promise<SubscriptionOffer[]> {
  const market = markets[region]
  if (!market) return []
  const prefix = region === 'us' ? '' : `${region}/`
  const url = `https://www.apple.com/${prefix}apple-music/`
  const response = await fetch(url, { timeout: 10 })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const html = await response.text()
  const section = /<section\b[^>]*\bid=["']plans["'][^>]*>([\s\S]*?)<\/section>/i.exec(html)?.[1]
  if (!section) throw new Error('Apple 未返回可识别的套餐列表')
  const offers: SubscriptionOffer[] = []
  for (const [id, name] of Object.entries(plans)) {
    const card = new RegExp(`<li\\b[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)<\\/li>`, 'i').exec(section)?.[1]
    if (!card) continue
    const text = card.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/\s+/g, ' ')
    const raw = market.price.exec(text)?.[1]
    if (!raw) continue
    const amount = Number(region === 'tr' ? raw.replace(',', '.') : raw.replace(/,/g, ''))
    if (Number.isFinite(amount) && amount > 0) {
      offers.push({ id, name, period: 'P1M', amount, currency: market.currency, isSubscription: true, sourceUrl: `${url}#plans` })
    }
  }
  if (!offers.some(offer => offer.id === 'individual')) throw new Error('Apple 未返回可识别的个人月费')
  return offers
}
