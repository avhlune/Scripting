import { HStack, Spacer, Text } from "scripting"
import { localize } from "../../utils/localization"
import { WIDGET_THEME } from "../widget_theme"
import type { WidgetAccountData } from "../types"

const REFRESHING_TEXT = "正在刷新..."
const pad2 = (n: number) => String(n).padStart(2, "0")

/** ISO → 本地 HH:MM（24 小时制，不带日期和前缀） */
export function formatWidgetClock(iso?: string): string | undefined {
  if (!iso) return undefined
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return undefined
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * 小组件右下角更新时间：只显示 HH:MM，样式对照 magpie 小号底栏（8.5pt、白 62%、等宽数字）。
 * 告警（授权失效/限流/刷新失败/数据较旧）时在时间左侧补一个橙色短标签，时间同步变橙；刷新中时间变 accent。
 */
export function WidgetUpdatedFooter({ accounts }: { accounts: WidgetAccountData[] }) {
  const time = formatWidgetClock(accounts.map((a) => a.collectedAt).filter(Boolean).sort().pop())
  const refreshing = accounts.some((a) => a.updateStatusText === REFRESHING_TEXT)
  const warning = refreshing ? undefined : accounts.find((a) => a.isUpdateWarning && a.updateStatusText)
  if (!time && !warning) return null
  const timeColor = refreshing ? WIDGET_THEME.accent : warning ? WIDGET_THEME.orange : WIDGET_THEME.dim
  return (
    <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
      <Spacer minLength={0} />
      {warning?.updateStatusText ? (
        <Text font={8.5} foregroundStyle={WIDGET_THEME.orange} lineLimit={1} minScaleFactor={0.62}>
          {localize(warning.updateStatusText)}
        </Text>
      ) : null}
      {time ? (
        <Text font={8.5} foregroundStyle={timeColor} monospacedDigit={true} lineLimit={1}>
          {time}
        </Text>
      ) : null}
    </HStack>
  )
}
