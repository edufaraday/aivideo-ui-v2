/* The Editor: the studio's view of a timeline, on a computer.

   What is on screen is the timeline's composition, not a render of it: the frame plays what the tracks hold, at
   the playhead, and pressing Play runs the same clock the timeline's playhead rides on. Dropping something on the
   frame puts it into the cut at the playhead, so it is in the frame at once.

   - The frame is always in the middle of the stage. The Media Panel floats beside the island and never pushes it:
     while the panel is open the stage keeps the same room on both sides, so the frame may get a little smaller but
     its centre does not move.
     The chat on the right does not move it either: the stage leaves the same room on the left.
   - The timeline is the floor of the whole window (ProjectScreen gives it its place, under the frame and the chat
     alike). Its row holds Timeline (unfold the tracks, fold them), the timeline this is and the project's others,
     Play and the time in the middle, and Render. Folded, the row and one line (the cut) are all there is of it.
   - A project holds several timelines; they are switched and made in that one menu, inside the project.
   - Render freezes the composition as the next version of this timeline. Renders live in the project's render
     history (ProjectScreen).
   - The pencil draws on the frame itself, at once: no window opens. The line under the frame becomes the comment.
     A comment belongs to the render that shows this cut; when the cut has changed since (or was never rendered) it
     waits on the timeline and joins the next render. The comments of the cut on screen are the side panel's second
     face, and each one is a mark on the line under the frame.

   Clients, review links and phones never see this: they watch renders (VideoView). */
import './video.css';
import './editor.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { actions, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Aspect, Clip, Composition, Note, Project, Stroke, Timeline, Version } from '@/data/types';
import { setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { IslandButton } from '@/canvaskit/Island';
import { side as panel, useSide } from '@/shell/side';
import { TIMELINE_ADD, seedPrompt, writeToAva, type TimelineAdd } from '@/shell/events';
import { AssetsDrawer, mediaPanelId } from '../AssetsDrawer';
import { ASSET_MIME, dragged, isAssetDrag, isFileDrag, stillOf, type AssetRef } from '../media/assets';
import { UPLOADS, ingest, useLocal } from '../media/local';
import { grabFrame } from '../media/grab';
import { Clock, editor, useClock } from './clock';
import { hist } from './history';
import { CompStage, type Ghost } from './CompStage';
import { Tracks, type ClipAsk } from './Tracks';
import { TkIcon } from './icons';
import { NOT_OURS } from './keys';
import { addAt, clipFromAdd, compFromRender, compOf, cutGaps, cutsOf, closeGaps, dupClip, endOf, findClip, fitClip, isBlank, lenOf, mainTrack, mark, patchClip, putClip, removeClip, splitClip, clipAt, trackKind, type Target } from './comp';
import { aspectRatio, isOpen, pickTimeline } from './model';
import { FormatMenu, PlatformOverlay, PreviewMenu, PreviewScreen, toggleOverlay } from './Preview';
import { DrawingLayer } from './Drawing';
import { NotesPanel } from './NotesPanel';
import { selectTimeline } from './TimelineTabs';
import { RenderMenu, onCutAsked, openRender, setCut } from '../renders';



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

/** a lock keeps a lane from the hand; it does not change the picture, so it never asks for a new render */
const pictureOf = (comp: unknown) => JSON.stringify(comp, (k, v) => (k === 'locked' ? undefined : v));

export function Editor({ project: p, floor }: { project: Project; /** where the timeline stands: the floor of the window */ floor: HTMLElement | null }) {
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
  // A link to a moment ("…?t=44", a timecode in the chat) puts the playhead there. The number then leaves the
  // address, so the same link works a second time. With a render open over the Editor, the moment is the render's.
  const tParam = query.get('t');
  const viewing = !!(query.get('render') || query.get('note') || query.get('v'));
  useEffect(() => {
    if (tParam === null || viewing) return;
    const t = Number(tParam);
    if (Number.isFinite(t) && t >= 0) { clock.pause(); clock.seek(t); }
    setQuery({ t: null });
  }, [tParam, viewing, clock]);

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
  /** the composition has changed since its last render (or was never rendered), or its dimensions have */
  const dirty = useMemo(
    () => !blank && (!latest || (!!tlId && !!s.comps?.[tlId] && pictureOf(s.comps[tlId]) !== pictureOf(compFromRender(s, p, tl, latest)))
      || (!!tl && ((latest.aspect ?? tl.aspect) !== tl.aspect || !!latest.fill !== !!tl.fill))),
    [blank, latest, tlId, s, p, tl],
  );
  const side = useSide();

  /* ---------- comments: one mode. The pencil brings the cut's comments beside the picture, and the picture takes
     the pencil: a drag draws, a click still plays. The words go in the field under the list. ---------- */
  const pen = side.open && side.tab === 'notes';
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  /** the pencil was just taken up: the field takes the keys */
  const [write, setWrite] = useState(0);
  const [seen, setSeen] = useState<string | null>(null);
  const [ntab, setNtab] = useState<'open' | 'all'>('open');
  const comments = useMemo(
    () => (tl ? [...sel.cutNotes(s, tl.id), ...(latest ? sel.notes(s, p.id, latest.id) : [])].sort((a, b) => a.t - b.t) : []),
    [s.notes, tl?.id, latest?.id, p.id], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const openCount = comments.filter(isOpen).length;
  const penRef = useRef(false);
  penRef.current = pen;
  const startPen = useCallback(() => { clock.pause(); setStrokes([]); panel.show('notes'); setWrite((n) => n + 1); }, [clock]);
  const stopPen = useCallback(() => { setStrokes([]); panel.leaveNotes(); }, []);
  useEffect(() => { setStrokes([]); setSeen(null); }, [tlId]);
  useEffect(() => { if (!pen) setStrokes([]); }, [pen]);
  // while the Editor is up the side panel can hold the comments of this cut
  const me = useRef(Symbol('editor')).current;
  useEffect(() => { panel.offerNotes(me, openCount); }, [me, openCount]);
  useEffect(() => () => panel.offerNotes(me, null), [me]);
  const selectNote = useCallback((id: string) => {
    const n = getState().notes.find((x) => x.id === id);
    if (!n) return;
    setStrokes([]);
    clock.pause(); clock.seek(n.t);
    setSeen(id);
    // a comment asked for (its mark on the line, a link) is read where the comments are
    panel.show('notes');
  }, [clock]);
  /** say it: on the render that shows this cut, or on the cut itself until it is rendered */
  const post = (text: string, drawing: Stroke[] = strokes) => {
    const body = text.trim();
    if (!tl || (!body && !drawing.length)) return;
    const onLatest = !!latest && !dirty;
    const t = Math.round(clock.t * 10) / 10;
    const id = actions.addNote({ projectId: p.id, versionId: onLatest ? latest.id : '', tlId: onLatest ? undefined : tl.id, t, body, drawing, visibility: 'everyone' });
    setStrokes([]); setSeen(id);
    panel.show('notes');
  };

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
    if (!quiet) toast(`${names.length === 1 ? `“${names[0]}”` : `${names.length} items`} added at ${fmtTime(at0)}`, { action: { label: 'Undo', run: undo } });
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

  /* ---------- what a clip's own menu asks for ---------- */
  const ask = useCallback((what: ClipAsk, clip: Clip) => {
    const id = live.current.tlId;
    const last = async (): Promise<File | null> => {
      if (clip.kind !== 'video' || !clip.src) return null;
      const b = await grabFrame(clip.src, (clip.in ?? 0) + clip.dur - 0.05);
      return b ? new File([b], `${clip.label} last frame.jpg`, { type: 'image/jpeg' }) : null;
    };
    if (what === 'media') { setMediaOpen(true); return; }
    if (what === 'ava') {
      panel.show('chat');
      window.setTimeout(() => writeToAva(`About “${clip.label}” at ${fmtTime(clip.start)}: `), 80);
      return;
    }
    if (what === 'audio') {
      if (!id || clip.kind !== 'video' || !clip.src) return;
      const cur = live.current.comp;
      const r = putClip(patchClip(cur, clip.id, { mute: true }), { kind: 'audio', label: clip.label, src: clip.src, dur: clip.dur, in: clip.in, max: clip.max, style: 'sound' }, { fresh: 'audio' }, clip.start);
      commit(r.comp); setPicked(r.id);
      toast(`The sound of “${clip.label}” is on a track of its own`, { action: { label: 'Undo', run: undo } });
      return;
    }
    if (what === 'frame') {
      void last().then((f) => {
        if (!f) { toast('That frame could not be read'); return; }
        ingest(p.id, [f], UPLOADS);
        toast(`The last frame of “${clip.label}” is in Media`, { action: { label: 'Show', run: () => setMediaOpen(true) } });
      });
      return;
    }
    // the next shot starts where this one ends: its last frame is the first frame of what is made
    setMediaOpen(true);
    if (clip.kind === 'image' && clip.src) { seedPrompt({ kind: 'video', first: { id: clip.id, name: clip.label, thumb: clip.src } }); return; }
    void last().then((f) => seedPrompt({ kind: 'video', first: f ? { id: clip.id, name: `${clip.label}, last frame`, thumb: URL.createObjectURL(f) } : clip.poster ? { id: clip.id, name: clip.label, thumb: clip.poster } : undefined }));
  }, [commit, undo, p.id]);

  /* ---------- keys ---------- */
  const arRef = useRef(9 / 16);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(NOT_OURS) || document.querySelector('.scrim, .rv')) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && key === 'd') {
        const got = findClip(live.current.comp, live.current.picked);
        const r = got && !got.clip.locked && !got.track.locked ? dupClip(live.current.comp, got.clip.id) : null;
        if (r) { e.preventDefault(); commit(r.comp); setPicked(r.id); }
        return;
      }
      if (mod || e.altKey) return;
      const { comp: c, picked: id } = live.current;
      switch (key) {
        case 'c': if (!isBlank(c)) { e.preventDefault(); if (penRef.current) stopPen(); else startPen(); } break;
        case ' ': if (t?.closest?.('button, a, [role="button"]')) return; e.preventDefault(); clock.toggle(); break;
        case 't': e.preventDefault(); actions.setTimelineOpen(!getState().timelineOpen); break;
        case 'a': e.preventDefault(); toggleMedia(); break;
        case 'm': e.preventDefault(); clock.set({ muted: !clock.muted }); break;
        case 'o': e.preventDefault(); toggleOverlay(p.id, arRef.current); break;
        case 's': { const m = mainTrack(c); const got = findClip(c, id); const hit = got && !got.clip.locked && !got.track.locked ? got.clip : m && !m.locked ? clipAt(m, clock.t) : undefined; if (hit && !hit.locked) { e.preventDefault(); commit(splitClip(c, hit.id, clock.t)); } break; }
        case 'backspace': case 'delete': { const got = findClip(c, id); if (got && !got.clip.locked && !got.track.locked) { e.preventDefault(); commit(removeClip(c, got.clip.id)); setPicked(null); } break; }
        case 'arrowup': e.preventDefault(); clock.pause(); clock.seek([...cutsOf(c)].reverse().find((x) => x < clock.t - 0.05) ?? 0); break;
        case 'arrowdown': e.preventDefault(); clock.pause(); clock.seek(cutsOf(c).find((x) => x > clock.t + 0.05) ?? clock.len); break;
        case 'g': if (cutGaps(c)) { e.preventDefault(); commit(closeGaps(c)); } break;
        case 'arrowleft': e.preventDefault(); clock.pause(); clock.seek(clock.t - (e.shiftKey ? 5 : 1)); break;
        case 'arrowright': e.preventDefault(); clock.pause(); clock.seek(clock.t + (e.shiftKey ? 5 : 1)); break;
        case 'home': e.preventDefault(); clock.seek(0); break;
        case 'end': e.preventDefault(); clock.seek(clock.len); break;
        case 'escape': if (id) setPicked(null); else if (penRef.current) { e.preventDefault(); stopPen(); } else setSeen(null); break;
        default:
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clock, commit, undo, redo, toggleMedia, startPen, stopPen, p.id]);

  /* ---------- Render: the composition, frozen as the next version of this timeline ---------- */
  const [rendering, setRendering] = useState(false);
  const waiting = useRef<((v: Version | undefined) => void)[]>([]);
  /** Nobody presses Render: the cut becomes a render when it leaves the Editor (renders.tsx `cutAsRender`). */
  const render = (then?: (v: Version | undefined) => void) => {
    if (!tl || blank) { then?.(undefined); return; }
    if (then) waiting.current.push(then);
    if (rendering) return;
    clock.pause();
    setRendering(true);
    const snapshot = live.current.comp;
    window.setTimeout(() => {
      setRendering(false);
      // the composition a render was made from is the timeline's own from now on
      if (!getState().comps?.[tl.id]) actions.setComp(tl.id, snapshot);
      const id = actions.renderTimeline(p.id, tl.id, snapshot, lenOf(snapshot));
      const v = id ? sel.version(getState(), id) : undefined;
      const asked = waiting.current.splice(0);
      if (asked.length) asked.forEach((f) => f(v));
      else if (v) toast(`${tl.name} · v${v.n} is rendered`, { action: { label: 'Open', run: () => openRender(v.id) } });
    }, 1500);
  };
  const cutAsked = useRef<(then: (v: Version | undefined) => void) => void>(() => {});
  cutAsked.current = (then) => { if (blank || !tl) then(undefined); else if (dirty || !latest) render(then); else then(latest); };
  useEffect(() => onCutAsked((then) => cutAsked.current(then)), []);
  useEffect(() => { setCut({ can: !blank && !!tl, busy: rendering, ahead: dirty, timelineId: tl?.id, next: (latest?.n ?? 0) + 1 }); }, [blank, tl, rendering, dirty, latest]);
  useEffect(() => () => setCut(null), []);

  const ar = aspectRatio(tl?.aspect ?? p.aspect);
  arRef.current = ar;
  const media = <AssetsDrawer project={p} open={mediaOpen} onToggle={toggleMedia} floating tabsHead />;

  return (
    <div className="vv has-tools editor ed" data-id={p.id}>
      <section className={`vv-stage ed-stage tl-open${mediaOpen ? ' ed-media' : ''}${side.open ? ' ed-side' : ''}`} aria-label="Editor">
        <div className={`vv-area ed-area${ghost ? ' is-over' : ''}`} onDragEnter={overStage} onDragOver={overStage} onDragLeave={leaveStage} onDrop={dropStage}>
          <div className="ed-fit" style={{ '--ar': ar.toFixed(4) } as CSSProperties}>
           <PreviewScreen projectId={p.id} aspect={ar} at={clock}>
            {blank && !ghost ? (
              <button type="button" className="ed-frame ed-blank" onClick={openMedia} aria-label="Add a clip">
                <span className="vv-start-plus" aria-hidden="true"><Icon name="plus" size={22} /></span>
                <span className="vv-start-frame-l">Drag a clip here</span>
                <PlatformOverlay projectId={p.id} aspect={ar} screens />
              </button>
            ) : (
              <div className={`ed-frame${pen ? ' is-pen' : ''}`} onClick={pen ? undefined : () => { setSeen(null); clock.toggle(); }} role="button" tabIndex={-1} aria-label={pen ? `${tl?.name ?? 'Timeline'}: drag to draw, click to play or pause` : `${tl?.name ?? 'Timeline'}: play or pause`}>
                <CompStage comp={comp} clock={clock} ghost={ghost} fill={!!tl?.fill} />
                <PlatformOverlay projectId={p.id} aspect={ar} screens />
                <BigPlay clock={clock} />
                <FrameDrawings clock={clock} comments={comments} seen={seen} draft={strokes} active={pen} onStroke={(st) => { clock.pause(); setStrokes((x) => [...x, st]); }} onTap={() => { setSeen(null); clock.toggle(); }} />
              </div>
            )}
           </PreviewScreen>
          </div>
        </div>
        <div className="vv-tools">
          <div className="ck2-isl vv-isl" role="toolbar" aria-label="Editor tools" aria-orientation="vertical" data-tip-side="right">
            <IslandButton
              label={mediaOpen ? 'Close media' : 'Media'} hotkey="A" icon="plus" primary pressed={mediaOpen} expanded={mediaOpen}
              controls={mediaOpen ? mediaPanelId(p.id) : undefined} className="ck2-plus" onClick={toggleMedia}
            />
            {!blank ? (
              <IslandButton
                label={pen ? 'Close the comments' : openCount ? `Comments, ${openCount} open` : 'Comments'} hotkey="C" pressed={pen}
                icon={<span className="ed-pen"><Icon name="draw" />{openCount && !pen ? <i className="ed-pen-n" aria-hidden="true">{openCount}</i> : null}</span>} onClick={() => (pen ? stopPen() : startPen())}
              />
            ) : null}
          </div>
          {media}
        </div>
        {/* the arrival from Home opens the timeline and the media through this (flow/arrive/editor.ts) */}
        <button type="button" hidden className="vv-start-card" data-start="timeline" tabIndex={-1} onClick={() => { actions.setTimelineOpen(true); openMedia(); }} />
      </section>
      {/* the timeline: the floor of the window */}
      {floor ? createPortal(
          <Tracks
            open={tlOpen} onToggle={() => actions.setTimelineOpen(!tlOpen)}
            lead={tl ? <TimelineMenu project={p} current={tl} /> : null}
            transport={<Transport clock={clock} comp={comp} disabled={blank} preview={<>{tl ? <FormatMenu value={tl.aspect} fill={!!tl.fill} onChange={(a) => actions.setTimelineAspect(tl.id, a)} onFill={(on) => actions.setTimelineFill(tl.id, on)} /> : null}<PreviewMenu projectId={p.id} aspect={ar} screens /></>} />}
            tail={(
              <>
                {tl ? <RenderMenu project={p} timeline={tl} clean={!dirty && !rendering} /> : null}
              </>
            )}
            comp={comp} clock={clock} picked={picked} onPick={setPicked} onCommit={commit} onUndo={undo} onRedo={redo}
            canUndo={!!h?.past.length} canRedo={!!h?.future.length} onDropAsset={dropOnTrack}
            marks={comments} seen={seen} onMark={selectNote} onAsk={ask}
          />,
        floor,
      ) : null}
      {/* the side panel's second face: what was said about this cut */}
      {tl && side.host && side.open && side.tab === 'notes' ? createPortal(
        <>
          <NotesPanel
            project={p} version={latest ?? cutStub(p, tl, len)} versions={sel.versions(s, p.id, tl.id)} mode="app" full
            allNotes={comments} listNotes={ntab === 'open' ? comments.filter(isOpen) : comments} tab={ntab} onTab={setNtab} fixed={[]}
            selectedId={seen} nowId={null} onSelect={selectNote} onSeek={(t) => clock.seek(t)} onGoNote={(n: Note) => selectNote(n.id)}
            onGoVersion={(n) => { const v = sel.versions(getState(), p.id, tl.id).find((x) => x.n === n); if (v) openRender(v.id); }}
            compact={false} onNeedName={() => {}} shareTl={sel.timelines(s, p.id).length > 1 ? tl.id : undefined} cut={{ rendered: !!latest }} onClose={stopPen}
          />
          <CommentField clock={clock} disabled={blank} focus={write} strokes={strokes.length} onUndo={() => setStrokes((x) => x.slice(0, -1))} onPost={(text) => post(text)} onLeave={stopPen} />
        </>,
        side.host,
      ) : null}
    </div>
  );
}

/** the cut on screen stands in for a render until there is one (the panel asks for a version to speak about) */
const cutStub = (p: Project, tl: Timeline, len: number): Version => ({ id: '', projectId: p.id, timelineId: tl.id, n: 1, src: '', poster: '', duration: len, createdAt: tl.createdAt, by: p.by ?? p.members[0] ?? 'ava', changes: [] });

/** What is drawn over the frame: the drawing being made, or the drawings of the comments at this moment. */
function FrameDrawings({ clock, comments, seen, draft, active, onStroke, onTap }: { clock: Clock; comments: Note[]; seen: string | null; draft: Stroke[]; active: boolean; onStroke: (s: Stroke) => void; onTap: () => void }) {
  const t = useClock(clock, (c) => Math.round(c.t * 4) / 4);
  const drawing = draft.length > 0;
  // what was drawn before stays to be read, and steps back once a new drawing is being made
  const shown = useMemo(
    () => (drawing ? [] : comments.filter((n) => n.drawing?.length && Math.abs(n.t - t) < (n.id === seen ? 1.5 : 0.6)).map((n) => ({ id: n.id, strokes: n.drawing! }))),
    [comments, seen, t, drawing],
  );
  return <DrawingLayer shown={shown} draft={draft} active={active} onStroke={onStroke} onTap={onTap} />;
}

/** The foot of the comments: the words of a comment at the moment on screen. What was drawn on the picture goes
    with it, and can be taken back line by line. Esc clears, then leaves. */
function CommentField({ clock, disabled, focus, strokes, onUndo, onPost, onLeave }: { clock: Clock; disabled: boolean; focus: number; strokes: number; onUndo: () => void; onPost: (text: string) => void; onLeave: () => void }) {
  const t = useClock(clock, (c) => Math.floor(c.t * 10) / 10);
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (focus) ref.current?.focus({ preventScroll: true }); }, [focus]);
  // a line was drawn: the words are next
  useEffect(() => { if (strokes) ref.current?.focus({ preventScroll: true }); }, [strokes]);
  const can = !disabled && (!!text.trim() || strokes > 0);
  return (
    <form className="ed-cfield" aria-label="Comment on this moment" onSubmit={(e) => { e.preventDefault(); if (!can) return; onPost(text); setText(''); }}>
      <span className="tc ed-cfield-t">{fmtTime(t)}</span>
      <input
        ref={ref} className="ed-cfield-in" value={text} onChange={(e) => setText(e.target.value)} placeholder="Comment" aria-label={`Comment at ${fmtTime(t)}`} disabled={disabled}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.preventDefault(); e.stopPropagation();
          if (text) setText(''); else if (strokes) onUndo(); else onLeave();
        }}
      />
      {strokes ? <button type="button" className="ib sm ed-cfield-u" onClick={() => { onUndo(); ref.current?.focus(); }} aria-label="Undo the last line" title="Undo the last line"><Icon name="undo" /></button> : null}
      <button type="submit" className="ib sm ed-cfield-go" disabled={!can} aria-label="Add the comment" title="Add the comment  Enter"><Icon name="arrowUp" /></button>
    </form>
  );
}

/** The big Play on a frame that is standing at its start. */
function BigPlay({ clock }: { clock: Clock }) {
  const idle = useClock(clock, (c) => !c.playing && c.t < 0.05 && c.len > 0);
  return idle ? <span className="vv-bigplay" aria-hidden="true"><Icon name="play" /></span> : null;
}

/** Play, in the middle of the timeline's row: the cut before and the cut after on either side of it, the time,
    how fast, and the sound. */
const RATES = [0.5, 0.75, 1, 1.5, 2];
function Transport({ clock, comp, disabled, preview }: { clock: Clock; comp: Composition; disabled: boolean; /** how it is watched: its dimensions, a platform's overlay, the quality */ preview?: ReactNode }) {
  const playing = useClock(clock, (c) => c.playing);
  const muted = useClock(clock, (c) => c.muted);
  const rate = useClock(clock, (c) => c.rate);
  const t = useClock(clock, (c) => Math.floor(c.t));
  const len = useClock(clock, (c) => c.len);
  const cuts = useMemo(() => cutsOf(comp), [comp]);
  const prev = () => { clock.pause(); clock.seek([...cuts].reverse().find((x) => x < clock.t - 0.05) ?? 0); };
  const next = () => { clock.pause(); clock.seek(cuts.find((x) => x > clock.t + 0.05) ?? clock.len); };
  return (
    <div className="tr" role="group" aria-label="Playback">
      <button type="button" className="ib sm" onClick={prev} disabled={disabled} aria-label="Previous cut" title="Previous cut  ↑"><TkIcon name="prev" /></button>
      <button type="button" className="ib tr-play" onClick={() => clock.toggle()} disabled={disabled} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause  Space' : 'Play  Space'}>
        <TkIcon name={playing ? 'pause' : 'play'} size={18} />
      </button>
      <button type="button" className="ib sm" onClick={next} disabled={disabled} aria-label="Next cut" title="Next cut  ↓"><TkIcon name="next" /></button>
      <span className="tr-time mono" aria-label={`${fmtTime(t)} of ${fmtTime(len)}`}><b>{fmtTime(t)}</b><i>/</i><span>{fmtTime(len)}</span></span>
      <Menu
        placement="top" width={132}
        items={[{ header: 'Speed' }, ...RATES.map((r) => ({ label: `${r}×`, checked: rate === r, onSelect: () => clock.set({ rate: r }) }))]}
        trigger={(m) => <button type="button" className={`tr-rate${rate !== 1 ? ' is-set' : ''}`} {...m} aria-label={`Speed, ${rate}×`} title="Speed">{rate}×</button>}
      />
      <button type="button" className="ib sm" onClick={() => clock.set({ muted: !muted })} aria-label={muted ? 'Turn sound on' : 'Mute'} title={muted ? 'Sound on  M' : 'Mute  M'}>
        <TkIcon name={muted ? 'muted' : 'sound'} />
      </button>
      {preview}
    </div>
  );
}

/* ---------- the project's timelines: which one this is, the others, a new one ---------- */

function TimelineMenu({ project: p, current }: { project: Project; current: Timeline }) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const every = sel.timelines(s, p.id);
  /** the shape is only said when the project's timelines differ in it */
  const shapes = new Set(every.map((t) => t.aspect)).size > 1;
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
    const id = actions.createTimeline(p.id, { name: `Timeline ${every.length + 1}`, aspect: current.aspect });
    selectTimeline(p, id);
    setRenaming(id);
  };
  const duplicate = (t: Timeline) => {
    const id = actions.createTimeline(p.id, { name: `${t.name} copy`, aspect: t.aspect, comp: compOf(getState(), p, t) });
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
      <button type="button" className="ed-tl" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={`${current.name}. Timelines`} title={open ? undefined : 'Timelines'}>
        <span className="ellipsis">{current.name}</span>
        <TkIcon name="chooser" size={14} className="ed-tl-c" />
      </button>
      {open ? (
        <div className="ed-tls-pop" role="dialog" aria-label="Timelines">
          <div className="ed-tls-list">
                {every.map((t) => {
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
                          <span className="ed-tls-ck" aria-hidden="true">{on ? <TkIcon name="check" size={14} /> : null}</span>
                          <span className="ed-tls-n ellipsis">{t.name}</span>
                          <span className="ed-tls-m">{shapes ? `${t.aspect}  ` : ''}{isBlank(c) ? '' : fmtTime(lenOf(c))}</span>
                        </button>
                      )}
                      <Menu
                        align="end" placement="top" width={220}
                        trigger={(props) => <button type="button" className="ib sm ed-tls-more" aria-label={`More for ${t.name}`} {...props}><TkIcon name="dots" /></button>}
                        items={[
                          { label: 'Rename', icon: 'edit', onSelect: () => setRenaming(t.id) },
                          { label: 'Duplicate', icon: 'copy', hint: 'A variation', onSelect: () => duplicate(t) },
                          'sep',
                          { label: 'Delete timeline', icon: 'trash', danger: true, disabled: every.length < 2, onSelect: () => remove(t) },
                        ]}
                      />
                    </div>
                  );
                })}
          </div>
          <button type="button" className="ed-tls-new" onClick={fresh}><TkIcon name="plus" />New timeline</button>
        </div>
      ) : null}
    </div>
  );
}
