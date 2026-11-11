/* Draws one scene from scenes.ts. Pure decoration (the stage hides it from assistive tech): every element is
   three boxes deep so placement, idle drift and the visual's own tilt never fight over one transform:
     .hm-el  position (stage.css), enter/leave (transform), parallax (translate)
     .hm-d   idle drift (transform keyframes, paused offscreen and for reduced motion)
     .hm-v   the visual, tilted with the rotate property
   Sizes inside a visual are in --u (1% of the element's width), so a polaroid reads the same at any size. */
import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { AvaGlyph } from '@/ui/NavIcon';
import type { Scene, SceneEl, SceneLink, SubLine, Visual, Who } from './scenes';

export const SceneView = memo(function SceneView({ scene, out, tick }: { scene: Scene; out: boolean; tick: number }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className={`hm-scene hm-scene-${scene.id} ${out ? 'hm-is-out' : 'hm-is-in'}`}>
      {scene.links.length ? <Links id={scene.id} links={scene.links} root={ref} tick={tick} /> : null}
      {scene.els.map((e, i) => <El key={e.key} e={e} i={i} />)}
    </div>
  );
});

/* ---------- one positioned element ---------- */

const AX = [3, -4, 5, -3, 4, -5];
const AY = [-5, 4, -3, 6, -4, 3];
const RA = [0.6, -0.8, 0.5, -0.5, 0.7, -0.6];

function El({ e, i }: { e: SceneEl; i: number }) {
  const d = 10 + ((i * 37) % 7);
  const style = {
    '--fx': e.x,
    '--fy': e.y,
    '--fw': e.w,
    '--ar': e.ar,
    '--rot': `${e.r ?? 0}deg`,
    '--i': Math.min(i, 6),
    '--dd': `${d}s`,
    '--dl': `${-((i * 2.3) % d).toFixed(2)}s`,
    '--ax': `${AX[i % 6]}px`,
    '--ay': `${AY[i % 6]}px`,
    '--ra': `${RA[i % 6]}deg`,
    ...(e.m ? { '--mx': e.m.x, '--my': e.m.y, '--mw': e.m.w, '--mr': `${e.m.r ?? e.r ?? 0}deg` } : {}),
  } as CSSProperties;
  return (
    <div
      className={`hm-el hm-k-${e.v.kind}`}
      data-a={e.a}
      data-z={e.z ?? 0}
      data-tier={e.tier ?? 1}
      data-m={e.m ? '' : undefined}
      data-lift={e.lift ? '' : undefined}
      data-hook={e.hook}
      style={style}
    >
      <div className="hm-d">
        <div className="hm-v">
          <VisualView v={e.v} />
        </div>
      </div>
    </div>
  );
}

const Img = ({ src, className }: { src: string; className?: string }) => (
  <img className={className} src={src} alt="" loading="lazy" decoding="async" draggable={false} />
);

function VisualView({ v }: { v: Visual }): ReactNode {
  switch (v.kind) {
    case 'polaroid': return <Polaroid src={v.src} caption={v.caption} />;
    case 'sticky': return <div className={`hm-sticky hm-sticky-${v.tone}`}><p className="hm-hand">{v.text}</p></div>;
    case 'cursor': return <div className={`hm-cbox hm-cpath-${v.path % 3}`}><Cursor who={v.who} /></div>;
    case 'phone':
      return (
        <div className="hm-phone">
          <Img src={v.src} />
          <span className="hm-phone-h">{v.handle}</span>
          {v.meta ? <span className="hm-phone-meta">{v.meta}</span> : null}
          <div className="hm-phone-c">
            <p>{v.caption}</p>
            {v.cta ? <span className="hm-phone-cta">{v.cta}</span> : null}
          </div>
        </div>
      );
    case 'metric': return <Metric value={v.value} label={v.label} spark={v.spark} />;
    case 'board':
      return (
        <div className="hm-board">
          <div className="hm-board-img"><Img src={v.src} /></div>
          <div className="hm-board-f">
            <span className="hm-board-code">{v.code}</span>
            <span className="hm-board-t">{v.title}</span>
            {v.chosen ? <span className="hm-board-tag">Chosen</span> : null}
          </div>
          {v.cursor ? <div className="hm-board-cur"><Cursor who={v.cursor} /></div> : null}
          {v.like ? (
            <span className="hm-like">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.4-7.5-9.7A4.3 4.3 0 0 1 12 8.1a4.3 4.3 0 0 1 7.5 2.2C19.5 15.6 12 20 12 20z" /></svg>
              {v.like}
            </span>
          ) : null}
        </div>
      );
    case 'frame':
      return (
        <div className={`hm-frame hm-frame-${v.tone}`} data-ratio={v.ratio}>
          <div className="hm-frame-in">
            <Img src={v.src} />
            {v.tag ? <span className="hm-frame-tag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17l9-10" /></svg>{v.tag}</span> : null}
            {v.meta ? <span className="hm-frame-meta">{v.meta}</span> : null}
            {v.label ? <span className="hm-frame-l">{v.label}</span> : null}
          </div>
        </div>
      );
    case 'group': return <Group items={v.items} label={v.label} />;
    case 'wall':
      return (
        <div className="hm-wall">
          <div className="hm-wall-g">
            {v.srcs.map((src, i) => <span key={i} className="hm-wall-c"><Img src={src} /></span>)}
          </div>
        </div>
      );
    case 'subs': return <Subs src={v.src} lines={v.lines} />;
    case 'voice': return <Voice name={v.name} detail={v.detail} langs={v.langs} />;
  }
}

function Polaroid({ src, caption }: { src: string; caption: string }) {
  return (
    <figure className="hm-pol">
      <span className="hm-pol-img"><Img src={src} /></span>
      <figcaption className="hm-hand">{caption}</figcaption>
    </figure>
  );
}

/** A collaborator's pointer: their avatar colours, their first name. */
function Cursor({ who }: { who: Who }) {
  return (
    <span className="hm-cur" style={{ '--cb': who.bg, '--ci': who.ink } as CSSProperties}>
      <svg className="hm-cur-a" viewBox="0 0 18 18" aria-hidden="true"><path d="M2.6 1.8 15.4 7.6 9.4 9.4 6.8 15.6z" /></svg>
      <span className="hm-cur-n">{who.name}</span>
    </span>
  );
}

function Metric({ value, label, spark }: { value: string; label: string; spark: number[] }) {
  const max = Math.max(...spark), min = Math.min(...spark);
  const pts = spark.map((n, i) => `${((i / (spark.length - 1)) * 56 + 2).toFixed(1)},${(22 - ((n - min) / (max - min || 1)) * 18).toFixed(1)}`).join(' ');
  return (
    <div className="hm-metric">
      <svg className="hm-spark" viewBox="0 0 60 24" aria-hidden="true"><polyline points={pts} /></svg>
      <span className="hm-metric-t"><b>{value}</b><small>{label}</small></span>
    </div>
  );
}

/** Three photos AVA put together on a canvas: a dashed lasso in AVA's colour, and its label on the line. */
const GROUP_AT: CSSProperties[] = [
  { left: '4%', top: '19%', '--gr': '-5deg' } as CSSProperties,
  { left: '51%', top: '13%', '--gr': '4deg' } as CSSProperties,
  { left: '25%', top: '49%', '--gr': '2deg' } as CSSProperties,
];
function Group({ items, label }: { items: { src: string; caption: string }[]; label: string }) {
  return (
    <div className="hm-group">
      <svg className="hm-lasso" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M9 8C30 2 68 3 91 9c6 20 6 58 0 82-24 6-58 6-82 0C3 70 2 30 9 8z" vectorEffect="non-scaling-stroke" />
      </svg>
      {items.slice(0, 3).map((it, i) => (
        <div key={it.src} className="hm-gp" style={GROUP_AT[i]}><Polaroid src={it.src} caption={it.caption} /></div>
      ))}
      <span className="hm-ava-chip">
        <AvaGlyph size={13} />
        <b className="hm-ava-w">AVA</b>
        <span>grouped {Math.min(items.length, 3)} · ‘{label}’</span>
      </span>
    </div>
  );
}

/** The same frame three times, offset like a fanned deck, so each language's subtitle shows. Back to front. */
function Subs({ src, lines }: { src: string; lines: SubLine[] }) {
  const n = lines.length;
  return (
    <div className="hm-subs">
      {lines.map((l, k) => (
        <div key={l.lang} className="hm-sub" style={{ '--k': n - 1 - k } as CSSProperties} data-front={k === n - 1 ? '' : undefined}>
          <div className="hm-sub-f">
            <Img src={src} />
            <p className="hm-sub-t"><span className="hm-sub-lang">{l.lang}</span>{l.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The Library voice that dubs the cut: its name, a take's shape, and the languages it speaks. */
const VOICE_BARS = Array.from({ length: 34 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.23)));
function Voice({ name, detail, langs }: { name: string; detail: string; langs: string[] }) {
  return (
    <div className="hm-voice">
      <div className="hm-voice-h">
        <span className="hm-voice-ic" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M4 12h1.5M7.5 8.5v7M11 5.5v13M14.5 8v8M18 10v4M20 12h.01" /></svg>
        </span>
        <span className="hm-voice-n"><b>{name}</b><small>{detail}</small></span>
      </div>
      <svg className="hm-voice-w" viewBox="0 0 136 24" preserveAspectRatio="none" aria-hidden="true">
        {VOICE_BARS.map((a, i) => <rect key={i} x={i * 4} y={12 - a * 11} width="2" height={a * 22} rx="1" />)}
      </svg>
      <div className="hm-voice-l">
        {langs.map((l, i) => <span key={l} data-on={i > 0 ? '' : undefined}>{l}</span>)}
      </div>
    </div>
  );
}

/* ---------- lines between elements, from their measured boxes ---------- */

type Drawn = { key: string; d: string; kind: SceneLink['kind']; label?: { x: number; y: number; text: string } };
type Box = { x: number; y: number; w: number; h: number };

function Links({ id, links, root, tick }: { id: string; links: SceneLink[]; root: RefObject<HTMLDivElement | null>; tick: number }) {
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const sig = links.map((l) => `${l.from}>${l.to}:${l.label ?? ''}`).join('|');

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // offset* ignore transforms, so drift, parallax and the enter animation never skew the measurement
    const box = (hook: string): Box | null => {
      const n = el.querySelector<HTMLElement>(`[data-hook="${hook}"]`);
      if (!n || !n.offsetParent || !n.offsetWidth) return null;
      return { x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight };
    };
    const next: Drawn[] = [];
    links.forEach((l) => {
      const a = box(l.from), b = box(l.to);
      if (!a || !b) return;
      if (l.kind === 'thread') {
        // from the winner's centre, up and over the question, down into each variant (ends hide under the cards)
        const x0 = a.x + a.w / 2, y0 = a.y + a.h * 0.35;
        const x1 = b.x + b.w / 2, y1 = Math.max(b.y + b.h * 0.4, 16);
        const top = Math.max(6, Math.min(y0, y1) * 0.12);
        next.push({ key: `${l.from}-${l.to}`, kind: 'thread', d: `M${x0} ${y0}C${x0} ${top} ${x1} ${top} ${x1} ${y1}` });
        return;
      }
      // a hand-drawn arrow from the right of one element to the left of the other, arching above
      const visTop = (r: Box) => Math.max(r.y, 0);
      const sx = a.x + a.w + 10, sy = visTop(a) + (a.y + a.h - visTop(a)) * 0.3;
      const ex = b.x - 12, ey = visTop(b) + (b.y + b.h - visTop(b)) * 0.45;
      if (ex - sx < 40) return;
      const lift = Math.min(sy, ey) - Math.max(28, (ex - sx) * 0.16);
      const c1x = sx + (ex - sx) * 0.3, c2x = sx + (ex - sx) * 0.72;
      const cy = Math.max(-8, lift);
      const mx = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * ex;
      const my = 0.125 * sy + 0.75 * cy + 0.125 * ey;
      next.push({
        key: `${l.from}-${l.to}`, kind: 'arrow',
        d: `M${sx} ${sy}C${c1x} ${cy} ${c2x} ${cy + 6} ${ex} ${ey}`,
        label: l.label ? { x: mx, y: my < 30 ? my + 22 : my - 10, text: l.label } : undefined,
      });
    });
    setDrawn((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, tick, root]);

  if (!drawn.length) return null;
  return (
    <svg className="hm-links" aria-hidden="true">
      <defs>
        <marker id={`hm-ah-${id}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M1 1.5 8 5 1 8.5" />
        </marker>
      </defs>
      {drawn.map((l) => (
        <g key={l.key} className={`hm-link hm-link-${l.kind}`}>
          <path d={l.d} markerEnd={l.kind === 'arrow' ? `url(#hm-ah-${id})` : undefined} />
          {l.label ? <text x={l.label.x} y={l.label.y} textAnchor="middle" className="hm-hand">{l.label.text}</text> : null}
        </g>
      ))}
    </svg>
  );
}
