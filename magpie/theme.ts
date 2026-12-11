// ============================================================
// ip / magpie 共用主题（两个脚本的 theme.ts 保持一致）
// 深色底 + iOS 系统强调色；次要文字提高不透明度，
// 主屏开启「清透」样式、系统去掉背景时也能看清
// ============================================================

const c = (v: string) => ({ light: v, dark: v }) as any

export const THEME = {
  text: c("#FFFFFF"),
  muted: c("rgba(255,255,255,0.90)"),
  dim: c("rgba(255,255,255,0.78)"),
  accent: c("#9CC9FF"),
  // iOS 系统色（深色模式版），饱和度高，浅色背景上也醒目
  blue: c("#409CFF"),
  green: c("#30D158"),
  orange: c("#FF9F0A"),
  yellow: c("#FF9F0A"),
  red: c("#FF453A"),
  purple: c("#BF5AF2"),
  track: c("rgba(255,255,255,0.28)"),
  border: c("rgba(255,255,255,0.22)"),
  bg: { light: "rgba(22,32,52,0.86)", dark: "rgba(12,18,32,0.90)" } as any,
}

/** 胶囊标签底色：与强调色同色，30% 不透明度 */
export const PILL_BG = {
  green: "rgba(48,209,88,0.30)",
  orange: "rgba(255,159,10,0.30)",
  blue: "rgba(64,156,255,0.30)",
  red: "rgba(255,69,58,0.30)",
  dim: "rgba(255,255,255,0.18)",
}

// 线性插值颜色（随数值平滑变色）
export function lerpHex(a: string, b: string, t: number): string {
  const px = (h: string) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ]
  const [r1, g1, b1] = px(a)
  const [r2, g2, b2] = px(b)
  const c = (x: number, y: number) =>
    Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, "0")
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`
}

// 与 THEME 的 red / orange / green 同色；中间两档同值，区间内保持纯橙
const REMAIN_STOPS: [number, string][] = [
  [0, "#FF453A"],
  [30, "#FF9F0A"],
  [60, "#FF9F0A"],
  [70, "#30D158"],
  [100, "#30D158"],
]

export function remainColor(pct: number): any {
  const v = Math.max(0, Math.min(100, pct))
  for (let i = 0; i < REMAIN_STOPS.length - 1; i++) {
    const [p0, c0] = REMAIN_STOPS[i]
    const [p1, c1] = REMAIN_STOPS[i + 1]
    if (v >= p0 && v <= p1) {
      const t = p1 > p0 ? (v - p0) / (p1 - p0) : 0
      return lerpHex(c0, c1, t) as any
    }
  }
  return REMAIN_STOPS[REMAIN_STOPS.length - 1][1] as any
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

export function formatTime(isoOrTimestamp: string | number): string {
  const d =
    typeof isoOrTimestamp === "number"
      ? new Date(isoOrTimestamp)
      : new Date(isoOrTimestamp)
  if (Number.isNaN(d.getTime())) return "--:--"
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatNumber(v: number): string {
  return Number(v || 0).toLocaleString("en-US")
}
