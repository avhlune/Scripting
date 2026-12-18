import { fetch } from 'scripting'
import type { Region } from './prices'
import type { SubscriptionOffer } from './subscriptions'
import { loadMusicPlans, hasMusicPlans } from './music-plans'
import { loadICloudPlans } from './icloud-plans'

export const services = [
  { id: 'icloud', name: 'iCloud+', symbol: 'icloud.fill', aliases: ['icloud', 'icloud+', '云存储', '云空间', '苹果云'] },
  { id: 'applemusic', name: 'Apple Music', symbol: 'music.note', aliases: ['apple music', 'applemusic', '苹果音乐'] },
  { id: 'appleone', name: 'Apple One', symbol: 'apple.logo', aliases: ['apple one', 'appleone', '苹果订阅包'] },
  { id: 'appletv', name: 'Apple TV', symbol: 'tv.fill', aliases: ['apple tv', 'apple tv+', 'appletv', 'appletv+', '苹果电视'] },
  { id: 'applearcade', name: 'Apple Arcade', symbol: 'gamecontroller.fill', aliases: ['apple arcade', 'applearcade', 'arcade', '苹果游戏'] },
  { id: 'applefitness', name: 'Apple Fitness+', symbol: 'figure.run', aliases: ['apple fitness', 'apple fitness+', 'applefitness', 'fitness', 'fitness+', '苹果健身'] },
] as const
export type ServiceId = typeof services[number]['id']
export function serviceInfo(id: ServiceId) { return services.find(service => service.id === id)! }
export function searchServices(text: string) {
  const query = text.toLowerCase().trim().replace(/\s+/g, ' ')
  return query ? services.filter(service => service.aliases.some(alias => alias.includes(query) || query === alias.replace(/\s+/g, ''))) : []
}

export function supportsService(id: ServiceId, region: Region) {
  if (id === 'icloud') return true
  if (id === 'applemusic') return hasMusicPlans(region)
  return region === 'us' || region === 'jp' || (id === 'applefitness' && ['hk', 'tw', 'in'].includes(region))
}

const icloudBundledRegions: readonly Region[] = ['hk', 'tw', 'tr', 'in', 'sg', 'ph', 'id', 'my', 'th', 'vn', 'ae', 'sa']

export function serviceUnavailableReason(id: ServiceId, region: Region): string | undefined {
  if (supportsService(id, region)) return
  if ((id === 'appletv' || id === 'applearcade') && icloudBundledRegions.includes(region)) {
    return `该区 ${serviceInfo(id).name} 已包含在 iCloud+，无独立月费`
  }
  return '该区暂未接入官方报价解析'
}

const paths: Partial<Record<ServiceId, string>> = { appleone: 'apple-one', appletv: 'apple-tv-plus', applearcade: 'apple-arcade', applefitness: 'apple-fitness-plus' }
export function serviceURL(id: ServiceId, region: Region) {
  if (id === 'icloud') return 'https://support.apple.com/en-us/108047'
  return `https://www.apple.com/${region === 'us' ? '' : region + '/'}${paths[id] ?? 'apple-music'}/`
}

function textOnly(html: string) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;|&#xa0;|\u00a0/gi, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

function amountFrom(text: string, region: Region): { amount: number; currency: string } | undefined {
  const rules: Partial<Record<Region, { currency: string; expression: RegExp }>> = {
    us: { currency: 'USD', expression: /\$\s*(\d+(?:\.\d{2})?)/ },
    jp: { currency: 'JPY', expression: /([\d,]+)\s*円/ },
    hk: { currency: 'HKD', expression: /HK\$\s*(\d+(?:\.\d{2})?)/ },
    tw: { currency: 'TWD', expression: /NT\$\s*(\d+(?:\.\d{2})?)/ },
    in: { currency: 'INR', expression: /₹\s*([\d,]+(?:\.\d{2})?)/ },
  }
  const rule = rules[region]
  const match = rule?.expression.exec(text)
  if (!rule || !match) return
  const amount = Number(match[1].replace(/,/g, ''))
  return Number.isFinite(amount) && amount > 0 ? { amount, currency: rule.currency } : undefined
}

export function parseServicePage(id: ServiceId, region: Region, html: string): SubscriptionOffer[] {
  const url = serviceURL(id, region)
  const offer = (key: string, name: string, raw: string): SubscriptionOffer | undefined => {
    const price = amountFrom(textOnly(raw), region)
    return price ? { id: key, name, period: 'P1M', ...price, isSubscription: true, sourceUrl: url } : undefined
  }
  const results: SubscriptionOffer[] = []
  if (id === 'appleone') {
    for (const [key, name] of [['individual', '个人'], ['family', '家庭'], ['premier', '高级']]) {
      const raw = new RegExp(`<p\\b[^>]*class=["'][^"']*plan-subhead[^"']*plan-${key}[^"']*["'][^>]*>([\\s\\S]*?)<\\/p>`, 'i').exec(html)?.[1]
      const parsed = raw && offer(key, name, raw)
      if (parsed) results.push(parsed)
    }
  } else if (id === 'applearcade') {
    const blocks = html.match(/<p\b[^>]*class=["'][^"']*tile-headline[^"']*["'][^>]*>[\s\S]*?<\/p>/gi) ?? []
    for (const block of blocks) {
      const text = textOnly(block)
      if (!/\/mo\.|per month|月額|\/月/.test(text)) continue
      const parsed = offer('monthly', 'Apple Arcade', block)
      if (parsed) { results.push(parsed); break }
    }
  } else if (id === 'appletv') {
    const footnote = /<li\b[^>]*id=["']footnote-1["'][^>]*>([\s\S]*?)<\/li>/i.exec(html)?.[1]
    const footnotePrice = footnote && offer('monthly', 'Apple TV', footnote)
    if (footnotePrice && /\/month|\/mo\.|月額/.test(textOnly(footnote!))) return [footnotePrice]
    const blocks = html.match(/<p\b[^>]*class=["'][^"']*tile-copy[^"']*["'][^>]*>[\s\S]*?<\/p>/gi) ?? []
    for (const block of blocks) {
      const text = textOnly(block)
      if (!/per month|月額/.test(text) || /Peacock|Apple One/i.test(text)) continue
      const parsed = offer('monthly', 'Apple TV', block)
      if (parsed) { results.push(parsed); break }
    }
    if (!results.length) {
      const raw = /<li\b[^>]*id=["']footnote-1["'][^>]*>([\s\S]*?)<\/li>/i.exec(html)?.[1]
      const parsed = raw && /月額|\/month|\/mo\./.test(textOnly(raw)) && offer('monthly', 'Apple TV', raw)
      if (parsed) results.push(parsed)
    }
  } else if (id === 'applefitness') {
    const blocks = html.match(/<li\b[^>]*id=["']footnote-[123]["'][^>]*>[\s\S]*?<\/li>/gi) ?? []
    for (const block of blocks) {
      const text = textOnly(block)
      if (!/\/month|月額|每月/.test(text)) continue
      const parsed = offer('monthly', 'Apple Fitness+', block)
      if (parsed) { results.push(parsed); break }
    }
  }
  return results
}

export async function loadServicePlans(id: ServiceId, region: Region): Promise<SubscriptionOffer[]> {
  if (id === 'icloud') return loadICloudPlans(region)
  if (id === 'applemusic') return loadMusicPlans(region)
  if (!supportsService(id, region)) return []
  const response = await fetch(serviceURL(id, region), { timeout: 10 })
  if (response.status === 404) return []
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const results = parseServicePage(id, region, await response.text())
  if (!results.length) throw new Error('官方页面未提供可识别的本地常规月费')
  return results
}
