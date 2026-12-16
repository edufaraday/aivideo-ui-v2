/* Home. A greeting and one field. Under it, what waits for the person looking, shown as the thing itself (the
   frame, the page, the board), and their recent projects. Nothing else lives here: the desktop app, the AI tools
   and the tutorials are a page of their own (More.tsx), one click from the account menu. */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { actions, docText, fmtDue, sel, useAppState, type Need } from '@/data/store';
import type { Note, Person, Project, State } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { ProjectCard } from '@/ui/ProjectCard';
import { toast } from '@/ui/toast';
import { Stage } from './Stage';
import './home.css';
import './room-home.css';

export function Home() {
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const startProject = useCallback(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    pageRef.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    composerRef.current?.focus({ preventScroll: true });
  }, []);

  // On a computer Home opens with the caret in the Line, and a letter pressed anywhere on the page is a word for
  // it: you land and you type. A phone waits for a tap, so the keyboard does not cover the page on arrival.
  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches || window.innerWidth <= 760) return;
    const free = () => !document.activeElement || document.activeElement === document.body;
    if (free()) composerRef.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
      if (!free() || document.querySelector('.menu, [role="dialog"], .cmdk')) return;
      composerRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  return (
    <div className="page hm-page" ref={pageRef}>
      <Stage composerRef={composerRef} />
      <div className="hm-below">
        <NeedsSection />
        <ProjectsSection onStart={startProject} />
      </div>
    </div>
  );
}

/* ---------- what needs you: the work that waits for this person, and one click into it ---------- */

const FIRST = 4;

/** where a row leads: the work itself (the video, the board), or the line of the page when the task is words */
function needHref(n: Need): string {
  if (n.kind === 'task') {
    const t = n.block.target;
    if (t?.view === 'canvas') return routes.canvas(n.project.id);
    if (t?.view === 'editor') return routes.project(n.project.id, { tl: t.tl });
    return routes.doc(n.project.id, n.block.id);
  }
  if (n.kind === 'notes') return routes.project(n.project.id, { tl: n.timeline.id, note: n.notes[0]?.id });
  if (n.kind === 'brief') return routes.doc(n.project.id, n.notes[0]?.blockId);
  if (n.kind === 'review') return routes.project(n.project.id, { tl: n.timeline.id });
  return routes.present(n.project.id);
}

/** a project with several videos names the one a card is about */
const several = (s: State, p: Project) => sel.timelines(s, p.id).length > 1;

/* What a card shows is the thing itself, not a sentence about it: the frame with the notes pinned along it, the
   page with the line marked, the board with its directions. One line under it says what is asked. */
type Visual =
  | { t: 'frame'; poster: string; ar: number; v?: number; pins: { at: number; color: string }[] }
  | { t: 'page'; title: string; lines: { id: string; text: string; mark: boolean; type: string }[] }
  | { t: 'board'; images: string[] };

function pageOf(s: State, p: Project, markId?: string): Visual {
  const blocks = (sel.doc(s, p.id)?.blocks ?? []).filter((b) => b.type !== 'media' && b.type !== 'frame').map((b) => ({ id: b.id, text: docText(b.html), mark: b.id === markId, type: b.type })).filter((b) => b.text);
  // keep the marked line in view: start a little above it
  const at = Math.max(0, blocks.findIndex((b) => b.mark) - 2);
  return { t: 'page', title: p.title.trim() || 'Untitled', lines: blocks.slice(at, at + 6) };
}

function frameOf(s: State, p: Project, tlId?: string, notes: Note[] = []): Visual | null {
  const v = sel.latest(s, p.id, tlId) ?? sel.latest(s, p.id);
  const poster = v?.poster || p.poster;
  if (!poster) return null;
  const [w, h] = (sel.timeline(s, v?.timelineId)?.aspect ?? p.aspect).split(':').map(Number);
  return { t: 'frame', poster, ar: w > 0 && h > 0 ? w / h : 16 / 9, v: v?.n, pins: v ? notes.filter((x) => x.versionId === v.id).map((x) => ({ at: v.duration > 0 ? Math.min(1, x.t / v.duration) : 0, color: sel.person(s, x.authorId).color })) : [] };
}

function boardOf(s: State, p: Project): Visual | null {
  const images = sel.directions(s, p.id).map((d) => d.images[0]).filter(Boolean).slice(0, 3);
  return images.length ? { t: 'board', images } : null;
}

function visualOf(s: State, n: Need): Visual {
  if (n.kind === 'task') {
    const t = n.block.target;
    const v = t?.view === 'canvas' ? boardOf(s, n.project) : t?.view === 'editor' ? frameOf(s, n.project, t.tl, s.notes.filter((x) => x.projectId === n.project.id && x.status === 'open' && !x.blockId)) : null;
    return v ?? pageOf(s, n.project, n.block.id);
  }
  if (n.kind === 'notes') return frameOf(s, n.project, n.timeline.id, n.notes) ?? pageOf(s, n.project);
  if (n.kind === 'brief') return pageOf(s, n.project, n.notes[0]?.blockId);
  if (n.kind === 'review') return frameOf(s, n.project, n.timeline.id) ?? pageOf(s, n.project);
  return boardOf(s, n.project) ?? pageOf(s, n.project);
}

function NeedVisual({ v }: { v: Visual }) {
  if (v.t === 'frame') {
    return (
      <span className="hm-fy-v hm-fy-frame" style={{ '--img': `url(${v.poster})`, '--ar': v.ar } as CSSProperties}>
        <img src={v.poster} alt="" loading="lazy" decoding="async" />
        {v.pins.length ? (
          <span className="hm-fy-track" aria-hidden="true">{v.pins.map((x, i) => <i key={i} style={{ left: `${(x.at * 100).toFixed(1)}%`, background: x.color }} />)}</span>
        ) : null}
        {v.v ? <span className="hm-fy-n mono">v{v.v}</span> : null}
      </span>
    );
  }
  if (v.t === 'board') {
    return <span className="hm-fy-v hm-fy-board" data-n={v.images.length}>{v.images.map((src) => <img key={src} src={src} alt="" loading="lazy" decoding="async" />)}</span>;
  }
  return (
    <span className="hm-fy-v hm-fy-page">
      <span className="hm-fy-sheet">
        <b>{v.title}</b>
        {v.lines.map((l) => <span key={l.id} className={`t-${l.type}`}>{l.mark ? <mark>{l.text}</mark> : l.text}</span>)}
      </span>
    </span>
  );
}

function NeedCard({ n, s }: { n: Need; s: State }) {
  const href = needHref(n);
  const visual = visualOf(s, n);
  let title: string;
  let meta = n.project.title;
  let from: Person | null = null;
  let due: ReturnType<typeof fmtDue> = null;
  if (n.kind === 'task') {
    title = docText(n.block.html);
    due = fmtDue(n.block.due);
    from = n.block.by && n.block.by !== s.viewer.personId ? sel.person(s, n.block.by) : null;
    if (title.toLowerCase().startsWith(n.project.title.toLowerCase())) meta = '';
  } else if (n.kind === 'notes' || n.kind === 'brief') {
    const who = [...new Set(n.notes.map((x) => x.authorId))].map((id) => sel.person(s, id));
    const names = who.length === 1 ? who[0].short : who.length === 2 ? `${who[0].short} and ${who[1].short}` : `${who[0].short} and ${who.length - 1} others`;
    const where = n.kind === 'brief' ? 'the brief' : `v${n.version.n}${several(s, n.project) ? `, ${n.timeline.name}` : ''}`;
    title = `${n.notes.length === 1 ? 'A note' : `${n.notes.length} notes`} from ${names} on ${where}`;
    from = who[0];
  } else {
    title = n.kind === 'review' ? `Watch v${n.version.n}${several(s, n.project) ? `, ${n.timeline.name}` : ''}` : 'Pick a direction';
  }
  return (
    <li className="hm-fy" data-kind={n.kind}>
      <Link to={href} className="hm-fy-a" aria-label={`${title}${meta ? `, ${meta}` : ''}`}>
        <NeedVisual v={visual} />
        <span className={`hm-fy-b${n.kind === 'task' ? ' has-ck' : ''}`}>
          <span className="hm-fy-t">{title}</span>
          <span className="hm-fy-s">
            {from ? <Avatar person={from} size="xs" title={`From ${from.name}`} /> : null}
            {meta ? <span className="ellipsis">{meta}</span> : null}
            {due ? <span className={`hm-fy-d${due.soon ? ' soon' : ''}`}>{due.label}</span> : null}
          </span>
        </span>
      </Link>
      {n.kind === 'task' ? (
        <button
          type="button" className="hm-fy-ck" role="checkbox" aria-checked={false} aria-label={`Done: ${title}`} title="Done"
          onClick={() => {
            const b = n.block;
            actions.toggleTask(n.project.id, b.id, true);
            toast('Done', { action: { label: 'Undo', run: () => actions.toggleTask(n.project.id, b.id, false) } });
          }}
        ><Icon name="check" size={14} /></button>
      ) : null}
    </li>
  );
}

function NeedsSection() {
  const s = useAppState();
  const every = sel.needs(s);
  // one card for one piece of work: a task to make the next cut already carries the notes it answers
  const needs = every.filter((n) => !(n.kind === 'notes' && every.some((m) => m.kind === 'task' && m.project.id === n.project.id && m.block.target?.view === 'editor'
    && (m.block.target.tl ?? sel.timelines(s, m.project.id)[0]?.id) === n.timeline.id)));
  const [all, setAll] = useState(false);
  if (!needs.length) return null;
  const shown = all ? needs : needs.slice(0, FIRST);
  return (
    <section className="hm-sec hm-needs" aria-labelledby="hm-needs-h">
      <div className="hm-sec-h">
        <h2 id="hm-needs-h" className="hm-h">For you</h2>
        {needs.length > FIRST ? (
          <button type="button" className="link hm-more" onClick={() => setAll((v) => !v)}>{all ? 'Fewer' : `All ${needs.length}`}</button>
        ) : null}
      </div>
      <ul className="hm-fyl">{shown.map((n) => <NeedCard key={n.key} n={n} s={s} />)}</ul>
    </section>
  );
}

/* ---------- projects: pinned, then latest. One full row. ---------- */

const SHOWN = 10;

function ProjectsSection({ onStart }: { onStart: () => void }) {
  const s = useAppState();
  const client = s.viewer.role !== 'studio';
  const all = sel.projects(s);
  const pinned = s.pinned.map((id) => all.find((p) => p.id === id)).filter((p): p is Project => !!p);
  const seen = new Set<string>();
  const top = [...pinned, ...all].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, SHOWN);

  return (
    <section className="hm-sec hm-projects" aria-labelledby="hm-projects-h">
      <div className="hm-sec-h">
        <h2 id="hm-projects-h" className="hm-h">Recent</h2>
        {all.length ? (
          <Link to={routes.projects()} className="link hm-more">All projects<Icon name="arrowRight" size={15} /></Link>
        ) : null}
      </div>

      {top.length ? (
        <ul
          className="hm-cards"
          // the right-edge fade goes once there is nothing more to scroll to
          ref={(el) => { if (el) el.toggleAttribute('data-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4); }}
          onScroll={(e) => { const el = e.currentTarget; el.toggleAttribute('data-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4); }}
        >
          {top.map((p) => <li key={p.id}><ProjectCard project={p} /></li>)}
          {top.length < 5 ? (
            <li>
              <button type="button" className="hm-new" onClick={onStart}>
                <span className="hm-new-m"><span className="hm-new-i"><Icon name="plus" /></span></span>
                <span className="hm-new-b">
                  <span className="hm-new-t">{client ? 'Write a brief' : 'Start a project'}</span>
                  <span className="hm-new-s">{client ? 'AIVideo Studio picks it up' : 'Describe it at the top'}</span>
                </span>
              </button>
            </li>
          ) : null}
        </ul>
      ) : (
        <div className="empty hm-empty">
          <b>{client ? 'Nothing from the studio yet' : 'No projects yet'}</b>
          <span>{client ? 'Write a brief above and AIVideo Studio picks it up from there.' : 'Describe the first one above.'}</span>
          <button type="button" className="btn sm" onClick={onStart}>{client ? 'Write a brief' : 'Start a project'}</button>
        </div>
      )}
    </section>
  );
}
