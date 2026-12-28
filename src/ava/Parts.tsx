/* What an answer shows under its words (prefix pt-).

   AVA does not describe video in sentences when it can put the video there. A list of comments is a list of
   moments, each with its frame, and pressing one plays it. What it made is a sheet of frames you look through and
   mark. A change to the timeline is the cut before and after, which plays and can be taken back. Two renders lie
   over each other with a line to wipe between them. A render that was made is a slate. Numbers are set as numbers.
   A campaign of ads is the brief before its launch and the result after (ads/Card.tsx).
   Each of these is a part of a message (data/types AvaPart), drawn here. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { actions, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { AvaMessage, AvaPart, AvaRef, Clip, Composition, Generation, MomentRef, Version } from '@/data/types';
import { getLocation, routes, setQuery } from '@/app/router';
import { MemoryPart } from './MemoryPart';
import { ViewPart } from './ViewPart';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { addToTimeline } from '@/shell/events';
import { arOf, useTrueShape } from '@/screens/project/media/frame';
import { endOf, lenOf, mainTrack, tracksOf } from '@/screens/project/video/comp';
import { commitOutside } from '@/screens/project/video/history';
import { editor } from '@/screens/project/video/clock';
import { MediaFrame, MomentFrame, usePlayingKey } from './Frames';
import { pointing, useChat, usePointing } from './picks';
import { editorFor, momentText, momentWhere, playStretch, spotOf, stopStretch } from './stills';
import { CampaignPart } from '@/ads/Card';
import { FolderPick } from '@/ads/Pick';

type Go = (to: string) => void;

/** Go to a moment without playing it: the Editor's playhead when the Editor shows that video, else the render. */
export function goMoment(at: MomentRef, go: Go) {
  const ed = editorFor(at);
  if (ed) { stopStretch(); ed.pause(); ed.seek(at.t); return; }
  const s = getState();
  const here = getLocation().path.startsWith(`/p/${at.projectId}`);
  const named = sel.version(s, at.versionId);
  const tl = named?.timelineId ?? at.tl ?? sel.mainTimeline(s, at.projectId)?.id;
  const latest = sel.latest(s, at.projectId, tl);
  // an older render, or a conversation with no Editor beside it: the render itself opens, at the moment
  const v = named && latest?.id !== named.id ? named : here ? undefined : named ?? latest;
  if (v) { setQuery({ render: v.id, t: at.t.toFixed(1), note: null, v: null, compare: null }, { push: true }); return; }
  go(routes.project(at.projectId, { tl: tl && tl !== sel.mainTimeline(s, at.projectId)?.id ? tl : undefined, t: at.t }));
}

/** Play a stretch of a project's timeline in its Editor, going there first when it is not on screen. */
function playInEditor(projectId: string, tl: string, from: number, to: number, key: string, go: Go) {
  const now = editorFor({ projectId, tl });
  if (now) { playStretch(now, from, to, key); return; }
  const main = sel.mainTimeline(getState(), projectId)?.id;
  go(routes.project(projectId, { tl: tl !== main ? tl : undefined }));
  let tries = 0;
  const wait = window.setInterval(() => {
    const c = editorFor({ projectId, tl });
    if (c && c.len > 0) { window.clearInterval(wait); playStretch(c, from, to, key); }
    else if (++tries > 30) window.clearInterval(wait);
  }, 80);
}

export function Parts({ m }: { m: AvaMessage }) {
  if (!m.parts?.length) return null;
  return <>{m.parts.map((p, i) => <Part key={i} p={p} m={m} i={i} />)}</>;
}

function Part({ p, m, i }: { p: AvaPart; m: AvaMessage; i: number }) {
  switch (p.k) {
    case 'figures': return <Figures p={p} />;
    case 'videos': return <Videos p={p} />;
    case 'people': return <People p={p} />;
    case 'moments': return <Moments p={p} />;
    case 'frames': return <Sheet p={p} />;
    case 'cut': return <Cut p={p} m={m} i={i} />;
    case 'compare': return <Compare p={p} />;
    case 'slate': return <Slate p={p} />;
    case 'campaign': return <CampaignPart p={p} />;
    case 'folders': return <FolderPick p={p} m={m} />;
    case 'view': return <ViewPart p={p} />;
    case 'memory': return <MemoryHost p={p} />;
    case 'console': return <Asked p={p} />;
    default: return null;
  }
}

/* ---------- what AVA knows (MemoryPart), and what the console was asked for ---------- */
function MemoryHost({ p }: { p: Extract<AvaPart, { k: 'memory' }> }) {
  const { go } = useChat();
  return <MemoryPart p={p} go={go} />;
}
function Asked({ p }: { p: Extract<AvaPart, { k: 'console' }> }) {
  return (
    <p className="pt-asked">
      {(p.refs ?? []).map((r, i) => (r.thumb ? <img key={i} src={r.thumb} alt={r.name} /> : null))}
      <span>{[p.model, ...p.settings].join(' · ')}</span>
    </p>
  );
}

/* ---------- numbers ---------- */
function Figures({ p }: { p: Extract<AvaPart, { k: 'figures' }> }) {
  return (
    <dl className="pt-figs">
      {p.items.map((f) => (
        <div key={f.label} className="pt-fig">
          <dd>{f.value}</dd>
          <dt>{f.label}{f.note ? <em>{f.note}</em> : null}</dt>
        </div>
      ))}
    </dl>
  );
}

/* ---------- videos: each one as itself ---------- */
function Videos({ p }: { p: Extract<AvaPart, { k: 'videos' }> }) {
  const s = useAppState();
  const { go } = useChat();
  return (
    <ul className="pt-videos">
      {p.items.map((it, i) => {
        const pr = sel.project(s, it.projectId);
        if (!pr) return null;
        const tl = sel.timeline(s, it.tl) ?? sel.mainTimeline(s, pr.id);
        const v = sel.latest(s, pr.id, tl?.id);
        const open = () => (v ? setQuery({ render: v.id, t: null, note: null, v: null, compare: null }, { push: true }) : go(routes.project(pr.id)));
        return (
          <li key={`${it.projectId}:${i}`} className="pt-video">
            <MediaFrame kind="video" src={v?.src ?? ''} poster={v?.poster ?? pr.poster} ar={arOf(v?.aspect ?? tl?.aspect ?? pr.aspect)} whole={!v?.fill} className="pt-video-f" onOpen={open} label={v ? `Play ${pr.title}` : `Open ${pr.title}`} />
            <div className="pt-video-t">
              {it.lead ? <span className="pt-lead">{it.lead}</span> : null}
              <button type="button" className="pt-video-n" onClick={() => go(routes.project(pr.id))}>{pr.title}</button>
              {it.text ? <span className="pt-video-d">{it.text}</span> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- people ---------- */
function People({ p }: { p: Extract<AvaPart, { k: 'people' }> }) {
  const s = useAppState();
  const top = Math.max(1, ...p.items.map((x) => x.value));
  return (
    <ul className="pt-people" aria-label={p.unit}>
      {p.items.map((x) => {
        const person = sel.person(s, x.personId);
        return (
          <li key={x.personId} className="pt-person">
            <Avatar person={person} size="xs" />
            <span className="pt-person-n ellipsis">{x.personId === s.viewer.personId ? 'You' : person.short}</span>
            <span className="pt-person-bar" aria-hidden="true"><i style={{ width: `${(x.value / top) * 100}%` }} /></span>
            <span className="pt-person-v">{x.value}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- moments: a list you can watch ---------- */
function Moments({ p }: { p: Extract<AvaPart, { k: 'moments' }> }) {
  const s = useAppState();
  const { go } = useChat();
  const one = p.items.length === 1;
  return (
    <ul className={`pt-moments${one ? ' is-one' : ''}`}>
      {p.items.map((it, i) => {
        const sp = spotOf(s, it.at);
        if (!sp) return null;
        const who = it.by ? sel.person(s, it.by) : undefined;
        return (
          <li key={i} className="pt-moment">
            <MomentFrame at={it.at} className="pt-moment-f" />
            <button type="button" className="pt-moment-t" onClick={() => goMoment(it.at, go)} title="Go to this moment">
              <span className="pt-moment-h">
                <span className="tc">{momentText(it.at)}</span>
                {who ? <span className="pt-moment-who">{who.id === s.viewer.personId ? 'You' : who.short}</span> : null}
                {it.mark ? <span className="pt-moment-mark">{it.mark}</span> : null}
                {one ? <span className="pt-moment-where ellipsis">{momentWhere(sp, it.at, !getLocation().path.startsWith(`/p/${it.at.projectId}`))}</span> : null}
              </span>
              <span className="pt-moment-d">{it.text}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- a sheet of what was made ---------- */
type Shot = { key: string; ref: AvaRef & { k: 'media' }; g?: Generation; ready: boolean };

function Sheet({ p }: { p: Extract<AvaPart, { k: 'frames' }> }) {
  const s = useAppState();
  const { thread, projectId, go, studio } = useChat();
  const picked = usePointing(thread);
  const [look, setLook] = useState<number | null>(null);
  const shots: Shot[] = useMemo(() => {
    const out: Shot[] = [];
    p.gens.forEach((id) => {
      const g = s.generations.find((x) => x.id === id);
      if (!g) return;
      out.push({ key: id, g, ready: g.status === 'ready', ref: { k: 'media', id: g.id, name: g.prompt, kind: g.kind, src: g.src, poster: g.poster, aspect: g.aspect, duration: g.duration } });
    });
    (p.srcs ?? []).forEach((src, i) => out.push({ key: `${i}:${src}`, ready: true, ref: mediaOf(src, p.names?.[i]) }));
    return out;
  }, [p.gens, p.srcs, p.names, s.generations]);
  if (!shots.length) return null;
  const ready = shots.filter((x) => x.ready);
  // one shape for the whole sheet, so it reads as a sheet: the shape of the footage, and a square for pictures
  const lead = shots.find((x) => x.ref.kind === 'video') ?? shots[0];
  const cell = lead.ref.kind === 'video' ? arOf(lead.ref.aspect) : lead.ref.aspect && lead.ref.aspect !== '1:1' ? arOf(lead.ref.aspect) : 1;
  const isPicked = (x: Shot) => picked.some((r) => r.k === 'media' && (r.id ? r.id === x.ref.id : r.src === x.ref.src));
  return (
    <div className="pt-sheet" role="group" aria-label={`${shots.length} made`}>
      {shots.map((x) => x.ready ? (
        <span key={x.key} className={`pt-shot${isPicked(x) ? ' is-picked' : ''}`}>
          <MediaFrame kind={x.ref.kind} src={x.ref.src} poster={x.ref.poster} ar={cell} className="pt-shot-f" onOpen={() => setLook(ready.indexOf(x))} label={`Look at “${x.ref.name}”`} data-id={x.ref.id} />
          <button type="button" className="pt-pick" aria-pressed={isPicked(x)} aria-label={isPicked(x) ? 'Stop pointing at this one' : 'Point at this one'} title={isPicked(x) ? 'Stop pointing at it' : 'Point at it: your next line is about it'} onClick={() => pointing.toggle(thread, x.ref)}>
            <Icon name="check" size={12} />
          </button>
        </span>
      ) : (
        <span key={x.key} className="pt-shot"><span className="fr pt-shot-f is-making" style={{ '--ar': String(cell) } as CSSProperties} /></span>
      ))}
      {look !== null && ready[look] ? (
        <Look
          shots={ready} i={look} onNav={setLook} onClose={() => setLook(null)} isPicked={isPicked}
          onPick={(x) => pointing.toggle(thread, x.ref)}
          onTimeline={studio && projectId ? (x) => { addShot(x, projectId, go); setLook(null); } : undefined}
        />
      ) : null}
    </div>
  );
}

/** something made that is kept by its address: a clip plays (its picture lies beside it), anything else is a picture */
export function mediaOf(src: string, name?: string): AvaRef & { k: 'media' } {
  const clip = /\.(mp4|webm|mov)$/i.test(src);
  const poster = clip ? src.replace('/video/', '/poster/').replace(/\.(mp4|webm|mov)$/i, '.jpg') : undefined;
  return { k: 'media', name: name ?? nameOf(src), kind: clip ? 'video' : 'image', src, poster, aspect: clip ? (src.includes('/wide/') ? '16:9' : '9:16') : undefined };
}
const nameOf = (src: string) => (src.split('/').pop() ?? src).replace(/\.[a-z0-9]+$/i, '').replace(/^prop_/, '').replace(/[_-]+/g, ' ').replace(/\s\d+$/, '').trim() || 'Picture';

/** Put one of AVA's shots on the timeline at the playhead (the Editor listens; it opens first when it is elsewhere). */
function addShot(x: Shot, projectId: string, go: Go) {
  const add = () => addToTimeline({ lane: 'video', label: x.ref.name.length > 28 ? `${x.ref.name.slice(0, 27)}…` : x.ref.name, src: x.ref.src, poster: x.ref.kind === 'image' ? x.ref.src : x.ref.poster, duration: x.ref.duration });
  if (editorFor({ projectId })) { add(); return; }
  go(routes.project(projectId));
  let tries = 0;
  const wait = window.setInterval(() => { if (editor.clock) { window.clearInterval(wait); add(); } else if (++tries > 30) window.clearInterval(wait); }, 80);
}

/** One shot, large. ← → step through the sheet, P points at it, Esc closes. */
function Look({ shots, i, onNav, onClose, isPicked, onPick, onTimeline }: {
  shots: Shot[]; i: number; onNav: (i: number) => void; onClose: () => void; isPicked: (x: Shot) => boolean; onPick: (x: Shot) => void; onTimeline?: (x: Shot) => void;
}) {
  const x = shots[i];
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    return () => { if (before && document.contains(before)) before.focus({ preventScroll: true }); };
  }, []);
  const key = (e: RKeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); onNav(i - 1); }
    else if (e.key === 'ArrowRight' && i < shots.length - 1) { e.preventDefault(); onNav(i + 1); }
    else if ((e.key === 'p' || e.key === 'P') && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onPick(x); }
  };
  const on = isPicked(x);
  return createPortal(
    <div ref={root} className="pt-look" role="dialog" aria-modal="true" aria-label={x.ref.name} tabIndex={-1} onKeyDown={key}>
      <div className="pt-look-scrim" onClick={onClose} />
      <div className="pt-look-in">
        <div className="pt-look-stage">
          {x.ref.kind === 'video'
            ? <video key={x.key} src={x.ref.src} poster={x.ref.poster} autoPlay loop muted playsInline style={{ '--ar': String(arOf(x.ref.aspect)) } as CSSProperties} onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play().catch(() => undefined); else v.pause(); }} />
            : <img key={x.key} src={x.ref.src} alt={x.ref.name} draggable={false} />}
        </div>
        <div className="pt-look-foot">
          <span className="pt-look-n">{i + 1} <i>of {shots.length}</i></span>
          <span className="pt-look-name ellipsis" title={x.ref.name}>{x.ref.name}</span>
          <span className="spacer" />
          {onTimeline ? <button type="button" className="btn ghost sm" onClick={() => onTimeline(x)}><Icon name="timeline" />Add to the timeline</button> : null}
          <button type="button" className={`btn sm ${on ? 'pri' : 'line'}`} aria-pressed={on} onClick={() => onPick(x)} title="Your next line is about it  P"><Icon name="check" />{on ? 'Pointing at it' : 'Point at it'}</button>
        </div>
        {i > 0 ? <button type="button" className="ib pt-look-prev" onClick={() => onNav(i - 1)} aria-label="The one before"><Icon name="chevronLeft" /></button> : null}
        {i < shots.length - 1 ? <button type="button" className="ib pt-look-next" onClick={() => onNav(i + 1)} aria-label="The next one"><Icon name="chevronRight" /></button> : null}
        <button type="button" className="ib pt-look-x" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- a cut: the timeline before and after ---------- */
const same = (a: Clip, b: Clip) => a.dur === b.dur && (a.in ?? 0) === (b.in ?? 0) && a.src === b.src && a.label === b.label && a.kind === b.kind;
const rows = (c: Composition) => ({ text: tracksOf(c, 'text').flatMap((t) => t.clips), media: mainTrack(c)?.clips ?? [] });
const all = (c: Composition) => c.tracks.flatMap((t) => t.clips);

function Cut({ p, m, i }: { p: Extract<AvaPart, { k: 'cut' }>; m: AvaMessage; i: number }) {
  const s = useAppState();
  const { thread, go, studio } = useChat();
  const key = `cut:${m.id}:${i}`;
  const playing = usePlayingKey() === key;
  const { win, changedA, changedB } = useMemo(() => {
    const a = all(p.before), b = all(p.after);
    const ca = new Set(a.filter((x) => { const y = b.find((q) => q.id === x.id); return !y || !same(x, y); }).map((x) => x.id));
    const cb = new Set(b.filter((x) => { const y = a.find((q) => q.id === x.id); return !y || !same(x, y); }).map((x) => x.id));
    const len = Math.max(lenOf(p.before), lenOf(p.after), 1);
    const span = Math.max(8, p.to - p.from + 8);
    const w0 = Math.max(0, Math.min(p.from - 3, len - span));
    return { win: [w0, Math.min(len, w0 + span)] as [number, number], changedA: ca, changedB: cb };
  }, [p.before, p.after, p.from, p.to]);
  const now = s.comps?.[p.tl];
  const stands = !p.undone && !!now && JSON.stringify(now) === JSON.stringify(p.after);
  const la = lenOf(p.before), lb = lenOf(p.after);
  const patch = (undone: boolean) => actions.avaPatch(thread, m.id, { parts: (m.parts ?? []).map((x, n) => (n === i && x.k === 'cut' ? { ...x, undone } : x)) });
  const undo = () => {
    if (!stands) { toast('The timeline has changed since. Undo it in the Editor with ⌘Z.'); return; }
    stopStretch();
    commitOutside(p.tl, p.after, p.before);
    patch(true);
    toast('Taken back', { action: { label: 'Redo', run: () => { const cur = getState().comps?.[p.tl]; if (cur && JSON.stringify(cur) === JSON.stringify(p.before)) { commitOutside(p.tl, p.before, p.after); patch(false); } } } });
  };
  const play = () => {
    if (playing) { stopStretch(); return; }
    playInEditor(p.projectId, p.tl, Math.max(0, p.from - 1.2), Math.min(lb, p.to + 1.2), key, go);
  };
  return (
    <div className={`pt-cut${p.undone ? ' is-undone' : ''}`}>
      <div className="pt-cut-h">
        <b>{p.what}</b>
        <span className="pt-cut-len">{Math.abs(la - lb) > 0.04 ? <>{fmtTime(la, true)}<i aria-hidden="true">→</i>{fmtTime(lb, true)}</> : fmtTime(lb, true)}</span>
        <span className="spacer" />
        {p.undone ? <span className="pt-cut-gone">Taken back</span> : studio ? <button type="button" className="pt-word" onClick={undo}>Undo</button> : null}
      </div>
      <button type="button" className={`pt-cut-strips${playing ? ' is-playing' : ''}`} onClick={play} disabled={p.undone} aria-label={playing ? 'Stop' : `Play the change: ${p.what}`} title={p.undone ? undefined : 'Play it in the Editor'}>
        <Strip label="Before" clips={rows(p.before)} win={win} changed={changedA} was />
        <Strip label="After" clips={rows(p.after)} win={win} changed={changedB} />
        <span className="pt-cut-play" aria-hidden="true"><Icon name={playing ? 'pause' : 'play'} /></span>
      </button>
      <div className="pt-cut-ruler" aria-hidden="true"><span>{fmtTime(win[0])}</span><span>{fmtTime(win[1])}</span></div>
    </div>
  );
}

function Strip({ label, clips, win, changed, was }: { label: string; clips: { text: Clip[]; media: Clip[] }; win: [number, number]; changed: Set<string>; was?: boolean }) {
  const [w0, w1] = win;
  const span = Math.max(0.1, w1 - w0);
  const place = (c: Clip): CSSProperties | null => {
    const a = Math.max(c.start, w0), b = Math.min(endOf(c), w1);
    if (b - a <= 0.01) return null;
    return { left: `${((a - w0) / span) * 100}%`, width: `${((b - a) / span) * 100}%` };
  };
  return (
    <span className={`pt-strip${was ? ' is-was' : ''}`}>
      <span className="pt-strip-l">{label}</span>
      <span className="pt-strip-rows">
        {clips.text.some((c) => place(c)) ? (
          <span className="pt-strip-row is-text">
            {clips.text.map((c) => { const st = place(c); return st ? <i key={c.id} className={changed.has(c.id) ? 'is-changed' : undefined} style={st}><span className="ellipsis">{c.label}</span></i> : null; })}
          </span>
        ) : null}
        <span className="pt-strip-row">
          {clips.media.map((c) => {
            const st = place(c);
            if (!st) return null;
            const pic = c.kind === 'image' ? c.src : c.poster;
            return <i key={c.id} className={changed.has(c.id) ? 'is-changed' : undefined} style={{ ...st, backgroundImage: pic ? `url(${pic})` : undefined }}><span className="ellipsis">{c.label}</span></i>;
          })}
        </span>
      </span>
    </span>
  );
}

/* ---------- two renders, one over the other ---------- */
function Compare({ p }: { p: Extract<AvaPart, { k: 'compare' }> }) {
  const s = useAppState();
  const a = sel.version(s, p.a), b = sel.version(s, p.b);
  const pr = sel.project(s, p.projectId);
  const va = useRef<HTMLVideoElement>(null), vb = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  // it rests on the first thing that changed, so the line already has something to show on each side
  const first = (p.changes ?? []).find((c) => c.t !== undefined)?.t ?? 0;
  const [x, setX] = useState(50);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(first);
  const [live, setLive] = useState(false);
  // the footage's own shape: a render of other dimensions that did not fill its frame shows it whole
  const own = useTrueShape(b?.poster ?? a?.poster, 0);
  /** the moment both sides should show, and whether they should be running */
  const pos = useRef(first), run = useRef(false);
  // the two files are fetched when the comparison comes into view: a long conversation holds no video it is not showing
  useEffect(() => {
    const el = root.current;
    if (!el || live) return;
    if (typeof IntersectionObserver === 'undefined') { setLive(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setLive(true); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [live]);
  if (!a || !b || !pr) return null;
  const tl = sel.timeline(s, b.timelineId);
  const ar = arOf((a.n <= b.n ? b : a).aspect ?? tl?.aspect ?? pr.aspect);
  const dur = Math.min(a.duration, b.duration);
  const both = (f: (v: HTMLVideoElement) => void) => { [va.current, vb.current].forEach((v) => { if (v) f(v); }); };
  const put = (v: HTMLVideoElement, at: number) => { try { v.currentTime = at; } catch { /* not ready yet: it is put there when the file answers */ } };
  const stop = () => { run.current = false; both((v) => v.pause()); setPlaying(false); };
  const start = () => {
    run.current = true;
    setPlaying(true);
    if (pos.current >= dur - 0.2) { pos.current = 0; setT(0); both((v) => put(v, 0)); }
    both((v) => { void v.play().catch(() => undefined); });
  };
  const seek = (to: number) => {
    const at = Math.max(0, Math.min(dur - 0.05, to));
    pos.current = at;
    setT(at);
    if (!live) { setLive(true); return; }
    both((v) => put(v, at));
  };
  const toggle = () => {
    if (!live) { run.current = true; setLive(true); setPlaying(true); return; }
    if (playing) stop(); else start();
  };
  // each file goes to the moment asked for as soon as it answers, and joins in if the other is already running
  const loaded = (v: HTMLVideoElement) => { put(v, pos.current); if (run.current) void v.play().catch(() => undefined); };
  // the newer render keeps the time; the older one is held to it
  const tick = () => {
    const m = vb.current, o = va.current;
    if (!m) return;
    if (run.current || Math.abs(m.currentTime - pos.current) > 0.3) { pos.current = m.currentTime; setT(m.currentTime); }
    if (o && Math.abs(o.currentTime - m.currentTime) > 0.1) put(o, m.currentTime);
    if (run.current && m.currentTime >= dur - 0.06) stop();
  };
  const wipe = (e: RPointerEvent<HTMLDivElement>) => {
    const el = frame.current;
    if (!el) return;
    e.preventDefault();
    const move = (cx: number) => { const r = el.getBoundingClientRect(); setX(Math.max(0, Math.min(100, ((cx - r.left) / Math.max(1, r.width)) * 100))); };
    move(e.clientX);
    const mv = (ev: PointerEvent) => move(ev.clientX);
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const wipeKey = (e: RKeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setX((v) => Math.max(0, Math.min(100, v + (e.key === 'ArrowLeft' ? -5 : 5)))); }
  };
  const scrub = (e: RPointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const to = (cx: number) => { const r = el.getBoundingClientRect(); seek(((cx - r.left) / Math.max(1, r.width)) * dur); };
    to(e.clientX);
    const mv = (ev: PointerEvent) => to(ev.clientX);
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const older = a.n <= b.n ? a : b, newer = a.n <= b.n ? b : a;
  const whole = (v: Version) => (!v.fill && own.ar > 0 && Math.abs(own.ar / ar - 1) > 0.04 ? 'is-whole' : undefined);
  const film = (v: Version, ref: typeof va, main: boolean) => live
    ? <video ref={ref} className={whole(v)} src={v.src} poster={v.poster} muted={!main} playsInline preload="auto" onLoadedMetadata={(e) => { loaded(e.currentTarget); if (main) own.measure(e); }} onTimeUpdate={main ? tick : undefined} onEnded={main ? stop : undefined} />
    : <img className={whole(v)} src={v.poster} alt="" draggable={false} onLoad={main ? own.measure : undefined} />;
  return (
    <div ref={root} className={`pt-cmp${ar < 1 ? ' is-tall' : ''}`}>
      <div className="pt-cmp-view" style={{ '--ar': String(ar) } as CSSProperties}>
        <div ref={frame} className="pt-cmp-f" style={{ '--x': `${x}%` } as CSSProperties}>
          <button type="button" className="pt-cmp-press" onClick={toggle} aria-label={playing ? 'Pause both' : 'Play both'}>
            <span className="pt-cmp-b">{film(newer, vb, true)}</span>
            <span className="pt-cmp-a">{film(older, va, false)}</span>
          </button>
          <span className="pt-cmp-tag is-a" aria-hidden="true">v{older.n}</span>
          <span className="pt-cmp-tag is-b" aria-hidden="true">v{newer.n}</span>
          <div className="pt-cmp-line" role="slider" tabIndex={0} aria-label={`Wipe between v${older.n} and v${newer.n}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x)} onPointerDown={wipe} onKeyDown={wipeKey}><i /></div>
          {!playing ? <span className="fr-mark pt-cmp-mark" aria-hidden="true"><Icon name="play" /></span> : null}
        </div>
        <div className="pt-cmp-scrub" onPointerDown={scrub} role="slider" tabIndex={0} aria-label="Moment" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(t)}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); seek(t + (e.key === 'ArrowLeft' ? -1 : 1)); } }}>
          <i style={{ transform: `scaleX(${dur ? t / dur : 0})` }} />
          {(p.changes ?? []).filter((c) => c.t !== undefined).map((c, n) => <b key={n} style={{ left: `${((c.t ?? 0) / dur) * 100}%` }} />)}
        </div>
        <div className="pt-cmp-time"><span>{fmtTime(t)}</span><span>{fmtTime(dur)}</span></div>
      </div>
      {p.changes?.length ? (
        <ol className="pt-cmp-list">
          {p.changes.map((c, n) => (
            <li key={n}>
              {c.t !== undefined ? <button type="button" className="tc" onClick={() => { if (playing) stop(); seek(c.t ?? 0); }} aria-label={`Show ${fmtTime(c.t)} in both`}>{fmtTime(c.t)}</button> : <span className="pt-cmp-dot" aria-hidden="true" />}
              <span>{c.text}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/* ---------- a render that was made ---------- */
function Slate({ p }: { p: Extract<AvaPart, { k: 'slate' }> }) {
  const s = useAppState();
  const { go } = useChat();
  const v = sel.version(s, p.versionId);
  const pr = v ? sel.project(s, v.projectId) : undefined;
  if (!v || !pr) return null;
  const tl = sel.timeline(s, v.timelineId);
  const open = () => setQuery({ render: v.id, t: null, note: null, v: null, compare: null }, { push: true });
  const before = sel.versions(s, pr.id, v.timelineId).filter((x) => x.n < v.n).at(-1);
  const changes = sel.versionChanges(s, v).length;
  const here = getLocation().path.startsWith(`/p/${pr.id}`);
  return (
    <div className="pt-slate">
      <MediaFrame kind="video" src={v.src} poster={v.poster} ar={arOf(v.aspect ?? tl?.aspect ?? pr.aspect)} whole={!v.fill} className="pt-slate-f" onOpen={open} label={`Play v${v.n}`}>
        <span className="fr-mark" aria-hidden="true"><Icon name="play" /></span>
      </MediaFrame>
      <div className="pt-slate-t">
        <span className="pt-slate-v" aria-label={`Version ${v.n}`}>v{v.n}</span>
        <span className="pt-slate-d">{[here ? '' : pr.title, tl?.name, fmtTime(v.duration), v.aspect ?? tl?.aspect ?? pr.aspect].filter(Boolean).join(' · ')}</span>
        {changes ? <span className="pt-slate-d">{changes} {changes === 1 ? 'change' : 'changes'}{before ? ` since v${before.n}` : ''}</span> : null}
        <span className="pt-slate-acts">
          <button type="button" className="pt-word" onClick={open}>Open</button>
          {before ? <button type="button" className="pt-word" onClick={() => setQuery({ render: v.id, compare: String(before.n), t: null, note: null, v: null }, { push: true })}>Compare with v{before.n}</button> : null}
          {here ? null : <button type="button" className="pt-word" onClick={() => go(routes.project(pr.id))}>Go to the project</button>}
        </span>
      </div>
    </div>
  );
}
