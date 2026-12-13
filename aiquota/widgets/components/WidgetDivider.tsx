import { Rectangle } from "scripting"
import { WIDGET_THEME } from "../widget_theme"

/** 小组件分隔线：系统 Divider 在透明背景下随 colorScheme 变深色，这里固定为白 14% 细线 */
export function WidgetDivider() {
  return <Rectangle fill={WIDGET_THEME.border} frame={{ maxWidth: "infinity", height: 0.5 }} />
}
