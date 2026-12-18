/**
 * App Store 内购 / 订阅价格数据源
 *
 * 数据来自 App Store 公开网页同源 catalog 接口（无需登录 / 无需私钥）：
 *   https://apps.apple.com/api/apps/v1/catalog/{region}/apps/{appId}?platform=web&views=top-in-app-purchasables
 *
 * 说明 / 限制：
 * - 支持任意 storefront（region 传 us / jp / tr ...），不受 apps.apple.com 网页按 IP 跳转 /cn 的影响。
 * - 接口按 “top-in-app-purchasables” 视图分页返回，每页最多 10 条，通过 `next` 路径翻页。
 * - 区域不存在或该应用未在该区上架时接口返回 HTTP 404 -> 本函数返回 []。
 * - 其他非 2xx（400/401/429/5xx）或网络 / 解析错误 -> 抛出 Error。
 * - period 保留 Apple 原始 ISO-8601 周期字符串（如 "P1M" / "P3M" / "P1Y"），不换算成 "月/年"。
 * - 返回的是该视图下的全部可购项（含非订阅型内购），用 isSubscription 区分；调用方自行筛选。
 */

import { fetch as scriptingFetch } from "scripting"

export function offerKey(offer: SubscriptionOffer) {
  return `${offer.id}:${offer.isSubscription ? offer.period ?? 'unknown' : 'purchase'}`
}

export function offerLabel(offer: SubscriptionOffer) {
  const periods: Record<string, string> = { P1W: '周付', P1M: '月付', P2M: '每两个月', P3M: '每三个月', P6M: '每半年', P1Y: '年付' }
  return `${offer.name} · ${offer.period ? periods[offer.period] ?? offer.period : offer.isSubscription ? '周期未公开' : '一次性内购'}`
}

export interface SubscriptionOffer {
  /** Apple 内购项目数字记录 ID（in-apps id），跨区比价时用它匹配同一商品 */
  id: string
  /** 商品名称（按该区语言本地化） */
  name: string
  /** 订阅周期，Apple 原始 ISO-8601 duration（如 "P1M"、"P3M"、"P1Y"）；非订阅项为 undefined */
  period?: string
  /** 价格数值（该区币种） */
  amount: number
  /** 币种代码，如 "USD"、"CNY"、"JPY" */
  currency: string
  /** 公开来源页：Apple 返回的该内购商品 App Store 链接（缺失时回退到应用页） */
  sourceUrl: string
  /** 是否为自动续期订阅 */
  isSubscription: boolean
}

/** 可注入的最小 fetch 形态；不传时使用 Scripting 全局 fetch */
export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; timeout?: number }
) => Promise<{
  status: number
  ok: boolean
  text(): Promise<string>
}>

export interface LoadSubscriptionsOptions {
  /** 自定义 fetch（测试 / 代理用），默认全局 fetch */
  fetch?: FetchLike
  /** 最多翻页数（每页 10 条），默认 10 页 = 100 条上限 */
  maxPages?: number
  /** 单次请求超时秒数，默认 20 */
  timeoutSeconds?: number
}

const API_PREFIX = "https://apps.apple.com/api/apps"
const VIEW = "top-in-app-purchasables"
const DEFAULT_MAX_PAGES = 10
const DEFAULT_TIMEOUT_SECONDS = 20

function buildFirstPageUrl(appId: string, region: string): string {
  return `${API_PREFIX}/v1/catalog/${region}/apps/${appId}?platform=web&views=${VIEW}`
}

function buildNextPageUrl(next: string): string {
  if (/^https?:\/\//i.test(next)) {
    return next.includes("platform=") ? next : `${next}${next.includes("?") ? "&" : "?"}platform=web`
  }
  const path = next.startsWith("/") ? next : `/${next}`
  return `${API_PREFIX}${path}${path.includes("platform=") ? "" : `${path.includes("?") ? "&" : "?"}platform=web`}`
}

function extractPage(json: any): { items: any[]; next: string | null } {
  const first = json?.data?.[0]
  const view = first?.views?.[VIEW]
  if (view) {
    return {
      items: Array.isArray(view.data) ? view.data : [],
      next: typeof view.next === "string" && view.next.length > 0 ? view.next : null,
    }
  }
  // 翻页接口直接返回 { data: [...] }
  if (Array.isArray(json?.data)) {
    return {
      items: json.data,
      next: typeof json?.next === "string" && json.next.length > 0 ? json.next : null,
    }
  }
  return { items: [], next: null }
}

function toOffer(item: any, appId: string, region: string): SubscriptionOffer | null {
  const a = item?.attributes
  if (!a) return null

  const offers: any[] = Array.isArray(a.offers) ? a.offers : []
  const offer = offers.find(o => o && typeof o.price === "number" && Number.isFinite(o.price)) ?? null
  if (!offer) return null

  const currency = typeof offer.currencyCode === "string" ? offer.currencyCode : ""
  if (!currency) return null

  const id = String(item?.id ?? "")
  if (!id) return null

  const periodRaw = offer.recurringSubscriptionPeriod
  const period = typeof periodRaw === "string" && periodRaw.length > 0 ? periodRaw : undefined

  const sourceUrl =
    typeof a.url === "string" && a.url.length > 0
      ? a.url
      : `https://apps.apple.com/${region}/app/id${appId}`

  const offerShape: SubscriptionOffer = {
    id,
    name: typeof a.name === "string" && a.name.length > 0 ? a.name : (typeof a.offerName === "string" ? a.offerName : `Item ${id}`),
    amount: offer.price,
    currency,
    sourceUrl,
    isSubscription: a.isSubscription === true,
  }
  if (period !== undefined) offerShape.period = period
  return offerShape
}

async function fetchJson(fetchImpl: FetchLike, url: string, timeoutSeconds: number) {
  const res = await fetchImpl(url, {
    headers: { Accept: "application/json" },
    timeout: timeoutSeconds,
  })
  return res
}

export async function loadSubscriptions(
  appId: string,
  region: string,
  options: LoadSubscriptionsOptions = {}
): Promise<SubscriptionOffer[]> {
  const id = String(appId ?? "").trim()
  if (!/^\d+$/.test(id)) {
    throw new Error(`loadSubscriptions: invalid appId "${appId}"`)
  }
  const cc = String(region ?? "").trim().toLowerCase()
  if (!/^[a-z]{2}$/.test(cc)) {
    throw new Error(`loadSubscriptions: invalid region "${region}"`)
  }

  const fetchImpl: FetchLike = options.fetch ?? (scriptingFetch as unknown as FetchLike)
  const maxPages = Math.max(1, options.maxPages ?? DEFAULT_MAX_PAGES)
  const timeoutSeconds = options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS

  const offers: SubscriptionOffer[] = []
  const seen = new Set<string>()
  let url: string | null = buildFirstPageUrl(id, cc)
  let page = 0

  while (url && page < maxPages) {
    const res = await fetchJson(fetchImpl, url, timeoutSeconds)

    // 首屏 404：该区无此应用 / 不存在该 storefront -> 返回空
    if (res.status === 404) {
      if (page === 0) return []
      break
    }

    if (!res.ok) {
      let detail = ""
      try {
        detail = (await res.text()).slice(0, 200)
      } catch {
        /* ignore */
      }
      throw new Error(`loadSubscriptions: HTTP ${res.status} for ${url}${detail ? ` — ${detail}` : ""}`)
    }

    const text = await res.text()
    let json: any
    try {
      json = JSON.parse(text)
    } catch (e) {
      throw new Error(`loadSubscriptions: invalid JSON from ${url}: ${String(e)}`)
    }
    if (Array.isArray(json?.errors) && json.errors.length > 0) {
      const e0 = json.errors[0]
      throw new Error(`loadSubscriptions: API error ${e0?.status ?? ""} ${e0?.title ?? ""} ${e0?.detail ?? ""}`.trim())
    }

    const { items, next } = extractPage(json)
    for (const item of items) {
      const offer = toOffer(item, id, cc)
      if (offer && !seen.has(offerKey(offer))) {
        seen.add(offerKey(offer))
        offers.push(offer)
      }
    }

    url = next ? buildNextPageUrl(next) : null
    page++
  }

  return offers
}
