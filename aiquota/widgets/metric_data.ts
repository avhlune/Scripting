import type { QuotaWindow, WalletBalance } from "../models/types"
import { localize } from "../utils/localization"
import { formatAmountNumber, formatMoney, formatRelativeCountdown } from "../utils/quota_formatting"
import type { WidgetAccountData, WidgetMetric, WidgetMetricDetail } from "./types"

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

export type WidgetCurrencyMetric = WidgetMetric & { kind: "balance" | "spend"; currency: string }

function isCurrencyMetric(metric: WidgetMetric): metric is WidgetCurrencyMetric {
  return (metric.kind === "balance" || metric.kind === "spend") && Boolean(metric.currency)
}

function currencyLabel(currency: string) {
  return currency.trim().toUpperCase() || "USD"
}

/** 小组件统一 1 位小数（App 看板仍用 utils/quota_formatting 的完整精度） */
export function formatWidgetAmount(value: number): string {
  return formatAmountNumber(Math.round(value * 10) / 10, 1)
}

/** 小组件金额：1 位小数（$366.7、¥12.3）；0 < |x| < 0.05 时保留原精度，避免显示成 $0 */
export function formatWidgetMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return formatMoney(0, currency)
  if (amount !== 0 && Math.abs(amount) < 0.05) return formatMoney(amount, currency)
  const code = currencyLabel(currency)
  const sign = amount < 0 ? "-" : ""
  const num = formatWidgetAmount(Math.abs(amount))
  const symbol = code === "USD" ? "$" : code === "CNY" ? "¥" : code === "EUR" ? "€" : ""
  return symbol ? `${sign}${symbol}${num}` : `${sign}${num} ${code}`
}

function formatWidgetWalletAmount(amount: number, wallet: WalletBalance): string {
  return wallet.isMonetary
    ? formatWidgetMoney(amount, wallet.currency)
    : `${formatWidgetAmount(amount)} ${localize(wallet.currency)}`
}

export function buildWidgetMetric(
  window: QuotaWindow,
  shortTitle: string,
  countdown?: string,
): WidgetMetric {
  const { wallet, spentAmount, exactCounts, unit } = window
  const rawTitle = window.name.trim()
  const title = rawTitle ? localize(rawTitle) : shortTitle
  const resetSemantics = window.resetSemantics ?? (window.expiresAt && !window.resetsAt ? "nonResettingAllowance" : undefined)
  const time = resetSemantics && resetSemantics !== "resets"
    ? formatRelativeCountdown(resetSemantics === "nonResettingAllowance"
      ? window.expiresAt ?? window.resetsAt
      : window.resetsAt, resetSemantics)
    : countdown
  const common = { id: window.id, countdown: time ? localize(time) : undefined }
  if (wallet && isFiniteNumber(wallet.total)) {
    const details: WidgetMetricDetail[] = []
    if (isFiniteNumber(wallet.toppedUp)) {
      details.push({ label: localize("充值"), value: formatWidgetWalletAmount(wallet.toppedUp, wallet) })
    }
    if (isFiniteNumber(wallet.granted)) {
      details.push({ label: localize("赠金"), value: formatWidgetWalletAmount(wallet.granted, wallet) })
    }
    return {
      ...common,
      kind: "balance",
      title: unit === "Credits" ? localize("Credits余额") : title,
      value: formatWidgetWalletAmount(wallet.total, wallet),
      currency: wallet.isMonetary ? currencyLabel(wallet.currency) : undefined,
      details,
    }
  }
  if (isFiniteNumber(spentAmount)) {
    const currency = currencyLabel(unit ?? "USD")
    return { ...common, kind: "spend", title, currency, value: formatWidgetMoney(spentAmount, currency) }
  }
  if (window.isUnlimited) {
    return { ...common, kind: "unlimited", title, value: localize("无限额") }
  }
  const exactTotal = exactCounts?.total
  const exactRemaining = exactCounts?.remaining
  const reportedRemaining = window.remainingCount
  const reportedTotal = window.totalCount
  const hasExactTotal = isFiniteNumber(exactTotal) && exactTotal > 0
  const hasReportedCounts = isFiniteNumber(reportedTotal) && reportedTotal > 0 && isFiniteNumber(reportedRemaining)
  const remaining = isFiniteNumber(exactRemaining) ? exactRemaining
    : hasExactTotal && isFiniteNumber(exactCounts?.used) ? exactTotal - exactCounts.used
    : reportedRemaining
  const total = hasExactTotal && isFiniteNumber(remaining) && (isFiniteNumber(exactRemaining) || isFiniteNumber(exactCounts?.used))
    ? exactTotal
    : hasReportedCounts ? reportedTotal : undefined
  const ratio = total !== undefined && isFiniteNumber(remaining) ? remaining / total
    : isFiniteNumber(window.usedPercentage) ? 1 - window.usedPercentage / 100
    : undefined
  const displayUnit = unit ? localize(unit) : ""
  if (!wallet && unit !== "Credits" && (ratio !== undefined || (window.isExhausted && remaining === undefined))) {
    const percent = window.isExhausted ? 0 : Math.max(0, Math.min(100, (ratio ?? 0) * 100))
    const rounded = percent > 0 && percent < 100 ? Math.max(1, Math.min(99, Math.round(percent))) : percent
    const quotaTitle = /^(周度窗口|周额度|每周额度|每周配额|Weekly Allowance|Weekly Quota)$/i.test(rawTitle)
      ? localize("每周额度")
      : shortTitle || title
    return {
      ...common,
      kind: "quota",
      title: quotaTitle,
      value: `${rounded}%`,
      percent,
      count: total !== undefined && isFiniteNumber(remaining) && unit !== "%" && (Boolean(unit) || total !== 100)
        ? `${formatWidgetAmount(remaining)} / ${formatWidgetAmount(total)}${displayUnit ? ` ${displayUnit}` : ""}`
        : undefined,
    }
  }
  if (isFiniteNumber(remaining)) {
    return {
      ...common,
      kind: unit === "Credits" ? "balance" : "count",
      title,
      value: `${formatWidgetAmount(remaining)}${displayUnit ? ` ${displayUnit}` : ""}`,
    }
  }
  return { ...common, kind: "unavailable", title, value: localize("暂无配额数据") }
}

/**
 * 是否为「纯用量/余额组合」指标集（无 quota 进度条类，如 sub2api 站长账号的
 * 钱包余额 + 今日 token + 今日费用）：这类账号在多卡片拼接视图里也要走指标列表。
 */
export function isUsageMetricLayout(metrics: WidgetMetric[]): boolean {
  if (metrics.length < 2) return false
  if (!metrics.every(({ kind }) => kind === "balance" || kind === "spend" || kind === "count")) return false
  return !metrics.every(isCurrencyMetric)
}

export function getWidgetMetricLayout(
  account: WidgetAccountData,
  size: "small" | "regular" = "regular",
) {
  const metrics = account.quotas.map(({ metric }) => metric)
  const currencyMetrics = metrics.length > 0 && metrics.every(isCurrencyMetric) ? metrics : undefined
  if (metrics.length <= 1) return { metrics, currencyMetrics, primary: metrics[0], supplemental: [] }
  const quotas = metrics.filter(({ kind }) => kind === "quota")
  const balances = metrics.filter(({ kind }) => kind === "balance")
  if (quotas.length === 1 && balances.length === metrics.length - 1 && balances.length <= 2) {
    return { metrics, currencyMetrics, primary: quotas[0], supplemental: balances }
  }
  // 小号：余额作为主指标，今日 token 作为底部明细（今日费用留给中号/大号）
  if (size === "small" && quotas.length === 0 && balances.length === 1 && isUsageMetricLayout(metrics)) {
    const counts = metrics.filter(({ kind }) => kind === "count")
    if (counts.length >= 1) {
      return { metrics, currencyMetrics, primary: balances[0], supplemental: counts.slice(0, 1) }
    }
  }
  return { metrics, currencyMetrics, primary: undefined, supplemental: [] }
}
