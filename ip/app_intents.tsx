import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { refreshSubData } from "./sub"
import { refreshIpData } from "./ipcard"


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
