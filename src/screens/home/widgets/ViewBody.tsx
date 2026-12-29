/* How a view is drawn (prefix wv-, on the tile's own wg- parts).

   The form is the answer's, picked in view.ts: rows the way "Up next" has them, a row of previews for things with
   a picture, a table for things with figures, a feed for what people did. Every form keeps the tile's head (what
   it is, how many) and its three sizes: small leads with the count, medium shows the first few, large shows more.
   Two questions in one sentence are two blocks, each with its own head.
   Two answers add one thing to a form that exists. Ranked videos are the row of previews with the figure they are
   ranked by under each picture. Progress is the rows with a project's stage in the place of the tick: its board's
   stages as one small bar, filled up to the one it is in (parts of a whole are a bar here, never a ring). */
import type { ReactNode } from 'react';
import { actions, useAppState } from '@/data/store';
import type { ViewSpec, WidgetSize } from '@/data/types';
import { Link } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import type { Draft } from './model';
import { viewData, type Data, type Item } from './view';

export function ViewW({ w, demo }: { w: Draft; demo?: boolean }) {
  if (!w.view) return null;
  // a small tile leads with a count; shortcuts have none worth reading, so they stay what they are
  if (w.size === 's') return w.view.source === 'links' ? <Block v={w.view} size="m" few demo={demo} /> : <Small v={w.view} demo={demo} />;
  if (!w.also) return <Block v={w.view} size={w.size} demo={demo} />;
  return (
    <div className={`wv-two is-${w.size}`}>
      <Block v={w.view} size={w.size} half demo={demo} />
      <Block v={w.also} size={w.size} half demo={demo} />
    </div>
  );
}

const count = (d: Data) => `${d.items.length} ${d.items.length === 1 ? d.unit[0] : d.unit[1]}`;
/** a row, a cell or a figure that leads somewhere is a link; in the maker's preview it is only drawn */
function Go({ to, demo, className, title, children }: { to?: string; demo?: boolean; className: string; title?: string; children: ReactNode }) {
  return to && !demo ? <Link to={to} className={className} title={title} draggable={false}>{children}</Link> : <span className={className} title={title}>{children}</span>;
}

function Head({ d, demo }: { d: Data; demo?: boolean }) {
  return (
    <div className="wg-head">
      <Go to={d.to} demo={demo} className={`wg-label${d.to && !demo ? ' wg-go' : ''}`}>
        <span className="ellipsis">{d.name}</span>
        {d.span ? <span className="wv-span">{d.span}</span> : null}
        {d.to && !demo ? <Icon name="arrowRight" size={12} /> : null}
      </Go>
      <span className="wg-count">{d.items.length}</span>
    </div>
  );
}

function Small({ v, demo }: { v: ViewSpec; demo?: boolean }) {
  const s = useAppState();
  const d = viewData(s, v);
  const first = d.items[0];
  const pics = d.form === 'gallery' ? d.items.filter((x) => x.imgs?.length).slice(0, 3) : [];
  return (
    <div className="wg-col1">
      <div className="wg-stat">
        <span className="wg-label"><span className="ellipsis">{d.name}</span></span>
        <span className="wg-value">{d.figure ? d.figure.value : d.items.length}{d.figure ? (d.figure.unit ? <small> {d.figure.unit}</small> : null) : <small> {d.items.length === 1 ? d.unit[0] : d.unit[1]}</small>}</span>
        {d.figure?.sub ? <span className="wg-sub ellipsis">{d.figure.sub}</span> : null}
      </div>
      {pics.length ? (
        <span className="wv-strip" aria-hidden="true">{pics.map((x) => <img key={x.id} src={x.imgs![0]} alt="" loading="lazy" draggable={false} />)}</span>
      ) : first && d.form !== 'table' ? (
        <Go to={first.to} demo={demo} className="wg-next1"><span className="ellipsis">{first.title}</span>{first.end ? <b className={first.tone ?? ''}>{first.end}</b> : null}</Go>
      ) : !first ? <span className="wg-sub wv-none">{d.empty}</span> : null}
    </div>
  );
}

function Block({ v, size, half, few, demo }: { v: ViewSpec; size: WidgetSize; half?: boolean; few?: boolean; demo?: boolean }) {
  const s = useAppState();
  const d = viewData(s, v);
  const large = size === 'l' && !half;
  /* two blocks share a medium tile side by side, and a large one top and bottom */
  const narrow = (!!half && size === 'm') || !!few;
  return (
    <div className={`wg-col1 wv is-${d.form}${narrow ? ' is-narrow' : ''}${d.steps ? ' is-steps' : ''}`}>
      <Head d={d} demo={demo} />
      {!d.items.length ? <p className="wv-empty">{d.empty}</p>
        : d.form === 'gallery' ? <Gallery d={d} max={large ? 8 : narrow ? 3 : 5} large={large} demo={demo} />
        : d.form === 'table' ? <Table d={d} max={large ? 7 : d.total && d.items.length <= 2 ? 2 : 3} cols={narrow ? 1 : 4} total={large || d.items.length <= 2} />
        : <Rows d={d} max={large ? 8 : 3} demo={demo} />}
    </div>
  );
}

function Rows({ d, max, demo }: { d: Data; max: number; demo?: boolean }) {
  /* the last line says what is left when not everything fits */
  const shown = d.items.length > max ? d.items.slice(0, max - 1) : d.items;
  return (
    <ul className="wg-rows">
      {shown.map((r) => <Row key={r.id} r={r} feed={d.form === 'feed'} steps={d.steps} demo={demo} />)}
      {d.items.length > shown.length ? <li className="wg-row wg-row-none">and {d.items.length - shown.length} more</li> : null}
    </ul>
  );
}

/** a board's stages as one small bar, filled up to the stage the project is in; past six stages they are read in sixths */
function Steps({ step, name }: { step: Item['step']; name?: string }) {
  if (!step) return <span className="wv-steps" aria-hidden="true" />;
  const of = Math.min(6, step.of);
  const at = step.of > 6 ? Math.max(1, Math.round((step.at / step.of) * 6)) : step.at;
  return (
    <span className="wv-steps" role="img" aria-label={`${name ?? 'Stage'}, ${step.at} of ${step.of}`} title={`${name ?? 'Stage'} · ${step.at} of ${step.of}`}>
      {Array.from({ length: of }, (_, i) => <i key={i} className={i < at ? 'is-on' : undefined} />)}
    </span>
  );
}

function Row({ r, feed, steps, demo }: { r: Item; feed: boolean; steps?: boolean; demo?: boolean }) {
  const inner = (
    <>
      {feed && r.who ? <Avatar person={r.who} size="xs" /> : null}
      <span className="wg-row-t ellipsis">{r.title}</span>
      {r.sub ? <span className="wv-sub ellipsis">{r.sub}</span> : null}
      {!feed && r.who ? <Avatar person={r.who} size="xs" title={r.who.name} /> : steps ? <span className="wv-nobody" aria-hidden="true" /> : null}
      {r.end || steps ? <span className={`wg-row-d${r.tone ? ` ${r.tone}` : ''}`}>{r.end}</span> : null}
    </>
  );
  if (feed) return <li><Go to={r.to} demo={demo} className="wg-row" title={r.title}>{inner}</Go></li>;
  /* every row keeps the place for its stage, who holds it and when it is due, so each of them is one straight line */
  if (steps) return <li className={`wg-row-li is-step${r.dim ? ' is-dim' : ''}`}><Steps step={r.step} name={r.sub} /><Go to={r.to} demo={demo} className="wg-row" title={r.title}>{inner}</Go></li>;
  return (
    <li className="wg-row-li">
      {r.line && !demo
        ? <button type="button" className="wg-tick" role="checkbox" aria-checked="false" aria-label={`Done: ${r.title}`} title="Mark as done" onClick={() => actions.toggleTask(r.line!.projectId, r.line!.blockId, true)} />
        : <span className={`wg-tick${r.line ? '' : ' is-card'}`} aria-hidden="true">{r.line ? null : <Icon name={r.icon ?? 'board'} size={13} />}</span>}
      <Go to={r.to} demo={demo} className="wg-row" title={r.title}>{inner}</Go>
    </li>
  );
}

function Gallery({ d, max, large, demo }: { d: Data; max: number; large: boolean; demo?: boolean }) {
  const shown = d.items.slice(0, max);
  return (
    <ul className={`wv-gal${large ? ' is-l' : ''}${shown.some((r) => r.fig) ? ' is-ranked' : ''}`} style={{ ['--n' as string]: large ? 4 : max }}>
      {shown.map((r) => (
        <li key={r.id}>
          <Go to={r.to} demo={demo} className="wv-cell" title={r.title}>
            <span className={`wv-pic${(r.imgs?.length ?? 0) > 1 ? ` is-mosaic n${Math.min(4, r.imgs!.length)}` : ''}`}>
              {r.imgs?.length ? r.imgs.slice(0, 4).map((src, i) => <img key={i} src={src} alt="" loading="lazy" draggable={false} />) : <Icon name={r.icon ?? 'doc'} size={20} />}
              {r.badge ? <b className="wv-badge">{r.badge}</b> : null}
            </span>
            {r.fig ? <span className="wv-fig ellipsis"><b>{r.fig[0]}</b>{r.fig[1] ? ` ${r.fig[1]}` : ''}</span> : null}
            <span className="wv-cap ellipsis">{r.title}</span>
          </Go>
        </li>
      ))}
    </ul>
  );
}

function Table({ d, max, cols, total }: { d: Data; max: number; cols: number; total: boolean }) {
  const heads = (d.heads ?? []).slice(0, cols);
  const shown = d.items.slice(0, max);
  return (
    <table className={`wv-table${heads.length > 3 ? ' is-wide' : ''}`}>
      <thead><tr><th scope="col">{cap(d.unit[0])}</th>{heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {shown.map((r) => (
          <tr key={r.id} className={r.dim ? 'is-dim' : undefined}>
            <th scope="row" title={r.title}><div className="wv-name"><span className="ellipsis">{r.title}</span>{r.sub ? <i>{r.sub}</i> : null}</div></th>
            {(r.cells ?? []).slice(0, cols).map((c, i) => <td key={i}>{c}</td>)}
          </tr>
        ))}
      </tbody>
      {total && d.total ? <tfoot><tr><th scope="row">{d.items.length > shown.length ? `All ${count(d)}` : 'Total'}</th>{d.total.slice(0, cols).map((c, i) => <td key={i}>{c}</td>)}</tr></tfoot> : null}
    </table>
  );
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
