/* The dial: everything AVA knows at a level, as one object (prefix dl-).

   Six arcs, one for each area, clockwise from the top. Along an arc time runs clockwise, and a mark's length is how
   much was learned in its stretch of days; the newest marks, at an arc's end, are AVA's pink. The pointer over the
   ring reads it like a tuner: the middle says the strongest line behind the mark it is on. A press opens that area.
   It never shows a number that has to be decoded: the words around it are the six areas, and the middle is always a
   sentence. The same dial stands small beside whatever is open, and lights the marks an answer of AVA's drew on. */
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { fmtAgo, sel, useAppState } from '@/data/store';
import type { Fact } from '@/data/knowledge';
import { SLOTS, type AreaId, type Dial as DialData, type DialTick } from '@/data/memory';
import { sourceTitle } from './kit';

const C = 300, R0 = 184, LMAX = 56, LMIN = 5, ARC = 54;
const centre = (a: number) => -90 + a * 60;
const angleOf = (a: number, i: number) => centre(a) - ARC / 2 + ((i + 0.5) * ARC) / SLOTS;
const norm = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export interface DialProps {
  data: DialData;
  /** small, beside what is open: it names where one is, and still takes a press */
  docked?: boolean;
  /** the area that stands open */
  area?: AreaId | null;
  /** what the middle says at rest when docked (the open thing's name) */
  title?: string;
  /** lines AVA is drawing on: their marks light */
  lit?: Set<string> | null;
  /** sources whose marks light (origins, or "written") */
  from?: string[] | null;
  onArea: (id: AreaId, focus?: string) => void;
  onRest?: () => void;
  onNew?: () => void;
}

export function Dial({ data, docked, area, title, lit, from, onArea, onRest, onNew }: DialProps) {
  const s = useAppState();
  const box = useRef<HTMLDivElement | null>(null);
  const [hot, setHot] = useState<{ a: number; i: number } | null>(null);
  const max = Math.max(1, data.max);
  const len = (k: DialTick) => (k.n ? LMIN + (LMAX - LMIN) * Math.sqrt(k.n / max) : 1.6);

  /* which mark the pointer is on: the ring is read by angle, so a mark never has to be hit exactly */
  const find = (e: PointerEvent): { a: number; i: number } | null => {
    const el = box.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const k = 600 / r.width;
    const x = (e.clientX - r.left) * k - C, y = (e.clientY - r.top) * k - C;
    const d = Math.hypot(x, y);
    if (d < R0 - 34 || d > R0 + LMAX + 14) return null;
    const ang = (Math.atan2(y, x) * 180) / Math.PI;
    let a = 0, best = 999;
    for (let j = 0; j < 6; j++) { const dd = Math.abs(norm(ang - centre(j))); if (dd < best) { best = dd; a = j; } }
    const off = norm(ang - centre(a)) + ARC / 2;
    let i = Math.max(0, Math.min(SLOTS - 1, Math.floor((off / ARC) * SLOTS)));
    const ticks = data.arcs[a].ticks;
    if (!ticks[i].n) {
      // an empty stretch reads as the nearest one that holds something
      for (let step = 1; step < SLOTS; step++) {
        if (ticks[i + step]?.n) { i += step; break; }
        if (ticks[i - step]?.n) { i -= step; break; }
      }
    }
    return { a, i };
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const h = find(e);
    setHot((cur) => (cur?.a === h?.a && cur?.i === h?.i ? cur : h));
  };
  const press = (e: PointerEvent) => {
    const h = find(e);
    if (!h) return;
    const arc = data.arcs[h.a];
    onArea(arc.area.id, e.pointerType === 'touch' ? undefined : arc.ticks[h.i].lead?.id);
  };

  // over an area's name the middle reads the area's own statement (no mark is singled out: i is -1)
  const hotTick = hot && hot.i >= 0 ? data.arcs[hot.a].ticks[hot.i] : null;
  const read: Fact | undefined = hot ? hotTick?.lead ?? data.arcs[hot.a].lead : undefined;
  const who = read?.src.who ? sel.person(s, read.src.who) : null;
  const marked = !!lit?.size || !!from?.length;

  const ticks = useMemo(() => data.arcs.map((arc, a) => arc.ticks.map((k, i) => {
    const l = len(k);
    const own = k.n ? l * (k.own / k.n) : l;
    return { k, a, i, l, own, th: angleOf(a, i) };
  })), [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`dl${docked ? ' is-docked' : ''}${marked ? ' is-marked' : ''}${lit?.size ? ' is-lit' : from?.length ? ' is-from' : ''}${hot ? ' is-hot' : ''}`} data-area={area ?? undefined}>
      <div
        ref={box} className="dl-ring"
        onPointerMove={move} onPointerLeave={() => setHot(null)}
        onPointerUp={press}
      >
        <svg viewBox="0 0 600 600" aria-hidden="true">
          {ticks.map((arc, a) => (
            <g key={a} className={`dl-arc${area && data.arcs[a].area.id !== area ? ' is-away' : ''}${hot?.a === a ? ' is-near' : ''}`}>
              {arc.map(({ k, i, l, own, th }) => {
                const near = hot && hot.a === a && hot.i >= 0 ? Math.max(0, 1 - Math.abs(i - hot.i) / 5) : 0;
                const on = marked && ((lit?.size ? k.ids.some((id) => lit.has(id)) : false) || (from?.length ? from.some((o) => k.from.has(o)) : false));
                return (
                  <g key={i} transform={`rotate(${th.toFixed(2)} ${C} ${C})`}>
                    <g className="dl-in" style={{ '--k': a * SLOTS + i } as CSSProperties}>
                      <g className={`dl-t${k.fresh ? ' is-fresh' : ''}${k.n ? '' : ' is-none'}${on ? ' is-on' : ''}${hot && hot.a === a && hot.i === i ? ' is-at' : ''}`} style={near ? ({ '--b': near.toFixed(3) } as CSSProperties) : undefined}>
                        <line x1={C + R0} y1={C} x2={C + R0 + own} y2={C} className="dl-own" />
                        {k.n && own < l - 0.5 ? <line x1={C + R0 + own + 2.4} y1={C} x2={C + R0 + l} y2={C} className="dl-far" /> : null}
                      </g>
                    </g>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
      </div>
      {data.arcs.map((arc, a) => {
        const th = (centre(a) * Math.PI) / 180;
        const R = (R0 + LMAX + 30) / 6; // in percent of the box
        return (
          <button
            key={arc.area.id} type="button" className={`dl-lab${hot?.a === a ? ' is-near' : ''}${area === arc.area.id ? ' is-on' : ''}`} data-area={arc.area.id}
            style={{ left: `${50 + R * Math.cos(th)}%`, top: `${50 + R * Math.sin(th)}%` }}
            onClick={() => onArea(arc.area.id)}
            onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHot({ a, i: -1 }); }}
            onPointerLeave={() => setHot(null)}
          >
            {arc.area.name}
          </button>
        );
      })}
      <div className="dl-mid">
        {read && !docked ? (
          <div className="dl-read">
            <span className="dl-k">{data.arcs[hot!.a].area.name}</span>
            <p>{read.text}</p>
            <span className="dl-src">{who?.short ?? sourceTitle(s, read)}{read.at ? ` · ${fmtAgo(read.at)}` : ''}</span>
          </div>
        ) : docked ? (
          <button type="button" className="dl-name" onClick={onRest} aria-label="Back to Memory">{hot ? data.arcs[hot.a].area.name : title}</button>
        ) : (
          <div className="dl-rest">
            {data.head ? <p className="dl-head">{data.head.text}</p> : null}
            {data.week > 0 && onNew ? <button type="button" className="dl-new" onClick={onNew}><i aria-hidden="true" />{data.week.toLocaleString('en-US')} new this week</button> : null}
          </div>
        )}
      </div>
    </div>
  );
}
