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
  perform: async (serviceId?: string) => {
    try {
      const id = (serviceId || "").trim().toLowerCase()
      if (id && REFRESHERS[id]) {
        // 卡片上的刷新按钮：只刷这一张
        const item = REFRESHERS[id]
        if (!item.has || item.has()) await item.run().catch(() => null)
      } else {
        // 全局刷新：只刷 Magpie 和 WorkBuddy，IP / 订阅走各自卡片的刷新按钮
        const auto = ["magpie", "workbuddy"]
        await Promise.all(
          auto.map((k) => {
            const item = REFRESHERS[k]
            return item && (!item.has || item.has())
              ? item.run().catch(() => null)
              : Promise.resolve(null)
          })
        )
      }
    } finally {
      Widget.reloadAll()
    }
  },
})
