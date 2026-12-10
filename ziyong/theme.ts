// ============================================================
// DashBoard-Kit 设计主题与常量
// 统一复刻经典卡片式 iOS 数据看板视觉规范
// ============================================================

export const THEME = {
  // 深底 + 白字：壁纸再花也压得住（参考 WeatherWidget 的天空底色思路）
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
  // 半透明深色底：壁纸透一点，文字区域始终有压暗层
  bg: {
    light: "rgba(26,40,64,0.72)",
    dark: "rgba(16,24,40,0.78)",
  } as any,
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
