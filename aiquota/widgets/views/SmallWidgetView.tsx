import { WIDGET_THEME } from "../widget_theme"
import { localize } from "../../utils/localization"
import {
  HStack,
  Image,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"
import { ProviderIconView } from "../../components/ProviderIconView"
import { WidgetHeader } from "../components/WidgetHeader"
import { WidgetRefreshButton } from "../components/WidgetRefreshButton"
import { WidgetUpdatedFooter } from "../components/WidgetUpdatedFooter"
import { WidgetMetricBody } from "../components/WidgetMetricBody"
import { getWidgetMetricLayout } from "../metric_data"
import type { WidgetAccountData } from "../types"

export function SmallWidgetView(props: {
  account?: WidgetAccountData
  lastUpdatedAt?: string
  adaptTransparent?: boolean
  preview?: boolean
}) {
  const { account, lastUpdatedAt, adaptTransparent, preview = false } = props

  if (!account) {
    return (
      <VStack
        alignment="leading"
        spacing={8}
        padding={14}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        <Image
          systemName="chart.bar.doc.horizontal.fill"
          font={20}
          foregroundStyle={WIDGET_THEME.accent}
        />
        <Text font="headline" fontWeight="bold" foregroundStyle={WIDGET_THEME.text}>
          {localize("AI Quota")}</Text>
        <Spacer />
        <Text font="caption2" foregroundStyle={WIDGET_THEME.muted}>
          {localize("请在小组件参数中指定供应商（如 codex）或在应用内添加账号")}</Text>
      </VStack>
    )
  }

  const layout = getWidgetMetricLayout(account, "small")
  const useDial = layout.primary?.kind === "quota" && (account.progressStyle ?? "auto") === "auto"
  return (
    <ZStack
      alignment="center"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      padding={{ top: 10, leading: 12, bottom: 8, trailing: 12 }}
      widgetURL={preview ? undefined : `aiquota://account/${account.id}`}
    >
      {/* 背景半透明纯图标大水印 (清晰显眼，无任何多余色块底盒) */}
      <HStack
        alignment={useDial ? "center" : "bottom"}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        <Spacer minLength={useDial ? 0 : undefined} />
        <ProviderIconView
          provider={account.provider}
          size={110}
          rawEmblemOnly={true}
          dimmed={true}
          opacity={0.46}
        />
        {useDial ? <Spacer minLength={0} /> : null}
      </HStack>

      {/* 前景内容 */}
      <VStack
        alignment="leading"
        spacing={3}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "leading" }}
      >
        {/* 头部：展示供应商名称、套餐徽标、状态圆点 */}
        <WidgetHeader
          account={account}
          size="small"
          showCountdown={false}
          adaptTransparent={adaptTransparent}
          trailing={preview ? undefined : <WidgetRefreshButton />}
        />

        <VStack alignment="leading" frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "leading" }}>
          <WidgetMetricBody layout={layout} compact={true} progressStyle={account.progressStyle} />
        </VStack>

        <WidgetUpdatedFooter accounts={[account]} />
      </VStack>
    </ZStack>
  )
}
