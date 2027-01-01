import { formatTime } from './theme'

export interface Limit { left: number; reset: number | null }
export interface Plan { name: string; five: Limit | null; week: Limit | null; read: number | null }
export interface Snapshot { plans: Plan[]; fetched: number }

// Match the plan, never the position in the gateway's rotation.
export function snapshot(rows: any[]): Snapshot {
  const plans = ['Plus', 'Team'].map(name => {
    const matches = rows.filter(r => r?.provider === 'codex' && String(r.plan).toLowerCase() === name.toLowerCase())
    const row = matches.length === 1 ? matches[0] : null
    const windows = Array.isArray(row?.windows) ? row.windows : []
    function limit(kind: string, seconds: number): Limit | null {
      const w = windows.find((v: any) => v?.trayKind === kind) ||
        windows.find((v: any) => !v?.trayKind && (v?.period === seconds || v?.name === (kind === '5h' ? '5 hours' : '7 days')))
      if (!Number.isFinite(w?.used) || w.used < 0 || w.used > 100) return null
      return { left: Math.round(100 - w.used), reset: Date.parse(w.resetsAt) || null }
    }
    return { name, five: limit('5h', 18000), week: limit('7d', 604800), read: Date.parse(row?.readAt) || null }
  })
  return { plans, fetched: Date.now() }
}

export function valid(w: Limit | null, now: number) {
  return w && (!w.reset || w.reset > now) ? w : null
}
export function resetLabel(w: Limit | null, short: boolean, now: number) {
  if (!w?.reset) return '—'
  if (w.reset <= now) return '待更新'
  const d = new Date(w.reset), today = new Date(now), tomorrow = new Date(now)
  tomorrow.setDate(today.getDate() + 1)
  let day = `${d.getMonth()+1}/${d.getDate()}`
  if (short && d.toDateString() === today.toDateString()) day = '今天'
  if (short && d.toDateString() === tomorrow.toDateString()) day = '明天'
  return `${day} ${formatTime(w.reset)}`
}
