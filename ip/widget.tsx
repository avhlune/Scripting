import { Widget } from "scripting"
import { IpCard } from "./cards"
import { getIpData, refreshIpData } from "./ipcard"
import { getSubData, refreshSubData, hasSubConfigured } from "./sub"

// 刷新节奏与超时保护
const REFRESH_INTERVAL_MINUTES = 30
const FRESH_TTL_MS = 5 * 60 * 1000
const DEADLINE_MS = 7000

function isFresh(iso?: string): boolean {
  if (!iso) return false
  const t = Date.parse(iso)
  return Number.isFinite(t) && Date.now() - t < FRESH_TTL_MS
}

function withDeadline<T>(job: Promise<T>, ms = DEADLINE_MS): Promise<T | null> {
  let timer: any = null
  return Promise.race([
    job.catch(() => null),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms)
    }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

function nextTimeline() {
  return { policy: "after" as const, date: new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000) }
}

function currentFamily(): string {
  return (Widget as any).family || "systemSmall"
}

/** 只读缓存渲染（预览 / 兜底） */
export function getWidgetView(familyOverride?: string) {
  const family = familyOverride || currentFamily()
  return <IpCard data={getIpData()} sub={hasSubConfigured() ? getSubData() : null} family={family} />
}

async function main() {
  let presented = false
  try {
    const family = currentFamily()
    const wide = family === "systemMedium" || family === "systemLarge"
    const cachedIp = getIpData()
    const subOn = hasSubConfigured()
    const cachedSub = subOn ? getSubData() : null

    const needIp = !(cachedIp.ok && isFresh(cachedIp.updatedAt))
    const needSub = wide && subOn && !(cachedSub && cachedSub.ok && isFresh(cachedSub.updatedAt))

    if (!needIp && !needSub) {
      Widget.present(<IpCard data={cachedIp} sub={cachedSub} family={family} />, nextTimeline())
      presented = true
      return
    }

    const res = await withDeadline(
      Promise.all([
        needIp ? refreshIpData().catch(() => null) : Promise.resolve(cachedIp),
        needSub ? refreshSubData().catch(() => null) : Promise.resolve(cachedSub),
      ]),
    )
    const ip = res && res[0] && res[0].ok ? res[0] : cachedIp
    const sub = subOn ? (res && res[1] && res[1].ok ? res[1] : cachedSub) : null
    Widget.present(<IpCard data={ip} sub={sub} family={family} />, nextTimeline())
    presented = true
  } catch (e) {
    console.log("ip widget error:", e)
  } finally {
    if (!presented) Widget.present(getWidgetView(), nextTimeline())
  }
}

main()
