import { Button, Circle, Image, ZStack } from "scripting"
import { RefreshAIDashboardAllIntent } from "../../app_intents"
import { localize } from "../../utils/localization"
import { WIDGET_THEME } from "../widget_theme"

/**
 * 小组件右上角刷新钮：与 magpie/cards.tsx 的 RefreshButton 完全同款
 * 20×20 圆形，白 10% 底 + 白 18%/16% 0.7pt 描边，9.5pt arrow.triangle.2.circlepath，图标白 76%
 */
export function WidgetRefreshButton() {
  return (
    <Button intent={RefreshAIDashboardAllIntent(undefined)} buttonStyle="plain" accessibilityLabel={localize("刷新")}>
      <ZStack frame={{ width: 20, height: 20 }}>
        <Circle fill={{ light: "rgba(255,255,255,0.10)", dark: "rgba(255,255,255,0.10)" }} />
        <Circle
          stroke={{
            shapeStyle: { light: "rgba(255,255,255,0.18)", dark: "rgba(255,255,255,0.16)" },
            strokeStyle: { lineWidth: 0.7 },
          }}
        />
        <Image
          systemName="arrow.triangle.2.circlepath"
          font={{ name: "system", size: 9.5 }}
          foregroundStyle={WIDGET_THEME.muted}
        />
      </ZStack>
    </Button>
  )
}
