/* Home. The field first (Stage.tsx): start something, or just ask. Under it, the parts a person keeps, in their own
   order, each one able to be hidden (Customize.tsx):
   - widgets: the few numbers and lists they look at every day (widgets/);
   - recent projects, as pictures: pick up where you left off;
   - notifications: comments, tasks handed to you, new cuts. Words, not cards. A row opens the exact place;
   - templates: one row of the videos themselves, playing (Templates.tsx);
   - tutorials: seven short lessons, each a moving picture of the thing (Learn.tsx).
   The desktop app stays one line at the foot.
   A video is never ticked off here. A task is a line of a brief or an answer to a comment, and it is done where it
   was written, so a row about a task leads to that line. */
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { actions, docText, fmtAgo, fmtDue, fmtTime, sel, useAppState } from '@/data/store';
import type { Person, Project, State } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { ProjectCard } from '@/ui/ProjectCard';
import { Stage } from './Stage';
import { Templates } from './Templates';
import { Learn } from './Learn';
import { Widgets } from './widgets/Widgets';
import { Customize, partsOf, type PartId } from './Customize';
import { DesktopLine } from './DesktopLine';
import { useRowEdges } from '@/ui/sideways';
import './home.css';

export function Home() {
  const s = useAppState();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [customizing, setCustomizing] = useState(false);
  // the first two parts rise in with the field, once; putting the parts in another order later moves nothing
  const [arriving, setArriving] = useState(true);
  useEffect(() => { const id = window.setTimeout(() => setArriving(false), 1200); return () => window.clearTimeout(id); }, []);

  const startProject = useCallback(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    pageRef.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    composerRef.current?.focus({ preventScroll: true });
  }, []);

  // On a computer Home opens with the caret in the field, and a letter pressed anywhere on the page is a word for
  // it: you land and you type. A phone waits for a tap, so the keyboard does not cover the page on arrival.
  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches || window.innerWidth <= 760) return;
    const free = () => !document.activeElement || document.activeElement === document.body;
    if (free() && !window.location.hash) composerRef.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
      if (!free() || document.querySelector('.menu, [role="dialog"], .cmdk')) return;
      composerRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const customize = useCallback(() => setCustomizing(true), []);
  const part: Record<PartId, () => ReactNode> = {
    widgets: () => <Widgets onCustomize={customize} />,
    projects: () => <RecentProjects onStart={startProject} />,
    notifications: () => <Notifications />,
    templates: () => <Templates />,
    learn: () => <Learn />,
  };
  const shown = partsOf(sel.home(s)).filter((p) => p.on);

  return (
    <div className="page hm-page" ref={pageRef}>
      <Stage composerRef={composerRef} />
      <div className={`hm-below${arriving ? ' is-arriving' : ''}`}>
        {shown.map((p) => <Fragment key={p.id}>{part[p.id]()}</Fragment>)}
        <div className="hm-edit">
          <button type="button" className="btn line sm" onClick={customize} aria-haspopup="dialog"><Icon name="widget" size={15} />Customize Home</button>
        </div>
        <DesktopLine />
      </div>
      <Customize open={customizing} onClose={() => setCustomizing(false)} />
    </div>
  );
}

/* ---------- 2. recent projects: the work as pictures, most recently opened first ---------- */

const SHOWN = 8;

function RecentProjects({ onStart }: { onStart: () => void }) {
  const s = useAppState();
  const client = s.viewer.role !== 'studio';
  const all = sel.projects(s);
  // the order you opened them in, then everything else by when it last changed
  const rank = (id: string) => { const i = s.recent.indexOf(id); return i < 0 ? 999 : i; };
  const top = [...all].sort((a, b) => rank(a.id) - rank(b.id) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, SHOWN);
  // the row runs past the edge: two arrows turn it, for a mouse whose wheel only goes up and down
  const row = useRef<HTMLUListElement>(null);
  const { edge, measure, page } = useRowEdges(row, top.length);

  return (
    <section className="hm-sec hm-projects" aria-labelledby="hm-projects-h">
      <div className="hm-sec-h">
        <h2 id="hm-projects-h" className="hm-h">Recent projects</h2>
        {!(edge.start && edge.end) ? (
          <span className="tpl-nav">
            <button type="button" className="ib sm" disabled={edge.start} onClick={() => page(-1)} aria-label="Earlier projects" title="Earlier"><Icon name="chevronLeft" /></button>
            <button type="button" className="ib sm" disabled={edge.end} onClick={() => page(1)} aria-label="More projects" title="More"><Icon name="chevronRight" /></button>
          </span>
        ) : null}
        {all.length ? <Link to={routes.projects()} className="hm-more">All projects<Icon name="arrowRight" size={14} /></Link> : null}
      </div>

      {top.length ? (
        // the right-edge fade goes once there is nothing more to scroll to
        <ul className="hm-cards" ref={row} onScroll={measure} data-end={edge.end ? '' : undefined}>
          {top.map((p) => <li key={p.id}><ProjectCard project={p} showPin={false} /></li>)}
          {top.length < 4 ? (
            <li>
              <button type="button" className="hm-new" onClick={onStart}>
                <span className="hm-new-m"><span className="hm-new-i"><Icon name="plus" /></span></span>
                <span className="hm-new-b">
                  <span className="hm-new-t">{client ? 'Write a brief' : 'New project'}</span>
                  <span className="hm-new-s">{client ? 'AIVideo Studio picks it up' : 'Describe it at the top'}</span>
                </span>
              </button>
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="hm-none">{client ? 'Nothing from the studio yet.' : 'No projects yet.'}</p>
      )}
    </section>
  );
}

/* ---------- 3. notifications: what other people said, asked of you, or made ---------- */

type Row = {
  key: string;
  who: Person;
  /** what they did, and where: "commented on Money lesson, v3 at 1:06" */
  did: string;
  /** their words, or the task's */
  words?: string;
  /** a task handed to this person: the project and the line of its brief, so it can be ticked from here */
  task?: { projectId: string; blockId: string };
  href: string;
  at: string;
  due?: ReturnType<typeof fmtDue>;
  /** the task's day as it is stored, to put the soonest first */
  day?: string;
  thumb?: string;
};

const FIRST = 5;

function rowsFor(s: State): Row[] {
  const me = s.viewer.personId;
  const studio = s.viewer.role === 'studio';
  const projects = sel.projects(s);
  const byId = new Map(projects.map((p) => [p.id, p]));
  const out: Row[] = [];
  const several = (p: Project) => sel.timelines(s, p.id).length > 1;

  // comments that are still open: on a moment of a video, or on a line of a brief
  s.notes.forEach((n) => {
    const p = byId.get(n.projectId);
    if (!p || n.authorId === me || (n.status !== 'open' && n.status !== 'claude')) return;
    if (!studio && n.visibility === 'studio') return;
    const who = sel.person(s, n.authorId);
    if (n.blockId) {
      out.push({ key: n.id, who, did: `commented on the brief of ${p.title}`, words: n.body, href: routes.doc(p.id, n.blockId), at: n.createdAt });
      return;
    }
    const v = sel.version(s, n.versionId);
    if (!v) return;
    const visible = sel.visibleVersions(s, p.id, v.timelineId);
    if (!visible.some((x) => x.id === v.id)) return;
    const latest = visible[visible.length - 1];
    const tl = sel.timeline(s, v.timelineId);
    const name = `${p.title}${several(p) && tl ? `, ${tl.name}` : ''}`;
    out.push({
      key: n.id, who, did: `commented on ${name}, v${v.n} at ${fmtTime(n.t)}`, words: n.body, thumb: v.poster, at: n.createdAt,
      href: routes.project(p.id, { tl: several(p) ? v.timelineId : undefined, v: latest && latest.id !== v.id ? v.n : undefined, note: n.id }),
    });
  });

  // tasks handed to this person: a line of a brief with their name on it
  projects.forEach((p) => {
    const doc = sel.doc(s, p.id);
    sel.tasks(s, p.id).forEach((b) => {
      if (b.assigneeId !== me || b.done || !b.by || b.by === me) return;
      out.push({ key: b.id, who: sel.person(s, b.by), did: `gave you a task in the brief of ${p.title}`, words: docText(b.html), task: { projectId: p.id, blockId: b.id }, href: routes.doc(p.id, b.id), at: doc?.updatedAt ?? p.updatedAt, due: fmtDue(b.due), day: b.due });
    });
  });

  // what else happened: a new cut, a shared link, a direction liked or added. Never one's own doing.
  sel.activity(s).forEach((a) => {
    if (a.actorId === me || a.verb === 'commented' || a.verb === 'resolved' || a.verb === 'approved') return;
    if (!studio && a.verb !== 'shared') return;
    const p = a.projectId ? byId.get(a.projectId) : undefined;
    const v = a.versionId ? sel.version(s, a.versionId) : undefined;
    const tl = v ? sel.timeline(s, v.timelineId) : undefined;
    const href = !p ? routes.library()
      : v ? routes.project(p.id, { tl: several(p) ? tl?.id : undefined, v: v.n })
      : a.verb === 'liked' || a.verb === 'chose' || (a.verb === 'added' && p.hasCanvas) ? routes.canvas(p.id)
      : routes.project(p.id);
    out.push({ key: a.id, who: sel.person(s, a.actorId), did: `${a.verb} ${a.text}`, words: a.quote, thumb: a.thumb, href, at: a.createdAt });
  });

  // What is asked of you comes before what merely happened: a task stays first until it is done, the soonest day
  // on top. Everything else follows, newest first.
  const newest = (a: Row, b: Row) => b.at.localeCompare(a.at);
  const asked = out.filter((r) => r.task).sort((a, b) => (a.day ?? '9').localeCompare(b.day ?? '9') || newest(a, b));
  return [...asked, ...out.filter((r) => !r.task).sort(newest)];
}

function tick(t: { projectId: string; blockId: string }) {
  actions.toggleTask(t.projectId, t.blockId, true);
  toast('Done. It’s off your list.', { action: { label: 'Undo', run: () => actions.toggleTask(t.projectId, t.blockId, false) } });
}

function Notifications() {
  const s = useAppState();
  const rows = rowsFor(s);
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <section className="hm-sec hm-notes" aria-labelledby="hm-notes-h">
      <div className="hm-sec-h">
        <h2 id="hm-notes-h" className="hm-h">Notifications</h2>
        {rows.length > FIRST ? (
          <button type="button" className="hm-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>
        ) : null}
      </div>
      {rows.length ? (
        <ul className="hm-nl">
          {shown.map((r) => (
            <li key={r.key} className="hm-n-li">
              <Link to={r.href} className="hm-n">
                <Avatar person={r.who} size="sm" />
                <span className="hm-n-b">
                  <span className="hm-n-h"><b>{r.who.name}</b> {r.did}</span>
                  {r.words ? <span className={`hm-n-w${r.task ? ' is-task' : ''}`}>{r.words}</span> : null}
                </span>
                {r.thumb ? <img className="hm-n-th" src={r.thumb} alt="" loading="lazy" decoding="async" /> : null}
                {r.due ? <span className={`hm-n-t${r.due.soon ? ' soon' : ''}`}>Due {lowerDay(r.due.label)}</span>
                  : <time className="hm-n-t" dateTime={r.at} title={new Date(r.at).toLocaleString()}>{fmtAgo(r.at)}</time>}
              </Link>
              {/* a task is the one thing here that can be ticked: done from Home, without opening the brief */}
              {r.task ? <button type="button" className="hm-n-ck" role="checkbox" aria-checked="false" aria-label={`Mark as done: ${r.words ?? 'task'}`} title="Mark as done" onClick={() => tick(r.task!)} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="hm-none">Nothing new.</p>
      )}
    </section>
  );
}

/** "Tomorrow" and "Today" read as words inside a sentence; a weekday or a date keeps its capital */
const lowerDay = (label: string) => (/^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label);
