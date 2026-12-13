import { RoundedRectangle, VStack } from "scripting"
import type { VirtualNode } from "scripting"
import { WIDGET_THEME } from "../widget_theme"

export function WidgetPreviewCard({ width, height, children }: {
  width: number
  height: number
  children: VirtualNode
}) {
  return (
    <VStack
      alignment="leading"
      frame={{ width, height }}
      background={<RoundedRectangle cornerRadius={24} style="continuous" fill={WIDGET_THEME.previewBg} />}
      clipShape={{ type: "rect", cornerRadius: 24, style: "continuous" }}
    >
      {children}
    </VStack>
  )
}
