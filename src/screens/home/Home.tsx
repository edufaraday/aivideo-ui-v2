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
import { sel, useAppState } from '@/data/store';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { ProjectCard } from '@/ui/ProjectCard';
import { Stage } from './Stage';
import { Templates } from './Templates';
import { Learn } from './Learn';
import { Widgets } from './widgets/Widgets';
import { Customize, partsOf, type PartId } from './Customize';
import { NoteRows, rowsFor } from '@/screens/notifications/rows';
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

  // On a computer a letter pressed anywhere on Home is a word for the console: you land and you type, and the
  // console turns on as the first letter arrives. It is not entered on arrival, so that entering it is something
  // that happens. A phone waits for a tap.
  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches || window.innerWidth <= 760) return;
    const free = () => !document.activeElement || document.activeElement === document.body;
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

/* ---------- 3. notifications: the newest few of what is in Notifications (screens/notifications) ---------- */

const FIRST = 5;

function Notifications() {
  const s = useAppState();
  const rows = rowsFor(s);
  return (
    <section className="hm-sec hm-notes" aria-labelledby="hm-notes-h">
      <div className="hm-sec-h">
        <h2 id="hm-notes-h" className="hm-h">Notifications</h2>
        {rows.length > FIRST ? <Link to={routes.notifications()} className="hm-more">All {rows.length}</Link> : null}
      </div>
      {rows.length ? <NoteRows s={s} rows={rows.slice(0, FIRST)} /> : <p className="hm-none">Nothing new.</p>}
    </section>
  );
}
