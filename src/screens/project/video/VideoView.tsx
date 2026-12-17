/* Video view: the Editor and the review, one player.
   - The player is the hero. Under it, one row of transport. Nothing else is on the stage until it is asked for.
   - The studio, on a computer, has two tools on a small floating island at the left of the player (the Canvas has
     the same island): the pink + opens the complete Media Panel beside it, the pen annotates the frame on screen.
     The timeline is closed until Timeline (T) opens it under the transport.
   - On a computer the notes are not in this view: they are the Notes face of the project's side panel
     (shell/SidePanel), next to the Chat, and this view draws them there. A marker on the scrubber, N, or the pen
     brings that face up.
   - The review link (mode 'share') has no side panel: the same player with its notes beside it and the field to
     add one under them. No tools, no timeline.
   - Phones keep the one-handed layout: player, a thumb-row transport, the notes, the composer at the bottom. */
import './video.css'; // before Timeline, which brings its own stylesheet (tl- classes)
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { actions, docText, fmtDue, getState, sel, useAppState } from '@/data/store';
import type { Note, Project, Stroke, Timeline as TimelineT, Version } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { IslandButton } from '@/canvaskit/Island';
import { side, useSide } from '@/shell/side';
import { AssetsDrawer, mediaPanelId } from '../AssetsDrawer';
import { useLocal } from '../media/local';
import { Player, type MediaHandlers } from './Player';
import { DrawBar, Transport } from './Transport';
import { Timeline, itemsFromDrop, useTimelineAdds } from './Timeline';
import { ASSET_MIME } from '../media/assets';
import { addToTimeline, TIMELINE_ADD, type TimelineAdd } from '@/shell/events';
import { NotesPanel } from './NotesPanel';
import { Composer, type Visibility } from './Composer';
import { TimelineTabs } from './TimelineTabs';
import {
  approvedIdOf, aspectRatio, chooseVersion, clamp, fixedIn, isOpen, notesFor, pickTimeline, readLS, reviewIdOf, shareTimelines,
  versionsFor, writeLS, type ViewMode,
} from './model';
import { useKeyboardRoom, usePhone, useStable, useWidthClass } from './hooks';

const EMPTY_STROKES: Stroke[] = [];
const EMPTY_NOTES: Note[] = [];
const EMPTY_SHOWN: { id: string; strokes: Stroke[] }[] = [];
const noop = () => {};
/** keys are the player's, except while someone is writing or talking in the chat */
const NOT_OURS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], .chat, .ava-dock, .ctray, .ad';

/** How wide the notes are beside the player, by the room the view has (review links; in the app they are in the
    side panel). */
function sizeFor(w: number): string {
  if (w >= 1100) return '';
  if (w >= 760) return 'w-m'; // 340px panel
  if (w >= 700) return 'w-s'; // 300px panel
  return 'stacked'; // notes under the player
}

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

export function VideoView({ project, mode, timelineId, pin }: {
  project: Project; mode: 'app' | 'share'; timelineId?: string;
  /** a link to one draft: this version of the video and no other */
  pin?: number;
}) {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const studio = s.viewer.role === 'studio';
  const full = studio && mode === 'app';
  /** the island, the Media Panel and the timeline: the studio, in the app, on a computer */
  const tools = full && !phone;
  /** the notes sit in this view (a review link, a phone); otherwise they are the side panel's Notes */
  const inline = mode === 'share' || phone || s.viewer.role === 'guest';
  const cut = project.versionIds.length > 0;
  // ready to cut: a project that has footage and no cut yet opens with its media beside the stage
  const local = useLocal(project.id);
  const brought = local.uploads.length + sel.generations(s, project.id).length;
  const [mediaOpen, setMediaOpen] = useState(false);
  const ready = useRef(false);
  ready.current = !cut && brought > 0;
  useEffect(() => { setMediaOpen(tools && ready.current); }, [project.id, tools]);
  const toggleMedia = useCallback(() => setMediaOpen((o) => !o), []);
  const openMedia = useCallback(() => setMediaOpen(true), []);
  // beside the player the notes narrow, then go under it
  const size = useWidthClass(rootRef, (w) => (inline ? sizeFor(w) : ''), !inline);
  useKeyboardRoom(rootRef, phone);

  const tlParam = query.get('tl');
  const noteParam = query.get('note');
  const tl = useMemo<TimelineT | undefined>(() => {
    if (mode === 'app') return pickTimeline(s, project, tlParam, noteParam);
    const byId = timelineId ? sel.timeline(s, timelineId) : undefined;
    if (byId && byId.projectId === project.id) return byId;
    return shareTimelines(s, project)[0] ?? sel.mainTimeline(s, project.id);
  }, [s, project, mode, tlParam, noteParam, timelineId]);
  // The URL names the video the player shows, so the top bar (versions, Share) always agrees with it:
  // a link into another video's note gets its ?tl=, and a ?tl= this viewer can't see (or that doesn't exist) goes.
  const tlId = tl?.id;
  useEffect(() => {
    if (mode !== 'app' || !tlId) return;
    const main = sel.mainTimeline(getState(), project.id);
    const want = main && main.id === tlId ? null : tlId;
    if ((tlParam || null) !== want) setQuery({ tl: want });
  }, [mode, tlId, tlParam, project.id]);
  const tlCount = sel.timelines(s, project.id).length;
  const sharedCount = sel.sharedTimelines(s, project.id).length;
  const multi = tlCount > 1;

  const versions = useMemo(
    () => (pin ? sel.versions(s, project.id, tl?.id).filter((x) => x.n === pin) : versionsFor(s, project, mode, tl)),
    [s, project, mode, tl, pin],
  );
  const v = chooseVersion(s, project, mode, versions, query.get('v'), noteParam, tl);
  // anyone who can see two versions can compare them (the version menus offer it)
  const cmpN = Number(query.get('compare'));
  const cmpV = v && cmpN && cmpN !== v.n ? versions.find((x) => x.n === cmpN) : undefined;

  // a project's videos are tabs above the player, once it has more than one
  const showTabs = mode === 'app' && (studio ? tlCount > 1 : sharedCount > 1);
  const tabs = showTabs ? <TimelineTabs project={project} current={tl} canEdit={tools} compact={phone} /> : null;

  const cls = ['vv', tools ? 'has-tools' : '', inline ? 'inline' : '', mode === 'share' ? 'share' : '', showTabs ? 'has-tabs' : '', phone ? 'phone' : size]
    .filter(Boolean).join(' ');
  // the complete Media Panel, floating beside the island while it is asked for
  const media = tools ? <AssetsDrawer project={project} open={mediaOpen} onToggle={toggleMedia} floating tabsHead /> : null;

  return (
    <div className={cls} ref={rootRef} data-id={project.id}>
      {v ? (
        <Review
          key={`${project.id}:${tl?.id ?? ''}`}
          project={project}
          tl={tl}
          multi={multi}
          v={v}
          versions={versions}
          cmpV={cmpV}
          mode={mode}
          full={full}
          tools={tools}
          inline={inline}
          phone={phone}
          mediaOpen={tools && mediaOpen}
          onToggleMedia={toggleMedia}
          media={media}
          tabs={tabs}
        />
      ) : (
        <EmptyStage project={project} tl={tl} mode={mode} tools={tools} inline={inline} footage={brought > 0} tabs={tabs} mediaOpen={tools && mediaOpen} onToggleMedia={toggleMedia} onOpenMedia={openMedia} media={media} />
      )}
    </div>
  );
}

/** The Editor's two tools, on a small island at the left of the player: the pink + opens the complete Media Panel
    beside it, the pen annotates the frame on screen. Nothing else stands on the stage. */
function Tools({ project, mediaOpen, onToggleMedia, media, pen }: {
  project: Project; mediaOpen: boolean; onToggleMedia: () => void; media: ReactNode;
  /** only while there is a frame to draw on */
  pen?: { on: boolean; toggle: () => void };
}) {
  return (
    <div className="vv-tools">
      <div className="ck2-isl vv-isl" role="toolbar" aria-label="Editor tools" aria-orientation="vertical">
        <IslandButton
          label={mediaOpen ? 'Close media' : 'Media'} hotkey="A" icon="plus" primary pressed={mediaOpen} expanded={mediaOpen}
          controls={mediaOpen ? mediaPanelId(project.id) : undefined} className="ck2-plus" onClick={onToggleMedia}
        />
        {pen ? <IslandButton label={pen.on ? 'Done drawing' : 'Annotate'} hotkey="D" icon={<Icon name="draw" />} pressed={pen.on} onClick={pen.toggle} /> : null}
      </div>
      {media}
    </div>
  );
}

/** The one extra control in the transport, for the people who cut: the timeline, closed until asked for. */
function TimelineToggle({ open }: { open: boolean }) {
  return (
    <button
      type="button"
      className="vv-tlbtn"
      data-keep
      aria-expanded={open}
      aria-controls={open ? 'vv-timeline' : undefined}
      onClick={() => actions.setTimelineOpen(!getState().timelineOpen)}
      title={open ? 'Hide the timeline  T' : 'Show the timeline  T'}
    >
      <Icon name="timeline" /><span>Timeline</span>
    </button>
  );
}

/* ---------- nothing rendered yet ---------- */
/** How long an empty timeline's ruler runs before anything is on it. */
const BLANK_LEN = 30;
function EmptyStage({ project: p, tl, mode, tools, inline, footage, tabs, mediaOpen, onToggleMedia, onOpenMedia, media }: {
  project: Project; tl?: TimelineT; mode: ViewMode; tools: boolean; inline: boolean;
  /** there is footage in the media panel already */
  footage?: boolean;
  tabs: ReactNode; mediaOpen: boolean; onToggleMedia: () => void; onOpenMedia: () => void; media: ReactNode;
}) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const dirs = sel.directions(s, p.id).length;
  const share = mode === 'share';
  // the empty timeline takes what the media panel adds, like any other
  useTimelineAdds(tools);

  /* the timeline, open or closed as the person left it: an empty strip over a default length */
  const tlOpen = tools && s.timelineOpen;
  const [t, setT] = useState(0);
  /** where the timeline shows what can be done to the thing that is picked on it */
  const [ctxHost, setCtxHost] = useState<HTMLElement | null>(null);
  const blankV = useMemo<Version>(() => ({
    id: `blank:${tl?.id ?? p.id}`, projectId: p.id, timelineId: tl?.id ?? '', n: 0, src: '', poster: '', duration: BLANK_LEN,
    createdAt: p.createdAt, by: s.viewer.personId, changes: [],
  }), [p.id, p.createdAt, tl?.id, s.viewer.personId]);
  useEffect(() => {
    if (!tools) return;
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const key = e.key.toLowerCase();
      if (key !== 't' && key !== 'a') return;
      const tg = e.target as HTMLElement | null;
      if (tg?.closest?.(NOT_OURS) || document.querySelector('.dialog, .sheet, .menu, [aria-modal="true"]')) return;
      e.preventDefault();
      if (key === 't') actions.setTimelineOpen(!getState().timelineOpen);
      else onToggleMedia();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [tools, onToggleMedia]);

  /* the stage takes footage: from the media panel or the computer, onto the timeline */
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [over, setOver] = useState(false);
  const take = (items: TimelineAdd[]) => {
    if (!items.length) { toast('That can’t go on the timeline. Try a clip, a picture or a sound.'); return; }
    items.forEach(addToTimeline);
  };
  /* the first clip that lands here (dropped, picked, or added from the media panel) becomes v1: the stage turns
     into the normal player with that footage */
  const tlId = tl?.id;
  useEffect(() => {
    if (!tools || !tlId) return;
    const h = (e: Event) => {
      const it = (e as CustomEvent<TimelineAdd>).detail;
      if (!it || it.lane !== 'video' || !it.src) return;
      if (it.poster && it.poster === it.src) return; // a picture stays a timeline item; footage becomes the cut
      const src = it.src;
      const make = (duration: number) => {
        const id = actions.firstCut(p.id, tlId, { src, poster: it.poster, duration: Math.max(1, duration), label: it.label || 'your footage' });
        if (id) toast(`${it.label || 'Your footage'} is v1. Play it, note on it, or keep building.`);
      };
      if (it.duration) { make(it.duration); return; }
      // a file from the computer: read its length first (a picture or unreadable file gets 5s, like a still)
      const probe = document.createElement('video');
      let done = false;
      const finish = (d: number) => { if (done) return; done = true; probe.removeAttribute('src'); make(d); };
      probe.preload = 'metadata';
      probe.muted = true;
      probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 5);
      probe.onerror = () => finish(5);
      window.setTimeout(() => finish(5), 2500);
      probe.src = src;
    };
    window.addEventListener(TIMELINE_ADD, h);
    return () => window.removeEventListener(TIMELINE_ADD, h);
  }, [tools, tlId, p.id]);
  const dropProps = tools ? {
    onDragOver: (e: RDragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(ASSET_MIME) && !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!over) setOver(true);
    },
    onDragLeave: (e: RDragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e: RDragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(ASSET_MIME) && !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(false);
      take(itemsFromDrop(e.dataTransfer));
    },
  } : {};
  const ar = aspectRatio(tl?.aspect ?? p.aspect);
  const name = tl && sel.timelines(s, p.id).length > 1 ? tl.name : p.title;
  // someone who was asked to cut this starts from what they were asked: the task, who it is from, and the brief
  const me = s.viewer.personId;
  const task = studio && !share ? sel.tasks(s, p.id).find((b) => !b.done && b.assigneeId === me && b.target?.view !== 'canvas') : undefined;
  const asker = task?.by && task.by !== me ? sel.person(s, task.by) : null;
  const due = fmtDue(task?.due);

  /* the ways in are already on screen: the empty frame takes footage, the + has the media, the chat asks AVA */
  const canStart = studio && !share;
  /** a finger has nothing to drag from: the screen says what a tap does */
  const touch = useMemo(() => { try { return window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 760px)').matches; } catch { return false; } }, []);

  return (
    <>
      <section className={`vv-stage vv-stage-empty${tabs ? ' has-tabs' : ''}${tlOpen ? ' tl-open' : ''}${mediaOpen ? ' media-open' : ''}`} aria-label="Player">
        {tabs}
        {canStart ? (
          <div className={`vv-start${over ? ' over' : ''}`} {...dropProps}>
            {/* the empty screen is the way in: footage dropped or picked here becomes the first cut */}
            {/* the frame and, right under it on the same axis, its timeline: where the transport sits once there is a film */}
            <div className="vv-start-unit">
              <button type="button" className="vv-start-frame" style={{ '--ar': ar } as CSSProperties} onClick={() => fileRef.current?.click()} aria-label="Add footage from your computer">
                <span className="vv-start-plus" aria-hidden="true"><Icon name="plus" size={20} /></span>
                <span className="vv-start-frame-l">{over ? 'Drop it here' : touch ? 'Add footage' : footage ? 'Drag a clip here' : 'Drop footage'}</span>
              </button>
              {tools ? <TimelineToggle open={tlOpen} /> : null}
            </div>
            {task ? (
              <p className="vv-start-task">
                <b>{docText(task.html)}</b>
                <span>
                  {asker ? <>From {asker.short}</> : null}
                  {asker && due ? <i aria-hidden="true"> · </i> : null}
                  {due ? due.label : null}
                  {asker || due ? <i aria-hidden="true"> · </i> : null}
                  <Link to={routes.doc(p.id, task.id)} className="link">Read the brief</Link>
                </span>
              </p>
            ) : null}
            {/* AVA's "start from the timeline" suggestion presses this: the timeline with the media beside it */}
            <button type="button" hidden className="vv-start-card" data-start="timeline" tabIndex={-1} onClick={() => { actions.setTimelineOpen(true); onOpenMedia(); }} />
            <input
              ref={fileRef}
              type="file"
              hidden
              multiple
              accept="video/*,image/*,audio/*"
              onChange={(e) => {
                const fs = [...(e.currentTarget.files ?? [])];
                e.currentTarget.value = '';
                if (!fs.length) return;
                const dt = new DataTransfer();
                fs.forEach((f) => dt.items.add(f));
                take(itemsFromDrop(dt));
              }}
            />
          </div>
        ) : (
          <div className="empty vv-empty">
            <b>{share ? 'Nothing to review yet' : tl ? `Nothing rendered on ${tl.name} yet` : 'No video yet'}</b>
            <span>When the studio sends a version, it plays here.</span>
            {!share && !studio && dirs ? (
              <div className="vv-empty-row">
                {/* same choice as the project top bar: clients with directions see them presented, not the canvas */}
                <button type="button" className="btn sm" onClick={() => navigate(routes.present(p.id))}><Icon name="present" />See the directions</button>
              </div>
            ) : null}
          </div>
        )}
        {tools ? <Tools project={p} mediaOpen={mediaOpen} onToggleMedia={onToggleMedia} media={media} /> : null}
        {/* closed, the Timeline button stands under the frame and this row is not there at all. Open, the row holds
            only what can be done to the thing picked on the timeline; without a frame to stand under, the button too. */}
        {tools && (tlOpen || !canStart) ? (
          <div className="vv-tr-row">
            <div className="vv-transport bare" role="group" aria-label="Timeline">
              <div className="vv-tr-mid" ref={setCtxHost} />
              {canStart ? null : <TimelineToggle open={tlOpen} />}
            </div>
          </div>
        ) : null}
        {tlOpen ? (
          <div className="vv-tl-wrap">
            <Timeline
              key={blankV.id}
              project={p}
              version={blankV}
              aspect={tl?.aspect}
              duration={BLANK_LEN}
              time={t}
              playing={false}
              notes={EMPTY_NOTES}
              onSeek={setT}
              onSelectNote={noop}
              actionsHost={ctxHost}
              blank
            />
          </div>
        ) : null}
      </section>
      {inline ? (
        <aside className="vv-panel" aria-label="Notes">
          <p className="vv-panel-none">Notes appear here once there’s a version to watch.</p>
        </aside>
      ) : null}
    </>
  );
}

/* ---------- the review: player, transport, timeline, notes ---------- */
function Review({ project: p, tl, multi, v, versions, cmpV, mode, full, tools, inline, phone, mediaOpen, onToggleMedia, media, tabs }: {
  project: Project;
  tl?: TimelineT;
  multi: boolean;
  v: Version;
  versions: Version[];
  cmpV?: Version;
  mode: ViewMode;
  full: boolean;
  /** the island, the Media Panel and the timeline are here */
  tools: boolean;
  /** the notes sit in this view; otherwise they are drawn into the side panel */
  inline: boolean;
  phone: boolean;
  mediaOpen: boolean;
  onToggleMedia: () => void;
  /** the Media Panel itself (floating beside the island) */
  media: ReactNode;
  /** the project's videos as tabs, when it has more than one */
  tabs: ReactNode;
}) {
  const s = useAppState();
  const { query } = useLocation();
  // a guest's person is made fresh on every read; keep it stable so the memoised composer doesn't redraw per frame
  const me = useMemo(() => sel.me(s), [s]);
  const noteParam = query.get('note');
  const tParam = query.get('t');
  const needsName = s.viewer.role === 'guest' && !s.guestName;
  const reviewId = reviewIdOf(p, tl);
  const approvedId = approvedIdOf(p, tl);

  /* drawing and the composer's held moment */
  const [drawMode, setDrawMode] = useState(false);
  const [draft, setDraft] = useState<Stroke[]>(EMPTY_STROKES);
  const [frozenT, setFrozenT] = useState<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const frozenRef = useRef(frozenT);
  frozenRef.current = frozenT;
  const hasText = useRef(false);
  const drawRef = useRef(drawMode);
  drawRef.current = drawMode;
  /* phones: the composer is in use, so it sits right under a smaller player, above the keyboard */
  const [composing, setComposing] = useState(false);
  /* phones, guests: the name card is open (and opens again whenever a name is needed anew) */
  const [nameOpen, setNameOpen] = useState(true);
  useEffect(() => { if (needsName) setNameOpen(true); }, [needsName]);
  /* on a computer the notes are the side panel's Notes face: this view draws them into the place the panel gives */
  const panel = useSide();
  const host = inline ? null : panel.host;
  const inlineRef = useRef(inline);
  inlineRef.current = inline;
  /** N asked for the note field before the panel had drawn it: the words go there as soon as it is */
  const wantFocus = useRef(false);
  /** where the timeline shows what can be done to the thing that is picked on it (the middle of the transport) */
  const [ctxHost, setCtxHost] = useState<HTMLElement | null>(null);

  /* notes */
  const allNotes = useMemo(() => notesFor(s, p, v, mode), [s, p, v, mode]);
  const [tab, setTab] = useState<'open' | 'all'>('open');
  const listNotes = useMemo(() => (tab === 'open' ? allNotes.filter(isOpen) : allNotes), [allNotes, tab]);
  const openNotes = useMemo(() => allNotes.filter(isOpen), [allNotes]);
  const fixed = useMemo(() => fixedIn(s, p, v, mode), [s, p, v, mode]);
  const selected = noteParam ? allNotes.find((n) => n.id === noteParam) : undefined;
  const selectedId = selected?.id ?? null;
  const notesRef = useRef(allNotes);
  notesRef.current = allNotes;
  const listRef = useRef(listNotes);
  listRef.current = listNotes;
  const openCount = openNotes.length;

  // a note that is picked (a marker, a link) is read where the notes are; a resolved or fixed one opens the All tab
  useEffect(() => {
    if (!selected) return;
    if (!isOpen(selected)) setTab('all');
    if (!inline) side.show('notes');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);
  // the side panel says Notes (and how many are open) while this video is on screen
  useEffect(() => { if (!inline) side.setNotes(true, openCount); }, [inline, openCount]);
  useEffect(() => () => side.setNotes(false, 0), []);

  /* playback: one state for the whole view */
  const mainRef = useRef<HTMLVideoElement | null>(null);
  const cmpRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(v.duration);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(() => readLS('aivideo.video.muted') === '1');
  const [rate, setRate] = useState(1);
  const [ar, setAr] = useState(() => aspectRatio(tl?.aspect ?? p.aspect));
  const [loadErr, setLoadErr] = useState(false);
  const [fs, setFs] = useState(false);
  const [frameW, setFrameW] = useState(0);
  const timeRef = useRef(0);
  const durRef = useRef(v.duration);
  const pending = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const vIdRef = useRef(v.id);
  vIdRef.current = v.id;
  const vNRef = useRef(v.n);
  vNRef.current = v.n;

  const seek = useCallback((t: number) => {
    const d = durRef.current;
    const x = clamp(t, 0, d > 0 ? d : Math.max(0, t));
    timeRef.current = x;
    setTime(x);
    const el = mainRef.current;
    if (el && el.readyState >= 1) el.currentTime = x;
    else pending.current = x;
    const c = cmpRef.current;
    if (c && c.readyState >= 1) c.currentTime = x;
  }, []);
  const skip = useCallback((delta: number) => seek(timeRef.current + delta), [seek]);

  const play = useCallback(() => {
    const el = mainRef.current;
    if (!el) return;
    if (el.ended || (durRef.current > 0 && el.currentTime >= durRef.current - 0.05)) el.currentTime = 0;
    el.play().catch((err: unknown) => {
      // Browsers can refuse sound without a gesture. Fall back to muted playback and say so.
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        el.muted = true;
        setMuted(true);
        el.play().then(() => toast('Playing without sound. Turn it on from the player.')).catch(() => { /* still blocked: stay paused */ });
      }
    });
  }, []);
  const pause = useCallback(() => { mainRef.current?.pause(); }, []);
  const toggle = useCallback(() => {
    const el = mainRef.current;
    if (!el) return;
    if (el.paused) play();
    else pause();
  }, [play, pause]);

  // media events: stable, so the player only re-renders when what it shows changes
  const handlers = useMemo<MediaHandlers>(() => {
    const isMain = (e: SyntheticEvent<HTMLVideoElement>) => e.currentTarget === mainRef.current && e.currentTarget.isConnected;
    return {
      onLoadedMetadata: (e) => {
        if (!isMain(e)) return;
        const el = e.currentTarget;
        if (isFinite(el.duration) && el.duration > 0) { durRef.current = el.duration; setDur(el.duration); }
        if (el.videoWidth && el.videoHeight) setAr(el.videoWidth / el.videoHeight);
        el.muted = mutedRef.current;
        el.playbackRate = rateRef.current;
        if (pending.current !== null) { el.currentTime = clamp(pending.current, 0, el.duration || pending.current); pending.current = null; }
        setLoadErr(false);
      },
      onPlay: (e) => {
        if (!isMain(e)) return;
        setPlaying(true);
        const c = cmpRef.current;
        if (c) { c.currentTime = e.currentTarget.currentTime; c.play().catch(() => { /* muted follower; ignore */ }); }
      },
      onPause: (e) => {
        if (!isMain(e)) return;
        const t = e.currentTarget.currentTime;
        setPlaying(false);
        timeRef.current = t;
        setTime(t);
        const c = cmpRef.current;
        if (c) { c.pause(); c.currentTime = t; }
      },
      onTimeUpdate: (e) => {
        if (!isMain(e) || !e.currentTarget.paused) return;
        timeRef.current = e.currentTarget.currentTime;
        setTime(e.currentTarget.currentTime);
      },
      onSeeked: (e) => {
        if (!isMain(e) || !e.currentTarget.paused) return;
        timeRef.current = e.currentTarget.currentTime;
        setTime(e.currentTarget.currentTime);
      },
      onEnded: (e) => { if (isMain(e)) setPlaying(false); },
      onError: (e) => { if (isMain(e)) { setLoadErr(true); setPlaying(false); } },
    };
  }, []);
  const onCmpMeta = useCallback((e: SyntheticEvent<HTMLVideoElement>) => {
    const c = e.currentTarget;
    c.muted = true;
    c.playbackRate = rateRef.current;
    c.currentTime = timeRef.current;
    if (mainRef.current && !mainRef.current.paused) c.play().catch(() => { /* ignore */ });
  }, []);
  // reload keeps the moment: load() resets the element to 0, so hand the current time to onLoadedMetadata
  const retry = useCallback(() => { setLoadErr(false); pending.current = timeRef.current; mainRef.current?.load(); }, []);

  // smooth playhead: read the element every frame while playing, and keep the compared version in step
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = mainRef.current;
      if (el) {
        const t = el.currentTime;
        timeRef.current = t;
        setTime(t);
        const c = cmpRef.current;
        if (c && c.readyState >= 1) {
          if (Math.abs(c.currentTime - t) > 0.25) c.currentTime = t;
          if (c.paused && !el.paused) c.play().catch(() => { /* ignore */ });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // sound and speed apply to whichever elements are mounted
  useEffect(() => {
    const el = mainRef.current;
    if (el) { el.muted = muted; el.playbackRate = rate; }
    const c = cmpRef.current;
    if (c) { c.muted = true; c.playbackRate = rate; }
    writeLS('aivideo.video.muted', muted ? '1' : '0');
  }, [muted, rate, v.id, cmpV?.id, phone]);

  /* URL ↔ view. We remember what we wrote, so only outside changes (a link, Back) move the playhead. */
  const wrote = useRef('');
  const prevV = useRef<string | null>(null);
  useEffect(() => {
    const key = `${v.id}|${noteParam ?? ''}|${tParam ?? ''}`;
    const vChanged = prevV.current !== v.id;
    if (vChanged) {
      prevV.current = v.id;
      durRef.current = v.duration;
      setDur(v.duration);
      setPlaying(false);
      setLoadErr(false);
      setDrawMode(false);
      setDraft(EMPTY_STROKES);
      setFrozenT(null);
    }
    if (key === wrote.current && !vChanged) return;
    wrote.current = key;
    const n = noteParam ? notesRef.current.find((x) => x.id === noteParam) : undefined;
    const tNum = tParam !== null && tParam !== '' && isFinite(Number(tParam)) ? Number(tParam) : null;
    const target = tNum ?? n?.t ?? (vChanged ? 0 : null);
    if (target !== null) seek(target);
  }, [v.id, v.duration, noteParam, tParam, seek]);

  const writeQuery = useCallback((patch: { note?: string | null; t?: number | null }) => {
    const cur = new URLSearchParams(window.location.search);
    const note = patch.note !== undefined ? patch.note : cur.get('note');
    const tStr = patch.t !== undefined ? (patch.t === null ? null : patch.t.toFixed(1)) : cur.get('t');
    wrote.current = `${vIdRef.current}|${note ?? ''}|${tStr ?? ''}`;
    const q: Record<string, string | null> = {};
    if (patch.note !== undefined) q.note = patch.note;
    if (patch.t !== undefined) q.t = tStr;
    setQuery(q);
  }, []);

  // when the playhead rests, the URL says where: "Copy link to this moment" is always exact
  useEffect(() => {
    if (playing) return;
    const id = window.setTimeout(() => {
      const cur = new URLSearchParams(window.location.search).get('t');
      const curT = cur ? Number(cur) : 0;
      if (Math.abs(curT - timeRef.current) > 0.05) writeQuery({ t: timeRef.current > 0.05 ? timeRef.current : null });
    }, 450);
    return () => window.clearTimeout(id);
  }, [time, playing, writeQuery]);

  /* selection */
  const selectNote = useCallback((id: string) => {
    const n = notesRef.current.find((x) => x.id === id);
    if (!n) return;
    mainRef.current?.pause();
    if (!inlineRef.current) side.show('notes');
    writeQuery({ note: id, t: n.t });
    seek(n.t);
  }, [seek, writeQuery]);
  const deselect = useCallback(() => writeQuery({ note: null }), [writeQuery]);
  const goNote = useCallback((n: Note) => {
    if (n.versionId === vIdRef.current) { selectNote(n.id); return; }
    const ver = getState().versions.find((x) => x.id === n.versionId);
    if (ver) setQuery({ v: ver.n, note: n.id, t: n.t.toFixed(1), compare: null }, { push: true });
  }, [selectNote]);
  const goVersion = useCallback((num: number, t: number) => {
    setQuery({ v: num, t: t.toFixed(1), note: null, compare: null }, { push: true });
  }, []);
  // phones compare by flipping: the other version becomes the one playing, at the same moment
  const flipTo = useCallback((num: number) => {
    setQuery({ v: num, compare: vNRef.current, t: timeRef.current.toFixed(1), note: null });
  }, []);
  const exitCompare = useCallback(() => setQuery({ compare: null }), []);

  // Pin the version in the URL, so a new version landing (Claude delivering v4) never swaps the cut under you, and
  // a link that opened an older version through ?note= stays there when the note is deselected. On a review link
  // the version sent for review is the default, so it needs no ?v=.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('v')) return;
    if (mode === 'app' || v.id !== reviewId) setQuery({ v: v.n });
  }, [mode, v.n, v.id, reviewId]);
  const stepNote = (dir: 1 | -1) => {
    const list = listRef.current;
    if (!list.length) return;
    const cur = selectedId ? list.findIndex((n) => n.id === selectedId) : -1;
    const t = timeRef.current;
    const next = cur >= 0 ? list[cur + dir] : dir > 0 ? list.find((n) => n.t > t + 0.05) : [...list].reverse().find((n) => n.t < t - 0.3);
    if (next) selectNote(next.id);
  };

  /* the note under the playhead while playing */
  const nowId = useMemo(() => {
    if (!playing) return null;
    let best: string | null = null;
    for (const n of listNotes) if (time >= n.t - 0.5 && time <= (n.tEnd ?? n.t) + 3) best = n.id;
    return best;
  }, [playing, time, listNotes]);

  /* guests name themselves before their words go on the record */
  const requestName = useCallback(() => {
    setNameOpen(true);
    window.setTimeout(() => document.getElementById('vv-guest-name')?.focus(), 0);
  }, []);

  const freeze = useCallback(() => {
    mainRef.current?.pause();
    setFrozenT(timeRef.current);
  }, []);
  const unfreeze = useCallback(() => setFrozenT(null), []);

  /* N: the words go in the note field, wherever it is on this screen */
  const openNote = useStable(() => {
    if (!inline) {
      wantFocus.current = true;
      flushSync(() => side.show('notes'));
    }
    const el = focusRef.current;
    if (el) { wantFocus.current = false; el.focus({ preventScroll: true }); }
  });
  // the field can arrive a render after the panel does
  useLayoutEffect(() => {
    if (!wantFocus.current || !focusRef.current) return;
    wantFocus.current = false;
    focusRef.current.focus({ preventScroll: true });
  });

  const startDraw = () => {
    if (needsName) { requestName(); return; }
    mainRef.current?.pause();
    if (frozenRef.current === null) setFrozenT(timeRef.current);
    else if (Math.abs(timeRef.current - frozenRef.current) > 0.05) seek(frozenRef.current);
    // a drawing belongs to a new note: the one that was open steps aside, and the notes come up to take the words
    if (selectedId) deselect();
    if (!inline) side.show('notes');
    setDrawMode(true);
  };
  const stopDraw = () => {
    setDrawMode(false);
    if (!draftRef.current.length && !hasText.current) setFrozenT(null);
    // on a phone the next tap on the field brings the keyboard up; focusing from here would only half-work
    if (!phone) window.setTimeout(() => focusRef.current?.focus({ preventScroll: true }), 0);
  };
  const toggleDraw = useStable(() => (drawRef.current ? stopDraw() : startDraw()));
  const doneDrawing = useStable(() => stopDraw());
  const undoStroke = useCallback(() => setDraft((d) => (d.length ? d.slice(0, -1) : d)), []);
  const clearStrokes = useCallback(() => setDraft(EMPTY_STROKES), []);
  const addStroke = useCallback((st: Stroke) => setDraft((d) => [...d, st]), []);
  const onHasText = useCallback((has: boolean) => { hasText.current = has; }, []);
  const getHasText = useCallback(() => hasText.current, []);

  const post = useStable((body: string, visibility: Visibility) => {
    const t = Math.round((frozenRef.current ?? timeRef.current) * 10) / 10;
    const id = actions.addNote({ projectId: p.id, versionId: v.id, t, body, drawing: draftRef.current, visibility: mode === 'share' ? 'everyone' : visibility });
    setDraft(EMPTY_STROKES);
    setFrozenT(null);
    setDrawMode(false);
    hasText.current = false;
    writeQuery({ note: id, t });
  });


  /* the client's sign-off. On a review link on a phone it sits above the composer, where the thumb already is,
     while they have nothing open on this version (the link's bar offers it otherwise). In the app the project's
     top bar already has it, and one screen never shows two pink buttons. */
  const canApprove = s.viewer.role === 'client' && me.org === p.workspaceId && reviewId === v.id && approvedId !== v.id;
  const myOpen = allNotes.some((n) => n.authorId === me.id && isOpen(n));
  const vN = v.n, vId = v.id, pId = p.id;
  const tlName = multi && tl ? `${tl.name} ` : '';
  // v2: no sign-off button; the review link is for comments only
  const approve = useMemo(() => (false && phone && mode === 'share' && canApprove && !myOpen
    ? { n: vN, run: () => { actions.approve(pId, vId); toast(`You approved ${tlName}v${vN}. The studio has been told.`); } }
    : null), [phone, mode, canApprove, myOpen, vN, vId, pId, tlName]);

  // drawings on screen: recomputed every frame, but only a change in which notes show makes a new list
  const shownKey = useMemo(() => {
    let key = '';
    for (const n of allNotes) {
      if (!n.drawing?.length) continue;
      const inWindow = time >= n.t - 0.25 && time <= (n.tEnd ?? n.t) + 1.5;
      const isSel = n.id === selectedId && !playing;
      if (isSel || (inWindow && (n.status !== 'resolved' || n.id === selectedId))) key += (key ? ',' : '') + n.id;
    }
    return key;
  }, [allNotes, time, selectedId, playing]);
  const shown = useMemo(() => (shownKey
    ? shownKey.split(',').map((id) => ({ id, strokes: allNotes.find((n) => n.id === id)?.drawing ?? EMPTY_STROKES }))
    : EMPTY_SHOWN), [shownKey, allNotes]);
  const draftShown = drawMode || (frozenT !== null && Math.abs(time - frozenT) < 0.3) ? draft : EMPTY_STROKES;

  /* full screen on the stage; iPhone only lets the video itself go full screen */
  useEffect(() => {
    const h = () => setFs(!!stageRef.current && document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);
  const toggleFs = useStable(() => {
    if (document.fullscreenElement) { void document.exitFullscreen().catch(() => { /* ignore */ }); return; }
    const el = stageRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => toast('Full screen isn’t available in this browser.'));
      return;
    }
    const vid = mainRef.current as WebkitVideo | null;
    if (vid?.webkitEnterFullscreen) { vid.webkitEnterFullscreen(); return; }
    toast('Full screen isn’t available in this browser.');
  });
  const toggleMute = useCallback(() => setMuted((m) => !m), []);
  const unmute = useCallback(() => setMuted(false), []);

  /* the timeline (the studio, on a computer): closed until asked for; open or closed is remembered */
  const tlOpen = tools && s.timelineOpen;
  // what the Media Panel adds goes on the timeline, which opens to show it
  useTimelineAdds(tools, full && !tools ? () => toast('The timeline needs a wider window. Open this project on a computer to add to it.') : undefined);

  /* keys. Ignored while typing, while a menu or dialog owns the keyboard, and while focus is in the chat, the
     Media Panel or the Claude tray (their buttons are not the player's). */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const tgt = e.target as HTMLElement | null;
    if (tgt?.closest?.(NOT_OURS)) return;
    if (document.querySelector('.dialog, .sheet, .menu, [aria-modal="true"]')) return;
    const onControl = !!tgt?.closest?.('button, a[href], summary');
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    switch (k) {
      case ' ':
        if (onControl) return;
        e.preventDefault(); toggle(); break;
      case 'k': e.preventDefault(); toggle(); break;
      case 'j': e.preventDefault(); seek(timeRef.current - 5); break;
      case 'l': e.preventDefault(); seek(timeRef.current + 5); break;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (tgt?.closest?.('[role="slider"], [role="tablist"]')) return;
        e.preventDefault();
        seek(timeRef.current + (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1));
        break;
      case 'n':
        e.preventDefault();
        if (needsName) requestName();
        else openNote();
        break;
      case 'd': e.preventDefault(); toggleDraw(); break;
      case 't': if (tools) { e.preventDefault(); actions.setTimelineOpen(!getState().timelineOpen); } break;
      case 'a': if (tools) { e.preventDefault(); onToggleMedia(); } break;
      case 'm': e.preventDefault(); toggleMute(); break;
      case 'f': e.preventDefault(); toggleFs(); break;
      case '[': e.preventDefault(); stepNote(-1); break;
      case ']': e.preventDefault(); stepNote(1); break;
      case 'Backspace':
      case 'Delete':
        if (drawMode && draftRef.current.length) { e.preventDefault(); undoStroke(); }
        break;
      case 'Escape':
        if (drawMode) { e.preventDefault(); stopDraw(); }
        else if (mediaOpen) { /* the Media Panel closes itself */ }
        else if (selectedId) { e.preventDefault(); deselect(); }
        break;
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const transportW = tools ? Math.min(800, Math.max(620, frameW + 120)) : Math.min(720, Math.max(560, frameW));
  const typing = phone && composing && !drawMode;
  const naming = phone && needsName && nameOpen;

  const composerEl = (
    <Composer
      me={me}
      time={Math.floor(time)}
      frozenT={frozenT}
      onFreeze={freeze}
      onUnfreeze={unfreeze}
      onHasText={onHasText}
      onSeek={seek}
      drawMode={drawMode}
      onToggleDraw={toggleDraw}
      strokes={draft}
      onClearStrokes={clearStrokes}
      full={full}
      needsName={needsName}
      onPost={post}
      focusRef={focusRef}
      compact={phone}
      onComposing={setComposing}
      approve={approve}
      nameOpen={nameOpen}
      onNameOpen={setNameOpen}
    />
  );

  const notesEl = (
    <NotesPanel
      project={p}
      version={v}
      versions={versions}
      mode={mode}
      full={full}
      allNotes={allNotes}
      listNotes={listNotes}
      tab={tab}
      onTab={setTab}
      fixed={fixed}
      compareWith={cmpV}
      selectedId={selectedId}
      nowId={nowId}
      onSelect={selectNote}
      onSeek={seek}
      onGoNote={goNote}
      onGoVersion={goVersion}
      compact={phone}
      onNeedName={requestName}
      shareTl={multi ? tl?.id : undefined}
      reviewId={reviewId}
    />
  );

  return (
    <>
      <section
        className={`vv-stage${tabs ? ' has-tabs' : ''}${tlOpen ? ' tl-open' : ''}${mediaOpen ? ' media-open' : ''}${fs ? ' fs' : ''}${typing ? ' typing' : ''}${naming ? ' naming' : ''}`}
        ref={stageRef}
        aria-label="Player"
      >
        {tabs}
        {/* the room takes the picture's light */}
        {v.poster ? <div className="vv-glow" aria-hidden="true" style={{ backgroundImage: `url(${v.poster})` }} /> : null}
        <Player
          v={v}
          cmpV={cmpV}
          aspect={ar}
          mainRef={mainRef}
          cmpRef={cmpRef}
          handlers={handlers}
          onCmpMeta={onCmpMeta}
          playing={playing}
          atStart={time < 0.05}
          drawMode={drawMode}
          shown={shown}
          draft={draftShown}
          onStroke={addStroke}
          onToggle={toggle}
          onSkip={skip}
          onExitCompare={exitCompare}
          onPickVersion={flipTo}
          loadErr={loadErr}
          onRetry={retry}
          onWidth={setFrameW}
          title={multi && tl ? `${p.title}, ${tl.name}` : p.title}
          compact={phone}
          muted={muted}
          onUnmute={unmute}
        />
        {tools ? <Tools project={p} mediaOpen={mediaOpen} onToggleMedia={onToggleMedia} media={media} pen={{ on: drawMode, toggle: toggleDraw }} /> : null}
        <div className="vv-tr-row">
          {drawMode ? (
            <DrawBar
              width={transportW}
              compact={phone}
              t={frozenT ?? time}
              strokes={draft.length}
              onUndo={undoStroke}
              onClear={clearStrokes}
              onDone={doneDrawing}
            />
          ) : (
            <Transport
              width={transportW}
              compact={phone}
              playing={playing}
              time={time}
              duration={dur}
              notes={allNotes}
              selectedId={selectedId}
              rate={rate}
              muted={muted}
              fullscreen={fs}
              onToggle={toggle}
              onSeek={seek}
              onSelectNote={selectNote}
              onRate={setRate}
              onMute={toggleMute}
              onFullscreen={toggleFs}
              /* with the timeline open, the strip is the scrubber: its place takes what the timeline offers */
              mid={tlOpen ? <div className="vv-tr-mid" ref={setCtxHost} /> : undefined}
              extra={tools ? <TimelineToggle open={tlOpen} /> : null}
            />
          )}
        </div>
        {tlOpen ? (
          <div className="vv-tl-wrap">
            <Timeline
              project={p}
              version={v}
              aspect={tl?.aspect}
              duration={dur}
              time={time}
              playing={playing}
              notes={allNotes}
              selected={selected}
              onSeek={seek}
              onSelectNote={selectNote}
              actionsHost={ctxHost}
            />
          </div>
        ) : null}
      </section>

      {inline ? (
        <aside className={`vv-panel${typing ? ' typing' : ''}`} aria-label="Notes">
          {notesEl}
          {composerEl}
        </aside>
      ) : host ? createPortal(<>{notesEl}{composerEl}</>, host) : null}
    </>
  );
}
