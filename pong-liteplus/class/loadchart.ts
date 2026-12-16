// ============================================================================
// Pure transforms: Lite-Plus load history -> chart marks + summaries.
// S: Single Purpose — turns raw LoadRecord[] into renderable series, no I/O.
// U: Unidirectional — LoadRecord[] in, plain view models out.
// ============================================================================
import type { LoadRecord, LoadType } from "./types";

/** One point on a single-series line chart. label = sample time. */
export type LoadMark = {
  label: Date;
  value: number;
  category: string;
};

/** Definition of a single historical metric chart. */
export type LoadChartSpec = {
  type: LoadType;
  title: string;
  /** Y-axis unit suffix for the current/peak summary, e.g. "%". */
  unit: string;
  /** Whether the series can exceed 100 (false => clamp axis to 0..100). */
  percent: boolean;
};

/** The six metrics Lite-Plus charts on its server-detail page. */
export const LOAD_CHARTS: LoadChartSpec[] = [
  { type: "cpu", title: "CPU 使用率", unit: "%", percent: true },
  { type: "ram", title: "内存使用率", unit: "%", percent: true },
  { type: "disk", title: "磁盘使用率", unit: "%", percent: true },
  { type: "network", title: "网络速率", unit: "", percent: false },
  { type: "connections", title: "连接数", unit: "", percent: false },
  { type: "process", title: "进程数", unit: "", percent: false },
];

function toDate(iso: string): Date | null {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Convert load records into one or more line series depending on the metric.
 * - cpu/ram/disk -> single % series
 * - network -> two series (上行/下行 bytes/s)
 * - connections -> two series (TCP/UDP)
 * - process -> single count series
 * Records are sorted chronologically; invalid timestamps are dropped.
 */
export function buildLoadMarks(
  type: LoadType,
  records: LoadRecord[],
  totals?: { ramTotal?: number; diskTotal?: number },
): LoadMark[] {
  const sorted = records
    .map((r) => ({ r, d: toDate(r.time) }))
    .filter((x): x is { r: LoadRecord; d: Date } => x.d != null)
    .sort((a, b) => a.d.getTime() - b.d.getTime());

  const marks: LoadMark[] = [];
  for (const { r, d } of sorted) {
    switch (type) {
      case "cpu":
        if (r.cpu != null) marks.push({ label: d, value: clampPct(r.cpu), category: "CPU" });
        break;
      case "ram": {
        // Lite-Plus's load records currently carry ram_total = 0; fall back to
        // the node's static mem_total from /api/nodes.
        const total = r.ram_total && r.ram_total > 0 ? r.ram_total : totals?.ramTotal;
        const v = r.ram_percent ?? pct(r.ram, total);
        if (v != null) marks.push({ label: d, value: clampPct(v), category: "内存" });
        break;
      }
      case "disk": {
        const total = r.disk_total && r.disk_total > 0 ? r.disk_total : totals?.diskTotal;
        const v = r.disk_percent ?? pct(r.disk, total);
        if (v != null) marks.push({ label: d, value: clampPct(v), category: "磁盘" });
        break;
      }
      case "network":
        if (r.net_out != null) marks.push({ label: d, value: r.net_out, category: "上行" });
        if (r.net_in != null) marks.push({ label: d, value: r.net_in, category: "下行" });
        break;
      case "connections": {
        const tcp = r.connections_tcp ?? (r.connections != null && r.connections_udp != null
          ? r.connections - r.connections_udp
          : r.connections);
        if (tcp != null) marks.push({ label: d, value: tcp, category: "TCP" });
        if (r.connections_udp != null) marks.push({ label: d, value: r.connections_udp, category: "UDP" });
        break;
      }
      case "process":
        if (r.process != null) marks.push({ label: d, value: r.process, category: "进程" });
        break;
    }
  }
  return marks;
}

/** Summary stats per category for the chart caption (current / peak). */
export type LoadSummary = {
  category: string;
  last: number;
  max: number;
};

export function buildLoadSummaries(marks: LoadMark[]): LoadSummary[] {
  const byCat: Record<string, LoadMark[]> = {};
  for (const m of marks) (byCat[m.category] ||= []).push(m);
  return Object.keys(byCat).map((category) => {
    const series = byCat[category];
    const last = series[series.length - 1].value;
    const max = series.reduce((mx, m) => Math.max(mx, m.value), -Infinity);
    return { category, last, max };
  });
}

function pct(used?: number, total?: number): number | null {
  if (used == null || !total || total <= 0) return null;
  return (used / total) * 100;
}

function clampPct(v: number): number {
  if (isNaN(v)) return 0;
  return v < 0 ? 0 : v > 100 ? 100 : v;
}
