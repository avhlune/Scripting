import { Notification } from 'scripting'
import { eachLimited, fetchQuote, fetchRates, isDrop, rawPrice, readState, recordQuote, storefronts } from './prices'
import type { App, Quote, Rates } from './prices'

export async function saveAndNotify(app: App, quote: Quote, rates?: Rates): Promise<boolean | undefined> {
  const previous = recordQuote(app.id, quote, rates)
  if (!previous || !quote.price || !isDrop(previous, quote.price)) return
  const state = readState()
  if (!state.alerts || !state.favorites.some(item => item.id === app.id)) return
  try {
    return await Notification.schedule({
      title: `${app.name} 降价`,
      body: `${storefronts[quote.region]}：${rawPrice(previous)} → ${rawPrice(quote.price)}`,
      threadIdentifier: 'app-store-price',
    })
  } catch {
    return false
  }
}

export async function checkFavorites() {
  const state = readState()
  const result = { enabled: state.alerts, checked: 0, failed: 0, notified: 0, notificationFailures: 0 }
  if (!state.alerts || !state.favorites.length) return result
  const rates = fetchRates()
  await eachLimited(state.favorites.flatMap(app => state.regions.map(region => ({ app, region }))), 3, async ({ app, region }) => {
    if (!readState().alerts) return
    try {
      const quote = await fetchQuote(app, region)
      result.checked++
      const sent = await saveAndNotify(app, quote, await rates)
      if (sent === true) result.notified++
      if (sent === false) result.notificationFailures++
    } catch {
      result.failed++
    }
  })
  return result
}
