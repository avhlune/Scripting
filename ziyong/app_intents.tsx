import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import {
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshIpData,
  refreshSubData,
  hasSubConfigured,
  hasMagpieConfigured,
} from "./data"

async function refreshIpAndSub() {
  await Promise.all([
    refreshIpData().catch(() => null),
    hasSubConfigured() ? refreshSubData().catch(() => null) : Promise.resolve(null),
  ])
}

// 单个服务刷新映射：未配置的直接跳过
const REFRESHERS: Record<string, { has?: () => boolean; run: () => Promise<any> }> = {
  workbuddy: { has: hasMagpieConfigured, run: refreshMagpieWorkBuddyData },
  magpie: { has: hasMagpieConfigured, run: refreshMagpieData },
  ip: { run: refreshIpAndSub },
  sub: { run: refreshIpAndSub },
}

/** 统一刷新 Intent：刷新对应数据源并重绘小组件 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshZiyongWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (serviceId?: string) => {
    try {
      const id = (serviceId || "").trim().toLowerCase()
      if (id && REFRESHERS[id]) {
        const item = REFRESHERS[id]
        if (!item.has || item.has()) await item.run().catch(() => null)
      } else {
        const auto = ["magpie", "workbuddy"]
        await Promise.all(
          auto.map((k) => {
            const item = REFRESHERS[k]
            return item && (!item.has || item.has())
              ? item.run().catch(() => null)
              : Promise.resolve(null)
          }),
        )
      }
    } finally {
      Widget.reloadAll()
    }
  },
})
