/* The small charts inside a widget, drawn by hand (no library): one value a day.

   Counts are columns that grow from one baseline: thin, at most 24px, the data end rounded by 4px and the baseline
   end square, with air between them. Rates (ROAS, CTR, cost per result) are not sums, so they are a 2px line with a
   soft wash under it and a ringed dot on the day in question. Past days recede in one grey; today wears the accent;
   the day under the pointer (or the arrow keys) is lit, and the widget's own figures say that day's value, so no
   value is read from a tooltip alone. Two measures never share a plot: each gets its own chart on the same days. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { METRICS, type MetricId } from '@/data/metrics';

export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.floor(el.getBoundingClientRect().width));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** a column with its data end rounded and its baseline end square */
const column = (x: number, y: number, w: number, base: number) => {
  const r = Math.max(0, Math.min(4, w / 2, base - y));
  return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${base}Z`;
};

export function DayChart({ id, values, active, onActive, height, labels, name, line }: {
  /** a count drawn as a line: asked for when the trend matters more than each day */
  line?: boolean;
  id: MetricId;
  values: number[];
  /** the day in question: under the pointer, or reached with the arrow keys */
  active: number | null;
  onActive: (i: number | null) => void;
  height: number;
  /** a letter under each day (the x axis), when there is room for it */
  labels?: string[];
  /** what a screen reader hears for the picture; the figures beside it and the table carry the values */
  name: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const n = values.length;
  const axis = labels && width / n >= 11 ? 16 : 0;
  const plot = height - axis;
  const band = n ? width / n : 0;
  const counts = METRICS[id].sum && !line;
  const today = n - 1;

  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Escape') { onActive(null); return; }
    const at = active ?? today;
    onActive(e.key === 'Home' ? 0 : e.key === 'End' ? today : Math.max(0, Math.min(today, at + (e.key === 'ArrowLeft' ? -1 : 1))));
  };

  let marks = null;
  if (width > 0 && n) {
    if (counts) {
      const max = Math.max(1, ...values);
      const bw = Math.max(2, Math.min(24, band - 2, Math.round(band * 0.56)));
      marks = values.map((v, i) => {
        const h = v > 0 ? Math.max(2, (v / max) * (plot - 3)) : 0;
        const x = i * band + (band - bw) / 2;
        return h ? <path key={i} className={`wg-col${i === active ? ' is-on' : i === today ? ' is-now' : ''}`} style={{ animationDelay: `${Math.min(i * (360 / n), 360).toFixed(0)}ms` }} d={column(Math.round(x * 2) / 2, plot - h, bw, plot)} /> : null;
      });
    } else {
      const lo = Math.min(...values), hi = Math.max(...values);
      const pad = (hi - lo || 1) * 0.28;
      const y = (v: number) => 6 + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (plot - 12);
      const x = (i: number) => i * band + band / 2;
      const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
      const at = active ?? today;
      marks = (
        <>
          <path className="wg-wash" d={`${path}L${x(today).toFixed(1)} ${plot}L${x(0).toFixed(1)} ${plot}Z`} />
          <path className="wg-line" d={path} pathLength={1} />
          {active !== null ? <line className="wg-cross" x1={x(active)} x2={x(active)} y1={2} y2={plot} /> : null}
          <circle className={`wg-dot${active !== null ? ' is-on' : ''}`} cx={x(at)} cy={y(values[at])} r={4} />
        </>
      );
    }
  }

  return (
    <div
      ref={box} className="wg-chart" style={{ height }} tabIndex={0} role="img" aria-label={`${name}. Arrow keys read it day by day.`}
      onKeyDown={key} onBlur={() => onActive(null)} onPointerLeave={() => onActive(null)}
    >
      {width > 0 ? (
        <svg width={width} height={height} aria-hidden="true">
          <line className="wg-base" x1={0} x2={width} y1={plot - 0.5} y2={plot - 0.5} />
          {marks}
          {axis && labels ? labels.map((l, i) => <text key={i} className={`wg-tick${i === active ? ' is-on' : ''}`} x={i * band + band / 2} y={height - 3} textAnchor="middle">{l}</text>) : null}
          {/* the whole band of a day is its target, not the few pixels of its mark */}
          {values.map((_, i) => <rect key={i} className="wg-hit" x={i * band} y={0} width={band} height={height} onPointerMove={() => { if (active !== i) onActive(i); }} />)}
        </svg>
      ) : null}
    </div>
  );
}

/** One whole split into its parts in order (a board's columns): thin, fully rounded, a gap of surface between parts,
    no text on it; the list beside it carries each part's name and amount. A part at zero draws nothing. */
export function Parts({ parts, name }: { parts: { key: string; label: string; n: number; color: string }[]; name: string }) {
  const total = parts.reduce((a, p) => a + p.n, 0);
  const said = parts.map((p) => `${p.label} ${p.n}`).join(', ');
  return (
    <div className="wg-parts" role="img" aria-label={`${name}: ${total ? said : 'nothing on it yet'}`}>
      {total ? parts.filter((p) => p.n > 0).map((p) => (
        <span key={p.key} className="wg-part" style={{ flexGrow: p.n, background: p.color }} title={`${p.label}: ${p.n} of ${total} (${Math.round((p.n / total) * 100)}%)`} />
      )) : <span className="wg-part is-none" />}
    </div>
  );
}

/** the stages of a board, first to last, on one neutral ramp (validated as an ordinal ramp on this surface for up to
    six steps: one hue, even lightness steps, the dimmest step still 2.7:1 against the card) */
export const stageColor = (i: number, n: number) => `color-mix(in oklab, #ededf5 ${n > 1 ? Math.round((Math.min(i, n - 1) / (n - 1)) * 100) : 100}%, #5c5c64)`;
