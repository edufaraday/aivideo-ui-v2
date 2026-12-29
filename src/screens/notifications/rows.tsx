/* Notifications: what other people said, asked of you, or made. One list, read the same way wherever it is shown:
   on its own page (Notifications.tsx), in Home's part of the same name, and as the number beside the word in the
   navigation. A row is who, what they did and where, and their words; it opens the exact place.
   What was not opened yet carries a dot. The dot is also the way to put a row back to unread. */
import { actions, docText, fmtAgo, fmtDue, fmtTime, sel } from '@/data/store';
import type { Person, Project, State } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Avatar } from '@/ui/parts';
import { toast } from '@/ui/toast';
import './rows.css';

export type Row = {
  key: string;
  who: Person;
  /** what they did, and where: "commented on Money lesson, v3 at 1:06" */
  did: string;
  /** their words, or the task's */
  words?: string;
  /** a line of a brief handed to this person: it can be ticked from here */
  task?: { projectId: string; blockId: string };
  href: string;
  at: string;
  due?: ReturnType<typeof fmtDue>;
  thumb?: string;
};

/** Everything that is for the person looking, newest first. Never one's own doing. */
export function rowsFor(s: State): Row[] {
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

  // a line of a brief with this person's name on it
  projects.forEach((p) => {
    const doc = sel.doc(s, p.id);
    sel.tasks(s, p.id).forEach((b) => {
      if (b.assigneeId !== me || b.done || !b.by || b.by === me) return;
      out.push({ key: b.id, who: sel.person(s, b.by), did: `gave you a task in the brief of ${p.title}`, words: docText(b.html), task: { projectId: p.id, blockId: b.id }, href: routes.doc(p.id, b.id), at: doc?.updatedAt ?? p.updatedAt, due: fmtDue(b.due) });
    });
  });

  // what else happened: a task on a board, an invitation, a new cut, a shared link, a direction liked or added
  sel.activity(s).forEach((a) => {
    if (a.actorId === me || a.verb === 'commented' || a.verb === 'resolved' || a.verb === 'approved') return;
    const who = sel.person(s, a.actorId);
    const p = a.projectId ? byId.get(a.projectId) : undefined;
    // what is for one person is theirs alone
    if (a.toId) {
      if (a.toId !== me) return;
      if (a.verb === 'assigned') {
        // the card left the board, went to someone else or is finished: nothing is asked any more
        if (!p?.task || p.task.assigneeId !== me) return;
        const board = sel.boards(s).find((b) => b.id === p.task!.boardId);
        if (!board || board.columns.find((c) => c.id === p.task!.col)?.done) return;
        out.push({ key: a.id, who, did: `assigned you a task on ${board.name}`, words: p.title, thumb: a.thumb ?? p.poster, href: routes.project(p.id), at: a.createdAt, due: fmtDue(p.task.due) });
        return;
      }
      out.push({ key: a.id, who, did: `invited you to ${a.text}`, thumb: a.thumb, href: a.href ?? (p ? routes.project(p.id) : routes.projects()), at: a.createdAt });
      return;
    }
    if (!studio && a.verb !== 'shared') return;
    const v = a.versionId ? sel.version(s, a.versionId) : undefined;
    const tl = v ? sel.timeline(s, v.timelineId) : undefined;
    const href = a.href ? a.href
      : !p ? routes.library()
      : v ? routes.project(p.id, { tl: several(p) ? tl?.id : undefined, v: v.n })
      : a.verb === 'liked' || a.verb === 'chose' || (a.verb === 'added' && p.hasCanvas) ? routes.canvas(p.id)
      : routes.project(p.id);
    out.push({ key: a.id, who, did: `${a.verb} ${a.text}`, words: a.quote, thumb: a.thumb, href, at: a.createdAt });
  });

  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** not opened yet: newer than the last "mark all read" and not opened since, or put back by hand */
export function isUnread(s: State, r: Row): boolean {
  const m = s.seen?.[s.viewer.personId];
  if (!m) return true;
  if (m.unread?.includes(r.key)) return true;
  return r.at > (m.at ?? '') && !m.ids.includes(r.key);
}

export const unreadCount = (s: State): number => rowsFor(s).filter((r) => isUnread(s, r)).length;

/** "Tomorrow" and "Today" read as words inside a sentence; a weekday or a date keeps its capital */
const lowerDay = (label: string) => (/^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label);

function tick(t: { projectId: string; blockId: string }) {
  actions.toggleTask(t.projectId, t.blockId, true);
  toast('Done. It’s off your list.', { action: { label: 'Undo', run: () => actions.toggleTask(t.projectId, t.blockId, false) } });
}

/** The rows themselves. Opening one reads it. */
export function NoteRows({ s, rows }: { s: State; rows: Row[] }) {
  return (
    <ul className="nt-l">
      {rows.map((r) => {
        const unread = isUnread(s, r);
        return (
          <li key={r.key} className={`nt-li${unread ? ' is-new' : ''}`}>
            <Link to={r.href} className="nt" onClick={() => actions.markSeen([r.key], r.at)}>
              <Avatar person={r.who} size="sm" />
              <span className="nt-b">
                <span className="nt-h"><b>{r.who.name}</b> {r.did}</span>
                {r.words ? <span className={`nt-w${r.task ? ' is-task' : ''}`}>{r.words}</span> : null}
              </span>
              {r.thumb ? <img className="nt-th" src={r.thumb} alt="" loading="lazy" decoding="async" /> : null}
              {r.due ? <span className={`nt-t${r.due.soon ? ' soon' : ''}`}>Due {lowerDay(r.due.label)}</span>
                : <time className="nt-t" dateTime={r.at} title={new Date(r.at).toLocaleString()}>{fmtAgo(r.at)}</time>}
            </Link>
            <button
              type="button"
              className="nt-dot"
              aria-pressed={unread}
              aria-label={unread ? 'Mark as read' : 'Mark as unread'}
              data-tip={unread ? 'Mark as read' : 'Mark as unread'}
              data-tip-side="right"
              onClick={() => (unread ? actions.markSeen([r.key], r.at) : actions.markUnseen(r.key))}
            />
            {/* a task is the one thing here that can be ticked: done without opening the brief */}
            {r.task ? <button type="button" className="nt-ck" role="checkbox" aria-checked="false" aria-label={`Mark as done: ${r.words ?? 'task'}`} title="Mark as done" onClick={() => tick(r.task!)} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
