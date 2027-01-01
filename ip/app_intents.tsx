import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { refreshSubData } from "./sub"
import { refreshIpData } from "./ipcard"
import { nextPanelPage, refreshPanelNow } from "./proxy"

export const NextPanelIntent = AppIntentManager.register({
  name: "NextIpPanelV2",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try { nextPanelPage(); await refreshPanelNow() } finally { Widget.reloadAll() }
  },
})


/** 手动刷新 IP、当前监控页和 VPS，机场仍按天自动更新。 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshIpWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_serviceId?: string) => {
    try {
      await Promise.all([
        refreshSubData(false,true).catch(()=>null),
        refreshIpData({ forceTraffic: true }).catch(() => null),
      ])
    } finally {
      Widget.reloadAll()
    }
  },
})
