/* The viewer: one take, large, with everything about it. Opens from a card (?g=gen_… in the URL, so it can be
   linked), steps with ← / →, closes with Esc. On touch screens you swipe sideways between takes and down to close;
   the gesture moves the media through a ref in rAF and only tells React when it lands. */
import { useEffect, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { fmtAgoLong, fmtTime, sel, useAppState } from '@/data/store';
import type { Generation } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AspectIcon, Avatar, ClaudeAvatar, Menu } from '@/ui/parts';
import { AvaGlyph } from '@/ui/NavIcon';
import { stopAudio, toggleAudio } from './audio';
import { AudioFace, libraryItems, type CardAct } from './Card';
import { conKindMeta, conKindOf, fileName, isTyping, makerOf, modelLabel, reducedMotion, splitRefs } from './model';
import { arStyle, guessAr, shapeIcon, shapeName, useTrueShape } from '../media/frame';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])';

type Props = {
  items: Generation[];
  g: Generation;
  touch: boolean;
  phone: boolean;
  onClose: () => void;
  onNav: (id: string) => void;
  onAct: (id: string, a: CardAct) => void;
};

export function Lightbox({ items, g, touch, phone, onClose, onNav, onAct }: Props) {
  const s = useAppState();
  const i = items.findIndex((x) => x.id === g.id);
  const prev = i > 0 ? items[i - 1] : undefined;
  const next = i >= 0 && i < items.length - 1 ? items[i + 1] : undefined;
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [muted, setMuted] = useState(touch);
  const [paused, setPaused] = useState(false);
  // the viewer shows a take at its real shape: the one asked for until the file says otherwise
  const { ar, measure } = useTrueShape(g.id, guessAr(g.kind, g.aspect));
  const live = useRef({ prev, next, onClose, onNav, onAct, g });
  live.current = { prev, next, onClose, onNav, onAct, g };

  /* focus, keys, and focus back to the card on the way out */
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = root.current;
    node?.focus();
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('.dialog')) return; // a confirm on top owns the keyboard
      const L = live.current;
      if (e.key === 'Escape') { e.preventDefault(); L.onClose(); return; }
      if (e.key === 'Tab' && root.current) {
        const els = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft' && L.prev) { e.preventDefault(); L.onNav(L.prev.id); }
      else if (e.key === 'ArrowRight' && L.next) { e.preventDefault(); L.onNav(L.next.id); }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); L.onAct(L.g.id, 'fav'); }
      else if (e.key === ' ' && (document.activeElement === root.current || document.activeElement === vid.current)) {
        e.preventDefault();
        if (L.g.kind === 'audio') toggleAudio(L.g.id, L.g.src);
        else if (vid.current) { if (vid.current.paused) void vid.current.play().catch(() => undefined); else vid.current.pause(); }
      }
    };
    document.addEventListener('keydown', k, true);
    return () => {
      document.removeEventListener('keydown', k, true);
      // give focus back only if it was lost with the viewer: "Generate more like this" has already put it in the console
      const now = document.activeElement;
      if (now && now !== document.body && !node?.contains(now)) return;
      const card = document.querySelector<HTMLElement>(`.pg-card[data-id="${live.current.g.id}"] .pg-open`);
      const back = card ?? (before && document.contains(before) ? before : null);
      back?.focus();
    };
  }, []);

  // a video with sound shouldn't fight a voice take that is still playing
  useEffect(() => { if (g.kind === 'video') stopAudio(); setPaused(false); }, [g.id, g.kind]);

  // touch screens get a thin progress line instead of native controls (they'd fight the swipe)
  useEffect(() => {
    if (!touch || g.kind !== 'video') return;
    let raf = 0;
    const loop = () => {
      const v = vid.current;
      if (v && bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [touch, g.id, g.kind]);

  /* ---------- swipe ---------- */
  const gest = useRef<{ id: number; x0: number; y0: number; t0: number; dx: number; dy: number; axis: 'x' | 'y' | null } | null>(null);
  const moved = useRef(false);
  const raf = useRef(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => { cancelAnimationFrame(raf.current); timers.current.forEach((t) => window.clearTimeout(t)); }, []);

  const paint = () => {
    raf.current = 0;
    const st = gest.current, el = track.current, r = root.current;
    if (!st || !el || !r) return;
    if (st.axis === 'x') {
      const edge = (st.dx > 0 && !live.current.prev) || (st.dx < 0 && !live.current.next);
      el.style.transform = `translate3d(${edge ? st.dx * 0.3 : st.dx}px, 0, 0)`;
    } else {
      const dy = Math.max(0, st.dy);
      el.style.transform = `translate3d(0, ${dy}px, 0) scale(${1 - Math.min(dy / 1600, 0.1)})`;
      r.style.setProperty('--pg-dim', String(1 - Math.min(dy / 480, 0.75)));
    }
  };
  const settle = (el: HTMLElement, transform: string, ms: number, then?: () => void) => {
    const rm = reducedMotion();
    el.style.transition = rm ? 'none' : `transform ${ms}ms cubic-bezier(.25,.1,.25,1)`;
    el.style.transform = transform;
    if (then) timers.current.push(window.setTimeout(then, rm ? 0 : ms));
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    moved.current = false;
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    if ((e.target as HTMLElement).closest('button, a, .pg-wave')) return;
    gest.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: 0, axis: null };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const st = gest.current;
    if (!st || e.pointerId !== st.id) return;
    st.dx = e.clientX - st.x0;
    st.dy = e.clientY - st.y0;
    if (!st.axis) {
      if (Math.hypot(st.dx, st.dy) < 10) return;
      st.axis = Math.abs(st.dx) > Math.abs(st.dy) ? 'x' : 'y';
      moved.current = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      if (track.current) track.current.style.transition = 'none';
      root.current?.classList.add('pg-dragging');
    }
    if (!raf.current) raf.current = requestAnimationFrame(paint);
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const st = gest.current;
    if (!st || e.pointerId !== st.id) return;
    gest.current = null;
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    const el = track.current, r = root.current;
    if (!el || !r || !st.axis) return;
    r.classList.remove('pg-dragging');
    const cancelled = e.type === 'pointercancel';
    const dt = Math.max(1, performance.now() - st.t0);
    const L = live.current;
    if (st.axis === 'x') {
      const w = el.clientWidth || window.innerWidth;
      const target = st.dx < 0 ? L.next : L.prev;
      if (!cancelled && target && (Math.abs(st.dx) > w * 0.2 || Math.abs(st.dx) / dt > 0.45)) {
        const dir = st.dx < 0 ? -1 : 1;
        settle(el, `translate3d(${dir * w}px, 0, 0)`, 180, () => {
          el.style.transition = 'none';
          el.style.transform = `translate3d(${-dir * w * 0.35}px, 0, 0)`;
          L.onNav(target.id);
          requestAnimationFrame(() => requestAnimationFrame(() => settle(el, 'translate3d(0, 0, 0)', 240)));
        });
      } else settle(el, 'translate3d(0, 0, 0)', 220);
    } else if (!cancelled && st.dy > 0 && (st.dy > 120 || st.dy / dt > 0.5)) {
      r.style.setProperty('--pg-dim', '0');
      settle(el, `translate3d(0, ${window.innerHeight}px, 0)`, 200, () => L.onClose());
    } else {
      r.style.setProperty('--pg-dim', '1');
      settle(el, 'translate3d(0, 0, 0)', 220);
    }
  };

  /* clicking the dark space around the media closes; a tap on a touch video plays or pauses it */
  const stageClick = (e: RMouseEvent<HTMLDivElement>) => {
    if (moved.current) { moved.current = false; return; }
    const t = e.target as HTMLElement;
    if (t === e.currentTarget || t === track.current) onClose();
  };
  const tapVideo = () => {
    if (!touch || moved.current) return;
    const v = vid.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined); else v.pause();
  };

  const { text, refs } = splitRefs(g.prompt);
  const maker = makerOf(s, g.by);
  const meta = conKindMeta(conKindOf(g));
  const lib = g.libraryId ? sel.libraryItem(s, g.libraryId) : undefined;

  return createPortal(
    <div
      ref={root}
      className={`pg-lb${phone ? ' phone' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.label}: ${text}`}
      tabIndex={-1}
    >
      <div className="pg-lb-bg" aria-hidden="true" />
      <div className="pg-lb-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={stageClick}>
        <div className="pg-lb-track" ref={track}>
          {g.kind === 'audio' ? (
            <div className="pg-lb-aud"><AudioFace g={g} big /></div>
          ) : (
            <div className="pg-lb-frame" style={arStyle(ar)}>
              {g.kind === 'video' ? (
                <video
                  key={g.id}
                  ref={vid}
                  className="pg-lb-media"
                  src={g.src}
                  poster={g.poster}
                  onLoadedMetadata={measure}
                  autoPlay
                  loop
                  playsInline
                  muted={muted}
                  controls={!touch}
                  onClick={tapVideo}
                  onPlay={() => setPaused(false)}
                  onPause={() => setPaused(true)}
                />
              ) : (
                <img key={g.id} className="pg-lb-media" src={g.src} alt={text} draggable={false} onLoad={measure} />
              )}
              {touch && g.kind === 'video' ? (
                <>
                  {paused ? <span className="pg-lb-paused" aria-hidden="true"><Icon name="play" /></span> : null}
                  <button type="button" className="pg-lb-mute" onClick={() => setMuted((m) => !m)} aria-pressed={!muted} aria-label={muted ? 'Turn sound on' : 'Mute'}>
                    <Icon name={muted ? 'mute' : 'volume'} />
                  </button>
                  <span className="pg-lb-prog" aria-hidden="true"><span ref={bar} /></span>
                </>
              ) : null}
            </div>
          )}
        </div>

        <div className="pg-lb-top">
          <button type="button" className="pg-lb-ib" onClick={onClose} aria-label="Close viewer" title="Close  Esc"><Icon name={phone ? 'chevronDown' : 'close'} /></button>
          {items.length > 1 && i >= 0 ? <span className="pg-lb-n mono" aria-live="polite">{i + 1} of {items.length}</span> : null}
        </div>
        {!phone ? (
          <>
            <button type="button" className="pg-lb-ib pg-lb-nav prev" onClick={() => prev && onNav(prev.id)} disabled={!prev} aria-label="Previous take" title="Previous  ←"><Icon name="chevronLeft" /></button>
            <button type="button" className="pg-lb-ib pg-lb-nav next" onClick={() => next && onNav(next.id)} disabled={!next} aria-label="Next take" title="Next  →"><Icon name="chevronRight" /></button>
          </>
        ) : null}
      </div>

      <aside className="pg-lb-info" aria-label="About this take">
        <div className="pg-lb-by">
          {maker.kind === 'claude' ? <ClaudeAvatar size="sm" /> : maker.kind === 'ava' ? <span className="pg-lb-ava"><AvaGlyph size={14} /></span> : <Avatar person={sel.person(s, g.by)} size="sm" />}
          <span className="pg-lb-byt"><b>{maker.name}</b><span className="mute"> · {fmtAgoLong(g.createdAt)}</span></span>
          <span className="spacer" />
          <button type="button" className={`ib pg-lb-fav${g.favorite ? ' on' : ''}`} aria-pressed={!!g.favorite} aria-label={g.favorite ? 'Remove from favourites' : 'Add to favourites'} title="Favourite  F" onClick={() => onAct(g.id, 'fav')}>
            <Icon name="star" />
          </button>
        </div>

        <p className="pg-lb-prompt">{text}</p>
        {refs.length ? (
          <div className="pg-lb-refs" aria-label="References">
            {refs.map((r) => <span key={r} className="tag"><Icon name="attach" size={12} />{r}</span>)}
          </div>
        ) : null}

        <div className="pg-lb-acts">
          <button type="button" className="btn ink pg-lb-like" onClick={() => onAct(g.id, 'like')}><Icon name="sparkle" />Generate more like this</button>
          <div className="pg-lb-row">
            <button type="button" className="btn line sm" onClick={() => onAct(g.id, 'editor')}><Icon name="film" />Use in the Editor</button>
            <a className="ib" href={g.src} download={fileName(g)} aria-label="Download" title="Download"><Icon name="download" /></a>
          </div>
        </div>

        <dl className="pg-lb-dl">
          <div><dt>Model</dt><dd>{modelLabel(g.model)}</dd></div>
          <div><dt>Kind</dt><dd><Icon name={meta.icon} size={15} />{meta.label}</dd></div>
          {g.kind !== 'audio' ? <div><dt>Shape</dt><dd><AspectIcon aspect={shapeIcon(ar)} />{shapeName(ar)}</dd></div> : null}
          {g.duration ? <div><dt>Length</dt><dd className="mono">{fmtTime(g.duration)}</dd></div> : null}
          <div>
            <dt>Folder</dt>
            <dd><button type="button" className="link pg-lb-folder" onClick={() => onAct(g.id, 'move')}><Icon name="folder" size={15} />{g.folder ?? 'None'}<span className="vh">. Move to another folder</span></button></dd>
          </div>
          {/* v2: the Library is hidden for now */}
          <div><dt>ID</dt><dd className="mono mute">{g.id}</dd></div>
        </dl>

        <div className="pg-lb-foot">
          <button type="button" className="link" onClick={() => onAct(g.id, 'copy')}><Icon name="copy" size={15} />Copy prompt</button>
          <button type="button" className="link pg-lb-del" onClick={() => onAct(g.id, 'delete')}><Icon name="trash" size={15} />Delete</button>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
