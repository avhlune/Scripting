// ============================================================
// IP / Magpie 共用主题（两个脚本的 theme.ts 保持一致）
// 柔和低饱和强调色 + 经典层次透明度
// ============================================================

export const THEME = {
  text: { light: "#FFFFFF", dark: "#FFFFFF" } as any,
  muted: { light: "rgba(255,255,255,0.76)", dark: "rgba(255,255,255,0.76)" } as any,
  dim: { light: "rgba(255,255,255,0.62)", dark: "rgba(255,255,255,0.62)" } as any,
  accent: { light: "#BFD7FF", dark: "#BFD7FF" } as any,
  blue: { light: "#7EC8FF", dark: "#7EC8FF" } as any,
  green: { light: "#5CE0A8", dark: "#5CE0A8" } as any,
  orange: { light: "#FFC661", dark: "#FFC661" } as any,
  // 和 orange 同值：全局只保留一种"警告黄"，避免深浅两套黄同时出现
  yellow: { light: "#FFC661", dark: "#FFC661" } as any,
  red: { light: "#FF8A80", dark: "#FF8A80" } as any,
  purple: { light: "#C4A7FF", dark: "#C4A7FF" } as any,
  track: { light: "rgba(255,255,255,0.22)", dark: "rgba(255,255,255,0.22)" } as any,
  border: { light: "rgba(255,255,255,0.14)", dark: "rgba(255,255,255,0.14)" } as any,
  bg: {
    light: "rgba(26,40,64,0.72)",
    dark: "rgba(16,24,40,0.78)",
  } as any,
}

export const PILL_BG = {
  green: "rgba(92,224,168,0.18)",
  orange: "rgba(255,198,97,0.18)",
  blue: "rgba(126,200,255,0.18)",
  red: "rgba(255,138,128,0.20)",
  dim: "rgba(255,255,255,0.12)",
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

// 与 THEME 的 red / yellow(orange) / green 完全同色，
// 中间两档同值是为了让 lerp 区间内保持纯黄，不再出现第二种黄
const REMAIN_STOPS: [number, string][] = [
  [0, "#FF8A80"],
  [30, "#FFC661"],
  [60, "#FFC661"],
  [70, "#5CE0A8"],
  [100, "#5CE0A8"],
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
  if (!isoOrTimestamp) return "--:--"
  const d = new Date(isoOrTimestamp)
  if (isNaN(d.getTime())) return "--:--"
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** 数字格式化：12345 -> "12.3K", 1234567 -> "1.23M" */
export function formatNumber(v: number): string {
  if (!Number.isFinite(v)) return "0"
  const abs = Math.abs(v)
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  if (abs >= 1e4) return `${(v / 1e3).toFixed(1)}K`
  return Math.round(v).toLocaleString("en-US")
}
