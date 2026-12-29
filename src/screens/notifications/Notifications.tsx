/* Notifications, the place. Everything that is for you, newest first, in the days it happened: a comment, a task
   given to you, an invitation, a new cut. A row opens the exact place and is read by that. Nothing else is here:
   no tabs, no filters, no settings. "Mark all read" is there only while something is unread. */
import { useMemo } from 'react';
import { actions, useAppState } from '@/data/store';
import { toast } from '@/ui/toast';
import { NoteRows, isUnread, rowsFor, type Row } from './rows';
import '@/screens/library/front.css';
import './notifications.css';

/** the day a thing happened, the way people say it */
function dayOf(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'This week';
  return 'Earlier';
}

export function Notifications() {
  const s = useAppState();
  const rows = useMemo(() => rowsFor(s), [s]);
  const unread = rows.filter((r) => isUnread(s, r)).length;
  const groups = useMemo(() => {
    const out: { day: string; rows: Row[] }[] = [];
    rows.forEach((r) => {
      const day = dayOf(r.at);
      const last = out[out.length - 1];
      if (last?.day === day) last.rows.push(r); else out.push({ day, rows: [r] });
    });
    return out;
  }, [rows]);

  const readAll = () => {
    const was = actions.markAllSeen();
    toast('All read', { action: { label: 'Undo', run: () => actions.restoreSeen(was) } });
  };

  return (
    <div className="page nf">
      <div className="lf-in nf-in">
        <header className="lf-head">
          <h1 className="place-title">Notifications</h1>
          <span className="spacer" />
          {unread ? <button type="button" className="btn ghost sm nf-all" onClick={readAll}>Mark all read</button> : null}
        </header>
        {rows.length ? (
          <div className="nf-days">
            {groups.map((g) => (
              <section key={g.day} className="nf-day" aria-label={g.day}>
                <h2 className="nf-dayh">{g.day}</h2>
                <NoteRows s={s} rows={g.rows} />
              </section>
            ))}
          </div>
        ) : (
          <p className="nf-none">Nothing new.</p>
        )}
      </div>
    </div>
  );
}
