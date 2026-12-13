import type { Color } from "scripting"

/**
 * 小组件专用白色系配色（对齐 ip / magpie / mijia 的 THEME）
 * 透明/模糊背景下系统拿不到可靠的 colorScheme，所以小组件渲染路径全部用固定常量，
 * 不再使用 label / secondaryLabel / quaternarySystemFill 等随系统深浅变化的语义色。
 * App 内看板（components/）继续用 utils/theme.ts，不受影响。
 */
export const WIDGET_THEME = {
  text: "#FFFFFF",
  muted: "rgba(255,255,255,0.76)",
  dim: "rgba(255,255,255,0.62)",
  accent: "#BFD7FF",
  blue: "#2563EB",
  green: "#5CE0A8",
  orange: "#FFC661",
  red: "#FF8A80",
  purple: "#8B5CF6",
  track: "rgba(255,255,255,0.22)",
  border: "rgba(255,255,255,0.14)",
  chip: "rgba(255,255,255,0.10)",
  // 非透明模式下的小组件底色（同 ip/magpie 的 THEME.bg 深色端）
  bg: "rgba(16,24,40,0.78)",
  // App 内预览卡片底色：不透明深色，模拟深色壁纸上的透明小组件
  previewBg: "#1A2335",
} as const satisfies Record<string, Color>

function lerpHex(a: string, b: string, t: number): Color {
  const px = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [r1, g1, b1] = px(a)
  const [r2, g2, b2] = px(b)
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0").toUpperCase()
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`
}

// 与 ip/magpie 的 REMAIN_STOPS 完全一致：红 → 黄(橙) → 绿
const REMAIN_STOPS: [number, string][] = [
  [0, WIDGET_THEME.red],
  [30, WIDGET_THEME.orange],
  [60, WIDGET_THEME.orange],
  [70, WIDGET_THEME.green],
  [100, WIDGET_THEME.green],
]

/** 剩余百分比 → 柔和语义色；耗尽（<=0）用白 62% 表示“已用完”的灰态 */
export function widgetRemainingColor(remainingPercent?: number | null, isExhausted = false): Color {
  if (isExhausted) return WIDGET_THEME.dim
  if (remainingPercent === undefined || remainingPercent === null || !Number.isFinite(remainingPercent)) {
    return WIDGET_THEME.green
  }
  if (remainingPercent <= 0) return WIDGET_THEME.dim
  const v = Math.min(100, remainingPercent)
  for (let i = 0; i < REMAIN_STOPS.length - 1; i++) {
    const [p0, c0] = REMAIN_STOPS[i]
    const [p1, c1] = REMAIN_STOPS[i + 1]
    if (v >= p0 && v <= p1) return lerpHex(c0, c1, p1 > p0 ? (v - p0) / (p1 - p0) : 0)
  }
  return WIDGET_THEME.green
}

/**
 * 状态圆点色：data_source 里的 statusColor 来自 App 看板口径（systemBlue/systemGreen/十六进制渐变），
 * 这里映射到小组件色板；数值型状态按 worstUsedPercentage 重新取柔和色。
 */
export function widgetStatusColor(statusColor: Color | undefined, usedPercentage: number): Color {
  switch (statusColor) {
    case "systemBlue":
      return WIDGET_THEME.blue
    case "systemGreen":
      return WIDGET_THEME.green
    case "systemGray":
    case "secondaryLabel":
      return WIDGET_THEME.dim
  }
  return widgetRemainingColor(100 - usedPercentage, usedPercentage >= 100)
}

/** 刷新状态文字/图标色：刷新中蓝、告警橙、常态白 62% */
export function widgetRefreshColor(refreshing: boolean, warning?: boolean): Color {
  return refreshing ? WIDGET_THEME.accent : warning ? WIDGET_THEME.orange : WIDGET_THEME.dim
}
