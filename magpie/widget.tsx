import { Widget } from "scripting"
import { MetricBalanceCard } from "./cards"
import {
  getMagpieData,
  refreshMagpieData,
  getMagpieWorkBuddyData,
  refreshMagpieWorkBuddyData,
  getMagpieRaccoonData,
  refreshMagpieRaccoonData,
  hasMagpieConfigured,
} from "./magpie"

const REFRESH_INTERVAL_MINUTES = 30
const FRESH_TTL_MS = 5 * 60 * 1000
const DEADLINE_MS = 7000

/** 参数：magpie / workbuddy / raccoon（支持中文别名）；留空时中号 Magpie、小号 WorkBuddy */
function resolveId(family: string): "magpie" | "workbuddy" | "raccoon" {
  const p = String(Widget.parameter || "").trim().toLowerCase()
  if (p.includes("raccoon") || p.includes("小浣熊") || p.includes("浣熊") || p.includes("商汤")) return "raccoon"
  if (p.includes("workbuddy") || p === "wb" || p.includes("账号池")) return "workbuddy"
  if (p.includes("magpie") || p.includes("喜鹊") || p.includes("网关")) return "magpie"
  return family === "systemSmall" ? "workbuddy" : "magpie"
}

function isFresh(iso?: string) {
  const t = Date.parse(iso || "")
  return Number.isFinite(t) && Date.now() - t < FRESH_TTL_MS
}

function withDeadline<T>(job: Promise<T>, ms = DEADLINE_MS): Promise<T | null> {
  let timer: any = null
  return Promise.race([
    job.catch(() => null),
    new Promise<null>((r) => {
      timer = setTimeout(() => r(null), ms)
    }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

const nextTimeline = () => ({
  policy: "after" as const,
  date: new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000),
})

async function main() {
  const family = (Widget as any).family || "systemSmall"
  const id = resolveId(family)
  const getter =
    id === "raccoon"
      ? getMagpieRaccoonData
      : id === "workbuddy"
        ? getMagpieWorkBuddyData
        : getMagpieData
  const refresher =
    id === "raccoon"
      ? refreshMagpieRaccoonData
      : id === "workbuddy"
        ? refreshMagpieWorkBuddyData
        : refreshMagpieData
  let presented = false
  try {
    const cached = getter()
    const usable = cached.statusText === "在线" && cached.mainValue !== "--"
    if (!hasMagpieConfigured() || (usable && isFresh(cached.updatedAt))) {
      Widget.present(<MetricBalanceCard data={cached} family={family} />, nextTimeline())
      presented = true
      return
    }
    const fresh = await withDeadline(refresher())
    const data = fresh && fresh.mainValue && fresh.mainValue !== "--" ? fresh : cached
    Widget.present(<MetricBalanceCard data={data} family={family} />, nextTimeline())
    presented = true
  } catch (e) {
    console.log("magpie widget error:", e)
  } finally {
    if (!presented) Widget.present(<MetricBalanceCard data={getter()} family={family} />, nextTimeline())
  }
}

main()
