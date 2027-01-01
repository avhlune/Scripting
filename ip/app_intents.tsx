import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { refreshSubData } from "./sub"
import { refreshIpData } from "./ipcard"
import { nextPanelPage, refreshPanelNow, sampleUsage } from "./proxy"

export const NextPanelIntent = AppIntentManager.register({
  name: "NextIpPanelV2",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try { nextPanelPage(); await sampleUsage().catch(()=>false); await refreshPanelNow() } finally { Widget.reloadAll() }
  },
})


/** 卡片右上角刷新：刷新 IP 和 VPS；机场订阅每日零点自动拉一次，不跟按钮走 */
export const RefreshWidgetIntent = AppIntentManager.register({
  name: "RefreshIpWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_serviceId?: string) => {
    try {
      await Promise.all([
        refreshSubData(false,true).catch(()=>null),
        refreshIpData().catch(() => null),
      ])
    } finally {
      Widget.reloadAll()
    }
  },
})
