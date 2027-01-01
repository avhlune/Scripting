import { usageDay, getPanelState } from "./proxy"
import { Widget } from "scripting"
import { IpCard } from "./cards"
import { getIpData, refreshIpData } from "./ipcard"
import { getSubData, refreshSubData, hasSubConfigured, needsTraffic } from "./sub"
import { SubCardData } from "./types"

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

function withLatestPanel(d:any) { return { ...d, panel: getPanelState() } }

function currentFamily(): string {
  return (Widget as any).family || "systemSmall"
}

/** 只读缓存渲染（预览 / 兜底） */
export function getWidgetView(familyOverride?: string) {
  const family = familyOverride || currentFamily()
  const pair = hasSubConfigured() ? getSubData() : null
  return <IpCard data={withLatestPanel(getIpData())} sub={pair?.primary || null} sub2={pair?.secondary || null} family={family} />
}

async function main() {
  let presented = false
  try {
    const family = currentFamily()
    const wide = family === "systemMedium" || family === "systemLarge"
    const cachedIp = getIpData()
    const subOn = hasSubConfigured()
    const cachedSub = subOn ? getSubData() : null


    const needIp = !(cachedIp.ok && cachedIp.usageDay===usageDay(Date.now()) && !cachedIp.usageFailed && cachedIp.note!=="刷新失败" && isFresh(cachedIp.updatedAt))
    const needSub = wide && subOn && needsTraffic()

    if (!needIp && !needSub) {
      Widget.present(
        <IpCard data={withLatestPanel(cachedIp)} sub={cachedSub?.primary || null} sub2={cachedSub?.secondary || null} family={family} />,
        nextTimeline(),
      )
      presented = true
      return
    }

    const res = await withDeadline(
      Promise.all([
        needIp ? withDeadline(refreshIpData(),6200) : Promise.resolve(cachedIp),
        needSub ? refreshSubData().catch(() => null) : Promise.resolve(cachedSub),
      ]),
    )
    const ip = res && res[0] && res[0].ok ? res[0] : needIp ? {...cachedIp,note:"刷新失败"} : cachedIp
    const fresh = res && res[1] ? res[1] : null
    const pick = (n: SubCardData | null | undefined, c: SubCardData | null | undefined) =>
      n || (c && needSub && !fresh ? {...c,stale:true} : c||null)
    const sub = subOn ? pick(fresh?.primary, cachedSub?.primary) : null
    const sub2 = subOn ? pick(fresh?.secondary, cachedSub?.secondary) : null
    Widget.present(<IpCard data={withLatestPanel(ip)} sub={sub} sub2={sub2} family={family} />, nextTimeline())
    presented = true
  } catch (e) {
    console.log("ip widget error:", e)
  } finally {
    if (!presented) Widget.present(getWidgetView(), nextTimeline())
  }
}

main()
