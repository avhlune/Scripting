import { Widget } from "scripting"
import {
  IpCard,
  MetricBalanceCard,
  CalendarCard,
} from "./cards"
import {
  getSubData,
  refreshSubData,
  hasSubConfigured,
  getIpData,
  refreshIpData,
  getMagpieData,
  refreshMagpieData,
  getMagpieWorkBuddyData,
  refreshMagpieWorkBuddyData,
  hasMagpieConfigured,
} from "./data"

// ── 刷新节奏与超时保护 ───────────────────────────────────────────
const REFRESH_INTERVAL_MINUTES = 30
const FRESH_TTL_MS = 5 * 60 * 1000
const DEADLINE_MS = 7000

/** 把用户填的参数（可能是中文名 / 别名 / JSON）归一化成看板 id */
function normalizeParam(raw: string): string {
  let p = (raw || "").trim().toLowerCase()
  if (p.startsWith("{") && p.endsWith("}")) {
    try {
      const parsed = JSON.parse(p)
      p = String(parsed.id || parsed.name || parsed.default || Object.values(parsed)[0] || "").toLowerCase()
    } catch {}
  }
  if (!p) return ""
  if (p === "calendar" || p.includes("日历")) return "calendar"
  // 兼容旧版独立机场订阅参数，统一路由到「IP 与订阅」看板
  if (
    p === "ip" ||
    p === "sub" ||
    p.includes("ip-check") ||
    p.includes("ip检测") ||
    p.includes("ip 检测") ||
    p.includes("ip与订阅") ||
    p.includes("ip 与订阅") ||
    p.includes("机场") ||
    p.includes("订阅流量") ||
    p.includes("sub-")
  ) {
    return "ip"
  }
  if (p.includes("workbuddy") || p.includes("wbquota") || p.includes("账号池") || p === "wb") {
    return "workbuddy"
  }
  if (p.includes("magpie") || p.includes("喜鹊") || p.includes("网关")) return "magpie"
  return ""
}

function readPreviewActiveId(): string {
  try {
    const activePath = FileManager.appGroupDocumentsDirectory + "/dashboard_kit_preview_active.txt"
    if (FileManager.existsSync(activePath)) {
      const id = normalizeParam(FileManager.readAsStringSync(activePath) || "")
      if (id) return id
    }
  } catch {}
  try {
    return normalizeParam(
      Storage.get<string>("dashboard_kit_preview_active_id", { shared: true }) ||
        Storage.get<string>("dashboard_kit_preview_active_id") ||
        "",
    )
  } catch {
    return ""
  }
}

function resolveTargetCard(paramOverride?: string, familyOverride?: string): {
  id: string
  family: string
} {
  const family = familyOverride || (Widget as any).family || "systemSmall"
  let p =
    paramOverride !== undefined
      ? normalizeParam(paramOverride)
      : normalizeParam(Widget.parameter)

  if (!p) p = readPreviewActiveId()
  if (!p) {
    p = family === "systemMedium" || family === "systemLarge" ? "magpie" : "workbuddy"
  }
  return { id: p, family }
}

function isFreshTimestamp(iso?: string): boolean {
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

/** 桌面小组件渲染（纯同步读取缓存） */
export function getWidgetView(paramOverride?: string, familyOverride?: string) {
  const { id, family } = resolveTargetCard(paramOverride, familyOverride)
  if (id === "calendar") return <CalendarCard family={family} />
  if (id === "ip") {
    return (
      <IpCard
        data={getIpData()}
        sub={hasSubConfigured() ? getSubData() : null}
        family={family}
      />
    )
  }
  if (id === "workbuddy") {
    return <MetricBalanceCard data={getMagpieWorkBuddyData()} family={family} />
  }
  return <MetricBalanceCard data={getMagpieData()} family={family} />
}

export default function DefaultWidget() {
  return getWidgetView()
}

function nextTimelineOpt() {
  return {
    policy: "after" as const,
    date: new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000),
  }
}

async function main() {
  let presented = false
  try {
    const { id, family } = resolveTargetCard()
    const wide = family === "systemMedium" || family === "systemLarge"

    // 1. 纯本地日历直接呈现
    if (id === "calendar") {
      Widget.present(<CalendarCard family={family} />, nextTimelineOpt())
      presented = true
      return
    }

    // 2. IP 与订阅（中号若配置了机场订阅，与 IP 并行按需刷新）
    if (id === "ip") {
      const cachedIp = getIpData()
      const subConfigured = hasSubConfigured()
      const cachedSub = subConfigured ? getSubData() : null

      const needIp = !(cachedIp.ok && isFreshTimestamp(cachedIp.updatedAt))
      const needSub =
        wide &&
        subConfigured &&
        !(cachedSub && cachedSub.ok && isFreshTimestamp(cachedSub.updatedAt))

      if (!needIp && !needSub) {
        Widget.present(<IpCard data={cachedIp} sub={cachedSub} family={family} />, nextTimelineOpt())
        presented = true
        return
      }

      const res = await withDeadline(
        Promise.all([
          needIp ? refreshIpData().catch(() => null) : Promise.resolve(cachedIp),
          needSub ? refreshSubData().catch(() => null) : Promise.resolve(cachedSub),
        ]),
      )

      const finalIp = res && res[0] && res[0].ok ? res[0] : cachedIp
      const finalSub = subConfigured
        ? res && res[1] && res[1].ok
          ? res[1]
          : cachedSub
        : null

      Widget.present(<IpCard data={finalIp} sub={finalSub} family={family} />, nextTimelineOpt())
      presented = true
      return
    }

    // 3. WorkBuddy
    if (id === "workbuddy") {
      const cached = getMagpieWorkBuddyData()
      const usable = cached.statusText === "在线" && cached.mainValue !== "--"
      if (!hasMagpieConfigured() || (usable && isFreshTimestamp(cached.updatedAt))) {
        Widget.present(<MetricBalanceCard data={cached} family={family} />, nextTimelineOpt())
        presented = true
        return
      }
      const fresh = await withDeadline(refreshMagpieWorkBuddyData())
      const picked = fresh && fresh.mainValue && fresh.mainValue !== "--" ? fresh : cached
      Widget.present(<MetricBalanceCard data={picked} family={family} />, nextTimelineOpt())
      presented = true
      return
    }

    // 4. Magpie
    const cached = getMagpieData()
    const usable = cached.statusText === "在线" && cached.mainValue !== "--"
    if (!hasMagpieConfigured() || (usable && isFreshTimestamp(cached.updatedAt))) {
      Widget.present(<MetricBalanceCard data={cached} family={family} />, nextTimelineOpt())
      presented = true
      return
    }
    const fresh = await withDeadline(refreshMagpieData())
    const picked = fresh && fresh.mainValue && fresh.mainValue !== "--" ? fresh : cached
    Widget.present(<MetricBalanceCard data={picked} family={family} />, nextTimelineOpt())
    presented = true
  } catch (e) {
    console.log("Widget render error:", e)
  } finally {
    if (!presented) {
      try {
        Widget.present(getWidgetView(), nextTimelineOpt())
      } catch {
        Widget.present(<CalendarCard />, nextTimelineOpt())
      }
    }
  }
}

main()
