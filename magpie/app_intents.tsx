import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import {
  hasMagpieConfigured, refreshGPT,
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshMagpieRaccoonData,
} from "./magpie"

/** 卡片右上角刷新：按看板刷新对应数据，再重绘 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshMagpieWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (serviceId?: string) => {
    try {
      if (!hasMagpieConfigured()) return
      const id = (serviceId || "").trim().toLowerCase()
      if (id === "gpt") await refreshGPT()
      else if (id === "raccoon" || id === "小浣熊") await refreshMagpieRaccoonData().catch(() => null)
      else if (id === "workbuddy") await refreshMagpieWorkBuddyData().catch(() => null)
      else if (id === "magpie") await refreshMagpieData().catch(() => null)
      else
        await Promise.all([
          refreshGPT(),
          refreshMagpieData().catch(() => null),
          refreshMagpieWorkBuddyData().catch(() => null),
          refreshMagpieRaccoonData().catch(() => null),
        ])
    } finally {
      Widget.reloadAll()
    }
  },
})
