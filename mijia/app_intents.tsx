import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { hasAuth } from "./mi_cloud"
import { refreshMijiaData, toggleDevice } from "./mijia"

/** 磁贴点按：取反开关，然后重绘小组件 */
export const ToggleDeviceIntent = AppIntentManager.register({
  name: "ToggleMijiaDevice",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (did?: string) => {
    try {
      if (!hasAuth() || !did) return
      await toggleDevice(String(did)).catch(() => null)
    } finally {
      Widget.reloadAll()
    }
  },
})

/** 右上角刷新按钮 */
export const RefreshMijiaIntent = AppIntentManager.register({
  name: "RefreshMijiaWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_unused?: string) => {
    try {
      if (!hasAuth()) return
      await refreshMijiaData().catch(() => null)
    } finally {
      Widget.reloadAll()
    }
  },
})