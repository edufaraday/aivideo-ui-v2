/* Home. One question and one field. Under it, what waits for the person looking (their tasks, by day, then the
   notes clients left on their videos), and their recent projects. Nothing else lives here: the desktop app, the
   AI tools and the tutorials are a page of their own (More.tsx), one click from the account menu. */
import { useCallback, useRef, useState } from 'react';
import { actions, docText, fmtDue, sel, useAppState, type Need } from '@/data/store';
import type { Project, State } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { ProjectCard } from '@/ui/ProjectCard';
import { toast } from '@/ui/toast';
import { Stage } from './Stage';
import './home.css';

export function Home() {
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const startProject = useCallback(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    pageRef.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    composerRef.current?.focus({ preventScroll: true });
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

/** a project with several videos names the one a row is about */
const several = (s: State, p: Project) => sel.timelines(s, p.id).length > 1;

function NeedRow({ n, s }: { n: Need; s: State }) {
  const href = needHref(n);
  if (n.kind === 'task') {
    const b = n.block;
    const due = fmtDue(b.due);
    const from = b.by && b.by !== s.viewer.personId ? sel.person(s, b.by) : null;
    const text = docText(b.html);
    return (
      <li className="hm-need">
        <button
          type="button" className="hm-need-ck" role="checkbox" aria-checked={false} aria-label={`Done: ${text}`} title="Done"
          onClick={() => {
            actions.toggleTask(n.project.id, b.id, true);
            toast('Done', { action: { label: 'Undo', run: () => actions.toggleTask(n.project.id, b.id, false) } });
          }}
        ><Icon name="check" size={13} /></button>
        <Link to={href} className="hm-need-a">
          <span className="hm-need-t ellipsis">{text}</span>
          {/* a project named after its one task says it once */}
          <span className="hm-need-s ellipsis">{text.toLowerCase().startsWith(n.project.title.toLowerCase()) ? '' : n.project.title}</span>
        </Link>
        {due ? <span className={`hm-need-d${due.soon ? ' soon' : ''}`}>{due.label}</span> : null}
        {from ? <Avatar person={from} size="xs" title={`From ${from.name}`} /> : null}
      </li>
    );
  }
  if (n.kind === 'notes' || n.kind === 'brief') {
    const who = [...new Set(n.notes.map((x) => x.authorId))].map((id) => sel.person(s, id));
    const names = who.length === 1 ? who[0].short : who.length === 2 ? `${who[0].short} and ${who[1].short}` : `${who[0].short} and ${who.length - 1} others`;
    const where = n.kind === 'brief' ? 'the brief' : `v${n.version.n}${several(s, n.project) ? `, ${n.timeline.name}` : ''}`;
    return (
      <li className="hm-need">
        <span className="hm-need-dot" aria-hidden="true" />
        <Link to={href} className="hm-need-a">
          <span className="hm-need-t ellipsis">{n.notes.length === 1 ? 'A note' : `${n.notes.length} notes`} from {names} on {where}</span>
          <span className="hm-need-s ellipsis">{n.project.title}</span>
        </Link>
        <Avatar person={who[0]} size="xs" />
      </li>
    );
  }
  return (
    <li className="hm-need">
      <span className="hm-need-play" aria-hidden="true"><Icon name={n.kind === 'review' ? 'play' : 'present'} size={13} /></span>
      <Link to={href} className="hm-need-a">
        <span className="hm-need-t ellipsis">{n.kind === 'review' ? `Watch v${n.version.n}${several(s, n.project) ? `, ${n.timeline.name}` : ''}` : 'Pick a direction'}</span>
        <span className="hm-need-s ellipsis">{n.project.title}</span>
      </Link>
    </li>
  );
}

function NeedsSection() {
  const s = useAppState();
  const needs = sel.needs(s);
  const [all, setAll] = useState(false);
  if (!needs.length) return null;
  const shown = all ? needs : needs.slice(0, FIRST);
  return (
    <section className="hm-sec hm-needs" aria-labelledby="hm-needs-h">
      <div className="hm-sec-h">
        <h2 id="hm-needs-h" className="hm-h">Needs you</h2>
        {needs.length > FIRST ? (
          <button type="button" className="link hm-more" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `All ${needs.length}`}</button>
        ) : null}
      </div>
      <ul className="hm-needl">{shown.map((n) => <NeedRow key={n.key} n={n} s={s} />)}</ul>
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
        <h2 id="hm-projects-h" className="hm-h">Recent projects</h2>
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
