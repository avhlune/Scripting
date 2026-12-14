import { getDashboardLanguage, localize } from "../utils/localization"
import {
  Button,
  Capsule,
  Circle,
  DisclosureGroup,
  FlowLayout,
  HStack,
  Image,
  ProgressView,
  RoundedRectangle,
  Spacer,
  Text,
  useMemo,
  useState,
  VStack,
} from "scripting"
import {
  AccountQuotaState,
  QuotaSnapshot,
  QuotaUsageSummary,
  QuotaWindow,
  WalletBalance,
  SubscriptionAccount,
} from "../models/types"
import { getProviderMeta, localizeAccountName } from "../utils/providers_catalog"
import {
  formatFailureDescription,
  formatMoney,
  formatPeriodBadgeText,
  formatRelativeCountdown,
  formatShortDateTime,
  formatWalletAmount,
  formatWindowQuotaBreakdown,
  formatWindowRemainingFraction,
  formatWindowSubtitle,
  type QuotaBreakdownMetric,
} from "../utils/quota_formatting"
import {
  computeAccountOverallQuota,
  describeRemainingQuota,
  adaptiveSecondaryButtonStyle,
  formatAccountRegionBadge,
  formatAccountTypeBadge,
  maskIdentity,
} from "../utils/theme"
import { formatCompactTokenCount } from "../utils/token_format"
import { dashboardQuotaColor, useDashboardMetricAnimation } from "../utils/dashboard_metric_animation"
import { DashboardQuotaProgress } from "./DashboardQuotaProgress"
import { ProviderIconView } from "./ProviderIconView"

export function AccountQuotaRow(props: {
  account: SubscriptionAccount
  state: AccountQuotaState
  protectAccountIdentity?: boolean
  zoomSource?: { id: string | number; namespace: any }
  onRefresh: () => void
  onOpenDetail: () => void
}) {
  const {
    account,
    state,
    protectAccountIdentity = false,
    onRefresh,
    onOpenDetail,
  } = props
  const meta = getProviderMeta(account.provider)
  const isEnglish = getDashboardLanguage() === "en"
  const HeaderLayout = isEnglish ? FlowLayout : HStack
  const wrapText = isEnglish ? { horizontal: false, vertical: true } : undefined

  const snapshot: QuotaSnapshot | undefined =
    state.type === "loaded"
      ? state.snapshot
      : state.type === "loading"
        ? state.previous
        : state.type === "failed"
          ? state.previous
          : undefined

  const isLoading = state.type === "loading"
  const accountTypeBadge = formatAccountTypeBadge(
    account.provider,
    snapshot?.providerPlanName,
    meta.loginMethod
  )
  const regionBadge = formatAccountRegionBadge(
    account.provider,
    account.region || snapshot?.region
  )

  const defaultProviderName = meta.displayName
  const rawDisplayName = account.displayName?.trim() || ""
  const titleText = account.id.startsWith("demo-")
    ? defaultProviderName
    : rawDisplayName || defaultProviderName

  const walletWindows = (snapshot?.windows ?? []).flatMap(({ id, name, wallet }) =>
    wallet ? [{ id, name, wallet }] : []
  )
  const quotaWindows = (snapshot?.windows ?? []).filter((w) => !w.wallet)
  const visibleQuotaWindows = quotaWindows.slice(0, 5)
  const hiddenQuotaWindows = quotaWindows.slice(5)
  const [isMoreQuotaExpanded, setIsMoreQuotaExpanded] = useState(false)

  const identity = account.id.startsWith("demo-")
    ? localize(snapshot?.accountIdentity)?.trim() || null
    : snapshot?.accountIdentity?.trim() || null
  const [maskOverride, setMaskOverride] = useState<boolean | null>(null)
  const isMasked =
    maskOverride !== null ? maskOverride : protectAccountIdentity
  const displayedIdentity = identity
    ? isMasked
      ? maskIdentity(identity)
      : identity
    : null

  return (
    <VStack
      alignment="leading"
      spacing={10}
      padding={{ vertical: 4 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      matchedTransitionSource={props.zoomSource}
    >
      {/* 卡片头部：品牌图标 + [供应商名称 + 区域胶囊 + 账户类型胶囊] + 次行仅展示钱包/余量状态 */}
      <HStack alignment="center" spacing={isEnglish ? 8 : 12}>
        <ProviderIconView
          provider={account.provider}
          size={42}
          dimmed={!account.isEnabled}
        />

        <VStack
          alignment="leading"
          spacing={4}
          frame={isEnglish ? { maxWidth: "infinity", alignment: "leading" } : undefined}
        >
          <HeaderLayout spacing={6}>
            <Text
              font={isEnglish ? "subheadline" : "headline"}
              fontWeight="semibold"
              foregroundStyle={account.isEnabled ? "label" : "secondaryLabel"}
              fixedSize={wrapText}
              lineLimit={isEnglish ? undefined : 1}
            >
              {localizeAccountName(account.provider, titleText)}
            </Text>

            {regionBadge ? (
              <Text
                font="caption2"
                fontWeight="medium"
                foregroundStyle="secondaryLabel"
                padding={{ horizontal: 6, vertical: 1.5 }}
                background={<Capsule fill="quaternarySystemFill" />}
                lineLimit={isEnglish ? undefined : 1}
                fixedSize={wrapText ?? { horizontal: true, vertical: false }}
                layoutPriority={isEnglish ? undefined : 2}
              >
                {localize(regionBadge)}
              </Text>
            ) : null}

            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle="accentColor"
              padding={{ horizontal: 7, vertical: 2 }}
              background={<Capsule fill="tertiarySystemFill" />}
              lineLimit={isEnglish ? undefined : 1}
              fixedSize={wrapText ?? { horizontal: true, vertical: false }}
              layoutPriority={isEnglish ? undefined : 2}
            >
              {localize(accountTypeBadge)}
            </Text>
          </HeaderLayout>

          <HeaderLayout spacing={6}>
            <AccountHealthIndicator snapshot={snapshot} isEnglish={isEnglish} />

          </HeaderLayout>
        </VStack>

        {!isEnglish ? <Spacer /> : null}

        <HStack alignment="center" spacing={isEnglish ? 6 : 8}>
          {isLoading ? (
            <ProgressView
              progressViewStyle="circular"
              controlSize="small"
              frame={{ width: 28, height: 28 }}
            />
          ) : (
            <Button
              title={localize("刷新")}
              systemImage="arrow.clockwise"
              labelStyle="iconOnly"
              buttonStyle={adaptiveSecondaryButtonStyle()}
              buttonBorderShape="circle"
              controlSize="small"
              action={onRefresh}
            />
          )}
          <Button
            title={localize("设置")}
            systemImage="slider.horizontal.3"
            labelStyle="iconOnly"
            buttonStyle={adaptiveSecondaryButtonStyle()}
            buttonBorderShape="circle"
            controlSize="small"
            action={onOpenDetail}
          />
        </HStack>
      </HStack>

      {snapshot ? (
        <VStack
          alignment="leading"
          spacing={10}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          {/* 模块 A：API 钱包与多币种余额（每个币种独立占一行，避免并排拥挤） */}
          {walletWindows.length > 0 ? (
            <VStack
              alignment="leading"
              spacing={8}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
            >
              {walletWindows.map(({ id, name, wallet }) => (
                <WalletMetricTile key={id} provider={account.provider} name={name} wallet={wallet} />
              ))}
            </VStack>
          ) : null}

          {/* 模块 A2：今日 token / 今日费用 / 累计用量（sub2api 站长账号与 sk- 网关模式） */}
          {snapshot.usageSummary ? (
            <UsageSummaryTile summary={snapshot.usageSummary} />
          ) : null}

          {/* 模块 B：周期订阅限流与配额进度条 */}
          {quotaWindows.length > 0 ? (
            <VStack
              alignment="leading"
              spacing={8}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
            >
              {visibleQuotaWindows.map((win) => (
                <QuotaProgressCard key={win.id} window={win} />
              ))}
              {hiddenQuotaWindows.length > 0 ? (
                <DisclosureGroup
                  title={localize(`其余 ${hiddenQuotaWindows.length} 项配额`)}
                  isExpanded={isMoreQuotaExpanded}
                  onChanged={setIsMoreQuotaExpanded}
                >
                  <VStack
                    alignment="leading"
                    spacing={8}
                    frame={{ maxWidth: "infinity", alignment: "leading" }}
                  >
                    {hiddenQuotaWindows.map((win) => (
                      <QuotaProgressCard key={win.id} window={win} />
                    ))}
                  </VStack>
                </DisclosureGroup>
              ) : null}
            </VStack>
          ) : null}

          {/* 刷新异常横幅（若上次刷新失败但保留了缓存快照） */}
          {state.type === "failed" ? (
            <HStack
              spacing={8}
              padding={{ horizontal: 10, vertical: 8 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={
                <RoundedRectangle
                  cornerRadius={10}
                  style="continuous"
                  fill="quaternarySystemFill"
                />
              }
            >
              <Image
                systemName="exclamationmark.triangle.fill"
                font="caption"
                foregroundStyle="systemOrange"
              />
              <Text font="caption" foregroundStyle="systemOrange">
                {formatFailureDescription(
                  state.failure,
                  account.provider,
                  state.detail
                )}
              </Text>
            </HStack>
          ) : null}

          {/* 卡片底部：账号信息 + 最后同步时间 */}
          <HStack alignment="center" spacing={6}>
            {identity && displayedIdentity ? (
              <Button
                buttonStyle="plain"
                action={() => {
                  setMaskOverride(!isMasked)
                  HapticFeedback.lightImpact()
                }}
              >
                <HStack alignment="center" spacing={4}>
                  <Image
                    systemName="person.crop.circle"
                    font="caption2"
                    foregroundStyle="secondaryLabel"
                  />
                  <Text
                    font="caption2"
                    fontWeight="medium"
                    foregroundStyle="secondaryLabel"
                    fixedSize={wrapText}
                    lineLimit={isEnglish ? undefined : 1}
                  >
                    {displayedIdentity}
                  </Text>
                  <Image
                    systemName={isMasked ? "eye.slash" : "eye"}
                    font="caption2"
                    foregroundStyle="tertiaryLabel"
                  />
                </HStack>
              </Button>
            ) : null}
            <Spacer />
            <Text font="caption2" foregroundStyle="secondaryLabel">
              {localize(`数据同步于 ${formatShortDateTime(snapshot.collectedAt) ?? "刚刚"}`)}
            </Text>
          </HStack>
        </VStack>
      ) : state.type === "failed" ? (
        <VStack
          alignment="leading"
          spacing={8}
          padding={12}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          background={
            <RoundedRectangle
              cornerRadius={12}
              style="continuous"
              fill="quaternarySystemFill"
            />
          }
        >
          <Text font="subheadline" fontWeight="medium" foregroundStyle="systemRed">
            {formatFailureDescription(
              state.failure,
              account.provider,
              state.detail
            )}
          </Text>
          <HStack spacing={12}>
            <Button
              title={localize("立即重试")}
              systemImage="arrow.clockwise"
              buttonStyle="borderless"
              font="caption"
              action={onRefresh}
            />
            <Spacer />
            <Button
              title={localize("检查凭证或重登")}
              systemImage="key.fill"
              buttonStyle="borderless"
              font="caption"
              action={onOpenDetail}
            />
          </HStack>
        </VStack>
      ) : (
        <HStack
          padding={12}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
          background={
            <RoundedRectangle
              cornerRadius={12}
              style="continuous"
              fill="quaternarySystemFill"
            />
          }
        >
          <Text font="subheadline" foregroundStyle="secondaryLabel">
            {localize(isLoading
              ? "正在直连供应商接口拉取实时配额…"
              : "尚无快照数据，点击右上角刷新按钮拉取")}
          </Text>
          <Spacer />
        </HStack>
      )}
    </VStack>
  )
}

function AccountHealthIndicator(props: { snapshot?: QuotaSnapshot; isEnglish: boolean }) {
  const { snapshot, isEnglish } = props
  const health = useMemo(() => computeAccountOverallQuota(snapshot), [snapshot])
  const percentage = health.hasRemainingPercentage ? health.remainingPercent : null
  const metrics = useDashboardMetricAnimation({ percentage })
  const displayed = metrics.value("percentage")
  const rollingPercent = Math.round(displayed)
  const text = localize(percentage === null || (percentage === 0 && rollingPercent === 0)
    ? health.label
    : describeRemainingQuota(rollingPercent, false).label)
  const color = percentage === null ? health.color : dashboardQuotaColor(displayed, percentage, health.isExhausted)

  return (
    <HStack alignment="center" spacing={4} {...metrics.lifecycle}>
      <Circle fill={color} contentTransition="interpolate" animation={metrics.animate("percentage")} frame={{ width: 6, height: 6 }} accessibilityHidden={true} />
      <Text
        font={isEnglish ? "caption2" : "caption"}
        fontWeight="semibold"
        foregroundStyle="label"
        fixedSize={{ horizontal: false, vertical: true }}
        {...(percentage === null ? {} : metrics.rollingText("percentage", text))}
      >
        {text}
      </Text>
    </HStack>
  )
}

function UsageSummaryTile(props: { summary: QuotaUsageSummary }) {
  const { summary } = props
  const metrics = useDashboardMetricAnimation({
    todayTokens: summary.todayTokens,
    todayCost: summary.todayCost,
    totalTokens: summary.totalTokens,
    totalCost: summary.totalCost,
  }, "counter")

  const headline: { label: string; value: string }[] = []
  if (summary.todayTokens !== undefined) {
    headline.push({
      label: "今日 token",
      value: formatCompactTokenCount(summary.todayTokens),
    })
  }
  if (summary.todayCost !== undefined) {
    headline.push({ label: "今日费用", value: formatMoney(summary.todayCost, "USD") })
  }
  if (summary.todayRequests !== undefined) {
    headline.push({ label: "今日请求", value: String(Math.round(summary.todayRequests)) })
  }

  const totals: string[] = []
  if (summary.totalTokens !== undefined) {
    totals.push(`${localize("累计 token")} ${formatCompactTokenCount(summary.totalTokens)}`)
  }
  if (summary.totalCost !== undefined) {
    totals.push(`${localize("累计消耗")} ${formatMoney(summary.totalCost, "USD")}`)
  }

  if (headline.length === 0 && totals.length === 0) return null

  return (
    <VStack
      {...metrics.lifecycle}
      alignment="leading"
      spacing={6}
      padding={12}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={
        <RoundedRectangle
          cornerRadius={12}
          style="continuous"
          fill="quaternarySystemFill"
        />
      }
    >
      <HStack alignment="center" spacing={6}>
        <Image systemName="chart.line.uptrend.xyaxis" font="caption" foregroundStyle="accentColor" />
        <Text font="caption2" fontWeight="semibold" foregroundStyle="secondaryLabel">
          {localize("今日用量")}
        </Text>
      </HStack>
      <HStack alignment="top" spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        {headline.map(({ label, value }) => (
          <VStack key={label} alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>
              {localize(label)}
            </Text>
            <Text font="subheadline" fontWeight="semibold" foregroundStyle="label" monospacedDigit={true} lineLimit={1} minScaleFactor={0.7}>
              {value}
            </Text>
          </VStack>
        ))}
      </HStack>
      {totals.length > 0 ? (
        <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={2}>
          {totals.join(" · ")}
        </Text>
      ) : null}
    </VStack>
  )
}

function WalletMetricTile(props: {
  provider: SubscriptionAccount["provider"]
  name: string
  wallet: WalletBalance
}) {
  const { provider, name, wallet } = props
  const metrics = useDashboardMetricAnimation({
    total: wallet.total,
    toppedUp: wallet.toppedUp,
    granted: wallet.granted,
  }, "counter")
  const hasBreakdown =
    wallet.toppedUp !== undefined || wallet.granted !== undefined
  const isEnglish = getDashboardLanguage() === "en"
  const wrapText = isEnglish ? { horizontal: false, vertical: true } : undefined
  const BreakdownLayout = isEnglish ? FlowLayout : HStack
  const icon = useMemo(() => <ProviderIconView provider={provider} size={20} />, [provider])

  return (
    <VStack
      {...metrics.lifecycle}
      alignment="leading"
      spacing={6}
      padding={12}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={
        <RoundedRectangle
          cornerRadius={12}
          style="continuous"
          fill="quaternarySystemFill"
        />
      }
    >
      <HStack alignment="center" spacing={8}>
        {icon}
        <Text
          font={isEnglish ? "footnote" : "subheadline"}
          fontWeight="medium"
          foregroundStyle="label"
          lineLimit={isEnglish ? undefined : 1} fixedSize={wrapText}
        >
          {localize(name)}
        </Text>
        <Spacer />
        <Text
          font={isEnglish ? "headline" : "title3"}
          fontWeight="bold"
          monospacedDigit={true}
          foregroundStyle="label"
          lineLimit={isEnglish ? undefined : 1} fixedSize={wrapText}
        >
          {formatWalletAmount(metrics.value("total"), wallet)}
        </Text>
      </HStack>

      <HStack alignment="center" spacing={10}>
        {hasBreakdown ? (
          <BreakdownLayout spacing={12}>
            {wallet.toppedUp !== undefined ? (
              <Text
                font="caption2"
                foregroundStyle="secondaryLabel"
                lineLimit={isEnglish ? undefined : 1} fixedSize={wrapText}
              >
                {localize(`充值 ${formatWalletAmount(metrics.value("toppedUp"), wallet)}`)}
              </Text>
            ) : null}
            {wallet.granted !== undefined ? (
              <Text
                font="caption2"
                foregroundStyle="secondaryLabel"
                lineLimit={isEnglish ? undefined : 1} fixedSize={wrapText}
              >
                {localize(`赠送 ${formatWalletAmount(metrics.value("granted"), wallet)}`)}
              </Text>
            ) : null}
          </BreakdownLayout>
        ) : (
          <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={isEnglish ? undefined : 1} fixedSize={wrapText}>
            {localize(wallet.isMonetary ? "实时可用资金池" : "周期内可用计算点数")}
          </Text>
        )}

        <Spacer />

        <Text
          font="caption2"
          fontWeight="semibold"
          foregroundStyle={wallet.isMonetary ? "systemBlue" : "systemPurple"}
          padding={{ horizontal: 6, vertical: 1 }}
          background={<Capsule fill="tertiarySystemFill" />}
        >
          {localize(wallet.isMonetary ? "可用余额" : "可用点数")}
        </Text>
      </HStack>
    </VStack>
  )
}

function QuotaProgressCard(props: { window: QuotaWindow }) {
  const { window } = props
  const { remainingFraction, remainingPercent, targets } = useMemo(() => {
    const remainingFraction = formatWindowRemainingFraction(window)
    const targets: Partial<Record<QuotaBreakdownMetric, number>> = {}
    const { remainingPercent } = formatWindowQuotaBreakdown(window, (field, value) => {
      targets[field] = value
      return value
    })
    return { remainingFraction, remainingPercent, targets }
  }, [window])
  const metrics = useDashboardMetricAnimation(targets)
  const primaryMetric = targets.remainingPercent != null ? "remainingPercent"
    : targets.spent != null ? "spent" : "remaining"
  const secondaryMetric = targets.usedPercent != null ? "usedPercent" : "used"
  const breakdown = formatWindowQuotaBreakdown(window, (field, value) => {
    if (!Number.isFinite(value)) return value
    const displayed = metrics.value(field)
    return field !== "spent" && Number.isInteger(value) ? Math.round(displayed) : displayed
  })
  const remainingText = localize(breakdown.primaryRemainingText)
  const usedText = localize(breakdown.secondaryUsedText)
  const countdown = formatRelativeCountdown(
    window.resetsAt || window.expiresAt,
    window.resetSemantics
  )
  const periodLabel = formatPeriodBadgeText(window)
  const subtitle = formatWindowSubtitle(window)
  const isEnglish = getDashboardLanguage() === "en"
  const wrapText = isEnglish ? { horizontal: false, vertical: true } : undefined

  return (
    <VStack
      {...metrics.lifecycle}
      alignment="leading"
      spacing={7}
      padding={12}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={
        <RoundedRectangle
          cornerRadius={12}
          style="continuous"
          fill="quaternarySystemFill"
        />
      }
    >
      {isEnglish && subtitle ? (
        <Text font="footnote" fontWeight="medium" fixedSize={wrapText}>
          {localize(subtitle)}
        </Text>
      ) : null}
      {/* 周期标签和重置倒计时 */}
      <HStack alignment="center" spacing={6}>
        <Text
          font="caption2"
          fontWeight="semibold"
          foregroundStyle="accentColor"
          padding={{ horizontal: 7, vertical: 2 }}
          background={<Capsule fill="tertiarySystemFill" />}
        >
          {localize(periodLabel)}
        </Text>
        {!isEnglish && subtitle ? (
          <Text
            font="subheadline"
            fontWeight="medium"
            foregroundStyle="label"
            lineLimit={1}
          >
            {localize(subtitle)}
          </Text>
        ) : null}
        <Spacer />
        {countdown ? (
          <Text font="caption2" foregroundStyle="secondaryLabel" fixedSize={wrapText}>
            {localize(countdown)}
          </Text>
        ) : null}
      </HStack>

      {/* 第二行：可视化剩余额度进度条（剩余越少越短，颜色由绿平滑过渡到红，耗尽时全灰） */}
      {remainingFraction !== null ? (
        <DashboardQuotaProgress
          fraction={remainingFraction}
          remainingPercent={remainingPercent}
          isExhausted={window.isExhausted}
        />
      ) : null}

      {/* 第三行：左侧突出显示「剩余可用」，右侧明确显示「已用 / 总额」 */}
      <HStack alignment="center">
        <Text
          font={isEnglish ? "caption2" : "caption"}
          fixedSize={wrapText}
          fontWeight="semibold"
          monospacedDigit={true}
          foregroundStyle="label"
          {...metrics.rollingText(primaryMetric, remainingText)}
        >
          {remainingText}
        </Text>
        <Spacer />
        <Text
          font={isEnglish ? "caption2" : "caption"}
          fixedSize={wrapText}
          monospacedDigit={true}
          foregroundStyle="secondaryLabel"
          {...metrics.rollingText(secondaryMetric, usedText)}
        >
          {usedText}
        </Text>
      </HStack>
    </VStack>
  )
}
