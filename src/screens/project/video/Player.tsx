/* The player: one frame (or two, side by side, when comparing), sized to fit the stage by aspect ratio so 9:16
   work is height-limited and nothing is cropped. Drawings sit exactly over the displayed frame.
   On a phone it plays one version at a time (compare flips between them), and taps work like every phone player:
   tap to play or pause, double-tap the left or right half to jump 5 seconds. */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type MutableRefObject, type PointerEvent as RPointerEvent, type ReactNode, type SyntheticEvent } from 'react';
import type { Stroke, Version } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { DrawingLayer } from './Drawing';
import { CompVideo } from './CompStage';

type MediaHandler = (e: SyntheticEvent<HTMLVideoElement>) => void;
export type MediaHandlers = {
  onLoadedMetadata: MediaHandler;
  onPlay: MediaHandler;
  onPause: MediaHandler;
  onTimeUpdate: MediaHandler;
  onSeeked: MediaHandler;
  onEnded: MediaHandler;
  onError: MediaHandler;
};

/** How long a first tap waits to see whether a second one follows. */
const DOUBLE_TAP_MS = 280;
/** After a double-tap, further taps on the same side keep jumping for this long. */
const SEEK_CHAIN_MS = 700;
export const SKIP_S = 5;

/** A <video> that pauses itself when it leaves, so switching versions never leaves sound playing. */
function Vid({ vref, v, label, ...handlers }: { vref: MutableRefObject<HTMLVideoElement | null>; v: Version; label: string } & Partial<MediaHandlers>) {
  const local = useRef<HTMLVideoElement | null>(null);
  const setRef = useCallback((el: HTMLVideoElement | null) => { local.current = el; vref.current = el; }, [vref]);
  useEffect(() => {
    const el = local.current;
    return () => { el?.pause(); };
  }, []);
  return (
    <video
      ref={setRef}
      className="vv-video"
      src={v.src}
      poster={v.poster}
      playsInline
      preload="metadata"
      aria-label={label}
      {...handlers}
    />
  );
}

export const Player = memo(function Player({
  v, cmpV, aspect, mainRef, cmpRef, handlers, onCmpMeta, playing, atStart, drawMode, shown, draft, onStroke,
  onToggle, onSkip, onExitCompare, onPickVersion, loadErr, onRetry, onWidth, title, compact, muted, onUnmute, over,
}: {
  v: Version;
  cmpV?: Version;
  aspect: number;
  mainRef: MutableRefObject<HTMLVideoElement | null>;
  cmpRef: MutableRefObject<HTMLVideoElement | null>;
  handlers: MediaHandlers;
  onCmpMeta: MediaHandler;
  playing: boolean;
  atStart: boolean;
  drawMode: boolean;
  shown: { id: string; strokes: Stroke[] }[];
  draft: Stroke[];
  onStroke: (s: Stroke) => void;
  onToggle: () => void;
  /** jump by seconds (negative goes back) */
  onSkip: (delta: number) => void;
  onExitCompare: () => void;
  /** phones: show this version number instead (compare flips between two) */
  onPickVersion: (n: number) => void;
  loadErr: boolean;
  onRetry: () => void;
  onWidth: (w: number) => void;
  title: string;
  /** phone layout: one frame, tap gestures, sound pill */
  compact: boolean;
  muted: boolean;
  onUnmute: () => void;
  /** drawn over the picture: a platform's interface (Preview.tsx) */
  over?: ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight;
      setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // on a phone the compared version is a flip, not a second frame: one decoder, one sound
  const sideBySide = !!cmpV && !compact;
  const count = sideBySide ? 2 : 1;
  const gap = 16;
  const fw = Math.floor(Math.max(0, Math.min((box.w - gap * (count - 1)) / count, box.h * aspect)));
  const fh = Math.floor(fw / aspect);
  const total = fw * count + gap * (count - 1);

  useEffect(() => { onWidth(total); }, [total, onWidth]);

  const older = cmpV && cmpV.n < v.n ? cmpV : v;
  const newer = cmpV && cmpV.n < v.n ? v : cmpV;

  /* ---- taps ---- */
  const ptr = useRef('mouse');
  const tap = useRef<{ timer: number; at: number } | null>(null);
  const chain = useRef<{ until: number; side: -1 | 1; n: number }>({ until: 0, side: 1, n: 0 });
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const [ripple, setRipple] = useState<{ side: -1 | 1; n: number; key: number } | null>(null);
  const [flash, setFlash] = useState<{ icon: 'play' | 'pause'; key: number } | null>(null);
  const rippleT = useRef(0);
  const flashT = useRef(0);
  const seq = useRef(0);

  useEffect(() => () => {
    if (tap.current) window.clearTimeout(tap.current.timer);
    window.clearTimeout(rippleT.current);
    window.clearTimeout(flashT.current);
  }, []);
  // entering draw mode cancels a pending single tap, so the video doesn't start under the pen
  useEffect(() => {
    if (drawMode && tap.current) { window.clearTimeout(tap.current.timer); tap.current = null; }
  }, [drawMode]);

  const skip = (side: -1 | 1) => {
    const now = performance.now();
    const c = chain.current;
    const n = c.until > now && c.side === side ? c.n + 1 : 1;
    chain.current = { until: now + SEEK_CHAIN_MS, side, n };
    onSkip(side * SKIP_S);
    setRipple({ side, n, key: ++seq.current });
    window.clearTimeout(rippleT.current);
    rippleT.current = window.setTimeout(() => setRipple(null), SEEK_CHAIN_MS);
  };

  const onFrameDown = (e: RPointerEvent<HTMLDivElement>) => { ptr.current = e.pointerType || 'mouse'; };
  const onFrameClick = (e: MouseEvent<HTMLDivElement>) => {
    if (drawMode || loadErr) return;
    if (ptr.current === 'mouse') { onToggle(); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const side: -1 | 1 = e.clientX - r.left < r.width / 2 ? -1 : 1;
    const now = performance.now();
    if (chain.current.until > now && chain.current.side === side) { skip(side); return; }
    if (tap.current && now - tap.current.at < DOUBLE_TAP_MS) {
      window.clearTimeout(tap.current.timer);
      tap.current = null;
      skip(side);
      return;
    }
    const timer = window.setTimeout(() => {
      tap.current = null;
      const wasPlaying = playingRef.current;
      onToggle();
      setFlash({ icon: wasPlaying ? 'pause' : 'play', key: ++seq.current });
      window.clearTimeout(flashT.current);
      flashT.current = window.setTimeout(() => setFlash(null), 600);
    }, DOUBLE_TAP_MS);
    tap.current = { timer, at: now };
  };

  return (
    <div className={`vv-area${cmpV ? ' comparing' : ''}`}>
      {cmpV && compact && newer ? (
        <div className="vv-ab" role="group" aria-label={`Compare v${older.n} and v${newer.n}`}>
          <div className="seg">
            {[older, newer].map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={x.id === v.id}
                onClick={() => { if (x.id !== v.id) onPickVersion(x.n); }}
                aria-label={`Show v${x.n}${x === newer ? ', the newer version' : ''}`}
              >
                v{x.n}{x === newer ? <span className="vv-ab-new">newer</span> : null}
              </button>
            ))}
          </div>
          <button type="button" className="ib vv-ab-x" onClick={onExitCompare} aria-label="Stop comparing"><Icon name="close" /></button>
        </div>
      ) : cmpV ? (
        <div className="vv-cmpbar glass" role="status">
          <Icon name="compare" size={16} />
          <span>Comparing v{older.n} and v{newer?.n}</span>
          <button type="button" className="btn ghost xs" onClick={onExitCompare}>Exit</button>
        </div>
      ) : null}
      <div className="vv-frames" ref={boxRef} style={{ '--vv-ar': aspect.toFixed(4) } as CSSProperties}>
        {sideBySide && cmpV ? (
          <div className="vv-frame" style={{ width: fw, height: fh }} data-id={cmpV.id} onPointerDown={onFrameDown} onClick={onFrameClick}>
            <Vid key={cmpV.id} vref={cmpRef} v={cmpV} label={`${title}, v${cmpV.n}`} onLoadedMetadata={onCmpMeta} />
            <span className="pill-dark vv-flabel">v{cmpV.n}</span>
          </div>
        ) : null}
        <div
          className={`vv-frame${drawMode ? ' drawing' : ''}`}
          style={{ width: fw, height: fh }}
          data-id={v.id}
          onPointerDown={onFrameDown}
          onClick={onFrameClick}
        >
          {v.comp
            ? <CompVideo key={v.id} vref={mainRef} comp={v.comp} aspect={aspect} fill={v.fill} label={`${title}, v${v.n}`} {...handlers} />
            : <Vid key={v.id} vref={mainRef} v={v} label={`${title}, v${v.n}`} {...handlers} />}
          {over}
          <DrawingLayer shown={shown} draft={draft} active={drawMode} onStroke={onStroke} />
          {sideBySide ? <span className="pill-dark vv-flabel">v{v.n}</span> : null}
          {atStart && !playing && !drawMode && !loadErr ? (
            <span className="vv-bigplay" aria-hidden="true"><Icon name="play" /></span>
          ) : null}
          {ripple ? (
            <span key={ripple.key} className={`vv-ripple ${ripple.side < 0 ? 'l' : 'r'}`} aria-hidden="true">
              <span className="vv-ripple-c"><Icon name={ripple.side < 0 ? 'chevronLeft' : 'chevronRight'} /></span>
              <span className="vv-ripple-t">{ripple.side < 0 ? '−' : '+'}{ripple.n * SKIP_S} s</span>
            </span>
          ) : null}
          {flash ? (
            <span key={flash.key} className="vv-flash" aria-hidden="true"><Icon name={flash.icon} /></span>
          ) : null}
          {compact && muted && !drawMode && !loadErr ? (
            <button
              type="button"
              className="vv-sound"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onUnmute(); }}
              aria-label="Turn sound on"
            >
              <Icon name="mute" />Sound off
            </button>
          ) : null}
          {loadErr ? (
            <div className="vv-err" role="alert" onClick={(e) => e.stopPropagation()}>
              <span>v{v.n} didn’t load.</span>
              <button type="button" className="btn sm" onClick={onRetry}>Try again</button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
});
