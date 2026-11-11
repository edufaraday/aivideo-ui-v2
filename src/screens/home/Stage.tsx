/* The stage: "Would you like to" + a hand-lettered idea, the one composer on top, the five idea dots under it, and
   behind it all a composed scene for each idea, made from the workspace's own work.

   - The idea cycles every 7 s. It pauses while the pointer is on the question or composer, while the composer is in
     use, when the stage is scrolled away or the tab is hidden, and stops once someone picks an idea (/?intent=ad).
     Reduced motion: no cycling, no drift, no parallax.
   - The scene never sits behind the words: the text block's box is measured into --safe-top/--safe-bot and
     stage.css keeps every element outside it.
   - Phones: swipe sideways anywhere on the stage to change the idea. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { useAppState } from '@/data/store';
import { setQuery, useLocation } from '@/app/router';
import { INTENTS } from './intents';
import { Composer } from './Composer';
import { buildScene, sceneSources, type Scene } from './scenes';
import { SceneView } from './SceneView';
import './stage.css';

const SWAP_MS = 340; // outgoing scene and headline stay this long, then unmount
const NARROW = 880; // stage width at which the scene switches to its narrow composition (matches stage.css)
const PHONE = 640; // stage width at which the headline uses phone sizes

function useMedia(q: string) {
  const [on, setOn] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false));
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return on;
}

/** pictures already asked for, so warming the next scene never repeats work */
const warmed = new Set<string>();
function warm(src: string) {
  if (warmed.has(src)) return;
  warmed.add(src);
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
}

const clamp1 = (n: number) => Math.max(-1, Math.min(1, n));

type Fit = { sizes: number[]; lines: number[]; box: number };

export function Stage({ composerRef }: { composerRef: RefObject<HTMLTextAreaElement | null> }) {
  const s = useAppState();
  const { query } = useLocation();
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const finePointer = useMedia('(hover: hover) and (pointer: fine)');
  const stageRef = useRef<HTMLElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const scenesRef = useRef<HTMLDivElement>(null);

  /* ---------- which idea ---------- */
  const chosen = INTENTS.findIndex((i) => i.id === query.get('intent'));
  const [auto, setAuto] = useState(0);
  useEffect(() => { if (chosen >= 0) setAuto(chosen); }, [chosen]);
  const index = chosen >= 0 ? chosen : auto;
  const intent = INTENTS[index];

  const [hover, setHover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inView, setInView] = useState(true);
  const [shown, setShown] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  const cycling = chosen < 0 && !reduced;
  const running = cycling && !hover && !busy && inView && shown;
  const still = !inView || !shown;

  // keep the outgoing idea for one transition (derived during render, so the old scene never blinks out)
  const [current, setCurrent] = useState(index);
  const [outgoing, setOutgoing] = useState<number | null>(null);
  if (current !== index) {
    setOutgoing(current);
    setCurrent(index);
  }
  useEffect(() => {
    if (outgoing === null) return;
    const t = window.setTimeout(() => setOutgoing(null), SWAP_MS);
    return () => window.clearTimeout(t);
  }, [outgoing, current]);

  const choose = useCallback((i: number) => {
    const n = INTENTS.length;
    setQuery({ intent: INTENTS[((i % n) + n) % n].id });
  }, []);
  const step = useCallback((dir: 1 | -1) => choose(index + dir), [choose, index]);
  const onSetBusy = useCallback((b: boolean) => setBusy(b), []);

  // sidebar "New" lands here with ?new=1: focus the composer, then tidy the URL
  const isNew = query.get('new');
  useEffect(() => {
    if (!isNew) return;
    composerRef.current?.focus();
    setQuery({ new: null });
  }, [isNew, composerRef]);

  /* ---------- scenes ---------- */
  // A scene keeps its object identity while its content is the same, so a store change that doesn't touch the
  // workspace's media (an AVA reply, a note elsewhere) never re-renders the scene's tree.
  const sceneCache = useRef(new Map<string, { sig: string; scene: Scene }>());
  const scenes = useMemo(() => {
    const ids = outgoing !== null && outgoing !== current ? [outgoing, current] : [current];
    return ids.map((i) => {
      const fresh = buildScene(s, INTENTS[i].id);
      const sig = JSON.stringify(fresh);
      const hit = sceneCache.current.get(fresh.id);
      const scene = hit && hit.sig === sig ? hit.scene : fresh;
      if (scene === fresh) sceneCache.current.set(fresh.id, { sig, scene });
      return { scene, out: i !== current };
    });
  }, [s, outgoing, current]);

  // warm the next idea's pictures so its scene arrives with its images, not as empty frames. A passive effect runs
  // after the layout effect below has measured the stage, so a phone only fetches what its narrow scene shows.
  const compactRef = useRef(false);
  const warmNext = cycling ? (index + 1) % INTENTS.length : -1;
  useEffect(() => {
    if (warmNext < 0) return;
    sceneSources(buildScene(s, INTENTS[warmNext].id), compactRef.current).forEach(warm);
  }, [s, warmNext]);

  /* ---------- measure: headline sizes per idea, the text block's box, compact or not ---------- */
  const [fit, setFit] = useState<Fit | null>(null);
  const [tick, setTick] = useState(0);
  const rectRef = useRef<DOMRect | null>(null);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const center = centerRef.current;
    const meas = measureRef.current;
    if (!stage || !center || !meas) return;
    let alive = true;
    let last = '';
    const run = () => {
      if (!alive) return;
      const phone = stage.clientWidth <= PHONE;
      compactRef.current = stage.clientWidth <= NARROW;
      rectRef.current = null;

      // every idea on one line at the size of the longest one that fits; short ones may grow a little (up to 1.3×)
      // so they still feel like a poster. Long ones on a narrow stage take two lines.
      const col = center.clientWidth;
      const MAX = phone ? 88 : 132;
      const MIN = phone ? 50 : 64;
      const MAX2 = phone ? 68 : 96;
      const ones: number[] = [];
      const words: number[] = [];
      let ok = col > 0;
      INTENTS.forEach((_, i) => {
        const line = meas.querySelector<HTMLElement>(`[data-l="${i}"]`)?.getBoundingClientRect().width ?? 0;
        let word = 1;
        meas.querySelectorAll<HTMLElement>(`[data-w="${i}"]`).forEach((n) => { word = Math.max(word, n.getBoundingClientRect().width); });
        if (!line) ok = false;
        ones[i] = line ? (col * 0.95 * 100) / line : 0;
        words[i] = line ? (col * 0.95 * 100 * 1.7) / line : 0;
        words[i] = Math.min(words[i], (col * 0.95 * 100) / word);
      });
      const singles = ones.filter((o) => o >= MIN);
      const floor = singles.length ? Math.min(...singles) : MIN;
      const sizes: number[] = [];
      const lines: number[] = [];
      ones.forEach((one, i) => {
        if (one >= MIN) {
          sizes[i] = Math.round(Math.min(MAX, one, floor * 1.3));
          lines[i] = 1;
        } else {
          sizes[i] = Math.round(Math.max(30, Math.min(MAX2, words[i])));
          lines[i] = 2;
        }
      });
      if (ok) {
        const box = Math.ceil(Math.max(...sizes.map((z, i) => z * 0.94 * lines[i])));
        setFit((f) => (f && f.box === box && f.sizes.join() === sizes.join() && f.lines.join() === lines.join() ? f : { sizes, lines, box }));
      }

      // the text block, in stage coordinates; stage.css keeps the scene out of it
      const top = center.offsetTop;
      const bot = top + center.offsetHeight;
      const key = `${top}|${bot}|${stage.clientWidth}|${stage.clientHeight}`;
      if (key !== last) {
        last = key;
        stage.style.setProperty('--safe-top', `${top}px`);
        stage.style.setProperty('--safe-bot', `${bot}px`);
        setTick((t) => t + 1);
      }
    };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(stage);
    ro.observe(center);
    const fonts = document.fonts;
    fonts?.ready.then(run).catch(() => undefined);
    fonts?.addEventListener?.('loadingdone', run);
    return () => {
      alive = false;
      ro.disconnect();
      fonts?.removeEventListener?.('loadingdone', run);
    };
  }, []);

  /* ---------- pause when nobody can see it ---------- */
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting && e.intersectionRatio >= 0.2), { threshold: [0, 0.2, 0.5] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const f = () => setShown(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  /* ---------- pointer: parallax with a mouse, swipe with a finger. Refs + rAF, never React state. ---------- */
  const parallax = finePointer && !reduced;
  const par = useRef({ tx: 0, ty: 0, x: 0, y: 0, raf: 0 });
  const drag = useRef<{ id: number; x0: number; y0: number; t0: number; dx: number; on: boolean } | null>(null);
  const dragRaf = useRef(0);
  const swallowClick = useRef(0);

  const frame = useCallback(() => {
    const p = par.current;
    // written on the scene layer only, so the composer's subtree is never restyled by a mouse move
    const el = scenesRef.current;
    if (!el) { p.raf = 0; return; }
    p.x += (p.tx - p.x) * 0.09;
    p.y += (p.ty - p.y) * 0.09;
    const done = Math.abs(p.tx - p.x) < 0.002 && Math.abs(p.ty - p.y) < 0.002;
    if (done) { p.x = p.tx; p.y = p.ty; }
    el.style.setProperty('--hm-px', p.x.toFixed(3));
    el.style.setProperty('--hm-py', p.y.toFixed(3));
    p.raf = done ? 0 : requestAnimationFrame(frame);
  }, []);
  const aim = useCallback((tx: number, ty: number) => {
    const p = par.current;
    p.tx = tx;
    p.ty = ty;
    if (!p.raf) p.raf = requestAnimationFrame(frame);
  }, [frame]);

  useEffect(() => { if (!parallax) aim(0, 0); }, [parallax, aim]);
  // the stage's box is cached between mouse moves; any scroll (wheel, keys, scrollbar) or resize makes it stale
  useEffect(() => {
    if (!parallax) return;
    const stale = () => { rectRef.current = null; };
    document.addEventListener('scroll', stale, { capture: true, passive: true });
    window.addEventListener('resize', stale);
    return () => {
      document.removeEventListener('scroll', stale, { capture: true });
      window.removeEventListener('resize', stale);
    };
  }, [parallax]);
  useEffect(() => () => {
    cancelAnimationFrame(par.current.raf);
    par.current.raf = 0;
    cancelAnimationFrame(dragRaf.current);
    dragRaf.current = 0;
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    if ((e.target as Element).closest('.hm-comp, .hm-under, a, input, textarea')) return;
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, on: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') {
      if (!parallax || !stageRef.current) return;
      const r = (rectRef.current ??= stageRef.current.getBoundingClientRect());
      aim(clamp1(((e.clientX - r.left) / r.width) * 2 - 1), clamp1(((e.clientY - r.top) / r.height) * 2 - 1));
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; } // a scroll, not a swipe
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      d.on = true;
      // keep the finger's events on the stage even if it slides off the edge mid-swipe
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      stageRef.current?.setAttribute('data-drag', '');
    }
    d.dx = dx;
    if (!dragRaf.current) {
      dragRaf.current = requestAnimationFrame(() => {
        dragRaf.current = 0;
        stageRef.current?.style.setProperty('--hm-dx', `${drag.current?.on ? drag.current.dx : 0}px`);
      });
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>, cancel: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = stageRef.current;
    if (el) {
      el.removeAttribute('data-drag');
      el.style.setProperty('--hm-dx', '0px');
    }
    if (!d.on) return;
    // a swipe that started on a dot must not also press it
    swallowClick.current = performance.now() + 400;
    if (cancel) return;
    const v = d.dx / Math.max(1, performance.now() - d.t0);
    if (Math.abs(d.dx) > 56 || Math.abs(v) > 0.5) step(d.dx < 0 ? 1 : -1);
  };
  const onClickCapture = (e: ReactMouseEvent<HTMLElement>) => {
    if (performance.now() > swallowClick.current) return;
    swallowClick.current = 0;
    e.preventDefault();
    e.stopPropagation();
  };

  const outIdx = outgoing !== null && outgoing !== current ? outgoing : null;
  const sizeOf = (i: number): CSSProperties | undefined => (fit ? { fontSize: `${fit.sizes[i]}px` } : undefined);

  return (
    <header
      ref={stageRef}
      className="hm-stage"
      data-still={still ? '' : undefined}
      data-parallax={parallax ? '' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onLostPointerCapture={(e) => { if (e.target === e.currentTarget) endDrag(e, true); }}
      onClickCapture={onClickCapture}
      onPointerEnter={() => { rectRef.current = null; }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') aim(0, 0); }}
    >
      <div className="hm-bg" aria-hidden="true" />
      {/* v2: no picture carousel behind the headline; the headline, its colours and the composer stay */}
      <div className="hm-scenes" ref={scenesRef} aria-hidden="true" hidden={!!scenes && !!tick && false} />

      <div
        className="hm-center"
        ref={centerRef}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }}
        onPointerLeave={() => setHover(false)}
      >
        <h1 className="hm-ask">
          <span className="hm-lead">Would you like to</span>{' '}
          <span
            className="hm-say"
            style={fit ? ({ '--hm-box': `${fit.box}px` } as CSSProperties) : undefined}
            aria-live={running ? 'off' : 'polite'}
          >
            {outIdx !== null ? (
              <span
                key={`out-${INTENTS[outIdx].id}`}
                className="hm-say-t hm-is-out"
                data-two={fit?.lines[outIdx] === 2 ? '' : undefined}
                style={sizeOf(outIdx)}
                aria-hidden="true"
              >
                {INTENTS[outIdx].line}
              </span>
            ) : null}
            <span key={intent.id} className="hm-say-t hm-is-in" data-two={fit?.lines[index] === 2 ? '' : undefined} style={sizeOf(index)}>
              {intent.line}
            </span>
          </span>
        </h1>

        <Composer intent={intent} inputRef={composerRef} onBusy={onSetBusy} onStep={step} />

        <div className="hm-dots" role="group" aria-label="Ideas">
          {INTENTS.map((it, i) => {
            const on = i === index;
            return (
              <button key={it.id} type="button" className="hm-dot" aria-pressed={on} aria-label={it.label} title={it.label} onClick={() => choose(i)}>
                <i>
                  {on ? (
                    <b
                      key={`${it.id}-${cycling ? 'cycle' : 'still'}`}
                      className={cycling ? 'hm-dot-run' : 'hm-dot-full'}
                      style={cycling ? { animationPlayState: running ? 'running' : 'paused' } : undefined}
                      onAnimationEnd={(e) => {
                        if (e.animationName === 'hm-fill') setAuto((a) => (a + 1) % INTENTS.length);
                      }}
                    />
                  ) : null}
                </i>
              </button>
            );
          })}
        </div>
      </div>

      {/* every idea at 100px, so each headline can be sized to its column */}
      <div className="hm-measure" ref={measureRef} aria-hidden="true">
        {INTENTS.map((it, i) => (
          <div key={it.id}>
            <span data-l={i}>{it.line}</span>
            {it.line.split(' ').map((w, j) => <span key={j} data-w={i}>{w}</span>)}
          </div>
        ))}
      </div>
    </header>
  );
}
