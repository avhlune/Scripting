import { Widget } from "scripting"
import {
  IpCard,
  MetricBalanceCard,
  SubCard,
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
// 系统 timeline 自动刷新间隔（分钟）；iOS 按系统调度策略执行。
const REFRESH_INTERVAL_MINUTES = 30

// 数据新鲜度阈值（5 分钟）：系统后台自动唤醒时，缓存未过期直接渲染，
// 零网络等待，避免多实例并发或弱网触发超时。手动点刷新按钮走 AppIntent，不受此限制。
const FRESH_TTL_MS = 5 * 60 * 1000

// 小组件网络刷新硬截止（7 秒）：远低于 Scripting/WidgetKit 渲染超时上限，
// 到点立即回退缓存视图并清理定时器，杜绝 "timed out waiting for a view"。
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
  if (p === "sub" || p.includes("机场") || p.includes("订阅流量") || p.includes("sub-")) return "sub"
  if (p === "ip" || p.includes("ip-check") || p.includes("ip检测") || p.includes("ip 检测")) return "ip"
  if (p.includes("workbuddy") || p.includes("wbquota") || p.includes("账号池") || p === "wb")
    return "workbuddy"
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
  if (id === "calendar") return <CalendarCard />
  if (id === "sub") return <SubCard data={getSubData()} />
  if (id === "ip") return <IpCard data={getIpData()} family={family} />
  if (id === "workbuddy") return <MetricBalanceCard data={getMagpieWorkBuddyData()} />
  return <MetricBalanceCard data={getMagpieData()} />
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

    // 1. 纯本地卡片直接呈现，不走任何异步逻辑
    if (id === "calendar") {
      Widget.present(<CalendarCard />, nextTimelineOpt())
      presented = true
      return
    }

    // 2. 缓存仍在 5 分钟新鲜期内：零网络等待直接呈现，彻底避免唤醒超时
    if (id === "ip") {
      const cached = getIpData()
      if (cached.ok && isFreshTimestamp(cached.updatedAt)) {
        Widget.present(<IpCard data={cached} family={family} />, nextTimelineOpt())
        presented = true
        return
      }
      const fresh = await withDeadline(refreshIpData())
      Widget.present(<IpCard data={fresh && fresh.ok ? fresh : cached} family={family} />, nextTimelineOpt())
      presented = true
      return
    }

    if (id === "sub") {
      const cached = getSubData()
      if (!hasSubConfigured() || (cached.ok && isFreshTimestamp(cached.updatedAt))) {
        Widget.present(<SubCard data={cached} />, nextTimelineOpt())
        presented = true
        return
      }
      const fresh = await withDeadline(refreshSubData())
      Widget.present(<SubCard data={fresh && fresh.ok ? fresh : cached} />, nextTimelineOpt())
      presented = true
      return
    }

    if (id === "workbuddy") {
      const cached = getMagpieWorkBuddyData()
      const usable = cached.statusText === "在线" && cached.mainValue !== "--"
      if (!hasMagpieConfigured() || (usable && isFreshTimestamp(cached.updatedAt))) {
        Widget.present(<MetricBalanceCard data={cached} />, nextTimelineOpt())
        presented = true
        return
      }
      const fresh = await withDeadline(refreshMagpieWorkBuddyData())
      const picked = fresh && fresh.mainValue && fresh.mainValue !== "--" ? fresh : cached
      Widget.present(<MetricBalanceCard data={picked} />, nextTimelineOpt())
      presented = true
      return
    }

    // magpie
    const cached = getMagpieData()
    const usable = cached.statusText === "在线" && cached.mainValue !== "--"
    if (!hasMagpieConfigured() || (usable && isFreshTimestamp(cached.updatedAt))) {
      Widget.present(<MetricBalanceCard data={cached} />, nextTimelineOpt())
      presented = true
      return
    }
    const fresh = await withDeadline(refreshMagpieData())
    const picked = fresh && fresh.mainValue && fresh.mainValue !== "--" ? fresh : cached
    Widget.present(<MetricBalanceCard data={picked} />, nextTimelineOpt())
    presented = true
  } catch (e) {
    console.log("Widget render error:", e)
  } finally {
    // 兜底保障：无论前面发生什么异常，都必须同步交出一个 View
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
