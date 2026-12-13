import { WIDGET_THEME, widgetStatusColor } from "../widget_theme"
import { localizeAccountName } from "../../utils/providers_catalog"
import { localize } from "../../utils/localization"
import {
  Capsule,
  HStack,
  Spacer,
  Text,
} from "scripting"
import type { VirtualNode } from "scripting"
import type { WidgetAccountData } from "../types"
import { WidgetQuotaStatusDot } from "./WidgetQuotaStatusDot"

export function WidgetHeader(props: {
  account: WidgetAccountData
  size?: "small" | "medium" | "large"
  showIcon?: boolean
  showCountdown?: boolean
  adaptTransparent?: boolean
  trailing?: VirtualNode
}) {
  const { account, size = "small", showCountdown = false, adaptTransparent = false, trailing } = props
  const statusColor = widgetStatusColor(account.statusColor, account.worstUsedPercentage)
  const isCompact = size === "small"

  return (
    <HStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
      {/* 标题与套餐：已在背景使用大水印展示，顶栏不再重复展示小图标，保证无省略号挤压 */}
      <HStack alignment="center" spacing={5}>
        <Text
          font={isCompact ? 13 : 14}
          fontWeight="bold"
          foregroundStyle={WIDGET_THEME.text}
          lineLimit={1}
          minScaleFactor={trailing ? 0.75 : undefined}
        >
          {localizeAccountName(account.provider, account.displayName)}
        </Text>

        {account.planName ? (
          <Text
            font={8}
            fontWeight="bold"
            foregroundStyle={WIDGET_THEME.muted}
            padding={{ horizontal: 5, vertical: 1 }}
            background={<Capsule fill={WIDGET_THEME.chip} />}
            lineLimit={1}
          >
            {localize(account.planName)}
          </Text>
        ) : null}

      </HStack>

      <Spacer minLength={trailing ? 0 : undefined} />

      {/* 右侧：健康状态圆点与可选倒计时 */}
      <HStack alignment="center" spacing={4}>
        {showCountdown && account.earliestResetCountdown ? (
          <Text font={8} foregroundStyle={WIDGET_THEME.muted} lineLimit={1}>
            {localize(account.earliestResetCountdown)}
          </Text>
        ) : null}
        <WidgetQuotaStatusDot
          usedPercentage={account.worstUsedPercentage}
          overallStatus={account.overallStatus}
          statusColor={statusColor}
          adaptTransparent={adaptTransparent}
          isCompact={isCompact}
          baseSize={isCompact ? 5.5 : 6}
        />
        {trailing}
      </HStack>
    </HStack>
  )
}
