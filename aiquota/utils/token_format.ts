// 纯 TS 的紧凑数字格式化（无脚本全局依赖，node 单测与 Scripting 共用同一份实现）

function trimDecimal(value: number): string {
  const fixed = value.toFixed(1)
  return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed
}

/**
 * 紧凑 token 数量：1.2M / 3.4K / 999 / 1.2B（最多 1 位小数，进位到千时自动升档）
 * 示例：1234567 → "1.2M"，3400 → "3.4K"，1000000 → "1M"，999999 → "1M"。
 */
export function formatCompactTokenCount(value: number): string {
  if (!Number.isFinite(value)) return "0"
  const sign = value < 0 ? "-" : ""
  const abs = Math.abs(value)
  const units: [number, string][] = [
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ]
  for (let i = 0; i < units.length; i++) {
    const [size, suffix] = units[i]
    if (abs >= size) {
      const scaled = Math.round((abs / size) * 10) / 10
      if (scaled >= 1000 && i > 0) {
        const [nextSize, nextSuffix] = units[i - 1]
        return `${sign}${trimDecimal(Math.round((abs / nextSize) * 10) / 10)}${nextSuffix}`
      }
      return `${sign}${trimDecimal(scaled)}${suffix}`
    }
  }
  return `${sign}${Math.round(abs)}`
}
