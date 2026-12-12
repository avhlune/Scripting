import { Widget } from "scripting"
import { MijiaCard } from "./cards"
import { hasAuth } from "./mi_cloud"
import { getState, refreshMijiaData } from "./mijia"

const REFRESH_INTERVAL_MINUTES = 10
const FRESH_TTL_MS = 8 * 60 * 1000
const DEADLINE_MS = 7000

function isFresh(iso?: string) {
  const t = Date.parse(iso || "")
  return Number.isFinite(t) && Date.now() - t < FRESH_TTL_MS
}

function withDeadline<T>(job: Promise<T>, ms = DEADLINE_MS): Promise<T | null> {
  let timer: any = null
  return Promise.race([
    job.catch(() => null),
    new Promise<null>((r) => { timer = setTimeout(() => r(null), ms) }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

const nextTimeline = () => ({
  policy: "after" as const,
  date: new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000),
})

async function main() {
  const family = (Widget as any).family || "systemMedium"
  let presented = false
  try {
    const cached = getState()
    if (!hasAuth()) {
      Widget.present(<MijiaCard data={{ ...cached, status: "unauthenticated", message: "打开脚本重新登录" }} family={family} />, nextTimeline())
      presented = true
      return
    }
    const usable = cached.status === "ok" && cached.tiles.length > 0
    if (usable && isFresh(cached.updatedAt)) {
      Widget.present(<MijiaCard data={cached} family={family} />, nextTimeline())
      presented = true
      return
    }
    const fresh = await withDeadline(refreshMijiaData())
    const data = fresh && (fresh.status === "ok" || fresh.status === "token_expired") ? fresh : getState()
    Widget.present(<MijiaCard data={data} family={family} />, nextTimeline())
    presented = true
  } catch (e) {
    console.log("mijia widget error:", e)
  } finally {
    if (!presented) Widget.present(<MijiaCard data={getState()} family={family} />, nextTimeline())
  }
}

main()