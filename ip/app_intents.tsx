import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { refreshIpData } from "./ipcard"
import { refreshSubData, hasSubConfigured } from "./sub"

/** 卡片右上角刷新：并行刷新 IP 与机场订阅，再重绘 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshIpWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_serviceId?: string) => {
    try {
      await Promise.all([
        refreshIpData().catch(() => null),
        hasSubConfigured() ? refreshSubData().catch(() => null) : Promise.resolve(null),
      ])
    } finally {
      Widget.reloadAll()
    }
  },
})
