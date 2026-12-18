/* The Editor: the studio's view of a timeline, on a computer.

   What is on screen is the timeline's composition, not a render of it: the frame plays what the tracks hold, at
   the playhead, and pressing Play runs the same clock the timeline's playhead rides on. Dropping something on the
   frame puts it into the cut at the playhead, so it is in the frame at once.

   - The frame is always in the middle of the stage. The Media Panel floats beside the island and never pushes it:
     while the panel is open the stage keeps the same room on both sides, so the frame may get a little smaller but
     its centre does not move.
     The chat on the right does not move it either: the stage leaves the same room on the left.
   - Under the frame, Play and the time. At the foot, the timeline's bar: Timeline (open or close the tracks), the
     timeline this is and the project's others, and Render. Closed, that bar is all there is of it.
   - A project holds several timelines; they are switched and made in that one menu, inside the project.
   - Render freezes the composition as the next version of this timeline. Renders, and the notes people leave on
     them, live in the project's render history (ProjectScreen), not here.

   Clients, review links and phones never see this: they watch renders (VideoView). */
import './video.css';
import './editor.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { actions, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Aspect, Composition, Project, Timeline } from '@/data/types';
import { setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { IslandButton } from '@/canvaskit/Island';
import { useSide } from '@/shell/side';
import { TIMELINE_ADD, type TimelineAdd } from '@/shell/events';
import { AssetsDrawer, mediaPanelId } from '../AssetsDrawer';
import { ASSET_MIME, dragged, isAssetDrag, isFileDrag, stillOf, type AssetRef } from '../media/assets';
import { useLocal } from '../media/local';
import { Clock, editor, useClock } from './clock';
import { CompStage, type Ghost } from './CompStage';
import { Tracks } from './Tracks';
import { addAt, clipFromAdd, compFromRender, compOf, cutGaps, closeGaps, endOf, findClip, fitClip, isBlank, lenOf, mainTrack, mark, putClip, removeClip, splitClip, clipAt, trackKind, type Target } from './comp';
import { aspectRatio, inFolders, pickTimeline } from './model';
import { selectTimeline } from './TimelineTabs';
import { openRender } from '../renders';

/** keys are the Editor's, except while someone is writing, talking in the chat, or working in the Media Panel */
const NOT_OURS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], .chat, .ava-dock, .ctray, .ad';

/* ---------- what each timeline was before the last changes (Undo and Redo), kept while the app is open ---------- */
const HIST = new Map<string, { past: Composition[]; future: Composition[] }>();
const hist = (id: string) => { let h = HIST.get(id); if (!h) { h = { past: [], future: [] }; HIST.set(id, h); } return h; };

/** What a drop carries, as things for the timeline: an asset from the Media Panel, or files from the desktop. */
export function itemsFromDrop(dt: DataTransfer): TimelineAdd[] {
  const raw = dt.getData(ASSET_MIME);
  if (raw) {
    try {
      const a = JSON.parse(raw) as AssetRef;
      const full = dragged();
      const known = full && full.id === a.id ? full : undefined;
      if (a.kind === 'audio') return [{ lane: known?.sound === 'voice' ? 'voice' : 'music', label: a.name, src: a.src, duration: known?.duration }];
      return [{ lane: 'video', label: a.name, src: a.src, poster: a.poster ?? (a.kind === 'image' ? a.src : undefined), duration: a.kind === 'image' ? 4 : known?.duration }];
    } catch { return []; }
  }
  const out: TimelineAdd[] = [];
  for (const f of Array.from(dt.files ?? [])) {
    const src = URL.createObjectURL(f);
    const label = f.name.replace(/\.[^.]+$/, '') || f.name;
    if (f.type.startsWith('audio/')) out.push({ lane: 'music', label, src });
    else if (f.type.startsWith('image/')) out.push({ lane: 'video', label, src, poster: src, duration: 4 });
    else if (f.type.startsWith('video/')) out.push({ lane: 'video', label, src });
  }
  return out;
}

/** How long a clip or a sound really is (asked once it is on the timeline, when nobody told us). */
function lengthOf(src: string, kind: 'video' | 'audio'): Promise<number | null> {
  return new Promise((done) => {
    const el = document.createElement(kind);
    const end = (x: number | null) => { el.removeAttribute('src'); done(x); };
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () => end(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    el.onerror = () => end(null);
    window.setTimeout(() => end(null), 6000);
    el.src = src;
  });
}

/** a drag has left this element (told by the pointer's place: a child being entered is not leaving) */
export function leftIt(e: RDragEvent<HTMLElement>): boolean {
  const r = e.currentTarget.getBoundingClientRect();
  return e.clientX <= r.left || e.clientX >= r.right || e.clientY <= r.top || e.clientY >= r.bottom;
}

export function Editor({ project: p }: { project: Project }) {
  const s = useAppState();
  const { query } = useLocation();
  const tlParam = query.get('tl');
  const tl = useMemo(() => pickTimeline(s, p, tlParam, null), [s, p, tlParam]);
  const tlId = tl?.id;
  // the address names the timeline on screen
  useEffect(() => {
    if (!tlId) return;
    const main = sel.mainTimeline(getState(), p.id);
    const want = main && main.id === tlId ? null : tlId;
    if ((tlParam || null) !== want) setQuery({ tl: want });
  }, [tlId, tlParam, p.id]);

  const comp = compOf(s, p, tl);
  const len = lenOf(comp);
  const blank = isBlank(comp);
  const clock = useMemo(() => new Clock(), [tlId]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { clock.setLen(len); }, [clock, len]);
  useEffect(() => { editor.clock = clock; return () => { clock.pause(); if (editor.clock === clock) editor.clock = null; }; }, [clock]);

  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { setPicked(null); }, [tlId]);
  const tlOpen = s.timelineOpen;

  // a timeline with nothing on it, in a project that has footage waiting, opens with the media beside it
  const local = useLocal(p.id);
  const footage = local.uploads.length + sel.generations(s, p.id).length > 0;
  const [mediaOpen, setMediaOpen] = useState(false);
  const start = useRef(false);
  start.current = blank && footage;
  useEffect(() => { setMediaOpen(start.current); }, [p.id]);
  const toggleMedia = useCallback(() => setMediaOpen((o) => !o), []);
  const openMedia = useCallback(() => setMediaOpen(true), []);

  const latest = tl ? sel.latest(s, p.id, tl.id) : undefined;
  /** the composition has changed since its last render (or was never rendered) */
  const dirty = useMemo(
    () => !blank && (!latest || (!!tlId && !!s.comps?.[tlId] && JSON.stringify(s.comps[tlId]) !== JSON.stringify(compFromRender(s, p, tl, latest)))),
    [blank, latest, tlId, s, p, tl],
  );
  const side = useSide();

  /* ---------- changes: every one is a step of Undo ---------- */
  const live = useRef({ comp, tlId, picked });
  live.current = { comp, tlId, picked };
  const commit = useCallback((next: Composition) => {
    const { comp: cur, tlId: id } = live.current;
    if (!id || next === cur) return;
    const h = hist(id);
    h.past.push(cur); if (h.past.length > 80) h.past.shift();
    h.future = [];
    live.current.comp = next;
    actions.setComp(id, next);
  }, []);
  const undo = useCallback(() => {
    const { comp: cur, tlId: id } = live.current;
    const h = id ? hist(id) : null;
    const prev = h?.past.pop();
    if (!id || !h || !prev) return;
    h.future.push(cur);
    live.current.comp = prev;
    actions.setComp(id, prev);
  }, []);
  const redo = useCallback(() => {
    const { comp: cur, tlId: id } = live.current;
    const h = id ? hist(id) : null;
    const next = h?.future.pop();
    if (!id || !h || !next) return;
    h.past.push(cur);
    live.current.comp = next;
    actions.setComp(id, next);
  }, []);
  const h = tlId ? hist(tlId) : null;

  /** Put things on the timeline. With a target they go where they were dropped; without, at the playhead. */
  const add = useCallback((items: TimelineAdd[], where?: { target: Target; at: number }, quiet?: boolean) => {
    const id = live.current.tlId;
    if (!id || !items.length) return;
    let c = live.current.comp;
    let cursor = where?.at ?? clock.t;
    const at0 = cursor;
    let last: string | null = null;
    const names: string[] = [];
    const unknown: { id: string; src: string; kind: 'video' | 'audio' }[] = [];
    items.forEach((a) => {
      if (a.lane === 'transition') {
        const r = mark(c, 'tr', a.label, cursor);
        if (r) { c = r.comp; last = r.id; names.push(`${a.label} transition`); } else toast('A transition sits on a clip. Put a clip on the timeline first.');
        return;
      }
      let clip = clipFromAdd(a);
      if (!clip) return;
      // captions carry their words (here: the brief, three words at a time)
      if (a.lane === 'captions') clip = { ...clip, label: p.brief.replace(/\s+/g, ' ').trim() || 'Captions follow the voice' };
      const r = where && !clip.fx ? putClip(c, clip, where.target, cursor) : addAt(c, clip, cursor);
      c = r.comp; last = r.id; names.push(a.lane === 'captions' ? 'Captions' : a.label);
      if ((clip.kind === 'video' || clip.kind === 'audio') && clip.src && !clip.max && !clip.fx) unknown.push({ id: r.id, src: clip.src, kind: clip.kind });
      // several things at once follow one another
      const put = findClip(c, r.id);
      if (put && trackKind(clip.kind) === 'media') cursor = endOf(put.clip);
    });
    if (!last) return;
    commit(c);
    setPicked(last);
    // the frame shows what was just placed
    const first = findClip(c, last);
    if (!where && first && (clock.t < first.clip.start || clock.t >= endOf(first.clip))) clock.seek(first.clip.start);
    if (!quiet) toast(`${names.length === 1 ? `“${names[0]}”` : `${names.length} things`} added at ${fmtTime(at0)}`, { action: { label: 'Undo', run: undo } });
    unknown.forEach((u) => {
      void lengthOf(u.src, u.kind).then((d) => {
        if (!d || live.current.tlId !== id) return;
        const cur = live.current.comp;
        const hit = findClip(cur, u.id);
        if (!hit || Math.abs(hit.clip.dur - d) < 0.05) return;
        const next = fitClip(cur, u.id, d);
        live.current.comp = next;
        actions.setComp(id, next); // the same step of Undo as the drop
      });
    });
  }, [clock, commit, undo, p.brief]);

  // the Media Panel adds at the playhead (media/place.ts)
  useEffect(() => {
    const on = (e: Event) => { const item = (e as CustomEvent<TimelineAdd>).detail; if (item) add([item]); };
    window.addEventListener(TIMELINE_ADD, on);
    return () => window.removeEventListener(TIMELINE_ADD, on);
  }, [add]);

  /* ---------- dropping on the player ---------- */
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const overStage = (e: RDragEvent<HTMLElement>) => {
    if (!isAssetDrag(e) && !isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (ghost) return;
    const a = isAssetDrag(e) ? dragged() : null;
    setGhost(a ? { kind: a.kind, still: stillOf(a), name: a.label ?? a.name } : { kind: 'video', name: 'Drop to place it here' });
  };
  // by where the pointer is, not by what it entered: Safari does not say what a drag moved on to
  const leaveStage = (e: RDragEvent<HTMLElement>) => { if (leftIt(e)) setGhost(null); };
  const dropStage = (e: RDragEvent<HTMLElement>) => {
    if (!isAssetDrag(e) && !isFileDrag(e)) return;
    e.preventDefault();
    setGhost(null);
    add(itemsFromDrop(e.dataTransfer), undefined, tlOpen);
  };
  const dropOnTrack = useCallback((dt: DataTransfer, target: Target, at: number) => add(itemsFromDrop(dt), { target, at }, true), [add]);

  /* ---------- keys ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(NOT_OURS) || document.querySelector('.scrim, .rv')) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod || e.altKey) return;
      const { comp: c, picked: id } = live.current;
      switch (key) {
        case ' ': if (t?.closest?.('button, a, [role="button"]')) return; e.preventDefault(); clock.toggle(); break;
        case 't': e.preventDefault(); actions.setTimelineOpen(!getState().timelineOpen); break;
        case 'a': e.preventDefault(); toggleMedia(); break;
        case 'm': e.preventDefault(); clock.set({ muted: !clock.muted }); break;
        case 's': { const m = mainTrack(c); const hit = findClip(c, id)?.clip ?? (m ? clipAt(m, clock.t) : undefined); if (hit) { e.preventDefault(); commit(splitClip(c, hit.id, clock.t)); } break; }
        case 'backspace': case 'delete': if (id) { e.preventDefault(); commit(removeClip(c, id)); setPicked(null); } break;
        case 'g': if (cutGaps(c)) { e.preventDefault(); commit(closeGaps(c)); } break;
        case 'arrowleft': e.preventDefault(); clock.pause(); clock.seek(clock.t - (e.shiftKey ? 5 : 1)); break;
        case 'arrowright': e.preventDefault(); clock.pause(); clock.seek(clock.t + (e.shiftKey ? 5 : 1)); break;
        case 'home': e.preventDefault(); clock.seek(0); break;
        case 'end': e.preventDefault(); clock.seek(clock.len); break;
        case 'escape': if (id) setPicked(null); break;
        default:
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clock, commit, undo, redo, toggleMedia]);

  /* ---------- Render: the composition, frozen as the next version of this timeline ---------- */
  const [rendering, setRendering] = useState(false);
  const render = () => {
    if (!tl || blank || rendering) return;
    clock.pause();
    setRendering(true);
    const snapshot = live.current.comp;
    window.setTimeout(() => {
      setRendering(false);
      // the composition a render was made from is the timeline's own from now on
      if (!getState().comps?.[tl.id]) actions.setComp(tl.id, snapshot);
      const id = actions.renderTimeline(p.id, tl.id, snapshot, lenOf(snapshot));
      const v = id ? sel.version(getState(), id) : undefined;
      if (v) toast(`${tl.name} · v${v.n} is rendered`, { action: { label: 'Open', run: () => openRender(v.id) } });
    }, 1500);
  };

  const ar = aspectRatio(tl?.aspect ?? p.aspect);
  const open = sel.notes(s, p.id, latest?.id).filter((n) => n.status === 'open' || n.status === 'claude').length;
  const media = <AssetsDrawer project={p} open={mediaOpen} onToggle={toggleMedia} floating tabsHead />;

  return (
    <div className="vv has-tools editor ed" data-id={p.id}>
      <section className={`vv-stage ed-stage tl-open${mediaOpen ? ' ed-media' : ''}${side.open ? ' ed-side' : ''}`} aria-label="Editor">
        <div className={`vv-area ed-area${ghost ? ' is-over' : ''}`} onDragEnter={overStage} onDragOver={overStage} onDragLeave={leaveStage} onDrop={dropStage}>
          <div className="ed-fit" style={{ '--ar': ar.toFixed(4) } as CSSProperties}>
            {blank && !ghost ? (
              <button type="button" className="ed-frame ed-blank" onClick={openMedia} aria-label="Add a clip">
                <span className="vv-start-plus" aria-hidden="true"><Icon name="plus" size={22} /></span>
                <span className="vv-start-frame-l">Drag a clip here</span>
              </button>
            ) : (
              <div className="ed-frame" onClick={() => clock.toggle()} role="button" tabIndex={-1} aria-label={`${tl?.name ?? 'Timeline'}: play or pause`}>
                <CompStage comp={comp} clock={clock} ghost={ghost} />
                <BigPlay clock={clock} />
              </div>
            )}
          </div>
          <Transport clock={clock} disabled={blank} />
        </div>
        <div className="vv-tools">
          <div className="ck2-isl vv-isl" role="toolbar" aria-label="Editor tools" aria-orientation="vertical">
            <IslandButton
              label={mediaOpen ? 'Close media' : 'Media'} hotkey="A" icon="plus" primary pressed={mediaOpen} expanded={mediaOpen}
              controls={mediaOpen ? mediaPanelId(p.id) : undefined} className="ck2-plus" onClick={toggleMedia}
            />
            {latest ? (
              <IslandButton
                label={open ? `${open} open ${open === 1 ? 'note' : 'notes'} on v${latest.n}` : `Annotate v${latest.n}`}
                icon={<span className="ed-pen"><Icon name="draw" />{open ? <i aria-hidden="true">{open}</i> : null}</span>} onClick={() => openRender(latest.id)}
              />
            ) : null}
          </div>
          {media}
        </div>
        <div className="vv-tl-wrap">
          <Tracks
            open={tlOpen} onToggle={() => actions.setTimelineOpen(!tlOpen)}
            lead={tl ? <TimelineMenu project={p} current={tl} /> : null}
            tail={rendering ? (
              <span className="ed-render is-busy" role="status"><i className="ed-spin" aria-hidden="true" />Rendering</span>
            ) : dirty || !latest ? (
              <button type="button" className="ed-render is-due" onClick={render} disabled={blank} title={latest ? `Render this timeline as v${latest.n + 1}` : 'Render this timeline as v1'}>
                <Icon name="render" />Render{latest ? ` v${latest.n + 1}` : ''}
              </button>
            ) : (
              <button type="button" className="ed-render" onClick={() => openRender(latest.id)} title={`v${latest.n} is this timeline as it stands. Open the render and its notes.`}>
                <Icon name="check" />v{latest.n} rendered{open ? <span className="tk-n">{open}</span> : null}
              </button>
            )}
            comp={comp} clock={clock} picked={picked} onPick={setPicked} onCommit={commit} onUndo={undo} onRedo={redo}
            canUndo={!!h?.past.length} canRedo={!!h?.future.length} onDropAsset={dropOnTrack} onOpenMedia={openMedia}
          />
        </div>
        {/* the arrival from Home opens the timeline and the media through this (flow/arrive/editor.ts) */}
        <button type="button" hidden className="vv-start-card" data-start="timeline" tabIndex={-1} onClick={() => { actions.setTimelineOpen(true); openMedia(); }} />
      </section>
    </div>
  );
}

/** The big Play on a frame that is standing at its start. */
function BigPlay({ clock }: { clock: Clock }) {
  const idle = useClock(clock, (c) => !c.playing && c.t < 0.05 && c.len > 0);
  return idle ? <span className="vv-bigplay" aria-hidden="true"><Icon name="play" /></span> : null;
}

/** Play, the time and a line to move along, under the frame and as centred as it is. */
function Transport({ clock, disabled }: { clock: Clock; disabled: boolean }) {
  const playing = useClock(clock, (c) => c.playing);
  const muted = useClock(clock, (c) => c.muted);
  const t = useClock(clock, (c) => Math.floor(c.t * 10) / 10);
  const len = useClock(clock, (c) => c.len);
  const bar = useRef<HTMLDivElement | null>(null);
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const was = clock.playing;
    clock.pause();
    const to = (x: number) => { const r = el.getBoundingClientRect(); clock.seek(((x - r.left) / Math.max(1, r.width)) * clock.len); };
    to(e.clientX);
    const move = (ev: PointerEvent) => to(ev.clientX);
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (was) clock.play(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const key = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); clock.seek(clock.t + (e.key === 'ArrowLeft' ? -1 : 1)); }
  };
  return (
    <div className="vv-transport ed-tr-c" role="group" aria-label="Playback">
      <button type="button" className="ib vv-play" onClick={() => clock.toggle()} disabled={disabled} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause  Space' : 'Play  Space'}>
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <span className="vv-time mono" aria-hidden="true">
        <span className="vv-time-now">{fmtTime(t)}</span>
        <span className="vv-time-dur"><span className="vv-time-sep">/</span><span>{fmtTime(len)}</span></span>
      </span>
      <div className="ed-scrub" ref={bar} role="slider" tabIndex={disabled ? -1 : 0} aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={Math.round(t)} aria-valuetext={fmtTime(t)} onPointerDown={disabled ? undefined : drag} onKeyDown={key}>
        <ScrubFill clock={clock} />
      </div>
      <button type="button" className="ib" onClick={() => clock.set({ muted: !muted })} aria-label={muted ? 'Turn sound on' : 'Mute'} title={muted ? 'Sound on  M' : 'Mute  M'}>
        <Icon name={muted ? 'mute' : 'volume'} />
      </button>
    </div>
  );
}
function ScrubFill({ clock }: { clock: Clock }) {
  const k = useClock(clock, (c) => (c.len > 0 ? c.t / c.len : 0));
  return <><i className="ed-scrub-f" style={{ transform: `scaleX(${k})` }} /><i className="ed-scrub-k" style={{ left: `${k * 100}%` }} /></>;
}

/* ---------- the project's timelines: which one this is, the others, a new one ---------- */
const SHAPES: Aspect[] = ['9:16', '16:9', '1:1', '4:5'];

function TimelineMenu({ project: p, current }: { project: Project; current: Timeline }) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const every = sel.timelines(s, p.id);
  const groups = inFolders(every);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { const t = e.target as HTMLElement; if (root.current?.contains(t) || t.closest?.('.menu')) return; setOpen(false); setRenaming(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu')) { e.stopPropagation(); setOpen(false); setRenaming(null); } };
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key, true); };
  }, [open]);

  const pick = (t: Timeline) => { selectTimeline(p, t.id); setOpen(false); };
  const fresh = () => {
    const id = actions.createTimeline(p.id, { name: `Timeline ${every.length + 1}`, aspect: current.aspect, folder: current.folder });
    selectTimeline(p, id);
    setRenaming(id);
  };
  const duplicate = (t: Timeline) => {
    const id = actions.createTimeline(p.id, { name: `${t.name} copy`, aspect: t.aspect, folder: t.folder, comp: compOf(getState(), p, t) });
    selectTimeline(p, id);
    setRenaming(id);
  };
  const remove = (t: Timeline) => {
    const next = every.find((x) => x.id !== t.id);
    if (t.id === current.id && next) selectTimeline(p, next.id);
    const d = actions.deleteTimeline(t.id);
    if (d) toast(`${t.name} deleted${d.versions.length ? `, with its ${d.versions.length} ${d.versions.length === 1 ? 'render' : 'renders'}` : ''}`, { action: { label: 'Undo', run: () => actions.restoreTimeline(d) } });
  };

  return (
    <div className="ed-tls" ref={root}>
      <button type="button" className="ed-tl" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="The timelines of this project">
        <Icon name="stack" /><span className="ellipsis">{current.name}</span>
        {every.length > 1 ? <small>{every.findIndex((t) => t.id === current.id) + 1} of {every.length}</small> : null}
        <Icon name="chevronUp" className="ed-tl-c" />
      </button>
      {open ? (
        <div className="ed-tls-pop" role="dialog" aria-label="Timelines">
          <div className="ed-tls-h"><span className="label">Timelines in this project</span></div>
          <div className="ed-tls-list">
            {groups.map((g) => (
              <div key={g.name || '·'} className="ed-tls-g">
                {g.name && groups.length > 1 ? <div className="ed-tls-f"><Icon name="folder" size={13} />{g.name}</div> : null}
                {g.items.map((t) => {
                  const v = sel.latest(s, p.id, t.id);
                  const n = sel.versions(s, p.id, t.id).length;
                  const c = compOf(s, p, t);
                  const on = t.id === current.id;
                  return (
                    <div key={t.id} className={`ed-tls-row${on ? ' is-on' : ''}`}>
                      {renaming === t.id ? (
                        <input
                          className="ed-tls-in" defaultValue={t.name} autoFocus aria-label="Timeline name" onFocus={(e) => e.currentTarget.select()}
                          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = t.name; e.currentTarget.blur(); } }}
                          onBlur={(e) => { actions.renameTimeline(t.id, e.currentTarget.value); setRenaming(null); }}
                        />
                      ) : (
                        <button type="button" className="ed-tls-b" onClick={() => pick(t)} aria-current={on ? 'true' : undefined}>
                          <span className="ed-tls-ck" aria-hidden="true">{on ? <Icon name="check" size={14} /> : null}</span>
                          <span className="ed-tls-n ellipsis">{t.name}</span>
                          <span className="ed-tls-m">{isBlank(c) ? 'Empty' : fmtTime(lenOf(c))} · {t.aspect} · {v ? `${n} ${n === 1 ? 'render' : 'renders'}` : 'not rendered'}</span>
                        </button>
                      )}
                      <Menu
                        align="end" placement="top" width={220}
                        trigger={(props) => <button type="button" className="ib sm ed-tls-more" aria-label={`More for ${t.name}`} {...props}><Icon name="more" /></button>}
                        items={[
                          { label: 'Rename', icon: 'edit', onSelect: () => setRenaming(t.id) },
                          { label: 'Duplicate', icon: 'copy', hint: 'A variation', onSelect: () => duplicate(t) },
                          'sep',
                          { header: 'Shape' },
                          ...SHAPES.map((a) => ({ label: a, checked: t.aspect === a, onSelect: () => actions.setTimelineAspect(t.id, a) })),
                          'sep',
                          { label: 'Delete timeline', icon: 'trash', danger: true, disabled: every.length < 2, onSelect: () => remove(t) },
                        ]}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <button type="button" className="ed-tls-new" onClick={fresh}><Icon name="plus" size={15} />New timeline</button>
        </div>
      ) : null}
    </div>
  );
}
