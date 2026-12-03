import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import {
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshIpData,
  refreshSubData,
  refreshSurgeData,
  refreshWeatherData,
  hasSubConfigured,
  hasSurgeConfigured,
  hasMagpieConfigured,
} from "./data"

// 单个服务刷新映射：未配置的直接跳过，不去请求已经停掉的服务端
const REFRESHERS: Record<string, { has?: () => boolean; run: () => Promise<any> }> = {
  workbuddy: { has: hasMagpieConfigured, run: refreshMagpieWorkBuddyData },
  magpie: { has: hasMagpieConfigured, run: refreshMagpieData },
  ip: { run: refreshIpData },
  sub: { has: hasSubConfigured, run: refreshSubData },
  surge: { has: hasSurgeConfigured, run: refreshSurgeData },
  weather: { run: refreshWeatherData },
}

/** 统一刷新 Intent：把所有「已配置」的数据源刷一遍，再让全部小组件重绘 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshDashboardKitWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_serviceId?: string) => {
    try {
      await Promise.all(
        Object.values(REFRESHERS).map((item) =>
          (!item.has || item.has()) ? item.run().catch(() => null) : Promise.resolve(null)
        )
      )
    } finally {
      Widget.reloadAll()
    }
  },
})
