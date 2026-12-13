import { Widget, ZStack } from "scripting"
import { WIDGET_THEME } from "./widget_theme"
import type { WidgetViewData } from "./types"
import { ExtraLargeWidgetView } from "./views/ExtraLargeWidgetView"
import { LargeWidgetView } from "./views/LargeWidgetView"
import { MediumWidgetView } from "./views/MediumWidgetView"
import { SmallWidgetView } from "./views/SmallWidgetView"

export function WidgetRootView(props: {
  data: WidgetViewData
  family?: string
  preview?: boolean
}) {
  const { data, preview } = props
  const family = props.family || Widget.family
  const content = renderFamily(data, family, preview)
  // 白色系文字需要深底兜底：透明/模糊模式由系统画背景，保持全透明；其余模式铺 ip/magpie 同款深色半透明底
  const w = Widget as { isTransparentMode?: boolean; isBlurMode?: boolean; isTransparentBackground?: boolean }
  // App 内预览（传入 family）由 WidgetPreviewCard 提供深色底，不走 widgetBackground
  if (preview || props.family || w.isTransparentMode || w.isBlurMode || w.isTransparentBackground) return content
  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={WIDGET_THEME.bg}>
      {content}
    </ZStack>
  )
}

function renderFamily(data: WidgetViewData, family: string, preview?: boolean) {
  switch (family) {
    case "systemMedium":
      return (
        <MediumWidgetView
          accounts={data.accounts}
          lastUpdatedAt={data.lastUpdatedAt}
          adaptTransparent={data.widgetQuotaAdaptTransparent ?? data.widgetConnectionAdaptTransparent}
          preview={preview}
        />
      )

    case "systemLarge":
      return <LargeWidgetView data={data} preview={preview} />

    case "systemExtraLarge":
    case "systemExtraLargePortrait":
      return <ExtraLargeWidgetView data={data} preview={preview} />

    default:
      return (
        <SmallWidgetView
          account={data.accounts[0]}
          lastUpdatedAt={data.lastUpdatedAt}
          adaptTransparent={data.widgetQuotaAdaptTransparent ?? data.widgetConnectionAdaptTransparent}
          preview={preview}
        />
      )
  }
}
