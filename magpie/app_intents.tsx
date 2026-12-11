import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { hasMagpieConfigured, refreshMagpieData, refreshMagpieWorkBuddyData } from "./magpie"

/** 卡片右上角刷新：按看板刷新对应数据，再重绘 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshMagpieWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (serviceId?: string) => {
    try {
      if (!hasMagpieConfigured()) return
      const id = (serviceId || "").trim().toLowerCase()
      if (id === "workbuddy") await refreshMagpieWorkBuddyData().catch(() => null)
      else if (id === "magpie") await refreshMagpieData().catch(() => null)
      else
        await Promise.all([
          refreshMagpieData().catch(() => null),
          refreshMagpieWorkBuddyData().catch(() => null),
        ])
    } finally {
      Widget.reloadAll()
    }
  },
})
