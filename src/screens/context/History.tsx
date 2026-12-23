/* How what AVA knows came to be. Every day that something changed is a version: who added, corrected or removed
   what, with the words that changed set against the ones before. The year stands on top as twelve months; a press
   on one shows that month alone. Anything changed or removed can be put back from here. */
import { useMemo, useState } from 'react';
import { sel } from '@/data/store';
import type { State } from '@/data/types';
import type { Fact } from '@/data/knowledge';
import { dayKey, dayLabel, growth, type Change } from '@/data/history';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar, Menu, type MenuItem } from '@/ui/parts';
import { ChangeRow, D, G, num } from './kit';
import { levelKey, type Level } from './model';

type Kind = 'all' | 'added' | 'changed' | 'removed' | 'documents' | 'connections';
const KINDS: { id: Kind; name: string }[] = [
  { id: 'all', name: 'Everything' }, { id: 'added', name: 'Added' }, { id: 'changed', name: 'Corrected' }, { id: 'removed', name: 'Removed' }, { id: 'documents', name: 'Documents' }, { id: 'connections', name: 'Connections' },
];
const isKind = (c: Change, k: Kind) => k === 'all'
  || (k === 'added' && (c.kind === 'added' || c.kind === 'restored'))
  || (k === 'changed' && c.kind === 'changed')
  || (k === 'removed' && c.kind === 'removed')
  || (k === 'documents' && (c.kind === 'document' || c.kind === 'forgot'))
  || (k === 'connections' && (c.kind === 'connected' || c.kind === 'disconnected'));
const MONTH = 30 * 86_400_000;

export function History({ s, level, all, changes, q, onOpen, onRestore }: {
  s: State; level: Level; all: Fact[]; changes: Change[]; q: string;
  onOpen: (factId: string) => void;
  onRestore: (c: Change) => void;
}) {
  const own = levelKey(s, level);
  const [kind, setKind] = useState<Kind>('all');
  const [who, setWho] = useState<string | null>(null);
  /** one month of the year, as the index of its bar */
  const [month, setMonth] = useState<number | null>(null);
  const [limit, setLimit] = useState(60);
  const restored = new Set((s.context?.[sel.orgKey(s)]?.off ?? []).filter((x) => x.startsWith('rs:')).map((x) => x.slice(3)));

  const series = useMemo(() => growth(all, 12), [all]);
  const bars = series.map((p, i) => ({ ...p, add: p.n - (i ? series[i - 1].n : Math.max(0, p.n - Math.round(p.n * 0.08))) }));
  const top = Math.max(1, ...bars.map((b) => b.add));
  const span = (i: number): [number, number] => [i ? series[i - 1].at : 0, series[i].at];
  const now = Date.now();
  const last = changes.filter((c) => now - Date.parse(c.at) < MONTH);
  const stat = { added: last.filter((c) => c.kind === 'added').length, changed: last.filter((c) => c.kind === 'changed').length, removed: last.filter((c) => c.kind === 'removed').length };

  const needle = q.trim().toLowerCase();
  const people = useMemo(() => {
    const by = new Map<string, number>();
    changes.forEach((c) => { if (c.by) by.set(c.by, (by.get(c.by) ?? 0) + 1); });
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [changes]);
  const shown = useMemo(() => changes.filter((c) => {
    if (!isKind(c, kind) || (who && c.by !== who)) return false;
    if (month !== null) { const t = Date.parse(c.at); const [a, b] = span(month); if (t <= a || t > b) return false; }
    if (needle) { const hay = `${c.text ?? ''} ${c.before ?? ''} ${c.name ?? ''} ${c.by ? sel.person(s, c.by).name : ''}`.toLowerCase(); if (!hay.includes(needle)) return false; }
    return true;
  }), [changes, kind, who, month, needle]); // eslint-disable-line react-hooks/exhaustive-deps

  /* how much was known at the end of a day: every line that had arrived by then */
  const times = useMemo(() => all.map((f) => (f.at ? Date.parse(f.at) : 0)).sort((a, b) => a - b), [all]);
  const knownBy = (iso: string) => {
    const d = new Date(iso);
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    let lo = 0, hi = times.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < end) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const days: { key: string; label: string; iso: string; items: Change[] }[] = [];
  shown.slice(0, limit).forEach((c) => {
    const k = dayKey(c.at);
    const d = days[days.length - 1];
    if (d && d.key === k) d.items.push(c); else days.push({ key: k, label: dayLabel(c.at), iso: c.at, items: [c] });
  });
  /* what a day did, as a version reads: so many added, corrected, removed */
  const totals = new Map<string, { add: number; fix: number; out: number; other: number }>();
  shown.forEach((c) => {
    const k = dayKey(c.at);
    const d = totals.get(k) ?? { add: 0, fix: 0, out: 0, other: 0 };
    if (c.kind === 'added' || c.kind === 'restored') d.add++; else if (c.kind === 'changed') d.fix++; else if (c.kind === 'removed') d.out++; else d.other++;
    totals.set(k, d);
  });
  const sum = (k: string) => { const d = totals.get(k); if (!d) return ''; return [d.add ? `+${num(d.add)} added` : '', d.fix ? `${num(d.fix)} corrected` : '', d.out ? `${num(d.out)} removed` : '', d.other ? `${num(d.other)} ${d.other === 1 ? 'source' : 'sources'}` : ''].filter(Boolean).join(' · '); };

  const whoItems: MenuItem[] = [
    { label: 'Anyone', checked: !who, onSelect: () => setWho(null) },
    'sep',
    ...people.map(([id, n]): MenuItem => ({ label: sel.person(s, id).name, hint: num(n), checked: who === id, onSelect: () => setWho(id) })),
  ];
  const action = (c: Change) => {
    if (restored.has(c.id)) return <span className="hs-done">Put back</span>;
    const can = (c.kind === 'changed' && c.before) || (c.kind === 'removed' && c.text) || c.kind === 'disconnected';
    if (!can) return null;
    const label = c.kind === 'changed' ? 'Put the earlier wording back' : c.kind === 'removed' ? 'Put it back' : 'Connect it again';
    return <button type="button" className="ib sm hs-back" aria-label={label} data-tip={label} onClick={() => onRestore(c)}><G d={D.back} /></button>;
  };

  return (
    <div className="hs">
      <section className="hs-top" aria-label="How it grew">
        <div className="hs-n">
          <b>{num(month === null ? all.length : series[month].n)}</b>
          <span>{month === null ? 'things known today' : `known by the end of ${new Date(series[month].at - 1).toLocaleString('en-US', { month: 'long' })}`}</span>
          <div className="hs-stats">
            <span><b>+{num(stat.added)}</b>added</span>
            <span><b>{num(stat.changed)}</b>corrected</span>
            <span><b>{num(stat.removed)}</b>removed</span>
            <em>in 30 days</em>
          </div>
        </div>
        <div className="hs-chart" role="group" aria-label="Added each month, the last twelve months">
          {bars.map((b, i) => (
            <button key={i} type="button" className={`hs-bar${month === i ? ' is-on' : ''}`} aria-pressed={month === i} data-tip={`${b.label}: +${num(b.add)} · ${num(b.n)} known`} onClick={() => { setMonth(month === i ? null : i); setLimit(60); }}>
              <i style={{ height: `${Math.max(4, (b.add / top) * 100)}%` }} />
              <span>{b.label[0]}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="hs-filters" role="group" aria-label="Narrow">
        {month !== null && <button type="button" className="bn-chip is-on is-x" onClick={() => setMonth(null)}><span>{new Date(series[month].at - 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })}</span><Icon name={'close' as IconName} size={12} /></button>}
        {KINDS.map((k) => <button key={k.id} type="button" className={`bn-chip${kind === k.id ? ' is-on' : ''}`} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setLimit(60); }}><span>{k.name}</span></button>)}
        <span className="bn-sp" />
        <Menu
          trigger={(props) => <button type="button" className={`bn-chip hs-who${who ? ' is-on' : ''}`} {...props}>{who ? <Avatar person={sel.person(s, who)} size="xs" /> : <Icon name={'users' as IconName} size={14} />}<span>{who ? sel.person(s, who).short : 'Anyone'}</span><Icon name={'chevronDown' as IconName} size={12} /></button>}
          width={240} align="end" items={whoItems}
        />
      </div>

      <div className="hs-days">
        {days.map((d) => (
          <section key={d.key} className="hs-day" aria-label={d.label}>
            <h4><b>{d.label}</b><span>{sum(d.key)}</span><em>{num(knownBy(d.iso))} known</em></h4>
            {d.items.map((c) => <ChangeRow key={c.id} s={s} c={c} here={own} onOpen={c.factId ? () => onOpen(c.factId!) : undefined} action={action(c)} />)}
          </section>
        ))}
        {!days.length && <p className="bn-none">Nothing changed here</p>}
        {shown.length > limit && <button type="button" className="bn-all" onClick={() => setLimit(limit + 120)}>Show earlier · {num(shown.length - limit)} more</button>}
      </div>
    </div>
  );
}
