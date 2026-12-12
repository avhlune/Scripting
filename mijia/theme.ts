// ============================================================
// 米家小组件 · 设计主题（与 ip / magpie 同一柔和色板）
// 深底半透明 + 白字；开态绿色 #5CE0A8；遵循 HIG 8pt 网格
// ============================================================

export const THEME = {
  text: { light: "#FFFFFF", dark: "#FFFFFF" } as any,
  muted: { light: "rgba(255,255,255,0.76)", dark: "rgba(255,255,255,0.76)" } as any,
  dim: { light: "rgba(255,255,255,0.62)", dark: "rgba(255,255,255,0.62)" } as any,
  accent: { light: "#BFD7FF", dark: "#BFD7FF" } as any,
  blue: { light: "#2563EB", dark: "#2563EB" } as any,
  green: { light: "#5CE0A8", dark: "#5CE0A8" } as any,
  orange: { light: "#FFC661", dark: "#FFC661" } as any,
  yellow: { light: "#FFC661", dark: "#FFC661" } as any,
  red: { light: "#FF8A80", dark: "#FF8A80" } as any,
  purple: { light: "#8B5CF6", dark: "#8B5CF6" } as any,
  track: { light: "rgba(255,255,255,0.22)", dark: "rgba(255,255,255,0.22)" } as any,
  border: { light: "rgba(255,255,255,0.14)", dark: "rgba(255,255,255,0.14)" } as any,
  // 开关胶囊：开态绿底深字（对比度 > 7:1），关态半透明白底次要字
  capsuleOn: { light: "rgba(92,224,168,0.92)", dark: "rgba(92,224,168,0.92)" } as any,
  capsuleOff: { light: "rgba(255,255,255,0.12)", dark: "rgba(255,255,255,0.12)" } as any,
  onCapsule: { light: "#0B3D2C", dark: "#0B3D2C" } as any,
  // 胶囊右端「进米家」箭头钮：关态半透明白（比关态胶囊底亮一档），开态在绿胶囊上叠一层深绿 onCapsule 低透明度
  jumpOff: { light: "rgba(255,255,255,0.18)", dark: "rgba(255,255,255,0.18)" } as any,
  jumpOn: { light: "rgba(11,61,44,0.16)", dark: "rgba(11,61,44,0.16)" } as any,
  bg: {
    light: "rgba(26,40,64,0.72)",
    dark: "rgba(16,24,40,0.78)",
  } as any,
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

export function formatTime(isoOrTimestamp: string | number): string {
  const d = new Date(isoOrTimestamp)
  if (Number.isNaN(d.getTime())) return "--:--"
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function fmtTemp(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "--"
  return `${Math.round(v * 10) / 10}`
}

export function fmtHum(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "--"
  return `${Math.round(v)}`
}

export function fmtPower(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return ""
  if (v >= 1000) return `${(Math.round(v / 100) / 10).toFixed(1)}kW`
  return `${Math.round(v)}W`
}