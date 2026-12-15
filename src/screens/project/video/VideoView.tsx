/* Video view: editor and review in one. The player is the hero; the timeline and the media panel stay out of the way
   until asked for.
   - Watch first (editing.ts): the studio opens a project's video the way a client reviews it, the player with the
     notes beside it. Edit (the top bar, or E) brings the Editor below; a project with nothing cut yet opens in it.
   - The Editor (the studio, on a desktop or tablet, once asked for) has no notes panel: AVA is the only column on the right. Notes are
     still there: yellow markers on the scrubber and pins on the timeline's Notes lane open a floating note card, and
     N opens a floating composer at the playhead. Above the player, the project's timelines are tabs.
   - The review link (mode 'share', one timeline) is the same player with the comments panel on the right: no media
     panel, timeline, AVA or Claude, and only what the client may see. Clients opening the project in the app get the
     same comments panel.
   - Phones keep the one-handed layout: player, a thumb-row transport, the notes, the composer at the bottom. */
import './video.css'; // before Timeline, which brings its own stylesheet (tl- classes)
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type ReactNode, type SyntheticEvent } from 'react';
import { actions, docText, fmtDue, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Note, Project, Stroke, Timeline as TimelineT, Version } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { AvaGlyph } from '@/ui/NavIcon';
import { AssetsDrawer } from '../AssetsDrawer';
import { useLocal } from '../media/local';
import { Player, type MediaHandlers } from './Player';
import { DrawBar, Transport } from './Transport';
import { Timeline, itemsFromDrop, useTimelineAdds } from './Timeline';
import { ASSET_MIME } from '../media/assets';
import { addToTimeline, TIMELINE_ADD, type TimelineAdd } from '@/shell/events';
import { NotesPanel } from './NotesPanel';
import { Composer, type Visibility } from './Composer';
import { ComposerCard, NoteCard, VersionAbout } from './NoteCard';
import { TimelineTabs } from './TimelineTabs';
import {
  approvedIdOf, aspectRatio, chooseVersion, clamp, fixedIn, isOpen, notesFor, pickTimeline, readLS, reviewIdOf, shareTimelines,
  versionsFor, writeLS, type ViewMode,
} from './model';
import { useKeyboardRoom, usePhone, useStable, useWidthClass } from './hooks';
import { setEditing, useEditingPref } from './editing';

const EMPTY_STROKES: Stroke[] = [];
const EMPTY_NOTES: Note[] = [];
const EMPTY_SHOWN: { id: string; strokes: Stroke[] }[] = [];
const NO_APPROVE = null;
const noop = () => {};

/** Comments panel width by the room the view has (review link and clients; the Editor has no panel). */
function sizeFor(w: number): string {
  if (w >= 1100) return '';
  if (w >= 760) return 'w-m'; // 340px panel
  if (w >= 700) return 'w-s'; // 300px panel
  return 'stacked'; // notes under the player
}

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type From = 'scrubber' | 'timeline';

/** Open AVA and put the cursor in its composer. */
function askAva() {
  actions.avaToggle(true);
  window.setTimeout(() => document.querySelector<HTMLElement>('.ava-dock textarea')?.focus(), 90);
}

export function VideoView({ project, mode, timelineId }: { project: Project; mode: 'app' | 'share'; timelineId?: string }) {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const studio = s.viewer.role === 'studio';
  const full = studio && mode === 'app';
  /** has this person asked for the tools in this project? (null: never said) */
  const pref = useEditingPref(s.viewer.personId, project.id);
  const cut = project.versionIds.length > 0;
  /** the desktop Editor: no notes panel, AVA is the right column. Asked for with Edit; with nothing cut yet there
      is nothing to watch, so the tools are simply there. */
  const editor = full && !phone && (pref ?? !cut);
  // someone who made the first cut here goes on cutting: the tools do not leave when v1 appears
  const began = useRef({ id: project.id, blank: !cut });
  if (began.current.id !== project.id) began.current = { id: project.id, blank: !cut };
  useEffect(() => {
    if (began.current.blank && cut && full && pref === null) setEditing(getState().viewer.personId, project.id, true);
  }, [cut, full, pref, project.id]);
  // ready to cut: a project that has footage and no cut yet opens with its media beside the stage
  const local = useLocal(project.id);
  const brought = local.uploads.length + sel.generations(s, project.id).length;
  const startOpen = began.current.blank && brought > 0;
  const [assetsOpen, setAssetsOpen] = useState(startOpen);
  const toggleAssets = useCallback(() => setAssetsOpen((o) => !o), []);
  // the Editor has no comments panel to size; elsewhere the panel narrows, then goes under the player
  const size = useWidthClass(rootRef, (w) => (editor ? '' : sizeFor(w)), editor);
  useKeyboardRoom(rootRef, phone);

  const tlParam = query.get('tl');
  const noteParam = query.get('note');
  const tl = useMemo<TimelineT | undefined>(() => {
    if (mode === 'app') return pickTimeline(s, project, tlParam, noteParam);
    const byId = timelineId ? sel.timeline(s, timelineId) : undefined;
    if (byId && byId.projectId === project.id) return byId;
    return shareTimelines(s, project)[0] ?? sel.mainTimeline(s, project.id);
  }, [s, project, mode, tlParam, noteParam, timelineId]);
  // The URL names the timeline the player shows, so the top bar (versions, Send, Preview) always agrees with it:
  // a link into another timeline's note gets its ?tl=, and a ?tl= this viewer can't see (or that doesn't exist) goes.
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

  const versions = useMemo(() => versionsFor(s, project, mode, tl), [s, project, mode, tl]);
  const v = chooseVersion(s, project, mode, versions, query.get('v'), noteParam, tl);
  // anyone who can see two versions can compare them (the version menus offer it)
  const cmpN = Number(query.get('compare'));
  const cmpV = v && cmpN && cmpN !== v.n ? versions.find((x) => x.n === cmpN) : undefined;

  // the Editor always shows its timelines (the + lives there); elsewhere only when there's more than one to pick
  const showTabs = mode === 'app' && (editor || (studio ? tlCount > 1 : sharedCount > 1));
  // the Review adds "What changed in vN" at the end of the bar (memoised there, so the tabs don't redraw per frame).
  // In the Editor the tabs are the timeline's header (seq); elsewhere they sit above the player.
  const tabsFor = (aside?: ReactNode, seq?: boolean) => (showTabs ? <TimelineTabs project={project} current={tl} canEdit={editor} compact={phone} aside={aside} seq={seq} /> : null);

  const cls = ['vv', editor ? 'editor' : '', editor ? 'with-assets' : '', mode === 'share' ? 'share' : '', showTabs ? 'has-tabs' : '', phone ? 'phone' : size]
    .filter(Boolean).join(' ');

  return (
    <div className={cls} ref={rootRef} data-id={project.id}>
      {editor ? <AssetsDrawer project={project} open={assetsOpen} onToggle={toggleAssets} startOpen={startOpen} /> : null}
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
          editor={editor}
          phone={phone}
          onToggleAssets={editor ? toggleAssets : undefined}
          tabsFor={tabsFor}
        />
      ) : (
        <EmptyStage project={project} tl={tl} mode={mode} editor={editor} footage={brought > 0} tabs={editor ? null : tabsFor()} seqTabs={editor ? (aside: ReactNode) => tabsFor(aside, true) : null} onOpenAssets={editor ? () => setAssetsOpen(true) : undefined} />
      )}
    </div>
  );
}

/* ---------- nothing rendered yet ---------- */
/** How long an empty timeline's ruler runs before anything is on it. */
const BLANK_LEN = 30;
/** a quiet, fixed waveform for the blank stage: decoration, the same every time */
const WAVE = Array.from({ length: 72 }, (_, i) => 0.18 + 0.82 * Math.abs(Math.sin(i * 0.47) * Math.cos(i * 0.13 + 0.8)));
/** bespoke line icons for the blank stage's ways in */
function StartIc({ kind }: { kind: 'drop' | 'format' }) {
  return kind === 'drop' ? (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="8.5" width="13" height="11" rx="2.2" opacity=".45" />
      <rect x="7.5" y="4.5" width="13" height="11" rx="2.2" />
      <path d="M14 13V7.6M11.6 9.8 14 7.4l2.4 2.4" />
    </svg>
  ) : (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="6" width="11" height="3.6" rx="1.2" />
      <rect x="6" y="11.2" width="13" height="3.6" rx="1.2" opacity=".55" />
      <rect x="3" y="16.4" width="8" height="3.6" rx="1.2" opacity=".55" />
      <path d="M16.5 3.5v17" />
    </svg>
  );
}

function EmptyStage({ project: p, tl, mode, editor, footage, tabs, seqTabs: seqTabsFor, onOpenAssets }: { project: Project; tl?: TimelineT; mode: ViewMode; editor: boolean; /** there is footage in the media panel already */ footage?: boolean; tabs: ReactNode; seqTabs?: ((aside: ReactNode) => ReactNode) | null; onOpenAssets?: () => void }) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const dirs = sel.directions(s, p.id).length;
  const share = mode === 'share';
  // the Editor's empty timeline takes what the media panel adds, like any other
  useTimelineAdds(editor);

  /* the timeline, open or closed as the person left it, with empty lanes over a default length */
  const tlOpen = editor && s.timelineOpen;
  const [t, setT] = useState(0);
  const blankV = useMemo<Version>(() => ({
    id: `blank:${tl?.id ?? p.id}`, projectId: p.id, timelineId: tl?.id ?? '', n: 0, src: '', poster: '', duration: BLANK_LEN,
    createdAt: p.createdAt, by: s.viewer.personId, changes: [],
  }), [p.id, p.createdAt, tl?.id, s.viewer.personId]);
  const toggle = (
    <button
      type="button"
      className="btn ghost sm vv-tlsec-toggle"
      aria-expanded={tlOpen}
      aria-controls={tlOpen ? 'vv-timeline' : undefined}
      onClick={() => actions.setTimelineOpen(!getState().timelineOpen)}
      title={tlOpen ? 'Hide timeline  T' : 'Display timeline  T'}
      aria-label={tlOpen ? 'Hide timeline' : 'Display timeline'}
    >
      {tlOpen ? null : <><Icon name="timeline" /><span>Display timeline</span></>}
      <Icon name={tlOpen ? 'chevronDown' : 'chevronUp'} size={14} />
    </button>
  );
  useEffect(() => {
    if (!editor) return;
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || e.key.toLowerCase() !== 't') return;
      const tg = e.target as HTMLElement | null;
      if (tg?.closest?.('input, textarea, select, [contenteditable="true"], .ava-dock, .ctray') || document.querySelector('.dialog, .sheet, .menu, [aria-modal="true"]')) return;
      e.preventDefault();
      actions.setTimelineOpen(!getState().timelineOpen);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [editor]);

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
    if (!editor || !tlId) return;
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
  }, [editor, tlId, p.id]);
  const dropProps = editor ? {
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

  const starts = studio && !share ? [
    { id: 'ava', cls: 'ava', icon: <AvaGlyph size={22} />, title: 'Ask AVA for a first cut', line: 'Describe it. AVA writes, casts and cuts it.', go: askAva },
    { id: 'drop', cls: '', icon: <StartIc kind="drop" />, title: 'Drop footage or pictures', line: 'Clips, stills and sound go on the timeline.', go: () => fileRef.current?.click() },
    // build it yourself: the timeline opens with the media panel beside it, ready to drag into
    { id: 'timeline', cls: '', icon: <StartIc kind="format" />, title: 'Start from timeline', line: 'Open the timeline and media, and build it yourself.', go: () => { actions.setTimelineOpen(true); onOpenAssets?.(); } },
  ] : [];

  return (
    <>
      <section className={`vv-stage vv-stage-empty${tabs ? ' has-tabs' : ''}${seqTabsFor ? ' has-tlsec' : ''}${tlOpen ? ' tl-open' : ''}`} aria-label="Player">
        {tabs}
        {starts.length ? (
          <div className={`vv-start${over ? ' over' : ''}`} {...dropProps}>
            <div className="vv-start-stage" style={{ '--ar': ar } as CSSProperties} aria-hidden="true">
              <span className="vv-start-ghost g2" />
              <span className="vv-start-ghost g1" />
              <div className="vv-start-frame">
                <i className="vv-start-c tl" /><i className="vv-start-c tr" /><i className="vv-start-c bl" /><i className="vv-start-c br" />
                <span className="vv-start-tc mono">00:00:00</span>
                <span className="vv-start-focus">
                  <svg viewBox="0 0 48 48" width="48" height="48" fill="none">
                    <circle className="r1" cx="24" cy="24" r="21" strokeWidth="1" />
                    <circle className="r2" cx="24" cy="24" r="14" strokeWidth="1" strokeDasharray="2 3" />
                    <path className="pl" d="M21 18.5v11l9-5.5z" />
                  </svg>
                </span>
                <span className="vv-start-frame-l">{over ? 'Drop to add to the timeline' : footage ? 'Drag a clip here' : 'Ready when you are'}</span>
                <svg className="vv-start-wave" viewBox="0 0 72 10" preserveAspectRatio="none">
                  {WAVE.map((h, i) => <rect key={i} x={i + 0.3} y={(10 - h * 10) / 2} width="0.4" height={h * 10} rx="0.2" />)}
                </svg>
              </div>
            </div>
            <div className="vv-start-copy">
              {task ? (
                <>
                  <p className="vv-start-k mono">{asker ? <>From {asker.short}<span aria-hidden="true"> · </span></> : null}{due ? <>{due.label}<span aria-hidden="true"> · </span></> : null}{tl?.aspect ?? p.aspect}</p>
                  <h2 className="vv-start-h">{docText(task.html)}</h2>
                  <p className="vv-start-p vv-start-brief">{p.brief ? <>{p.brief} </> : null}<Link to={routes.doc(p.id, task.id)} className="link">Read the brief</Link></p>
                </>
              ) : (
                <>
                  <p className="vv-start-k mono">Blank stage<span aria-hidden="true"> · </span>{tl?.aspect ?? p.aspect}</p>
                  <h2 className="vv-start-h">{name}</h2>
                  <p className="vv-start-p">Nothing on the timeline yet. Pick a way in.</p>
                </>
              )}
              <div className="vv-start-grid">
                {starts.map((c) => (
                  <button key={c.id} type="button" className={`vv-start-card ${c.cls}`} data-start={c.id} onClick={c.go}>
                    <span className="vv-start-ic">{c.icon}</span>
                    <span className="vv-start-t">{c.title}</span>
                    <span className="vv-start-l">{c.line}</span>
                    <svg className="vv-start-go" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" /></svg>
                  </button>
                ))}
              </div>
            </div>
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
        {/* the timeline section keeps its tabs even before anything is rendered, so switching never moves */}
        {seqTabsFor ? <div className="vv-tlsec">{seqTabsFor(toggle)}</div> : null}
        {editor ? (
          <div className="vv-tl-wrap" inert={!tlOpen ? true : undefined}>
            {tlOpen ? (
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
                blank
              />
            ) : null}
          </div>
        ) : null}
      </section>
      {!editor ? (
        <aside className="vv-panel" aria-label="Notes">
          <p className="vv-panel-none">Notes appear here once there’s a version to watch.</p>
        </aside>
      ) : null}
    </>
  );
}

/* ---------- the review: player, transport, timeline, notes ---------- */
function Review({ project: p, tl, multi, v, versions, cmpV, mode, full, editor, phone, onToggleAssets, tabsFor }: {
  project: Project;
  tl?: TimelineT;
  multi: boolean;
  v: Version;
  versions: Version[];
  cmpV?: Version;
  mode: ViewMode;
  full: boolean;
  /** desktop Editor: floating note cards instead of the notes panel */
  editor: boolean;
  phone: boolean;
  /** only when the assets drawer is shown */
  onToggleAssets?: () => void;
  /** the timeline tabs, if this view shows them, with something at the far end of the bar */
  tabsFor: (aside?: ReactNode, seq?: boolean) => ReactNode;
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
  /* the Editor: the floating composer is open, and where the open note card is anchored */
  const [composerOpen, setComposerOpen] = useState(false);
  const composerRef = useRef(composerOpen);
  composerRef.current = composerOpen;
  const [from, setFrom] = useState<From>('scrubber');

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
  // the Editor steps through every note on the version (its markers show them all); the panel through its tab
  const stepList = editor ? allNotes : listNotes;
  const listRef = useRef(stepList);
  listRef.current = stepList;

  // a link to a resolved or fixed note opens the All tab so the note is visible
  useEffect(() => {
    if (selected && !isOpen(selected)) setTab('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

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
      setComposerOpen(false);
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
  const selectNote = useCallback((id: string, src: From = 'scrubber') => {
    const n = notesRef.current.find((x) => x.id === id);
    if (!n) return;
    mainRef.current?.pause();
    setFrom(src);
    // an empty composer gives way to the note (and lets go of its held moment and the pen); words or a drawing stay
    if (composerRef.current && !hasText.current && !draftRef.current.length) closeComposer();
    writeQuery({ note: id, t: n.t });
    seek(n.t);
  }, [seek, writeQuery]);
  const selectFromTimeline = useCallback((id: string) => selectNote(id, 'timeline'), [selectNote]);
  const selectFromScrubber = useCallback((id: string) => selectNote(id, 'scrubber'), [selectNote]);
  const deselect = useCallback(() => writeQuery({ note: null }), [writeQuery]);
  const goNote = useCallback((n: Note) => {
    if (n.versionId === vIdRef.current) { selectNote(n.id); return; }
    const ver = getState().versions.find((x) => x.id === n.versionId);
    if (ver) setQuery({ v: ver.n, note: n.id, t: n.t.toFixed(1), compare: null }, { push: true });
  }, [selectNote]);
  const goVersion = useCallback((num: number, t: number) => {
    setQuery({ v: num, t: t.toFixed(1), note: null, compare: null }, { push: true });
  }, []);
  // the Editor has no notes panel to open with the version card: what changed, and which notes it fixed, sit at the
  // end of the timeline tabs instead
  const aboutEl = useMemo(() => (editor ? <VersionAbout version={v} versions={versions} fixed={fixed} onGoNote={goNote} /> : undefined), [editor, v, versions, fixed, goNote]);
  const tabs = editor ? null : tabsFor(aboutEl);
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
    if (next) selectNote(next.id, from);
  };
  // the note card's ←/→ go round the version
  const stepCard = useStable((dir: 1 | -1) => {
    const list = notesRef.current;
    if (!list.length) return;
    const i = selectedId ? list.findIndex((n) => n.id === selectedId) : -1;
    const next = list[((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir + list.length) % list.length];
    if (next) selectNote(next.id, from);
  });

  /* the note under the playhead while playing */
  const nowId = useMemo(() => {
    if (!playing || editor) return null;
    let best: string | null = null;
    for (const n of listNotes) if (time >= n.t - 0.5 && time <= (n.tEnd ?? n.t) + 3) best = n.id;
    return best;
  }, [playing, time, listNotes, editor]);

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

  /* the Editor's floating composer: it holds the moment it opened on */
  const openComposer = useStable(() => {
    if (composerRef.current) { focusRef.current?.focus({ preventScroll: true }); return; }
    mainRef.current?.pause();
    if (frozenRef.current === null) setFrozenT(timeRef.current);
    if (selectedId) deselect();
    setComposerOpen(true);
  });
  const closeComposer = useStable(() => {
    setComposerOpen(false);
    setDrawMode(false);
    setDraft(EMPTY_STROKES);
    setFrozenT(null);
    hasText.current = false;
  });
  // focus the words when the card opens
  useLayoutEffect(() => {
    if (composerOpen && !drawMode) focusRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composerOpen]);

  const startDraw = () => {
    if (needsName) { requestName(); return; }
    mainRef.current?.pause();
    if (frozenRef.current === null) setFrozenT(timeRef.current);
    else if (Math.abs(timeRef.current - frozenRef.current) > 0.05) seek(frozenRef.current);
    // a drawing belongs to a note: in the Editor, drawing opens the composer (it steps aside while you draw)
    if (editor && !composerRef.current) { if (selectedId) deselect(); setComposerOpen(true); }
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
    setComposerOpen(false);
    hasText.current = false;
    setFrom('scrubber');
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

  /* timeline (the studio's Editor): open or closed is remembered per person in the store */
  const tlAllowed = editor;
  const tlOpen = tlAllowed && s.timelineOpen;
  const [tlMounted, setTlMounted] = useState(tlOpen);
  useEffect(() => {
    if (tlOpen) { setTlMounted(true); return; }
    const id = window.setTimeout(() => setTlMounted(false), 320);
    return () => window.clearTimeout(id);
  }, [tlOpen]);
  const toggleTimeline = () => actions.setTimelineOpen(!getState().timelineOpen);
  // The timeline section's header: the project's timelines as tabs, then what changed in this version and show/hide.
  // Memoised on what it shows, so the tabs don't redraw with every frame of playback.
  const seqTabs = useMemo(() => {
    if (!tlAllowed) return null;
    const toggle = (
      <button
        type="button"
        className="btn ghost sm vv-tlsec-toggle"
        aria-expanded={tlOpen}
        aria-controls={tlMounted ? 'vv-timeline' : undefined}
        onClick={() => actions.setTimelineOpen(!getState().timelineOpen)}
        title={tlOpen ? 'Hide timeline  T' : 'Display timeline  T'}
        aria-label={tlOpen ? 'Hide timeline' : 'Display timeline'}
      >
        {tlOpen ? null : <><Icon name="timeline" /><span>Display timeline</span></>}
        <Icon name={tlOpen ? 'chevronDown' : 'chevronUp'} size={14} />
      </button>
    );
    return tabsFor(<>{aboutEl}{toggle}</>, true);
    // tabsFor only changes with the project, timeline and roles, which remount this Review
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tlAllowed, tlOpen, tlMounted, aboutEl]);
  // the media panel puts things on the timeline; it opens itself to show them
  useTimelineAdds(tlAllowed, full && !tlAllowed ? () => toast('The timeline needs a wider window. Open this project on a computer to add to it.') : undefined);

  /* the Editor's note card: open while a note is selected and the video rests */
  const cardNote = editor && selected && !playing && !composerOpen ? selected : undefined;
  // playing moves on from the note
  useEffect(() => {
    if (editor && playing && new URLSearchParams(window.location.search).get('note')) deselect();
  }, [editor, playing, deselect]);
  // a click anywhere else on the stage closes the card (markers and pins pick another note instead; showing the
  // timeline, sound and full screen leave it open, and it follows its marker to where they move it)
  useEffect(() => {
    const stage = stageRef.current;
    if (!editor || !stage || !selectedId) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || t.closest('.vv-float, .vv-mk, .tl-pin, .tl-range, .tl-more, .vv-nchip, .vv-notebtn, .vv-tlsec, .vv-about, [data-keep]')) return;
      deselect();
    };
    stage.addEventListener('pointerdown', down);
    return () => stage.removeEventListener('pointerdown', down);
  }, [editor, selectedId, deselect]);
  const shareVersions = useMemo(() => (p.shareId ? versionsFor(s, p, 'share', tl) : []), [s, p, tl]);
  const cardIndex = cardNote ? allNotes.findIndex((n) => n.id === cardNote.id) : -1;
  const previewable = !!cardNote && cardNote.visibility === 'everyone' && shareVersions.some((x) => x.id === cardNote.versionId);

  /* keys. Ignored while typing, while a menu or dialog owns the keyboard, and while focus is in the AVA dock or the
     Claude tray (their buttons are not the player's). The note card handles its own ←/→ and Esc first. */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const tgt = e.target as HTMLElement | null;
    if (tgt?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""], .ava-dock, .ctray')) return;
    if (document.querySelector('.dialog, .sheet, .menu, .sb-overlay, [aria-modal="true"]')) return;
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
        else if (editor) openComposer();
        else focusRef.current?.focus();
        break;
      case 'd': e.preventDefault(); toggleDraw(); break;
      case 't': if (tlAllowed) { e.preventDefault(); toggleTimeline(); } break;
      case 'e': if (full && !phone) { e.preventDefault(); setEditing(getState().viewer.personId, p.id, !editor); } break;
      case 'a': if (onToggleAssets) { e.preventDefault(); onToggleAssets(); } break;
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
        else if (composerOpen) { e.preventDefault(); closeComposer(); }
        else if (selectedId) { e.preventDefault(); deselect(); }
        break;
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const transportW = editor ? Math.min(800, Math.max(620, frameW + 120)) : Math.min(720, Math.max(560, frameW));
  const typing = phone && composing && !drawMode;
  const naming = phone && needsName && nameOpen;
  const layoutKey = `${tlOpen ? 1 : 0}|${tlMounted ? 1 : 0}|${Math.round(frameW)}|${fs ? 1 : 0}|${drawMode ? 1 : 0}`;
  const atT = frozenT ?? time;

  // the Editor's note tools, in the transport: how many are open (opens the first), and Note (N)
  const noteTools = editor ? (
    <>
      {allNotes.length ? (
        <button
          type="button"
          className={`vv-nchip${openNotes.length ? '' : ' done'}`}
          onClick={() => { const n = openNotes[0] ?? allNotes[0]; if (n) selectNote(n.id, 'scrubber'); }}
          aria-label={openNotes.length ? `${openNotes.length} open ${openNotes.length === 1 ? 'note' : 'notes'}. Open the first` : `All ${allNotes.length} notes are resolved. Open the first`}
          title={openNotes.length ? 'Open the first open note. [ and ] step through them' : 'Open the first note'}
        >
          {openNotes.length ? <span className="vv-nchip-dot" aria-hidden="true" /> : <Icon name="check" size={13} />}
          <span className="mono">{openNotes.length || allNotes.length}</span>
          <span className="vv-nchip-t">{openNotes.length ? (openNotes.length === 1 ? 'open note' : 'open notes') : 'resolved'}</span>
        </button>
      ) : null}
      <button
        type="button"
        className="ib vv-notebtn"
        aria-pressed={composerOpen}
        onClick={() => (composerOpen ? closeComposer() : openComposer())}
        aria-label={composerOpen ? 'Close the new note' : `Add a note at ${fmtTime(time)}`}
        title={composerOpen ? 'Close the new note  Esc' : 'Note at the playhead  N'}
      >
        <Icon name="note" />
      </button>
    </>
  ) : null;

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
      needsName={editor ? false : needsName}
      onPost={post}
      focusRef={focusRef}
      compact={phone}
      onComposing={editor ? noop : setComposing}
      approve={editor ? NO_APPROVE : approve}
      nameOpen={nameOpen}
      onNameOpen={setNameOpen}
    />
  );

  return (
    <>
      <section
        className={`vv-stage${tabs ? ' has-tabs' : ''}${tlAllowed ? ' has-tl' : ''}${tlOpen ? ' tl-open' : ''}${fs ? ' fs' : ''}${typing ? ' typing' : ''}${naming ? ' naming' : ''}`}
        ref={stageRef}
        aria-label="Player"
      >
        {tabs}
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
              onSelectNote={selectFromScrubber}
              onRate={setRate}
              onMute={toggleMute}
              onFullscreen={toggleFs}
              extra={noteTools}
            />
          )}
        </div>
        {tlAllowed ? <div className="vv-tlsec">{seqTabs}</div> : null}
        {tlAllowed ? (
          <div className="vv-tl-wrap" inert={!tlOpen ? true : undefined}>
            {tlMounted ? (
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
                onSelectNote={selectFromTimeline}
              />
            ) : null}
          </div>
        ) : null}

        {cardNote ? (
          <NoteCard
            stageRef={stageRef}
            layoutKey={layoutKey}
            project={p}
            timeline={tl}
            multi={multi}
            note={cardNote}
            version={v}
            versions={versions}
            index={Math.max(0, cardIndex)}
            total={allNotes.length}
            from={from}
            previewable={previewable}
            openCount={openNotes.filter((n) => n.status === 'open').length}
            onClose={deselect}
            onStep={stepCard}
            onGoVersion={goVersion}
          />
        ) : null}
        {editor && composerOpen ? (
          <ComposerCard
            stageRef={stageRef}
            layoutKey={layoutKey}
            frac={dur > 0 ? atT / dur : 0}
            hidden={drawMode}
            onClose={closeComposer}
            hasText={getHasText}
          >
            {composerEl}
          </ComposerCard>
        ) : null}
      </section>

      {!editor ? (
        <aside className={`vv-panel${typing ? ' typing' : ''}`} aria-label="Notes">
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
            onSelect={selectFromScrubber}
            onSeek={seek}
            onGoNote={goNote}
            onGoVersion={goVersion}
            compact={phone}
            onNeedName={requestName}
            shareTl={multi ? tl?.id : undefined}
            reviewId={reviewId}
          />
          {composerEl}
        </aside>
      ) : null}
    </>
  );
}
