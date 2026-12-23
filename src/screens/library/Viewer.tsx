/* The Library's viewer (prefix lv-): one thing, opened.

   The thing takes the room. A clip or a picture is shown at its own shape, as large as the window allows, so nothing
   is letterboxed and nothing scrolls on a computer. A narrow rail beside it says what it is: its name, where it
   lives, the words AVA reads, where it is used, and one action. Everything else (make it a character, move it,
   copy its ID, delete it) waits in the three dots; the clip's controls come when the pointer is on it. A voice, a
   skill and a brand open the same way, with their tools where the footage would be. Left and right step through
   the section, as in any viewer. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import type { LibraryItem, LibraryKind, Project } from '@/data/types';
import { actions, fmtAgoLong, fmtTime, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { Link, navigate, routes } from '@/app/router';
import { openPath } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { stopAudio } from './audio';
import { AutoTextarea, PHONE, useDraft, useMedia } from './bits';
import { BigSwatches, SkillEditor, Specimens, Tags, VoiceStudio } from './Inspector';
import { fromFiles, isSessionItem } from './intake';
import { kindsFor, sectionOf } from './model';
import { Img, LiveWave, PlayButton } from './Tiles';
import { ratioValue, skillOf } from '@/screens/home/skills';
import { SkillPicture, SkillPlayer } from '@/screens/home/SkillPanel';
import './viewer.css';

type MenuItems = Parameters<typeof Menu>[0]['items'];

const RAIL = 340;
/** how wide the tools of a thing without a picture stand */
const PAGE: Record<string, number> = { voice: 580, skill: 720, brand: 560, page: 700, sound: 620, none: 460 };
/** what was measured of a picture or a clip (its shape, and how many pixels it really has), so stepping back to a
    thing does not wait for it again */
const shapes = new Map<string, { r: number; w: number }>();

type StageKind = 'media' | 'sound' | 'page' | 'voice' | 'skill' | 'brand' | 'none';
const stageOf = (item: LibraryItem): StageKind =>
  item.kind === 'voice' ? 'voice'
  : item.kind === 'skill' ? 'skill'
  : item.kind === 'brand' && (item.colors?.length || item.fonts?.length) ? 'brand'
  : item.images.length || item.video ? 'media'
  : item.kind === 'file' && item.file?.type === 'audio' && item.audio ? 'sound'
  : item.kind === 'file' && item.file?.text ? 'page'
  : 'none';

/** a plain file is named for what it is */
const kindOf = (item: LibraryItem) => (item.kind !== 'file'
  ? { word: KIND_LABEL[item.kind].one, icon: KIND_LABEL[item.kind].icon }
  : item.file?.type === 'video' ? { word: 'Clip', icon: 'film' }
  : item.file?.type === 'image' ? { word: 'Picture', icon: 'image' }
  : item.file?.type === 'audio' ? { word: 'Sound', icon: 'wave' }
  : { word: 'Document', icon: 'doc' });

/** keep what is on screen: the browser saves it under the thing's name */
function save(url: string, name: string) {
  const ext = /^data:(\w+)\/([\w+.-]+)/.exec(url)?.[2]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg').replace('mpeg', 'mp3') ?? /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url)?.[1] ?? '';
  const a = document.createElement('a');
  a.href = url; a.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'file'}${ext ? `.${ext}` : ''}`; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"]');

export function ItemViewer({ item, siblings, onStep, onClose, onAskAva, onMoveKind, menu }: {
  item: LibraryItem;
  /** the things of its section, in order: left and right walk them */
  siblings: string[];
  onStep?: (id: string) => void;
  onClose: () => void;
  onAskAva: () => void;
  onMoveKind: (id: string, to: LibraryKind) => void;
  /** what the three dots hold after this viewer's own lines: the lines of a tile's menu, and its ID */
  menu: MenuItems;
}) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const phone = useMedia(PHONE);
  const kind = stageOf(item);
  const hasClip = (item.kind === 'character' || item.kind === 'file') && !!item.video;
  const [at, setAt] = useState<number | 'clip'>(hasClip ? 'clip' : 0);
  useEffect(() => { setAt(hasClip ? 'clip' : 0); }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopAudio(item.id), [item.id]);

  const n = item.images.length;
  const clip = at === 'clip' && hasClip;
  const idx = clip ? -1 : Math.min(typeof at === 'number' ? at : 0, Math.max(0, n - 1));

  /* the shape of the room: the clip's or the first picture's, so walking a thing's pictures does not resize it */
  const key = item.images[0] ?? item.video ?? '';
  const [shape, setShape] = useState<{ r: number; w: number } | null>(() => shapes.get(key) ?? null);
  useEffect(() => {
    const known = shapes.get(key);
    setShape(known ?? null);
    if (known || !item.images[0]) return;
    let live = true;
    const img = new Image();
    img.onload = () => { if (!live || !img.naturalWidth || !img.naturalHeight) return; const m = { r: img.naturalWidth / img.naturalHeight, w: img.naturalWidth }; shapes.set(key, m); setShape(m); };
    img.src = item.images[0];
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const learn = (w: number, h: number) => { if (!w || !h || shapes.has(key)) return; const m = { r: w / h, w }; shapes.set(key, m); setShape(m); };

  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const rail = vp.w < 1000 ? 300 : RAIL;
  const maxH = Math.min(vp.h - 48, 920);
  const maxW = Math.min(vp.w - 48, 1560) - rail;
  const minH = Math.min(maxH, 540);
  let w = Math.min(maxW, PAGE[kind] ?? 560);
  let h = 0;
  if (kind === 'media') {
    const r = shape?.r ?? 1;
    h = maxH; w = h * r;
    if (w > maxW) { w = maxW; h = w / r; }
    // a small picture is not blown up past twice its own pixels: large, never soft
    const cap = shape && !item.video ? shape.w * 2 : Infinity;
    if (w > cap) { w = cap; h = w / r; }
    // very tall or very wide footage still leaves the rail its room
    w = Math.max(Math.round(w), 300); h = Math.round(h);
  }
  const vars = { '--lv-w': `${w}px`, '--lv-h': `${h}px`, '--lv-rail': `${rail}px`, '--lv-min': `${minH}px`, '--lv-max': `${maxH}px`, '--lv-shape': String(shape?.r ?? 1) } as CSSProperties;

  /* left and right walk the section */
  const here = siblings.indexOf(item.id);
  const prev = onStep && siblings.length > 1 && here >= 0 ? siblings[(here - 1 + siblings.length) % siblings.length] : undefined;
  const next = onStep && siblings.length > 1 && here >= 0 ? siblings[(here + 1) % siblings.length] : undefined;
  const video = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || document.querySelector('.menu[role="menu"]')) return;
      if (e.key === 'ArrowLeft' && prev) { e.preventDefault(); onStep?.(prev); }
      else if (e.key === 'ArrowRight' && next) { e.preventDefault(); onStep?.(next); }
      else if (e.key === ' ' && video.current && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); if (video.current.paused) void video.current.play(); else video.current.pause(); }
      else if ((e.key === 'm' || e.key === 'M') && video.current) { e.preventDefault(); video.current.muted = !video.current.muted; }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [prev, next, onStep]);

  /* pictures of a character, a product, a style: more can be added, the one on screen removed */
  const fileRef = useRef<HTMLInputElement>(null);
  const many = studio && item.kind !== 'file' && kind !== 'voice' && kind !== 'skill';
  const add = async (files: File[]) => {
    if (!files.length) return;
    const { list } = await fromFiles(files);
    const imgs = list.map((x) => (x.media === 'video' ? x.poster : x.media === 'image' ? x.src : undefined)).filter((x): x is string => !!x);
    if (!imgs.length) { toast('Choose an image.'); return; }
    const cur = sel.libraryItem(getState(), item.id);
    if (!cur) return;
    actions.updateLibraryItem(item.id, { images: [...cur.images, ...imgs] });
    setAt(cur.images.length);
  };
  const removeCurrent = () => {
    const cur = sel.libraryItem(getState(), item.id);
    if (!cur || !cur.images.length || idx < 0) return;
    const before = cur.images;
    const k = Math.min(idx, before.length - 1);
    actions.updateLibraryItem(item.id, { images: before.filter((_, x) => x !== k) });
    setAt(Math.max(0, k - 1));
    toast('Removed the image', { action: { label: 'Undo', run: () => actions.updateLibraryItem(item.id, { images: before }) } });
  };

  /* the three dots: what this viewer adds, then what a tile's own menu has */
  const kinds = kindsFor(item);
  /** what is on screen, as a file to keep */
  const file = clip ? item.video : item.images[idx] ?? (kind === 'sound' ? item.audio : undefined);
  const more = useMemo<MenuItems>(() => {
    const out: MenuItems = [];
    if (file) out.push({ label: 'Download', icon: 'download', onSelect: () => save(file, item.name) });
    if (many) {
      out.push({ label: 'Add images', icon: 'plus', onSelect: () => fileRef.current?.click() });
      if (n && !clip) out.push({ label: 'Remove this image', icon: 'close', onSelect: removeCurrent });
    }
    if (studio && item.kind !== 'file' && kinds.length > 1) {
      out.push({ label: 'Kind', icon: KIND_LABEL[item.kind].icon, hint: KIND_LABEL[item.kind].one, items: kinds.map((k) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, checked: k === item.kind, onSelect: () => { if (k !== item.kind) onMoveKind(item.id, k); } })) });
    }
    // the tile's own lines follow without a rule: together they are still a handful
    return [...out, ...(menu[0] === 'sep' ? menu.slice(1) : menu)];
  }, [menu, many, n, clip, studio, file, item.id, item.name, item.kind, kinds.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  /* the keys belong to the viewer from the start: the arrows walk, Space plays. No control is lit before it is asked for. */
  const frame = useRef<HTMLDivElement | null>(null);
  useEffect(() => { frame.current?.focus({ preventScroll: true }); }, []);

  const k = kindOf(item);
  // a skill that can be run carries an example of what it makes
  const run = useMemo(() => skillOf(item), [item]);
  const head = (
      <header className="lv-rh">
        <span className="lv-kind"><Icon name={k.icon} size={15} /><span className="label">{k.word}</span></span>
        {siblings.length > 1 && here >= 0 ? <span className="lv-count mono">{here + 1} / {siblings.length}</span> : null}
        <span className="spacer" />
        {studio ? (
          <Menu
            align="end" width={248} items={more}
            trigger={(props) => <button type="button" className="ib" aria-label={`More for ${item.name}`} title="More" {...props}><Icon name="more" /></button>}
          />
        ) : null}
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>
  );
  return (
    <div ref={frame} tabIndex={-1} className={`lv-in is-${kind}${phone ? ' is-phone' : ''}`} style={vars} data-id={item.id}>
      {phone ? head : null}
      <div className="lv-stage" data-drop-item={many ? item.id : undefined}>
        {kind === 'media' ? (
          <div className="lv-media" key={item.id}>
            {clip ? (
              <Clip item={item} video={video} onShape={learn} />
            ) : (
              <Img key={item.images[idx] ?? 'none'} src={item.images[idx]} icon={k.icon} alt={n ? `${item.name}${n > 1 ? `, image ${idx + 1} of ${n}` : ''}` : ''} />
            )}
            {n > 1 || (hasClip && item.kind !== 'file') ? (
              <div className="lv-thumbs" role="group" aria-label="Images">
                {hasClip ? (
                  <button type="button" className="lb-thumb" aria-pressed={clip} aria-label="Clip" onClick={() => setAt('clip')}>
                    <Img src={item.images[0]} icon="film" /><span className="lb-thumb-play"><Icon name="play" size={11} /></span>
                  </button>
                ) : null}
                {item.images.map((src, i) => (
                  <button key={src + i} type="button" className="lb-thumb" aria-pressed={!clip && i === idx} aria-label={`Image ${i + 1} of ${n}`} onClick={() => setAt(i)}>
                    <Img src={src} />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : kind === 'sound' ? (
          <div className="lv-sound" key={item.id}>
            <PlayButton playKey={item.id} src={item.audio ?? ''} name={item.name} size="lg" />
            <LiveWave playKey={item.id} seed={item.id} bars={72} className="lv-wave" />
          </div>
        ) : kind === 'page' ? (
          <pre className="lv-page mono" key={item.id} tabIndex={0}>{item.file?.text}</pre>
        ) : kind === 'voice' ? (
          <div className="lv-tools" key={item.id}><VoiceStudio item={item} studio={studio} /></div>
        ) : kind === 'skill' ? (
          <div className={`lv-tools${run ? ' lv-skill' : ''}`} key={item.id}>
            {run ? (
              <div className="lv-sk" data-kind={run.show.kind} data-wide={run.show.kind === 'video' && ratioValue(run.show.ratio) >= 1 ? '' : undefined} style={{ '--ar': ratioValue(run.show.ratio) } as CSSProperties}>
                <div className="lv-sk-pic">{run.show.kind === 'video' ? <SkillPlayer show={run.show} /> : <SkillPicture sk={run} play big />}</div>
                {studio ? <button type="button" className="btn pri lv-sk-use" onClick={() => navigate(`${routes.home()}?skill=${item.id}`)}>Use</button> : null}
              </div>
            ) : null}
            {run ? <div className="lv-sk-ed"><SkillEditor item={item} studio={studio} /></div> : <SkillEditor item={item} studio={studio} />}
          </div>
        ) : kind === 'brand' ? (
          <div className="lv-tools" key={item.id}>
            {item.colors?.length ? <BigSwatches item={item} /> : null}
            {item.fonts?.length ? <Specimens item={item} /> : null}
            {n ? <div className="lv-brand-imgs">{item.images.map((src, i) => <Img key={src + i} src={src} alt={`${item.name}, image ${i + 1}`} />)}</div> : null}
          </div>
        ) : (
          <div className="lv-none" key={item.id}>
            <Icon name={k.icon} size={30} />
            {many ? <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}><Icon name="plus" size={15} />Add images</button> : null}
          </div>
        )}
        {prev ? <button type="button" className="ib glass lv-step prev" onClick={() => onStep?.(prev)} aria-label="Previous" title="Previous  ←"><Icon name="chevronLeft" /></button> : null}
        {next ? <button type="button" className="ib glass lv-step next" onClick={() => onStep?.(next)} aria-label="Next" title="Next  →"><Icon name="chevronRight" /></button> : null}
        <input ref={fileRef} type="file" hidden multiple accept="image/*" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void add(f); }} />
      </div>

      <aside className="lv-rail" aria-label="About it">
        {phone ? null : head}
        <div className="lv-rb" key={item.id}>
          <Name item={item} studio={studio} />
          <Reads item={item} studio={studio} />
          <Tags item={item} studio={studio} />
          <UsedIn item={item} />
        </div>
        <footer className="lv-rf">
          <button type="button" className="btn lv-ask" onClick={onAskAva}><AvaGlyph size={16} />Ask AVA</button>
        </footer>
      </aside>
    </div>
  );
}

/* ====================================================================================================
   the clip: it plays by itself, quietly. A press on the picture pauses; the line under it scrubs.
   ==================================================================================================== */

function Clip({ item, video, onShape }: { item: LibraryItem; video: React.RefObject<HTMLVideoElement | null>; onShape: (w: number, h: number) => void }) {
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [t, setT] = useState(0);
  const [d, setD] = useState(item.file?.duration ?? 0);
  const bar = useRef<HTMLDivElement | null>(null);
  const toggle = () => { const v = video.current; if (!v) return; if (v.paused) void v.play(); else v.pause(); };
  const seek = (clientX: number) => {
    const v = video.current; const el = bar.current;
    if (!v || !el || !d) return;
    const r = el.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    v.currentTime = f * d;
    setT(f * d);
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); seek(e.clientX); };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e.clientX); };
  const keys = (e: RKeyboardEvent<HTMLDivElement>) => {
    const v = video.current;
    if (!v || !d) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); v.currentTime = Math.max(0, Math.min(d, v.currentTime + (e.key === 'ArrowRight' ? 1 : -1))); }
  };
  return (
    <div className={`lv-clip${playing ? '' : ' is-paused'}`}>
      <video
        ref={video} src={item.video} poster={item.images[0]} muted={muted} autoPlay loop playsInline aria-label={`${item.name}, clip`}
        onClick={toggle}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { const v = e.currentTarget; if (Number.isFinite(v.duration)) setD(v.duration); onShape(v.videoWidth, v.videoHeight); }}
      />
      <div className="lv-ctl">
        <button type="button" className="lv-cb" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause  Space' : 'Play  Space'}><Icon name={playing ? 'pause' : 'play'} /></button>
        <span className="lv-time mono">{fmtTime(t)}</span>
        <div
          ref={bar} className="lv-bar" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(t)} aria-valuetext={fmtTime(t)}
          onPointerDown={down} onPointerMove={move} onKeyDown={keys}
        >
          <i style={{ transform: `scaleX(${d ? Math.min(1, t / d) : 0})` }} />
        </div>
        <span className="lv-time mono">{fmtTime(d)}</span>
        <button type="button" className="lv-cb" onClick={() => { const v = video.current; if (v) v.muted = !v.muted; }} aria-label={muted ? 'Sound on' : 'Mute'} title={muted ? 'Sound on  M' : 'Mute  M'}><Icon name={muted ? 'mute' : 'volume'} /></button>
      </div>
    </div>
  );
}

/* ====================================================================================================
   the rail: its name, where it lives, the words AVA reads, where it is used
   ==================================================================================================== */

function Name({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const s = useAppState();
  const by = sel.person(s, item.by);
  const at = sectionOf(s, item);
  const d = useDraft(item.name, (v) => actions.updateLibraryItem(item.id, { name: v }), { normalize: (v) => v.trim() || null });
  const voice = item.kind === 'voice' ? item.voice?.accent ?? '' : '';
  const meta = [voice, at?.sec.title, by.short, fmtAgoLong(item.updatedAt)].filter(Boolean).join(' · ');
  return (
    <div className="lv-name">
      {studio ? (
        <AutoTextarea
          className="lv-title" rows={1} {...d.bind} aria-label="Name" maxLength={80} spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
            if (e.key === 'Escape') { e.stopPropagation(); d.revert(); e.currentTarget.blur(); }
          }}
        />
      ) : (
        <h2 className="lv-title">{item.name}</h2>
      )}
      <p className="lv-meta">
        {meta}
        {isSessionItem(item) ? <span className="lv-warn" title="Part of this lives in the browser tab it was added in, and is gone after a reload. Upload a smaller image to keep it.">This tab only</span> : null}
      </p>
    </div>
  );
}

function Reads({ item, studio }: { item: LibraryItem; studio: boolean }) {
  const d = useDraft(item.description, (v) => actions.updateLibraryItem(item.id, { description: v }), { normalize: (v) => v.trim() });
  if (!studio) return item.description ? <p className="lv-reads">{item.description}</p> : null;
  return <AutoTextarea {...d.bind} rows={2} className="lv-reads" aria-label="What AVA and Claude read about it" placeholder={item.kind === 'skill' ? 'One line: what this skill is for' : 'Describe it for AVA: when and how to use it'} />;
}

function UsedIn({ item }: { item: LibraryItem }) {
  const s = useAppState();
  const projects = item.usedIn.map((id) => sel.project(s, id)).filter((p): p is Project => !!p);
  if (!projects.length) return null;
  const shown = projects.slice(0, 3);
  return (
    <section className="lv-used" aria-label="Used in">
      <h3 className="label">Used in{projects.length > 1 ? <span>{projects.length}</span> : null}</h3>
      <ul>
        {shown.map((p) => {
          const vs = sel.visibleVersions(s, p.id);
          const poster = vs[vs.length - 1]?.poster ?? p.poster;
          return (
            <li key={p.id}>
              <Link to={openPath(s, p)} className="lv-used-i" data-id={p.id} draggable={false}>
                <span className="lv-used-th"><Img src={poster} icon="film" /></span>
                <span className="ellipsis">{p.title}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
