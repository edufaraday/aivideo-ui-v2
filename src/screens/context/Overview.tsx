/* The first thing Context shows: a picture of what AVA knows, built from the six things a person opens it for.

   How much it keeps in mind here and which level each part comes from. What it knows, topic by topic, each with
   a small picture of its strongest lines (the palette, the pace, the formats). Where that came from. What changed
   lately. Who taught it. What needs a look. Every part leads into the list, already narrowed to what was pressed. */
import { useMemo, type ReactNode } from 'react';
import { fmtAgo, sel } from '@/data/store';
import type { IntegrationId, State } from '@/data/types';
import { INTEGRATIONS, isConnected, placesOf } from '@/data/integrations';
import { isIntegration, tokensRead, TOPICS, type Fact, type FactOrigin, type Topic } from '@/data/knowledge';
import { growth, type Change } from '@/data/history';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { ChangeRow, D, G, KINDS, Mark, num, originName } from './kit';
import { chain, ctxAt, levelKey, levelName, type Level } from './model';

export interface OverviewProps {
  s: State;
  level: Level;
  all: Fact[];
  changes: Change[];
  onLevel: (l: Level) => void;
  /** open the list, narrowed */
  onList: (f: { origin?: FactOrigin | 'review'; topic?: Topic; who?: string; scope?: string; open?: string }) => void;
  onTab: (t: 'sources' | 'history') => void;
  onUpload: () => void;
  onWrite: () => void;
  onConnect: (id?: IntegrationId) => void;
  onReview: (f: Fact) => void;
  onRemove: (f: Fact) => void;
}

const WEEK = 7 * 86_400_000;
const PALETTE: Record<string, string> = { blue: '#a9cfd6', yellow: '#f3dd8e', lavender: '#b8b1e6', 'off-white': '#efe9dc', 'deep green': '#1f5a45', pink: '#ff236d' };
const RATIOS: [string, number][] = [['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1], ['16:9', 16 / 9]];

/** a topic's strongest lines as a small picture */
function digest(s: State, topic: Topic, facts: Fact[]): ReactNode {
  const texts = facts.slice(0, 60).map((f) => f.text);
  const joined = texts.join(' \n ').toLowerCase();
  const first = (re: RegExp) => { for (const t of texts) { const m = re.exec(t); if (m) return m; } return null; };
  if (topic === 'Brand and voice') {
    const banned = /never pink|over pink|instead of pink|not pink/.test(joined);
    const seen = Object.keys(PALETTE).filter((c) => c !== 'pink' && joined.includes(c)).sort((a, b) => joined.split(b).length - joined.split(a).length).slice(0, 4).sort((a, b) => joined.indexOf(a) - joined.indexOf(b));
    return (
      <span className="ov-dg ov-dg--sw">
        {seen.map((c) => <i key={c} style={{ background: PALETTE[c] }} data-tip={c[0].toUpperCase() + c.slice(1)} />)}
        {banned && <i className="is-no" style={{ background: PALETTE.pink }} data-tip="Never pink" />}
        <b>Aa</b>
      </span>
    );
  }
  if (topic === 'Pacing') {
    const hook = first(/first (two|three|\d+) seconds|by second (\d)\b/i);
    const mid = first(/by second (\d{2})/i);
    const run = first(/(\d+) to (\d+) seconds/i) ?? first(/land at (\d+) seconds|run (\d+) seconds/i);
    const marks = [
      hook ? { at: 6, label: `${hook[1] === 'two' ? 2 : hook[1] === 'three' ? 3 : hook[1] ?? hook[2]} s` } : null,
      mid ? { at: 46, label: `0:${mid[1]}` } : null,
      run ? { at: 100, label: run[2] ? `${run[1]}–${run[2]} s` : `${run[1] ?? run[2]} s` } : null,
    ].filter((x): x is { at: number; label: string } => !!x);
    return <span className="ov-dg ov-dg--pace">{marks.map((m) => <i key={m.at} style={{ left: `${m.at}%` }}><em>{m.label}</em></i>)}</span>;
  }
  if (topic === 'Captions and text') {
    const chars = first(/(\d+) characters/i);
    return <span className="ov-dg ov-dg--cap"><i /><i />{chars ? <em>{chars[1]} a line</em> : /always on/.test(joined) ? <em>Always on</em> : null}</span>;
  }
  if (topic === 'Legal') {
    const said = first(/[“"]([^”"]{3,24})[”"]/);
    return <span className="ov-dg ov-dg--legal"><G d="M12 3.500 5 6.500v5c0 4.200 2.900 7.300 7 9 4.100-1.700 7-4.800 7-9v-5z" size={20} />{said && <em>“{said[1]}”</em>}</span>;
  }
  if (topic === 'Formats') {
    const seen = RATIOS.filter(([r]) => joined.includes(r)).sort((a, b) => joined.indexOf(a[0]) - joined.indexOf(b[0])).slice(0, 3);
    const use = seen.length ? seen : RATIOS.slice(0, 1);
    return <span className="ov-dg ov-dg--fmt">{use.map(([r, v], i) => <i key={r} className={i === 0 ? 'is-on' : ''} data-tip={r} style={{ width: v >= 1 ? 32 : Math.round(32 * v), height: v >= 1 ? Math.round(32 / v) : 32 }} />)}<em>{use[0][0]} first</em></span>;
  }
  if (topic === 'Client preferences' || topic === 'People') {
    const by = new Map<string, number>();
    facts.forEach((f) => { if (f.src.who) by.set(f.src.who, (by.get(f.src.who) ?? 0) + 1); });
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => sel.person(s, id));
    return <span className="ov-dg ov-dg--who">{top.map((x) => <Avatar key={x.id} person={x} size="xs" />)}</span>;
  }
  if (topic === 'Performance') {
    const pct = first(/(\d+)%/);
    return (
      <span className="ov-dg ov-dg--perf">
        <svg width="64" height="26" viewBox="0 0 64 26" fill="none" aria-hidden="true"><path d="M1 21c7-1 9-6 15-6s8 4 14 2 8-10 14-11 9 3 13-3 5-1 6-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        {pct && <em>+{pct[1]}%</em>}
      </span>
    );
  }
  return <span className="ov-dg" />;
}

export function Overview({ s, level, all, changes, onLevel, onList, onTab, onUpload, onWrite, onConnect, onReview, onRemove }: OverviewProps) {
  const own = levelKey(s, level);
  const total = all.length;

  /* which level each part of the picture comes from: the nearest first */
  const mix = useMemo((): { id: string; name: string; n: number; scope: string; level?: Level }[] => {
    if (level.kind === 'org') {
      const org = all.filter((f) => f.level.kind === 'org').length;
      const fl = all.filter((f) => f.level.kind === 'folder');
      const pr = all.filter((f) => f.level.kind === 'project');
      const count = (xs: Fact[]) => new Set(xs.map((f) => f.key)).size;
      return [
        { id: 'org', name: 'For everything', n: org, scope: 'org' },
        { id: 'folder', name: `In ${count(fl)} ${count(fl) === 1 ? 'folder' : 'folders'}`, n: fl.length, scope: 'folder' },
        { id: 'project', name: `In ${count(pr)} ${count(pr) === 1 ? 'project' : 'projects'}`, n: pr.length, scope: 'project' },
      ].filter((x) => x.n > 0);
    }
    return [...chain(s, level)].reverse().map((l) => {
      const k = levelKey(s, l);
      return { id: k, name: k === own ? (level.kind === 'project' ? 'This project' : 'This folder') : levelName(s, l), n: all.filter((f) => f.key === k).length, scope: k, level: l };
    }).filter((x) => x.n > 0 || x.id === own);
  }, [all, own]); // eslint-disable-line react-hooks/exhaustive-deps

  const series = useMemo(() => growth(all, 12), [all]);
  const week = all.filter((f) => f.at && Date.now() - Date.parse(f.at) < WEEK).length;
  const changedWeek = changes.filter((c) => c.kind !== 'added' && Date.now() - Date.parse(c.at) < WEEK).length;

  const topics = useMemo(() => TOPICS.filter((t) => t !== 'Other').map((t) => ({ t, items: all.filter((f) => f.topic === t) })).filter((g) => g.items.length), [all]);

  const from = useMemo(() => {
    const m = new Map<FactOrigin, Fact[]>();
    all.forEach((f) => { const xs = m.get(f.origin); if (xs) xs.push(f); else m.set(f.origin, [f]); });
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [all]);
  const most = from[0]?.[1].length ?? 1;
  const files = (level.kind === 'org' ? [level] : chain(s, level)).flatMap((l) => ctxAt(s, l).files ?? []);
  const fromLine = (o: FactOrigin, xs: Fact[]): string => {
    if (o === 'docs') { const names = [...new Set([...files.map((f) => f.name), ...xs.map((f) => f.src.doc ?? '')].filter(Boolean))]; return names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : ''); }
    if (isIntegration(o)) return placesOf(s, o).slice(0, 3).join(', ');
    if (o === 'comments' || o === 'renders') { const vs = new Set(xs.map((f) => f.src.versionId).filter(Boolean)); const who = [...new Set(xs.map((f) => f.src.who).filter(Boolean))].slice(0, 3).map((id) => sel.person(s, id!).short); return `${vs.size} ${vs.size === 1 ? 'render' : 'renders'}${who.length && o === 'comments' ? ` · ${who.join(', ')}` : ''}`; }
    if (o === 'talks') { const n = new Set(xs.map((f) => f.src.chatKey ?? f.key)).size; return `${n} ${n === 1 ? 'conversation' : 'conversations'} with AVA`; }
    return 'Written by people, always followed';
  };
  const waiting = INTEGRATIONS.filter((i) => !isConnected(s, i.id)).slice(0, 3);
  /* a source shown as itself where it has a face: the newest render the comments were written on */
  const thumb = (o: FactOrigin, xs: Fact[]): ReactNode => {
    if (o !== 'comments' && o !== 'renders') return null;
    const newest = xs.filter((f) => f.src.versionId).sort((a, b) => b.at.localeCompare(a.at))[0];
    const poster = sel.version(s, newest?.src.versionId)?.poster;
    return poster ? <img src={poster} alt="" /> : null;
  };

  const people = useMemo(() => {
    const by = new Map<string, number>();
    all.forEach((f) => { if (f.src.who) by.set(f.src.who, (by.get(f.src.who) ?? 0) + 1); });
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({ person: sel.person(s, id), n }));
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const review = all.filter((f) => f.review);
  const read = useMemo(() => tokensRead(all), [all]);
  const recent = changes.slice(0, 5);

  /* the growth line: twelve months, the last point is now */
  const W = 236, H = 58;
  const lo = series[0]?.n ?? 0, hi = Math.max(1, (series[series.length - 1]?.n ?? 1) - lo);
  const pts = series.map((p, i) => [4 + (i * (W - 8)) / Math.max(1, series.length - 1), H - 6 - ((p.n - lo) / hi) * (H - 14)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const here = level.kind === 'org' ? `known across ${sel.workspace(s)?.name ?? 'the organization'}` : level.kind === 'folder' ? 'shape every project in this folder' : 'shape this project';

  return (
    <div className="ov">
      <section className="ov-hero" aria-label="What AVA keeps in mind">
        <div className="ov-n">
          <b>{num(total)}</b>
          <span>things {here}</span>
          <em data-tip="What AVA read to keep them: documents, conversations, comments and channels">from {read >= 1e6 ? `${(read / 1e6).toFixed(1)}M` : `${Math.round(read / 1000)}K`} tokens read</em>
        </div>
        <div className="ov-mix">
          <div className="ov-mix-bar" role="img" aria-label={mix.map((m) => `${m.name} ${m.n}`).join(', ')}>
            {mix.map((m, i) => <i key={m.id} data-i={i} style={{ flexGrow: Math.max(m.n, total * 0.035) }} />)}
          </div>
          <div className="ov-mix-key">
            {mix.map((m, i) => (
              <button key={m.id} type="button" data-i={i} data-tip={m.level && m.id !== own ? `Go to ${m.name}` : 'Show these'} onClick={() => (m.level && m.id !== own ? onLevel(m.level) : onList({ scope: m.scope }))}>
                <i /><span>{m.name}</span><b>{num(m.n)}</b>
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="ov-grow" onClick={() => onTab('history')} data-tip="How it grew: open History">
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} fill="none" aria-hidden="true">
            <path d={`${line} L${pts[pts.length - 1]?.[0] ?? 0} ${H} L${pts[0]?.[0] ?? 0} ${H} Z`} className="ov-grow-a" />
            <path d={line} className="ov-grow-l" />
            {pts.length > 0 && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="3.5" className="ov-grow-d" />}
          </svg>
          <span className="ov-grow-k"><b>{week ? `+${num(week)}` : 'No change'}</b>{week ? ' this week' : ' this week'}{changedWeek ? <em>{num(changedWeek)} corrected</em> : null}</span>
        </button>
      </section>

      <section className="ov-sec" aria-label="What it knows">
        <h3>What it knows</h3>
        <div className="ov-topics">
          {topics.map((g) => (
            <button key={g.t} type="button" className="ov-topic" onClick={() => onList({ topic: g.t })}>
              <span className="ov-topic-h"><b>{g.t}</b><i>{num(g.items.length)}</i></span>
              {digest(s, g.t, g.items)}
              <span className="ov-topic-l">{g.items[0]?.text}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="ov-cols">
        <section className="ov-sec" aria-label="Where it comes from">
          <h3>Where it comes from<button type="button" className="ov-more" onClick={() => onTab('sources')}>Sources<Icon name={'chevronRight' as IconName} size={14} /></button></h3>
          <div className="ov-from">
            {from.map(([o, xs]) => (
              <button key={o} type="button" className="ov-src" onClick={() => onList({ origin: o })}>
                <span className="ov-src-m">{thumb(o, xs) ?? <Mark origin={o} size={16} />}</span>
                <span className="ov-src-b"><b>{originName(o)}</b><span>{fromLine(o, xs)}</span></span>
                <span className="ov-src-v"><i style={{ ['--v' as string]: xs.length / most }} /></span>
                <em>{num(xs.length)}</em>
              </button>
            ))}
          </div>
          <div className="ov-plus">
            <button type="button" onClick={onUpload}><G d={D.drop} size={16} /><span>Document</span></button>
            {waiting.map((i) => <button key={i.id} type="button" onClick={() => onConnect(i.id)}><IntegrationMark id={i.id} size={15} /><span>{i.name}</span></button>)}
          </div>
        </section>

        <section className="ov-sec" aria-label="Recently">
          <h3>Recently<button type="button" className="ov-more" onClick={() => onTab('history')}>History<Icon name={'chevronRight' as IconName} size={14} /></button></h3>
          <div className="ov-recent">
            {recent.map((c) => <ChangeRow key={c.id} s={s} c={c} here={own} onOpen={c.factId ? () => onList({ open: c.factId }) : () => onTab('history')} />)}
          </div>
        </section>
      </div>

      <div className="ov-cols">
        <section className="ov-sec" aria-label="Who taught it">
          <h3>Who taught it</h3>
          <div className="ov-people">
            {people.map(({ person, n }) => (
              <button key={person.id} type="button" className="ov-person" onClick={() => onList({ who: person.id })}>
                <Avatar person={person} size="sm" />
                <span className="ov-src-b"><b>{person.name}</b><span>{person.title}</span></span>
                <span className="ov-src-v"><i style={{ ['--v' as string]: n / (people[0]?.n ?? 1) }} /></span>
                <em>{num(n)}</em>
              </button>
            ))}
          </div>
        </section>

        <section className="ov-sec" aria-label="Needs a look">
          <h3>Needs a look{review.length > 0 && <button type="button" className="ov-more" onClick={() => onList({ origin: 'review' })}>All {num(review.length)}<Icon name={'chevronRight' as IconName} size={14} /></button>}</h3>
          {review.length ? (
            <div className="ov-review">
              {review.slice(0, 3).map((f) => (
                <div key={f.id} className="ov-rev">
                  <button type="button" className="ov-rev-b" onClick={() => onList({ origin: 'review', open: f.id })}>
                    <b>{f.text}</b>
                    <span>{f.review === 'newer' ? 'A newer line says otherwise' : `Last confirmed ${fmtAgo(f.at)}`}</span>
                  </button>
                  <button type="button" className="ib sm" aria-label="Still true" data-tip="Still true" onClick={() => onReview(f)}><G d={D.check} /></button>
                  <button type="button" className="ib sm" aria-label="Remove" data-tip="Remove" onClick={() => onRemove(f)}><Icon name={'trash' as IconName} /></button>
                </div>
              ))}
            </div>
          ) : <p className="ov-quiet">Everything here is current</p>}
          <div className="ov-plus ov-plus--teach">
            <button type="button" onClick={onWrite}><G d={D.pen} size={16} /><span>Write a rule</span></button>
            <button type="button" onClick={onUpload}><G d={D.drop} size={16} /><span>Give it a document</span></button>
          </div>
        </section>
      </div>
    </div>
  );
}
