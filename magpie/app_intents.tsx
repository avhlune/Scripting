import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import {
  hasMagpieConfigured, refreshGPT,
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshMagpieRaccoonData,
} from "./magpie"

let activeGPT: Promise<void> | undefined

/** 卡片右上角刷新：按看板刷新对应数据，再重绘 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshMagpieWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (serviceId?: string) => {
    const id = (serviceId || "").trim().toLowerCase()
    if (id === "gpt") {
      if (!activeGPT) {
        activeGPT = refreshGPT(true).then(() => {}).finally(() => {
          activeGPT = undefined
          Widget.reloadAll()
        })
      }
      return activeGPT
    }
    try {
      if (!hasMagpieConfigured()) return
      if (id === "raccoon" || id === "小浣熊") await refreshMagpieRaccoonData().catch(() => null)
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
