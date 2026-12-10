import { Widget } from "scripting"
import {
  IpCard,
  MetricBalanceCard,
  SubCard,
  SurgeCard,
  CalendarCard,
  WeatherCard,
} from "./cards"
import {
  getWeatherData,
  refreshWeatherData,
  getSurgeData,
  refreshSurgeData,
  getSubData,
  refreshSubData,
  getIpData,
  refreshIpData,
  getMagpieData,
  refreshMagpieData,
  getMagpieWorkBuddyData,
  refreshMagpieWorkBuddyData,
} from "./data"

// ── 刷新节奏（发热/耗电主要取决于这里）────────────────────────────
// 系统 timeline 自动刷新间隔。iOS 只是「不早于」这个时间才可能唤醒，实际往往更晚。
// 想更省电就调大（如 60），想更实时就调小（如 10，但会明显增加后台网络活动）。
const REFRESH_INTERVAL_MINUTES = 30

// 数据新鲜度阈值：缓存比这个新就直接用缓存，不再打网络。
// 主要为了防「多个小组件实例各刷一遍」以及系统短时间内重复唤醒导致的重复请求。
// 必须小于 REFRESH_INTERVAL_MINUTES，否则会永远用缓存。
const FRESH_TTL_MS = 10 * 60 * 1000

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
  if (p === "weather" || p.includes("天气")) return "weather"
  if (p === "calendar" || p.includes("日历")) return "calendar"
  if (p === "surge") return "surge"
  if (p === "sub" || p.includes("机场") || p.includes("订阅流量") || p.includes("sub-")) return "sub"
  if (p === "ip" || p.includes("ip-check") || p.includes("ip检测") || p.includes("ip 检测")) return "ip"
  if (p.includes("workbuddy") || p.includes("wbquota") || p.includes("账号池") || p === "wb")
    return "workbuddy"
  if (p.includes("magpie") || p.includes("喜鹊") || p.includes("网关")) return "magpie"
  return ""
}

/**
 * 桌面小组件渲染：
 * 参数为空时，中号/大号默认 Surge 看板，小号默认 WorkBuddy 账号池。
 */
export function getWidgetView(paramOverride?: string, familyOverride?: string) {
  let p = paramOverride !== undefined
    ? normalizeParam(paramOverride)
    : normalizeParam(Widget.parameter)

  // 未指定参数时，读取 App 里「点击预览」记下的看板 id
  if (!p) {
    const activePath = FileManager.appGroupDocumentsDirectory + "/dashboard_kit_preview_active.txt"
    if (FileManager.existsSync(activePath)) {
      try {
        p = normalizeParam(FileManager.readAsStringSync(activePath) || "")
      } catch {}
    }
  }
  if (!p) {
    p = normalizeParam(
      Storage.get<string>("dashboard_kit_preview_active_id", { shared: true }) ||
        Storage.get<string>("dashboard_kit_preview_active_id") ||
        ""
    )
  }

  const family = familyOverride || Widget.family

  if (p === "weather") return <WeatherCard data={getWeatherData()} />
  if (p === "calendar") return <CalendarCard />
  if (p === "surge") return <SurgeCard data={getSurgeData()} sub={getSubData()} ip={getIpData()} />
  if (p === "sub") return <SubCard data={getSubData()} />
  if (p === "ip") return <IpCard data={getIpData()} />
  if (p === "workbuddy") return <MetricBalanceCard data={getMagpieWorkBuddyData()} />
  if (p === "magpie") return <MetricBalanceCard data={getMagpieData()} />

  // 兜底：中号/大号给 Surge，小号给 WorkBuddy
  if (family === "systemMedium" || family === "systemLarge") {
    return <SurgeCard data={getSurgeData()} sub={getSubData()} ip={getIpData()} />
  }
  return <MetricBalanceCard data={getMagpieWorkBuddyData()} />
}

export default function DefaultWidget() {
  return getWidgetView()
}

async function main() {
  // 小组件唤醒执行时，后台轻量刷新一次当前卡片的数据
  let freshData: any = null
  let freshWeather: any = null
  let freshSurge: any = null
  let freshSub: any = null
  let freshIp: any = null
  // 小组执行有 30 秒硬时限，超时就不会有 view（"timed out waiting for a view"）。
  // 这里给刷新整体套一个 deadline：到点直接用缓存渲染，保证一定有 view。
  const DEADLINE_MS = 16000
  const withDeadline = <T,>(job: Promise<T>): Promise<T | null> =>
    Promise.race([
      job,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), DEADLINE_MS)),
    ])

  try {
    let p = normalizeParam(Widget.parameter)
    if (!p) {
      // 参数为空 = 用的默认卡片，刷新目标必须和 getWidgetView 的默认一致
      p = Widget.family === "systemMedium" || Widget.family === "systemLarge" ? "surge" : "workbuddy"
    }
    if (p === "weather") {
      freshWeather = await withDeadline(refreshWeatherData().catch(() => null))
    } else if (p === "surge") {
      freshSurge = await withDeadline(refreshSurgeData().catch(() => null))
    } else if (p === "sub") {
      freshSub = await withDeadline(refreshSubData().catch(() => null))
    } else if (p === "ip") {
      freshIp = await withDeadline(refreshIpData().catch(() => null))
    } else if (p === "workbuddy") {
      freshData = await withDeadline(refreshMagpieWorkBuddyData().catch(() => null))
    } else if (p === "magpie") {
      await withDeadline(refreshMagpieData().catch(() => null))
    }
  } catch {}

  // 关键：刷新成功后直接用返回值渲染。缓存写入在某些沙盒里会失败，
  // 但小组件自己刚拿到的数据不需要经过缓存。
  const view =
    freshIp && freshIp.ok
      ? <IpCard data={freshIp} />
      : freshData && freshData.mainValue && freshData.mainValue !== "--"
      ? <MetricBalanceCard data={freshData} />
      : freshWeather && freshWeather.ok
        ? <WeatherCard data={freshWeather} />
        : freshSurge && freshSurge.ok
          ? <SurgeCard data={freshSurge} sub={getSubData()} ip={getIpData()} />
          : freshSub && freshSub.ok
            ? <SubCard data={freshSub} />
            : getWidgetView()

  // 设置系统 timeline 自动刷新（policy: "after"）
  Widget.present(view, {
    policy: "after",
    date: new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000),
  })
}

main().catch((e) => {
  console.log("Widget render error:", e)
})
