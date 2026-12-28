/* What a widget shows, by kind and size (prefix wg-). The same component draws it on Home and in the gallery.

   A number: the figure for the period, how it stands against the period before, and its days as a small chart.
   A second number is never drawn on the first one's scale: it gets its own figure and its own chart on the same
   days, and pointing at a day reads both. A board: how many tasks are open and how they sit across its columns.
   Up next: what is yours, soonest first. The ad account: spend, return and cost per result.
   Every series here is a sample (data/metrics.ts), and the widget says so. */
import { useState } from 'react';
import { actions, docText, fmtDue, sel, useAppState } from '@/data/store';
import type { Board, IntegrationId, Project } from '@/data/types';
import { byPerson, change, dayLabels, figure, fmtMetric, METRICS, series, type MetricId } from '@/data/metrics';
import { integration } from '@/data/integrations';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { Link, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { DayChart, Parts, stageColor } from './Chart';
import { dayName, daysBack, nameOf, type Draft } from './model';
import { needsOf } from './generate';
import { ViewW } from './ViewBody';

export function WidgetView({ w, demo }: { w: Draft; demo?: boolean }) {
  const s = useAppState();
  /* nothing is shown from a source that is not connected: the widget says what it needs, and waits */
  const needs = needsOf(s, w);
  if (needs.length) return <Waiting w={w} needs={needs} />;
  if (w.kind === 'metric') return <Metric w={w} />;
  if (w.kind === 'rank') return <RankW w={w} />;
  if (w.kind === 'board') return <BoardW w={w} demo={demo} />;
  if (w.kind === 'next') return <NextW w={w} demo={demo} />;
  if (w.kind === 'view') return <ViewW w={w} demo={demo} />;
  return <AdsW w={w} demo={demo} />;
}

/* ---------- a number, day by day ---------- */

function Delta({ id, days, ws, short }: { id: MetricId; days: number; ws: string; short?: boolean }) {
  const c = change(id, days, ws);
  const pct = Math.abs(Math.round(c * 100));
  const up = c >= 0;
  const good = METRICS[id].lowGood ? !up : up;
  return (
    <span className="wg-sub">
      <span className={`wg-delta${pct === 0 || METRICS[id].plain ? '' : good ? ' good' : ' bad'}`}>
        {pct === 0 ? null : <Icon name="arrowUp" size={12} className={up ? undefined : 'down'} />}
        <span>{pct === 0 ? 'Level' : `${pct}%`}</span>
        <span className="wg-sr">{pct === 0 ? '' : up ? 'up' : 'down'}</span>
      </span>
      {short ? ` vs ${days} days before` : ` vs the ${days} days before`}
    </span>
  );
}

function Stat({ id, values, active, dates, days, ws, short }: { id: MetricId; values: number[]; active: number | null; dates: Date[]; days: number; ws: string; short?: boolean }) {
  const m = METRICS[id];
  return (
    <div className="wg-stat">
      <span className="wg-label">{m.label}</span>
      <span className="wg-value">{fmtMetric(id, active !== null ? values[active] : figure(id, values))}</span>
      {active !== null ? <span className="wg-sub">{dayName(dates[active])}</span> : <Delta id={id} days={days} ws={ws} short={short} />}
    </div>
  );
}

function Metric({ w }: { w: Draft }) {
  const s = useAppState();
  const ws = s.workspaceId;
  const days = w.days ?? 7;
  const a = w.metric ?? 'delivered';
  // a small one has room for one number
  const b = w.size === 's' || w.compare === a ? undefined : w.compare;
  const [active, setActive] = useState<number | null>(null);
  const dates = daysBack(days);
  const va = series(a, days, ws);
  const vb = b ? series(b, days, ws) : null;
  const letters = dayLabels(days);
  const said = (id: MetricId) => `${METRICS[id].label}, one value a day for the last ${days} days`;
  const chart = (id: MetricId, values: number[], height: number, labels?: boolean) => (
    <DayChart id={id} values={values} active={active} onActive={setActive} height={height} labels={labels ? letters : undefined} name={said(id)} line={w.form === 'line'} />
  );
  const best = va.indexOf(Math.max(...va));

  return (
    <>
      {w.size === 's' ? (
        <div className="wg-col1">
          <Stat id={a} values={va} active={active} dates={dates} days={days} ws={ws} short />
          {chart(a, va, 38)}
        </div>
      ) : w.size === 'm' && !vb ? (
        <div className="wg-split">
          <Stat id={a} values={va} active={active} dates={dates} days={days} ws={ws} />
          {chart(a, va, 118, true)}
        </div>
      ) : w.size === 'm' && vb && b ? (
        <div className="wg-pair">
          <div className="wg-col1"><Stat id={a} values={va} active={active} dates={dates} days={days} ws={ws} short />{chart(a, va, 46)}</div>
          <div className="wg-col1"><Stat id={b} values={vb} active={active} dates={dates} days={days} ws={ws} short />{chart(b, vb, 46)}</div>
        </div>
      ) : vb && b ? (
        <div className="wg-stack">
          <div className="wg-col1"><Stat id={a} values={va} active={active} dates={dates} days={days} ws={ws} />{chart(a, va, 76)}</div>
          <div className="wg-col1"><Stat id={b} values={vb} active={active} dates={dates} days={days} ws={ws} />{chart(b, vb, 92, true)}</div>
        </div>
      ) : (
        <div className="wg-col1">
          <Stat id={a} values={va} active={active} dates={dates} days={days} ws={ws} />
          {chart(a, va, 196, true)}
          <span className="wg-foot">{METRICS[a].sum ? 'Busiest day' : METRICS[a].lowGood ? 'Highest day' : 'Best day'}: {dayName(dates[best])}, {fmtMetric(a, va[best])}</span>
        </div>
      )}
      {/* the same values as a table, for anyone who does not read them off the picture */}
      <div className="wg-sr"><table>
        <caption>{METRICS[a].label}{b ? ` and ${METRICS[b].label.toLowerCase()}` : ''}, the last {days} days (sample numbers)</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">{METRICS[a].label}</th>{b ? <th scope="col">{METRICS[b].label}</th> : null}</tr></thead>
        <tbody>
          {dates.map((d, i) => <tr key={i}><th scope="row">{dayName(d)}</th><td>{fmtMetric(a, va[i])}</td>{b && vb ? <td>{fmtMetric(b, vb[i])}</td> : null}</tr>)}
        </tbody>
      </table></div>
    </>
  );
}

/* ---------- waiting for its source ---------- */

/** A widget whose numbers come from something nobody connected yet. It keeps its place and its name, shows the
    shape it will take, and offers the one press that fills it. */
function Waiting({ w, needs }: { w: Draft; needs: IntegrationId[] }) {
  const s = useAppState();
  const [busy, setBusy] = useState(false);
  const i = integration(needs[0]);
  const connect = () => { setBusy(true); window.setTimeout(() => actions.connect(i.id, i.account), 1100); };
  const ghost = [0.42, 0.6, 0.5, 0.78, 0.66, 0.9, 0.72, 0.58, 0.82, 0.7, 0.95, 0.76];
  return (
    <div className={`wg-col1 wg-wait${busy ? ' is-busy' : ''}`}>
      <span className="wg-label">{nameOf(s, w)}</span>
      {w.size !== 's' ? <div className="wg-ghost" aria-hidden="true">{ghost.slice(0, w.size === 'l' ? 12 : 12).map((h, k) => <i key={k} style={{ height: `${h * 100}%` }} />)}</div> : null}
      <div className="wg-need">
        <span className="wg-need-m"><IntegrationMark id={i.id} size={16} /></span>
        <span className="wg-need-t ellipsis">{busy ? `Connecting ${i.name}` : `Needs ${i.name}`}</span>
        <button type="button" className="wg-need-b" onClick={connect} disabled={busy} draggable={false}>Connect</button>
      </div>
    </div>
  );
}

/* ---------- who made how much of it ---------- */

function RankW({ w }: { w: Draft }) {
  const s = useAppState();
  const id = w.metric ?? 'delivered';
  const days = w.days ?? 7;
  const people = s.people.filter((x) => x.org === 'studio' && x.id !== 'claude' && x.id !== 'ava');
  const vals = byPerson(id, days, s.workspaceId, people.map((x) => x.id));
  const rows = people.map((p, k) => ({ p, v: vals[k] })).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...vals);
  const total = vals.reduce((a, b) => a + b, 0);
  const shown = rows.slice(0, w.size === 'l' ? 7 : w.size === 'm' ? 4 : 1);
  return (
    <>
      <div className={`wg-col1 wg-rank is-${w.size}`}>
        <div className="wg-stat">
          <span className="wg-label">{METRICS[id].label} by person</span>
          {w.size === 'm' ? null : <span className="wg-value">{fmtMetric(id, total)}</span>}
          {w.size === 'm' ? null : <span className="wg-sub">Last {days} days</span>}
        </div>
        <ul className="wg-ranks">
          {shown.map(({ p, v }, k) => (
            <li key={p.id}>
              <Avatar person={p} size="xs" />
              <span className="wg-rank-n ellipsis">{p.short}</span>
              <i className="wg-rank-bar"><i style={{ width: `${Math.max(2, (v / max) * 100)}%`, animationDelay: `${k * 60}ms` }} /></i>
              <b>{fmtMetric(id, v)}</b>
            </li>
          ))}
        </ul>
        {w.size === 'm' ? <span className="wg-tag">{days} days</span> : null}
      </div>
      <div className="wg-sr"><table>
        <caption>{METRICS[id].label} by person, the last {days} days (sample numbers)</caption>
        <tbody>{rows.map(({ p, v }) => <tr key={p.id}><th scope="row">{p.name}</th><td>{fmtMetric(id, v)}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

/* ---------- a board: what is open, and where it sits ---------- */

/** a board's columns as parts of one whole; past six, the last ones are read together */
function stages(board: Board, cards: Project[]) {
  const cols = board.columns.length > 6 ? [...board.columns.slice(0, 5), { id: 'later', name: 'Later stages' }] : board.columns;
  const firstFive = new Set(board.columns.slice(0, 5).map((c) => c.id));
  return cols.map((c, i) => ({
    key: c.id, label: c.name, color: stageColor(i, cols.length),
    n: cards.filter((p) => (c.id === 'later' ? !firstFive.has(p.task!.col) : p.task!.col === c.id)).length,
  }));
}

function BoardW({ w, demo }: { w: Draft; demo?: boolean }) {
  const s = useAppState();
  const board = sel.board(s, w.boardId);
  if (!board) return <p className="wg-gone">This board is gone.</p>;
  const cards = sel.cards(s, board.id);
  const done = new Set(board.columns.filter((c) => c.done).map((c) => c.id));
  const open = cards.filter((p) => !done.has(p.task!.col));
  const parts = stages(board, cards);
  const soon = open.filter((p) => p.task!.due).sort((x, y) => x.task!.due!.localeCompare(y.task!.due!));
  const first = soon[0];
  const due = first ? fmtDue(first.task!.due) : null;
  const head = demo
    ? <span className="wg-label"><span className="ellipsis" title={board.name}>{board.name}</span></span>
    : <Link to={routes.tasks(board.id)} className="wg-label wg-go"><span className="ellipsis" title={board.name}>{board.name}</span><Icon name="arrowRight" size={12} /></Link>;
  return (
    <div className={`wg-col1 wg-board${w.size === 'l' ? ' is-l' : ''}`}>
      <div className="wg-stat">
        {head}
        <span className="wg-value">{open.length}<small>{open.length === 1 ? ' task open' : ' open'}</small></span>
        {w.size === 's' ? <span className="wg-sub ellipsis">{first && due ? `Next: ${due.label}` : `${cards.length - open.length} done`}</span> : null}
        {/* at medium size there is room for the one that is due first, by name */}
        {w.size === 'm' && first && due ? (() => {
          const inner = <><span className="ellipsis">Next: {first.title}</span><b className={due.late ? 'late' : due.soon ? 'soon' : ''}>{due.label}</b></>;
          return demo ? <span className="wg-next1">{inner}</span> : <Link to={routes.doc(first.id)} className="wg-next1">{inner}</Link>;
        })() : null}
      </div>
      <div className="wg-col1 wg-end">
        <Parts parts={parts} name={`${board.name}, tasks by column`} />
        {w.size !== 's' ? (
          <ul className="wg-legend">
            {parts.map((p) => <li key={p.key}><i style={{ background: p.color }} aria-hidden="true" /><span className="ellipsis" title={p.label}>{p.label}</span><b>{p.n}</b></li>)}
          </ul>
        ) : null}
      </div>
      {w.size === 'l' ? (
        <ul className="wg-rows">
          {(soon.length ? soon : open).slice(0, 4).map((p) => {
            const d = fmtDue(p.task!.due);
            const who = p.task!.assigneeId ? sel.person(s, p.task!.assigneeId) : undefined;
            const inner = <>{who ? <Avatar person={who} size="xs" /> : <span className="wg-row-i"><NavIcon name="projects" size={14} /></span>}<span className="wg-row-t ellipsis">{p.title}</span>{d ? <span className={`wg-row-d${d.late ? ' late' : d.soon ? ' soon' : ''}`}>{d.label}</span> : null}</>;
            return <li key={p.id}>{demo ? <span className="wg-row">{inner}</span> : <Link to={routes.doc(p.id)} className="wg-row">{inner}</Link>}</li>;
          })}
          {!open.length ? <li className="wg-row wg-row-none">Nothing is open on this board.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

/* ---------- up next: what is yours, soonest first ---------- */

function NextW({ w, demo }: { w: Draft; demo?: boolean }) {
  const s = useAppState();
  const { cards, lines } = sel.mine(s);
  type Row = { key: string; title: string; day?: string; to: string; line?: { projectId: string; blockId: string } };
  const rows: Row[] = [
    ...cards.map((p) => ({ key: p.id, title: p.title, day: p.task!.due, to: routes.doc(p.id) })),
    ...lines.map((n) => ({ key: n.block.id, title: docText(n.block.html), day: n.block.due, to: routes.doc(n.project.id, n.block.id), line: { projectId: n.project.id, blockId: n.block.id } })),
  ].sort((x, y) => (x.day ?? '9999').localeCompare(y.day ?? '9999'));
  const max = w.size === 'l' ? 7 : w.size === 'm' ? 3 : 1;
  const first = rows[0];
  const firstDue = first ? fmtDue(first.day) : null;
  if (w.size === 's') {
    return (
      <div className="wg-col1">
        <div className="wg-stat">
          <span className="wg-label">Up next</span>
          <span className="wg-value">{rows.length}<small>{rows.length === 1 ? ' thing' : ' things'}</small></span>
        </div>
        {first ? (demo ? <span className="wg-next1"><span className="ellipsis">{first.title}</span>{firstDue ? <b className={firstDue.late ? 'late' : firstDue.soon ? 'soon' : ''}>{firstDue.label}</b> : null}</span>
          : <Link to={first.to} className="wg-next1"><span className="ellipsis">{first.title}</span>{firstDue ? <b className={firstDue.late ? 'late' : firstDue.soon ? 'soon' : ''}>{firstDue.label}</b> : null}</Link>)
          : <span className="wg-sub">Nothing is waiting on you.</span>}
      </div>
    );
  }
  return (
    <div className="wg-col1">
      <div className="wg-head">
        {demo ? <span className="wg-label">Up next</span> : <Link to={routes.tasks()} className="wg-label wg-go">Up next<Icon name="arrowRight" size={12} /></Link>}
        <span className="wg-count">{rows.length}</span>
      </div>
      <ul className="wg-rows">
        {rows.slice(0, max).map((r) => {
          const d = fmtDue(r.day);
          const inner = <><span className="wg-row-t ellipsis">{r.title}</span>{d ? <span className={`wg-row-d${d.late ? ' late' : d.soon ? ' soon' : ''}`}>{d.label}</span> : null}</>;
          return (
            <li key={r.key} className="wg-row-li">
              {r.line && !demo
                ? <button type="button" className="wg-tick" role="checkbox" aria-checked="false" aria-label={`Done: ${r.title}`} title="Mark as done" onClick={() => actions.toggleTask(r.line!.projectId, r.line!.blockId, true)} />
                : <span className={`wg-tick ${r.line ? '' : 'is-card'}`} aria-hidden="true">{r.line ? null : <Icon name="board" size={13} />}</span>}
              {demo ? <span className="wg-row">{inner}</span> : <Link to={r.to} className="wg-row">{inner}</Link>}
            </li>
          );
        })}
        {!rows.length ? <li className="wg-row wg-row-none">Nothing is waiting on you.</li> : null}
        {rows.length > max ? <li className="wg-row wg-row-none">and {rows.length - max} more</li> : null}
      </ul>
    </div>
  );
}

/* ---------- the ad account ---------- */

function AdsW({ w, demo }: { w: Draft; demo?: boolean }) {
  const s = useAppState();
  const ws = s.workspaceId;
  const [active, setActive] = useState<number | null>(null);
  const days = 7;
  const dates = daysBack(days);
  const roas = series('roas', days, ws);
  const ids: MetricId[] = w.size === 's' ? ['roas'] : ['spend', 'roas', 'cpa'];
  const best = sel.projects(s).find((p) => p.versionIds.length);
  return (
    <>
      <div className="wg-col1">
        <span className="wg-label">Ad account · last 7 days</span>
        <div className={`wg-kpis n${ids.length}`}>
          {ids.map((id) => (
            <div key={id} className="wg-stat">
              <span className="wg-label">{METRICS[id].label}</span>
              <span className="wg-value">{fmtMetric(id, id === 'roas' && active !== null ? roas[active] : figure(id, series(id, days, ws)))}</span>
              {id === 'roas' && active !== null ? <span className="wg-sub">{dayName(dates[active])}</span> : <Delta id={id} days={days} ws={ws} short />}
            </div>
          ))}
        </div>
        {w.size !== 'm' ? <DayChart id="roas" values={roas} active={active} onActive={setActive} height={w.size === 'l' ? 132 : 34} labels={w.size === 'l' ? dayLabels(days) : undefined} name="ROAS, one value a day for the last 7 days" /> : null}
        {w.size !== 's' && best ? (
          demo ? <span className="wg-foot">Carrying the account: {best.title}</span>
            : <Link to={routes.project(best.id)} className="wg-foot wg-go">Carrying the account: {best.title}<Icon name="arrowRight" size={12} /></Link>
        ) : null}
      </div>
      <div className="wg-sr"><table>
        <caption>ROAS, the last 7 days (sample numbers)</caption>
        <tbody>{dates.map((d, i) => <tr key={i}><th scope="row">{dayName(d)}</th><td>{fmtMetric('roas', roas[i])}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
