/* The list: every line AVA knows here, found, narrowed and changed where it stands.

   One row of sources filters; a topic, a person or a level pressed on the overview arrives as a chip that can be
   taken off. Lines stand by topic, a few of each. A line opens in place: its sentence can be rewritten there, its
   source is shown with who said it and when, its own past is listed (what it said before, by whom), and it can be
   shared upward, marked outdated or removed. What it points at opens as a pane over the list. */
import { useEffect, useRef, type ReactNode } from 'react';
import { fmtAgo, sel } from '@/data/store';
import type { State } from '@/data/types';
import { INTEGRATIONS, isConnected } from '@/data/integrations';
import { TOPICS, type Fact, type FactOrigin, type Topic } from '@/data/knowledge';
import { diffWords, type Change } from '@/data/history';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { MiniPlayer } from '@/ui/MiniPlayer';
import { D, G, hit, KINDS, Mark, num, originName, sourceTitle } from './kit';
import { chain, levelKey, levelName, sameLevel, type Level } from './model';

export interface ListFilter {
  origin: 'all' | 'review' | FactOrigin;
  topic?: Topic;
  who?: string;
  /** a level's key, or a kind of level (at the organization: everything kept in folders, in projects) */
  scope?: string;
  /** one document, by its name */
  doc?: string;
}
export const NO_FILTER: ListFilter = { origin: 'all' };
export const up = (s: State, l: Level): Level | null => { const c = chain(s, l); return c.length > 1 ? c[c.length - 2] : null; };

export function applyFilter(found: Fact[], f: ListFilter): Fact[] {
  return found.filter((x) =>
    (f.origin === 'all' || (f.origin === 'review' ? !!x.review : x.origin === f.origin))
    && (!f.topic || x.topic === f.topic)
    && (!f.who || x.src.who === f.who)
    && (!f.scope || x.key === f.scope || x.level.kind === f.scope)
    && (!f.doc || x.src.doc === f.doc));
}

export function Knowledge({ s, level, q, found, filter, setFilter, open, setOpen, more, setMore, changes, onAdd, onSave, onRemove, onShare, onReview, onPeek, onLevel }: {
  s: State; level: Level; q: string; found: Fact[];
  filter: ListFilter; setFilter: (f: ListFilter) => void;
  open: string | null; setOpen: (id: string | null) => void;
  more: Record<string, number>; setMore: (m: Record<string, number>) => void;
  changes: Change[];
  onAdd: () => void; onSave: (f: Fact, v: string) => void; onRemove: (f: Fact) => void; onShare: (f: Fact) => void; onReview: (f: Fact) => void;
  onPeek: (f: Fact) => void; onLevel: (l: Level) => void;
}) {
  const needle = q.trim().toLowerCase();
  /* the counts beside each source answer to everything else that is narrowed */
  const base = applyFilter(found, { ...filter, origin: 'all' });
  const counts = new Map<string, number>();
  let review = 0;
  base.forEach((f) => { counts.set(f.origin, (counts.get(f.origin) ?? 0) + 1); if (f.review) review++; });
  const shown = applyFilter(found, filter);
  const groups = TOPICS.map((t) => ({ t, items: shown.filter((f) => f.topic === t) })).filter((g) => g.items.length);
  const connected = INTEGRATIONS.filter((i) => isConnected(s, i.id));
  const chip = (id: ListFilter['origin'], label: string, n: number, mark: ReactNode) => (
    <button key={id} type="button" className={`bn-chip${filter.origin === id ? ' is-on' : ''}`} aria-pressed={filter.origin === id} data-src={id} onClick={() => setFilter({ ...filter, origin: filter.origin === id && id !== 'all' ? 'all' : id })}>
      {mark}<span>{label}</span><i>{num(n)}</i>
    </button>
  );
  const scopeName = filter.scope ? (filter.scope === 'org' ? 'For everything' : filter.scope === 'folder' ? 'In folders' : filter.scope === 'project' ? 'In projects' : filter.scope === levelKey(s, level) ? (level.kind === 'org' ? 'For everything' : level.kind === 'folder' ? 'This folder' : 'This project') : sel.folder(s, filter.scope)?.name ?? sel.project(s, filter.scope)?.title ?? 'Organization') : '';
  const lone = !!filter.topic || !!filter.doc;

  return (
    <>
      <div className="bn-chips" role="group" aria-label="Narrow">
        <div className="bn-chips-in">
          {filter.topic && <button type="button" className="bn-chip is-on is-x" onClick={() => setFilter({ ...filter, topic: undefined })}><span>{filter.topic}</span><Icon name={'close' as IconName} size={12} /></button>}
          {filter.who && <button type="button" className="bn-chip is-on is-x" onClick={() => setFilter({ ...filter, who: undefined })}><Avatar person={sel.person(s, filter.who)} size="xs" /><span>{sel.person(s, filter.who).short}</span><Icon name={'close' as IconName} size={12} /></button>}
          {filter.doc && <button type="button" className="bn-chip is-on is-x" onClick={() => setFilter({ ...filter, doc: undefined, scope: undefined })}><Icon name={'doc' as IconName} size={14} /><span>{filter.doc}</span><Icon name={'close' as IconName} size={12} /></button>}
          {filter.scope && !filter.doc && <button type="button" className="bn-chip is-on is-x" onClick={() => setFilter({ ...filter, scope: undefined })}><span>{scopeName}</span><Icon name={'close' as IconName} size={12} /></button>}
          {chip('all', 'All', base.length, null)}
          {KINDS.filter((k) => counts.get(k.id)).map((k) => chip(k.id, k.name, counts.get(k.id) ?? 0, <Icon name={k.icon} size={14} />))}
          {connected.filter((i) => counts.get(i.id)).map((i) => chip(i.id, i.name, counts.get(i.id) ?? 0, <IntegrationMark id={i.id} size={14} />))}
          {review > 0 && chip('review', 'To review', review, <G d={D.clock} />)}
        </div>
      </div>

      <div className="bn-body">
        {needle && (
          <button type="button" className="bn-add" onClick={onAdd}>
            <Icon name={'plus' as IconName} size={16} /><span>Add “{q.trim()}”</span><kbd>{shown.length ? '⌘↵' : '↵'}</kbd>
          </button>
        )}
        {groups.map((g) => {
          const n = more[g.t] ?? (lone ? 40 : 4);
          // a line opened from elsewhere (the overview, the history) is shown even when it stands far down its topic
          const head = g.items.slice(0, n);
          const far = open && !head.some((f) => f.id === open) ? g.items.find((f) => f.id === open) : undefined;
          const rows = far ? [far, ...head] : head;
          return (
            <section key={g.t} className="bn-g" aria-label={g.t}>
              <h4>{g.t}<span>{num(g.items.length)}</span></h4>
              {rows.map((f) => (
                <Row
                  key={f.id} s={s} f={f} q={needle} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)}
                  past={open === f.id ? changes.filter((c) => c.factId === f.id || (!!f.real?.entryId && c.live?.entryId === f.real.entryId)) : []}
                  onSave={(v) => onSave(f, v)} onRemove={() => onRemove(f)} onShare={up(s, f.level) ? () => onShare(f) : undefined} onReview={() => onReview(f)}
                  onPeek={() => onPeek(f)} onLevel={onLevel}
                />
              ))}
              {g.items.length > n && <button type="button" className="bn-all" onClick={() => setMore({ ...more, [g.t]: n < 40 ? 40 : n + 80 })}>{n < 40 ? `Show all ${num(g.items.length)}` : `Show ${num(Math.min(80, g.items.length - n))} more`}</button>}
              {!lone && n > 4 && g.items.length <= n && g.items.length > 4 && <button type="button" className="bn-all" onClick={() => setMore({ ...more, [g.t]: 4 })}>Show fewer</button>}
            </section>
          );
        })}
        {!groups.length && !needle && <p className="bn-none">Nothing here yet</p>}
      </div>
    </>
  );
}

/* ---------- one line ---------- */
function Row({ s, f, q, here, open, past, onToggle, onSave, onRemove, onShare, onReview, onPeek, onLevel }: {
  s: State; f: Fact; q: string; here: Level; open: boolean; past: Change[]; onToggle: () => void; onSave: (v: string) => void; onRemove: () => void; onShare?: () => void; onReview: () => void; onPeek: () => void; onLevel: (l: Level) => void;
}) {
  const away = !sameLevel(f.level, here);
  const v = sel.version(s, f.src.versionId);
  const who = f.src.who ? sel.person(s, f.src.who) : null;
  const area = useRef<HTMLTextAreaElement | null>(null);
  const row = useRef<HTMLDivElement | null>(null);
  useEffect(() => { const el = area.current; if (open && el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; row.current?.scrollIntoView({ block: 'nearest' }); } }, [open, f.text]);
  const to = up(s, f.level);
  const edits = past.filter((c) => c.kind === 'changed' && c.before);
  return (
    <div ref={row} className={`bn-row${open ? ' is-open' : ''}${f.review ? ' is-old' : ''}`} data-id={f.id} data-origin={f.origin}>
      <button type="button" className="bn-line" aria-expanded={open} onClick={onToggle}>
        <span className="bn-t">{hit(f.text, q)}</span>
        <span className="bn-o">
          {f.review && <i className="bn-dot" />}
          {away && <em>{levelName(s, f.level)}</em>}
          {open ? <Icon name={'chevronUp' as IconName} size={16} /> : <Mark origin={f.origin} />}
        </span>
      </button>
      {open && (
        <div className="bn-x">
          <textarea
            ref={area} className="bn-edit" rows={1} defaultValue={f.text} aria-label="Edit this line" spellCheck
            onInput={(e) => { e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }}
            onBlur={(e) => onSave(e.currentTarget.value)}
          />
          <div className="bn-src">
            {v?.poster ? <img src={v.poster} alt="" /> : who ? <Avatar person={who} size="sm" /> : null}
            <div className="bn-src-b">
              <span className="bn-src-h"><Mark origin={f.origin} /><b>{sourceTitle(s, f)}</b>{who && <span>{who.name}</span>}{f.at && <span>{fmtAgo(f.at)}</span>}</span>
              {f.src.quote && f.origin !== 'rules' && <p>{f.src.quote}</p>}
            </div>
            {f.origin !== 'rules' && <button type="button" className="btn sm" onClick={onPeek}>Open</button>}
          </div>
          {edits.length > 0 && (
            <ul className="bn-past" aria-label="What it said before">
              {edits.map((c) => (
                <li key={c.id}>
                  {c.by && <Avatar person={sel.person(s, c.by)} size="xs" />}
                  <p>{diffWords(c.before!, c.text ?? f.text).map((x, i) => (x.k === 'same' ? x.t : x.k === 'del' ? <del key={i}>{x.t}</del> : <ins key={i}>{x.t}</ins>))}</p>
                  <time>{c.by ? `${sel.person(s, c.by).short}, ` : ''}{fmtAgo(c.at)}</time>
                  <button type="button" className="ib sm" aria-label="Restore the previous wording" data-tip="Restore the previous wording" onClick={() => onSave(c.before!)}><G d={D.back} /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="bn-acts">
            {f.review && <span className="bn-why">{f.review === 'newer' ? 'A newer line says otherwise' : 'Older than six months'}</span>}
            {away && <button type="button" className="bn-go" onClick={() => onLevel(f.level)}>{levelName(s, f.level)}<Icon name={'chevronRight' as IconName} size={14} /></button>}
            <span className="bn-sp" />
            {onShare && to && <button type="button" className="ib sm" aria-label={`Share with ${to.kind === 'org' ? 'the organization' : levelName(s, to)}`} data-tip={`Share with ${to.kind === 'org' ? 'the organization' : levelName(s, to)}`} onClick={onShare}><G d={D.up} /></button>}
            <button type="button" className="ib sm" aria-label={f.review ? 'Still true' : 'Mark outdated'} data-tip={f.review ? 'Still true' : 'Mark outdated'} onClick={onReview}><G d={f.review ? D.check : D.clock} /></button>
            <button type="button" className="ib sm" aria-label="Remove" data-tip="Remove" onClick={onRemove}><Icon name={'trash' as IconName} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- what a line points at, read without leaving ---------- */
export function Peek({ s, f, all }: { s: State; f: Fact; all: Fact[] }) {
  const v = sel.version(s, f.src.versionId);
  const who = f.src.who ? sel.person(s, f.src.who) : null;
  const thread = f.src.chatKey ? sel.avaThread(s, f.src.chatKey).filter((m) => m.text.trim()).slice(-10) : [];
  const same = f.origin === 'docs' ? all.filter((x) => x.origin === 'docs' && x.src.doc === f.src.doc && x.key === f.key).slice(0, 12) : [];
  const said = (
    <div className="bn-said">
      <span className="bn-src-h"><Mark origin={f.origin} /><b>{who?.name ?? originName(f.origin)}</b>{f.src.channel && <span>{f.src.channel}</span>}{f.at && <span>{fmtAgo(f.at)}</span>}</span>
      {f.src.quote && <p>{f.src.quote}</p>}
    </div>
  );
  return (
    <div className="bn-peek">
      {(f.origin === 'comments' || f.origin === 'renders') && v && (
        v.src ? <MiniPlayer className="bn-peek-v" src={v.src} poster={v.poster} start={f.src.t ? Math.max(0, Math.floor(f.src.t)) : 0} auto={false} /> : <img className="bn-peek-v" src={v.poster} alt="" />
      )}
      {f.origin === 'talks' && thread.length > 0 ? (
        <div className="bn-thread">
          {thread.map((m) => <p key={m.id} className={m.role === 'ava' ? 'is-ava' : ''}><b>{m.role === 'ava' ? 'AVA' : sel.person(s, m.authorId ?? s.viewer.personId).short}</b>{m.text}</p>)}
        </div>
      ) : f.origin === 'docs' ? (
        <div className="bn-doc">
          <span className="bn-doc-f"><Icon name={'doc' as IconName} size={22} /></span>
          <div><b>{f.src.doc}</b><span>{num(same.length)} things learned from it here</span></div>
        </div>
      ) : said}
      <div className="bn-kept">
        <span>Saved as</span>
        {(same.length ? same : [f]).map((x) => <p key={x.id} className={x.id === f.id ? 'is-on' : ''}>{x.text}</p>)}
      </div>
    </div>
  );
}
