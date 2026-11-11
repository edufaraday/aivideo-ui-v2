/* One take in the Playground grid: a square frame with the media whole and centred inside it (whatever shape the
   take has), a caption of fixed height under it, and the few things you do with a take. Overlays always sit in the
   same places: length bottom-right, status top-left, actions top-right.
   Cards are memoised on the fields they show, so a store update elsewhere (AVA typing, a note) doesn't repaint
   the grid. Video plays muted on hover, inside the same box; audio plays through the shared Playground player. */
import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent, type Ref, type RefObject } from 'react';
import { fmtAgo, fmtTime, KIND_LABEL } from '@/data/store';
import type { Generation, LibraryKind } from '@/data/types';
import { ClaudeGlyph, Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { audioTime, seekAudio, toggleAudio, useAudio } from './audio';
import { arStyle, guessAr, useTrueShape } from '../media/frame';
import { conKindMeta, conKindOf, modelLabel, reducedMotion, saveKinds, shortName, splitRefs, waveBars, type Maker } from './model';

export const ASSET_TYPE = 'text/aivideo-asset';

export type CardAct = 'open' | 'fav' | 'like' | 'editor' | 'move' | 'copy' | 'download' | 'delete' | 'cancel' | 'library' | { save: LibraryKind };
type MenuItem = Parameters<typeof Menu>[0]['items'][number];

/** "Add to the Library" choices for a take, shared by the card, its ⋯ menu and the viewer. */
export function libraryItems(g: Generation, inLibrary: boolean, onAct: (id: string, a: CardAct) => void): MenuItem[] {
  return [
    ...(inLibrary ? [{ label: 'Open in the Library', icon: 'external', onSelect: () => onAct(g.id, 'library') }, 'sep' as const] : []),
    { header: inLibrary ? 'Save again as' : 'Add to the Library as' },
    ...saveKinds(g).map((k) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => onAct(g.id, { save: k }) })),
  ];
}

export function MakerMark({ maker }: { maker: Maker }) {
  return (
    <span className={`pg-by ${maker.kind}`}>
      {maker.kind === 'claude' ? <ClaudeGlyph size={12} /> : maker.kind === 'ava' ? <AvaGlyph size={12} /> : null}
      {maker.name}
    </span>
  );
}

type CardProps = {
  g: Generation;
  cap: boolean;
  href: string;
  maker: Maker;
  touch: boolean;
  inLibrary: boolean;
  onAct: (id: string, a: CardAct) => void;
};

function same(a: CardProps, b: CardProps) {
  const x = a.g, y = b.g;
  return x.id === y.id && x.status === y.status && x.src === y.src && x.poster === y.poster && x.favorite === y.favorite && x.folder === y.folder &&
    x.libraryId === y.libraryId && x.prompt === y.prompt && x.model === y.model && x.aspect === y.aspect && x.duration === y.duration && x.createdAt === y.createdAt &&
    a.cap === b.cap && a.href === b.href && a.maker.name === b.maker.name && a.maker.kind === b.maker.kind && a.touch === b.touch && a.inLibrary === b.inLibrary && a.onAct === b.onAct;
}

export const GenCard = memo(function GenCard({ g, cap, href, maker, touch, inLibrary, onAct }: CardProps) {
  const pending = g.status === 'generating';
  const [hot, setHot] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const timer = useRef(0);
  const fromControl = useRef(false);
  const text = splitRefs(g.prompt).text;
  const kindLabel = conKindMeta(conKindOf(g)).label;
  const { ar, measure } = useTrueShape(g.id, guessAr(g.kind, g.aspect));

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const enter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || pending || g.kind !== 'video' || reducedMotion()) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHot(true), 140);
  };
  const leave = () => { window.clearTimeout(timer.current); setHot(false); };

  const dragStart = (e: DragEvent<HTMLElement>) => {
    if (pending || fromControl.current) { e.preventDefault(); return; }
    const payload = { id: g.id, kind: g.kind, src: g.src, poster: g.poster ?? (g.kind === 'image' ? g.src : undefined), name: shortName(g.prompt), from: g.folder ? `Playground · ${g.folder}` : 'Playground' };
    e.dataTransfer.setData(ASSET_TYPE, JSON.stringify(payload));
    try { e.dataTransfer.setData('text/uri-list', new URL(g.src, window.location.origin).href); } catch { /* relative src */ }
    e.dataTransfer.setData('text/plain', text);
    e.dataTransfer.effectAllowed = 'copyMove';
    // the ghost is the square itself, picked up where the pointer is (not the browser's link ghost)
    const m = e.currentTarget.querySelector<HTMLElement>('.pg-m');
    if (m) { const r = m.getBoundingClientRect(); e.dataTransfer.setDragImage(m, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top)); }
    // dim the card after the ghost has been taken
    const el = e.currentTarget;
    requestAnimationFrame(() => el.classList.add('pg-dragging'));
    leave();
  };

  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onAct(g.id, 'open');
  };

  const lib = libraryItems(g, inLibrary, onAct);
  const more: MenuItem[] = pending ? [] : [
    ...(touch ? [] : [{ label: 'Open', icon: 'fullscreen', hint: '↵', onSelect: () => onAct(g.id, 'open') }]),
    { label: 'Generate more like this', icon: 'sparkle', onSelect: () => onAct(g.id, 'like') },
    { label: 'Use in the Editor', icon: 'film', onSelect: () => onAct(g.id, 'editor') },
    // v2: the Library is hidden for now, so no "Add to the Library" here
    'sep',
    ...(touch ? [{ label: g.favorite ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onSelect: () => onAct(g.id, 'fav') }] : []),
    { label: 'Move to folder…', icon: 'folder', hint: g.folder, onSelect: () => onAct(g.id, 'move') },
    ...(touch ? [] : [
      { label: 'Copy prompt', icon: 'copy', onSelect: () => onAct(g.id, 'copy') },
      { label: 'Download', icon: 'download', onSelect: () => onAct(g.id, 'download') },
    ]),
    'sep',
    { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => onAct(g.id, 'delete') },
  ];

  return (
    <article
      className={`pg-card${pending ? ' pending' : ''}${g.kind === 'audio' ? ' audio' : ''}${g.favorite ? ' fav' : ''}`}
      data-id={g.id}
      draggable={!pending && !touch}
      onDragStart={dragStart}
      onDragEnd={(e) => e.currentTarget.classList.remove('pg-dragging')}
      onPointerDownCapture={(e) => { fromControl.current = !!(e.target as HTMLElement).closest('button, .pg-wave, input'); }}
      onPointerEnter={enter}
      onPointerLeave={leave}
    >
      <div className="pg-m">
        {pending ? (
          <Skeleton g={g} text={cap ? undefined : text} />
        ) : g.kind === 'audio' ? (
          <AudioTile g={g} />
        ) : broken ? (
          <div className="pg-broken" aria-hidden="true"><Icon name={g.kind === 'video' ? 'film' : 'image'} size={22} /></div>
        ) : (
          <span className="pg-fit">
            <span className={`pg-pic${loaded ? ' on' : ''}`} style={arStyle(ar)}>
              <img
                className="pg-img"
                src={g.poster ?? g.src}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onLoad={(e) => { measure(e); setLoaded(true); }}
                onError={() => setBroken(true)}
              />
              {hot ? <video className="pg-hv" src={g.src} muted loop playsInline autoPlay preload="auto" onPlaying={(e) => e.currentTarget.classList.add('on')} /> : null}
            </span>
          </span>
        )}
        {!pending ? <a className="pg-open" href={href} onClick={open} draggable={false} aria-label={`Open ${kindLabel.toLowerCase()}: ${text}`} title={cap || touch ? undefined : text} /> : null}

        {false && !pending && inLibrary ? (
          <div className="pg-tl">
            <span className="pill-dark" title="In the Library"><Icon name="library" /></span>
          </div>
        ) : null}

        <div className="pg-tr">
          {pending ? (
            <button type="button" className="pg-gb" onClick={() => onAct(g.id, 'cancel')} aria-label={`Cancel: ${text}`} title="Cancel"><Icon name="close" /></button>
          ) : (
            <>
              <button
                type="button"
                className={`pg-gb pg-fav${g.favorite ? ' on' : ''}`}
                aria-pressed={!!g.favorite}
                aria-label={g.favorite ? 'Remove from favourites' : 'Add to favourites'}
                title={g.favorite ? 'Favourite' : 'Add to favourites'}
                onClick={() => onAct(g.id, 'fav')}
              >
                <Icon name="star" />
              </button>
              <Menu align="end" width={250} items={more} trigger={(t) => <button type="button" className="pg-gb" {...t} aria-label="More actions"><Icon name="more" /></button>} />
            </>
          )}
        </div>

        {!pending && !touch && g.kind !== 'audio' ? (
          <div className="pg-bot">
            <button type="button" className="pg-pill dark" onClick={() => onAct(g.id, 'editor')} aria-label="Use in the Editor" title="Use in the Editor">
              <Icon name="film" /><span className="pg-pl">Use in the Editor</span>
            </button>
          </div>
        ) : null}

        {!pending && Date.now() - new Date(g.createdAt).getTime() < 90_000 ? <span className="pg-landed" aria-hidden="true" /> : null}
      </div>

      {cap ? (
        <div className="pg-cap">
          <p className="pg-cap-p" title={text}>{text}</p>
          <p className="pg-cap-m">
            <span className="ellipsis">{modelLabel(g.model)}</span>
            <span aria-hidden="true">·</span>
            <MakerMark maker={maker} />
            <span aria-hidden="true">·</span>
            <span className="pg-cap-t">{pending ? 'generating' : fmtAgo(g.createdAt)}</span>
          </p>
        </div>
      ) : null}
    </article>
  );
}, same);

/** A take that is still generating: the same square, shimmering, with the shape the take will have; what is making
    it, and a line that never claims a percentage. When the grid is too dense for captions, the prompt sits inside. */
function Skeleton({ g, text }: { g: Generation; text?: string }) {
  const meta = conKindMeta(conKindOf(g));
  return (
    <div className="pg-sk" aria-hidden="true">
      {g.kind !== 'audio' ? <span className="pg-fit"><span className="pg-pic pg-sk-pic" style={arStyle(guessAr(g.kind, g.aspect))} /></span> : null}
      <span className="pg-sk-l">
        <Icon name={meta.icon} size={18} />
        <span>{modelLabel(g.model)}</span>
        {text ? <span className="pg-sk-p">{text}</span> : null}
      </span>
      <span className="pg-sk-bar" />
    </div>
  );
}

/* ---------- audio ---------- */
/** Progress is drawn straight onto the elements in rAF; React only hears play and pause. */
function useAudioProgress(g: Generation, waveRef: RefObject<HTMLDivElement | null>, timeRef: RefObject<HTMLSpanElement | null>) {
  const a = useAudio();
  const active = a.key === g.id;
  const playing = active && a.playing;
  const dur = g.duration ?? 0;
  useEffect(() => {
    const draw = () => {
      const { t, d } = audioTime();
      waveRef.current?.style.setProperty('--p', active && d ? String(Math.min(1, t / d)) : '0');
      if (timeRef.current) timeRef.current.textContent = fmtTime(active && t > 0 ? t : dur);
    };
    draw();
    if (!playing) return;
    let raf = 0;
    const loop = () => { draw(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, playing, dur, waveRef, timeRef]);
  return { playing, dur };
}

/** Sound in the grid's square: a round play button in the middle, the waveform across the lower third (click it
    to seek), the length bottom-right. The prompt and the voice are in the caption underneath. */
function AudioTile({ g }: { g: Generation }) {
  const kind = conKindOf(g);
  const waveRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const { playing, dur } = useAudioProgress(g, waveRef, timeRef);
  return (
    <div className={`pg-at${playing ? ' playing' : ''}`}>
      <button
        type="button"
        className="pg-at-play"
        onClick={() => toggleAudio(g.id, g.src)}
        aria-pressed={playing}
        aria-label={playing ? 'Pause' : 'Play voice take'}
        title={playing ? 'Pause' : 'Play'}
      >
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <Wave id={g.id} src={g.src} kind={kind} innerRef={waveRef} />
      <span className="pill-dark pg-dur" aria-hidden="true">
        <Icon name={kind === 'voice' ? 'voice' : 'audio'} />
        <span className="mono" ref={timeRef}>{fmtTime(dur)}</span>
      </span>
    </div>
  );
}

/** The viewer's large player: a header, a big play button and a wide waveform. */
export function AudioFace({ g, big }: { g: Generation; big?: boolean }) {
  const kind = conKindOf(g);
  const waveRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const { playing, dur } = useAudioProgress(g, waveRef, timeRef);

  return (
    <div className={`pg-aud${big ? ' big' : ''}${playing ? ' playing' : ''}`}>
      <span className="pg-aud-h">
        <Icon name={kind === 'voice' ? 'voice' : 'audio'} size={14} />
        <span className="ellipsis">{modelLabel(g.model)}</span>
        <span className="pg-aud-t mono" ref={timeRef}>{fmtTime(dur)}</span>
      </span>
      <button
        type="button"
        className="pg-aud-play"
        onClick={() => toggleAudio(g.id, g.src)}
        aria-pressed={playing}
        aria-label={playing ? 'Pause' : 'Play voice take'}
      >
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <Wave id={g.id} src={g.src} kind={kind} big={big} innerRef={waveRef} />
    </div>
  );
}

function Wave({ id, src, kind, big, innerRef }: { id: string; src: string; kind: ReturnType<typeof conKindOf>; big?: boolean; innerRef: Ref<HTMLDivElement> }) {
  const n = big ? 110 : 32;
  const bars = useMemo(() => waveBars(id, n, kind), [id, n, kind]);
  const rects = bars.map((v, i) => <rect key={i} x={i * 3 + 0.6} width={1.8} y={50 - v * 48} height={v * 96} rx={0.9} />);
  // a click (not pointerdown): a finger that starts a scroll on the waveform must not start playback
  const seek = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    seekAudio(id, src, (e.clientX - r.left) / r.width);
  };
  return (
    <div className="pg-wave" ref={innerRef} onClick={seek} aria-hidden="true">
      <svg className="pg-wave-a" viewBox={`0 0 ${n * 3} 100`} preserveAspectRatio="none">{rects}</svg>
      <svg className="pg-wave-b" viewBox={`0 0 ${n * 3} 100`} preserveAspectRatio="none">{rects}</svg>
      <span className="pg-wave-ph" />
    </div>
  );
}
