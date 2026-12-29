/* Frames: the one way a conversation shows a picture (prefix fr-).

   Whatever it is (a moment of a video, a shot AVA made, footage someone pointed at, a render) it is drawn the same
   way: at its own shape, with nothing around it, and a line of small type under it when there is something to say.
   A frame that can move plays where it is: under the pointer without sound, on a press with it. A moment of the
   video that is open in the Editor plays there instead, because the Editor is the bigger screen. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { sel, useAppState } from '@/data/store';
import type { Aspect, GenKind, MomentRef } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { CompStage } from '@/screens/project/video/CompStage';
import { Clock, useClock } from '@/screens/project/video/clock';
import { arOf, useWhole } from '@/screens/project/media/frame';
import { editorFor, momentText, momentWhere, playStretch, playingKey, spotOf, stopStretch, subscribePlaying, useStill } from './stills';
import './frames.css';

export const momentKey = (at: MomentRef) => `${at.projectId}:${at.versionId ?? at.tl ?? ''}:${at.t}:${at.tEnd ?? ''}`;
export const usePlayingKey = () => useSyncExternalStore(subscribePlaying, playingKey, playingKey);
const shape = (ar: number): CSSProperties => ({ '--ar': String(ar) } as CSSProperties);

/** The picture of a moment, and nothing else. */
export function Still({ at, className = '' }: { at: MomentRef; className?: string }) {
  const s = useAppState();
  const sp = spotOf(s, at);
  const still = useStill(sp, at.still);
  const fit = useWhole(still ?? undefined, sp?.ar ?? 9 / 16, sp?.fill);
  return (
    <span className={`fr ${className}`} style={shape(sp?.ar ?? 9 / 16)}>
      {still ? <img className={fit.whole ? 'is-whole' : undefined} src={still} alt="" draggable={false} onLoad={fit.measure} /> : null}
    </span>
  );
}

function Progress({ clock, from, to }: { clock: Clock; from: number; to: number }) {
  const t = useClock(clock, (c) => c.t);
  const x = Math.max(0, Math.min(1, (t - from) / Math.max(0.1, to - from)));
  return <span className="fr-bar" aria-hidden="true"><i style={{ transform: `scaleX(${x})` }} /></span>;
}

/** A moment you can play. In the project whose Editor is showing this video it plays there, at the playhead;
    anywhere else it plays in its own frame. Either way it plays the stretch and stops. */
export function MomentFrame({ at, className = '', label }: { at: MomentRef; className?: string; label?: string }) {
  const s = useAppState();
  const sp = spotOf(s, at);
  const still = useStill(sp, at.still);
  const fit = useWhole(still ?? undefined, sp?.ar ?? 9 / 16, sp?.fill);
  const key = momentKey(at);
  const playing = usePlayingKey() === key;
  const [own, setOwn] = useState<Clock | null>(null);
  const [onEditor, setOnEditor] = useState<Clock | null>(null);
  useEffect(() => { if (!playing) { setOwn(null); setOnEditor(null); } }, [playing]);
  useEffect(() => () => { if (playingKey() === key) stopStretch(); }, [key]);
  if (!sp) return null;
  const to = at.tEnd !== undefined && at.tEnd > at.t + 0.2 ? at.tEnd : Math.min(sp.len, at.t + 4);
  const press = () => {
    if (playing) { stopStretch(); return; }
    const ed = editorFor(at);
    if (ed) { setOnEditor(ed); playStretch(ed, at.t, at.tEnd, key); return; }
    const c = new Clock();
    c.setLen(sp.len);
    setOwn(c);
    playStretch(c, at.t, at.tEnd, key);
  };
  const what = label ?? `${momentText(at)}${momentWhere(sp, at) ? `, ${momentWhere(sp, at)}` : ''}`;
  return (
    <button type="button" className={`fr fr-go${playing ? ' is-playing' : ''}${playing && own ? ' is-here' : ''} ${className}`} style={shape(sp.ar)} onClick={press} aria-label={`${playing ? 'Stop' : 'Play'} ${what}`} aria-pressed={playing} data-moment={at.t}>
      {still ? <img className={fit.whole ? 'is-whole' : undefined} src={still} alt="" draggable={false} onLoad={fit.measure} /> : null}
      {own ? <span className="fr-live"><CompStage comp={sp.comp} clock={own} fill={sp.fill} /></span> : null}
      <span className="fr-mark" aria-hidden="true"><Icon name={playing ? 'pause' : 'play'} /></span>
      {playing && (own || onEditor) ? <Progress clock={(own ?? onEditor)!} from={at.t} to={to} /> : null}
    </button>
  );
}

/** A piece of footage or a picture. Footage moves under the pointer, silently. */
export function MediaFrame({ kind, src, poster, aspect, ar, whole, className = '', children, onOpen, label, 'data-id': dataId }: {
  kind: GenKind; src: string; poster?: string; aspect?: Aspect; ar?: number;
  /** a render that did not fill its frame: footage of another shape than `ar` sits whole inside it */
  whole?: boolean; className?: string; children?: ReactNode; onOpen?: () => void; label?: string; 'data-id'?: string;
}) {
  const [over, setOver] = useState(false);
  const [box, setBox] = useState<number | null>(null);
  const still = kind === 'image' ? src : poster;
  // a shape that was given holds; without one, a picture takes its own once it has loaded
  const natural = ar ?? box ?? (kind === 'image' && !aspect ? 1 : arOf(aspect));
  const measure = (w: number, h: number) => { if (w && h) setBox(w / h); };
  const fit = whole && ar !== undefined && box !== null && Math.abs(box / ar - 1) > 0.04 ? 'is-whole' : undefined;
  const inner = (
    <>
      {still ? <img className={fit} src={still} alt="" draggable={false} loading="lazy" decoding="async" onLoad={(e) => measure(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} /> : <span className="fr-blank" />}
      {kind === 'video' && over && src ? <video className={fit ? `fr-live ${fit}` : 'fr-live'} src={src} muted loop playsInline autoPlay preload="auto" /> : null}
      {children}
    </>
  );
  const props = {
    className: `fr${onOpen ? ' fr-go' : ''} ${className}`,
    style: shape(natural),
    onPointerEnter: () => setOver(true),
    onPointerLeave: () => setOver(false),
    'data-id': dataId,
  };
  return onOpen ? <button type="button" {...props} onClick={onOpen} aria-label={label}>{inner}</button> : <span {...props}>{inner}</span>;
}

/* ---------- a look at a moment without leaving the sentence ---------- */
/** A timecode that shows its frame under the pointer. Pressing it goes there. */
export function Timecode({ at, label, onGo }: { at?: MomentRef; label: string; onGo?: () => void }) {
  const ref = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState<DOMRect | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { if (ref.current) setOpen(ref.current.getBoundingClientRect()); }, 120); };
  const hide = () => { window.clearTimeout(timer.current); setOpen(null); };
  const hover = at ? { onPointerEnter: show, onPointerLeave: hide, onFocus: show, onBlur: hide } : {};
  return (
    <>
      {onGo ? (
        <button ref={(el) => { ref.current = el; }} type="button" className="tc" onClick={() => { hide(); onGo(); }} aria-label={`Play from ${label.split('–')[0]}`} {...hover}>{label}</button>
      ) : (
        <span ref={(el) => { ref.current = el; }} className="tc" {...hover}>{label}</span>
      )}
      {open && at ? <Peek at={at} anchor={open} /> : null}
    </>
  );
}

function Peek({ at, anchor }: { at: MomentRef; anchor: DOMRect }) {
  const s = useAppState();
  const sp = spotOf(s, at);
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const w = node.offsetWidth, h = node.offsetHeight;
    const below = anchor.top - h - 10 < 8;
    setPos({ left: Math.max(8, Math.min(window.innerWidth - w - 8, anchor.left + anchor.width / 2 - w / 2)), top: below ? anchor.bottom + 8 : anchor.top - h - 8, below });
  }, [anchor]);
  if (!sp) return null;
  const where = momentWhere(sp, at, true);
  return createPortal(
    <div ref={el} className={`fr-peek${pos ? ' is-in' : ''}${pos?.below ? ' is-below' : ''}`} style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }} role="presentation">
      <Still at={at} className={sp.ar < 1 ? 'fr-peek-tall' : 'fr-peek-wide'} />
      <span className="fr-peek-l"><b>{momentText(at)}</b>{where ? <span className="ellipsis">{where}</span> : null}</span>
    </div>,
    document.body,
  );
}

/** A video's own small picture before its name, wherever AVA names one. */
export function Mention({ projectId, label, onGo }: { projectId: string; label: string; onGo: () => void }) {
  const s = useAppState();
  const p = sel.project(s, projectId);
  return (
    <button type="button" className="av-a fr-mention" onClick={onGo}>
      {p?.poster ? <img src={p.poster} alt="" draggable={false} /> : null}
      {label}
    </button>
  );
}
