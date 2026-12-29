/* Video view: the player of a render, with its notes. (The studio's Editor, on a computer, is Editor.tsx: it
   shows a timeline's composition. This shows what a timeline made.)
   - The player is the hero. Under it, one row of transport.
   - It is what a client sees in the app, what a review link shows (mode 'share'), what a phone shows, and what
     the render viewer shows (`viewer`: one render, opened from the project's render history, the Editor or the
     Library). In all of them the notes sit beside the player, with the field to add one under them.
   - Phones keep the one-handed layout: player, a thumb-row transport, the notes, the composer at the bottom. */
import './video.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { Note, Project, Stroke, Timeline as TimelineT, Version } from '@/data/types';
import { navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import { side, useSide } from '@/shell/side';
import { Player, type MediaHandlers } from './Player';
import { DrawBar, Transport } from './Transport';
import { PlatformOverlay, PreviewMenu } from './Preview';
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

export function VideoView({ project, mode, timelineId, pin, viewer }: {
  project: Project; mode: 'app' | 'share'; timelineId?: string;
  /** a link to one draft: this version of the video and no other */
  pin?: number;
  /** the render viewer: this render (a version's id), whatever the address says about timelines and versions */
  viewer?: string;
}) {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const studio = s.viewer.role === 'studio';
  const full = studio && mode === 'app';
  const shown = viewer ? sel.version(s, viewer) : undefined;
  /** the notes sit in this view: a review link, a phone, a client, the render viewer */
  const inline = true;
  // beside the player the notes narrow, then go under it
  const size = useWidthClass(rootRef, (w) => sizeFor(w), false);
  useKeyboardRoom(rootRef, phone);

  const tlParam = query.get('tl');
  const noteParam = query.get('note');
  const tl = useMemo<TimelineT | undefined>(() => {
    if (shown) return sel.timeline(s, shown.timelineId);
    if (mode === 'app') return pickTimeline(s, project, tlParam, noteParam);
    const byId = timelineId ? sel.timeline(s, timelineId) : undefined;
    if (byId && byId.projectId === project.id) return byId;
    return shareTimelines(s, project)[0] ?? sel.mainTimeline(s, project.id);
  }, [s, project, mode, tlParam, noteParam, timelineId, shown]);
  // The URL names the video the player shows, so the top bar (versions, Share) always agrees with it:
  // a link into another video's note gets its ?tl=, and a ?tl= this viewer can't see (or that doesn't exist) goes.
  const tlId = tl?.id;
  useEffect(() => {
    if (mode !== 'app' || !tlId || viewer) return;
    const main = sel.mainTimeline(getState(), project.id);
    const want = main && main.id === tlId ? null : tlId;
    if ((tlParam || null) !== want) setQuery({ tl: want });
  }, [mode, tlId, tlParam, project.id, viewer]);
  const tlCount = sel.timelines(s, project.id).length;
  const sharedCount = sel.sharedTimelines(s, project.id).length;
  const multi = tlCount > 1;

  const versions = useMemo(
    () => (pin ? sel.versions(s, project.id, tl?.id).filter((x) => x.n === pin) : versionsFor(s, project, mode, tl)),
    [s, project, mode, tl, pin],
  );
  const v = shown ?? chooseVersion(s, project, mode, versions, query.get('v'), noteParam, tl);
  // anyone who can see two versions can compare them (the version menus offer it)
  const cmpN = Number(query.get('compare'));
  const cmpV = v && cmpN && cmpN !== v.n ? versions.find((x) => x.n === cmpN) : undefined;

  // a project's videos are tabs above the player, once it has more than one (not in the viewer: it is one render)
  const showTabs = mode === 'app' && !viewer && (studio ? tlCount > 1 : sharedCount > 1);
  const tabs = showTabs ? <TimelineTabs project={project} current={tl} canEdit={false} compact={phone} /> : null;

  const cls = ['vv', 'inline', mode === 'share' ? 'share' : '', viewer ? 'in-viewer' : '', showTabs ? 'has-tabs' : '', phone ? 'phone' : size]
    .filter(Boolean).join(' ');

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
          inline={inline}
          phone={phone}
          tabs={tabs}
        />
      ) : (
        <EmptyStage project={project} tl={tl} mode={mode} tabs={tabs} />
      )}
    </div>
  );
}

/* ---------- nothing rendered yet ---------- */
function EmptyStage({ project: p, tl, mode, tabs }: { project: Project; tl?: TimelineT; mode: ViewMode; tabs: ReactNode }) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const dirs = sel.directions(s, p.id).length;
  const share = mode === 'share';
  return (
    <>
      <section className={`vv-stage vv-stage-empty${tabs ? ' has-tabs' : ''}`} aria-label="Player">
        {tabs}
        <div className="empty vv-empty">
          <b>{share ? 'Nothing to review yet' : tl ? `Nothing rendered on ${tl.name} yet` : 'No video yet'}</b>
          {!share && !studio && dirs ? (
            <div className="vv-empty-row">
              {/* same choice as the project top bar: clients with directions see them presented, not the canvas */}
              <button type="button" className="btn sm" onClick={() => navigate(routes.present(p.id))}><Icon name="present" />See the directions</button>
            </div>
          ) : null}
        </div>
      </section>
      <aside className="vv-panel" aria-label="Comments">
        <p className="vv-panel-none">No comments yet.</p>
      </aside>
    </>
  );
}

/* ---------- the review: player, transport, notes ---------- */
function Review({ project: p, tl, multi, v, versions, cmpV, mode, full, inline, phone, tabs }: {
  project: Project;
  tl?: TimelineT;
  multi: boolean;
  v: Version;
  versions: Version[];
  cmpV?: Version;
  mode: ViewMode;
  full: boolean;
  /** the notes sit in this view; otherwise they are drawn into the side panel */
  inline: boolean;
  phone: boolean;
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
  const offer = useRef(Symbol('video')).current;
  useEffect(() => { side.offerNotes(offer, inline ? null : openCount); }, [offer, inline, openCount]);
  useEffect(() => () => side.offerNotes(offer, null), [offer]);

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
  const [ar, setAr] = useState(() => aspectRatio(v.aspect ?? tl?.aspect ?? p.aspect));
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
      // a render made in the Editor keeps its own dimensions (a plain video says its own when it loads)
      if (v.aspect) setAr(aspectRatio(v.aspect));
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
  }, [v.id, v.duration, v.aspect, noteParam, tParam, seek]);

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
        else if (selectedId) { e.preventDefault(); deselect(); }
        break;
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const transportW = Math.min(720, Math.max(560, frameW));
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
        className={`vv-stage${tabs ? ' has-tabs' : ''}${fs ? ' fs' : ''}${typing ? ' typing' : ''}${naming ? ' naming' : ''}`}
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
          over={drawMode || cmpV ? null : <PlatformOverlay projectId={p.id} aspect={ar} at={{ t: time, len: dur }} />}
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
              onSelectNote={selectNote}
              onRate={setRate}
              onMute={toggleMute}
              onFullscreen={toggleFs}
              preview={<PreviewMenu projectId={p.id} aspect={ar} look="ic" compact={phone} />}
            />
          )}
        </div>
      </section>

      {inline ? (
        <aside className={`vv-panel${typing ? ' typing' : ''}`} aria-label="Comments">
          {notesEl}
          {composerEl}
        </aside>
      ) : host ? createPortal(<>{notesEl}{composerEl}</>, host) : null}
    </>
  );
}
