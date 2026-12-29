/* The numbers Home's widgets and AVA's answers show: what the studio delivered each day, what came back as
   comments, and what the ad account did.

   DEMO ONLY: there is no backend and no ad connection in this prototype, so every series is a sample. It is the same
   sample wherever it is read (a widget and AVA's answer always agree), it moves with the calendar, and weekends are
   quiet, so the pictures look like a studio's real fortnight. */

export type MetricId = 'delivered' | 'renders' | 'comments' | 'resolved' | 'approved' | 'tasks' | 'spend' | 'roas' | 'ctr' | 'cpa';
export type MetricUnit = 'count' | 'usd' | 'x' | 'pct';
export interface Metric {
  id: MetricId;
  label: string;
  /** the words after the number in a sentence: "27 videos delivered" */
  noun: string;
  group: 'Production' | 'Review' | 'Ad account';
  unit: MetricUnit;
  /** a total over the period (counts, spend) or its average (rates) */
  sum: boolean;
  base: number;
  swing: number;
  /** how much of a weekday a weekend day is */
  weekend: number;
  /** lower is better (a cost) */
  lowGood?: boolean;
  /** more or fewer is neither good nor bad by itself (comments, spend): the change is shown without a verdict */
  plain?: boolean;
}

export const METRICS: Record<MetricId, Metric> = {
  delivered: { id: 'delivered', label: 'Videos delivered', noun: 'videos delivered', group: 'Production', unit: 'count', sum: true, base: 4.6, swing: 2.6, weekend: 0.2 },
  renders: { id: 'renders', label: 'Renders made', noun: 'renders made', group: 'Production', unit: 'count', sum: true, base: 9, swing: 4.5, weekend: 0.25 },
  tasks: { id: 'tasks', label: 'Tasks done', noun: 'tasks done', group: 'Production', unit: 'count', sum: true, base: 6.5, swing: 3, weekend: 0.15 },
  comments: { id: 'comments', label: 'Comments received', noun: 'comments received', group: 'Review', unit: 'count', sum: true, base: 11, swing: 6, weekend: 0.3, plain: true },
  resolved: { id: 'resolved', label: 'Comments resolved', noun: 'comments resolved', group: 'Review', unit: 'count', sum: true, base: 9.5, swing: 5, weekend: 0.2 },
  approved: { id: 'approved', label: 'Videos approved', noun: 'videos approved', group: 'Review', unit: 'count', sum: true, base: 2.2, swing: 1.6, weekend: 0.1 },
  spend: { id: 'spend', label: 'Ad spend', noun: 'spent on ads', group: 'Ad account', unit: 'usd', sum: true, base: 690, swing: 170, weekend: 1.15, plain: true },
  roas: { id: 'roas', label: 'ROAS', noun: 'return on ad spend', group: 'Ad account', unit: 'x', sum: false, base: 2.9, swing: 0.55, weekend: 1.05 },
  ctr: { id: 'ctr', label: 'CTR', noun: 'click-through rate', group: 'Ad account', unit: 'pct', sum: false, base: 1.62, swing: 0.28, weekend: 1.04 },
  cpa: { id: 'cpa', label: 'Cost per result', noun: 'cost per result', group: 'Ad account', unit: 'usd', sum: false, base: 18.4, swing: 3.2, weekend: 0.97, lowGood: true },
};
export const METRIC_IDS = Object.keys(METRICS) as MetricId[];

const DAY = 86_400_000;
/** today as a whole number of local days */
const dayOrdinal = (now = Date.now()) => Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / DAY);
function rand(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** one value a day for the last `days` days, the last one being today; `back` shifts the window into the past */
export function series(id: MetricId, days: number, ws = 'greenlight', back = 0): number[] {
  const m = METRICS[id];
  const today = dayOrdinal() - back;
  const out: number[] = [];
  for (let k = days - 1; k >= 0; k--) {
    const d = today - k;
    const dow = new Date(d * DAY).getUTCDay();
    const quiet = dow === 0 || dow === 6 ? m.weekend : 1;
    // a slow tide under the daily noise, so a fortnight has a shape
    const tide = Math.sin(d / 3.1 + rand(`${ws}:${id}`) * 6) * 0.35;
    const v = (m.base + m.swing * ((rand(`${ws}:${id}:${d}`) - 0.5) * 2 * 0.75 + tide)) * quiet;
    out.push(m.unit === 'count' ? Math.max(0, Math.round(v)) : Math.max(0, Math.round(v * 100) / 100));
  }
  return out;
}

/** the one number a period comes to: its total, or its average for a rate */
export function figure(id: MetricId, values: number[]): number {
  if (!values.length) return 0;
  const sum = values.reduce((a, b) => a + b, 0);
  return METRICS[id].sum ? sum : sum / values.length;
}

/** how this period stands against the one before it, as a fraction (0.12 = up 12%) */
export function change(id: MetricId, days: number, ws?: string): number {
  const now = figure(id, series(id, days, ws));
  const before = figure(id, series(id, days, ws, days));
  return before ? (now - before) / before : 0;
}

export function fmtMetric(id: MetricId, v: number): string {
  const u = METRICS[id].unit;
  if (u === 'usd') return v >= 1000 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(v < 100 && !Number.isInteger(v) ? 2 : 0)}`;
  if (u === 'x') return `${v.toFixed(1)}×`;
  if (u === 'pct') return `${v.toFixed(2)}%`;
  return Math.round(v).toLocaleString('en-US');
}
export const fmtChange = (c: number): string => `${c >= 0 ? '+' : '−'}${Math.abs(Math.round(c * 100))}%`;

/** the last `days` days as short labels: "M", "T", … with today last */
export function dayLabels(days: number): string[] {
  const today = dayOrdinal();
  return Array.from({ length: days }, (_, i) => 'SMTWTFS'[new Date((today - (days - 1 - i)) * DAY).getUTCDay()]);
}

/** a period's total shared out between people, the same way every time it is asked */
export function shareOut(total: number, ids: string[], seed: string): Record<string, number> {
  const w = ids.map((id) => 0.6 + rand(`${seed}:${id}`));
  const all = w.reduce((a, b) => a + b, 0);
  const out: Record<string, number> = {};
  let left = total;
  ids.forEach((id, i) => { const n = i === ids.length - 1 ? left : Math.min(left, Math.round((total * w[i]) / all)); out[id] = n; left -= n; });
  return out;
}

/** A count over a period, split among people: who made how much of it. The same sample wherever it is read, and
    the parts always add up to the period's figure. */
export function byPerson(id: MetricId, days: number, ws: string, people: string[]): number[] {
  const total = Math.round(figure(id, series(id, days, ws)));
  if (!people.length) return [];
  const w = people.map((p) => 0.35 + rand(`${ws}:${id}:${p}`));
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (x / sum) * total);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r).forEach(({ i }) => { if (left > 0) { out[i]++; left--; } });
  return out;
}
