/* Context: everything AVA knows at a level, on one surface.

   The head says where you are (Organization › folder › project) and each name is one press away. One field finds
   a line among thousands, and adds one when it is not there. One row of sources filters. Under it the lines stand
   by topic, a few of each, every one with the mark of where it came from and the level it holds for. A line opens
   where it stands: its sentence can be rewritten there, its source is shown, and it can be shared upward, marked
   outdated or removed. What a line points at (a render, a conversation, a document, a message) opens as a pane
   over the list with Back at its head, so the place in the list is never lost. Integrations live in the same
   window, Discord and Slack first. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, fmtAgo, sel, useAppState } from '@/data/store';
import type { IntegrationId, State } from '@/data/types';
import { INTEGRATIONS, integration, isConnected, type Integration } from '@/data/integrations';
import { factsAt, isIntegration, TOPICS, type Fact, type FactOrigin } from '@/data/knowledge';
import { Icon, type IconName } from '@/ui/Icon';
import { Menu, type MenuItem } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { toast } from '@/ui/toast';
import { chain, levelKey, levelName, sameLevel, sentences, type Level } from './model';
import './brain.css';

export interface BrainProps {
  /** the deepest level the window was opened at: the crumb shows the whole way down to it */
  home: Level;
  level: Level;
  onLevel: (l: Level) => void;
  onClose?: () => void;
  page?: boolean;
  /** open on the integrations, at one of them */
  start?: { ints?: IntegrationId | true };
}
type Filter = 'all' | 'review' | FactOrigin;
type Pane = { kind: 'peek'; id: string } | { kind: 'ints'; id?: IntegrationId } | null;

const KINDS: { id: FactOrigin; name: string; icon: IconName }[] = [
  { id: 'rules', name: 'Rules', icon: 'flag' as IconName },
  { id: 'comments', name: 'Comments', icon: 'note' as IconName },
  { id: 'renders', name: 'Renders', icon: 'render' as IconName },
  { id: 'talks', name: 'Chats', icon: 'chat' as IconName },
  { id: 'docs', name: 'Docs', icon: 'doc' as IconName },
];
const originName = (o: FactOrigin) => (isIntegration(o) ? integration(o).name : KINDS.find((k) => k.id === o)?.name ?? '');
function Mark({ origin, size = 14 }: { origin: FactOrigin; size?: number }) {
  if (isIntegration(origin)) return <IntegrationMark id={origin} size={size} />;
  return <Icon name={KINDS.find((k) => k.id === origin)?.icon ?? ('flag' as IconName)} size={size} />;
}
/** the few signs the icon set has no name for, on the same grid and weight */
function G({ d }: { d: string }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const D = {
  up: 'M12 19V6M6.5 11.500 12 6l5.500 5.500M5 3.500h14',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.300l2.800 1.700',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  pause: 'M9 6v12M15 6v12',
  play: 'M8 5.500v13l10.500-6.500z',
};
const num = (n: number) => n.toLocaleString('en-US');
const up = (s: State, l: Level): Level | null => { const c = chain(s, l); return c.length > 1 ? c[c.length - 2] : null; };
function hit(text: string, q: string): ReactNode {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q);
  return i < 0 ? text : <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

export function Brain({ home, level, onLevel, onClose, page, start }: BrainProps) {
  const s = useAppState();
  const key = levelKey(s, level);
  const orgKey = sel.orgKey(s);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState<Record<string, number>>({});
  const [pane, setPane] = useState<Pane>(start?.ints ? { kind: 'ints', id: start.ints === true ? undefined : start.ints } : null);
  useEffect(() => { setOpen(null); setMore({}); setFilter('all'); }, [key]);
  /* Escape puts the pane away first; the window only closes from the list */
  useEffect(() => {
    if (!pane) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); setPane(null); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [pane]);

  const all = useMemo(() => factsAt(s, level), [s, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = q.trim().toLowerCase();
  const found = useMemo(() => (needle ? all.filter((f) => f.hay.includes(needle) || originName(f.origin).toLowerCase().includes(needle)) : all), [all, needle]);
  const counts = useMemo(() => { const m = new Map<string, number>(); let review = 0; found.forEach((f) => { m.set(f.origin, (m.get(f.origin) ?? 0) + 1); if (f.review) review++; }); return { m, review }; }, [found]);
  const shown = filter === 'all' ? found : filter === 'review' ? found.filter((f) => f.review) : found.filter((f) => f.origin === filter);
  const groups = TOPICS.map((t) => ({ t, items: shown.filter((f) => f.topic === t) })).filter((g) => g.items.length);
  const sources = new Set(all.map((f) => f.origin)).size;
  const connected = INTEGRATIONS.filter((i) => isConnected(s, i.id));

  const flag = (what: string, on: boolean) => actions.toggleContextOff(orgKey, what, on);
  /** take a line out, and hand back the way to put it back */
  const takeOut = (f: Fact): (() => void) | null => {
    if (f.real?.entryId) { const d = actions.removeContext(f.real.key, f.real.entryId); return d ? () => actions.restoreContext(f.real!.key, d) : null; }
    if (f.real) {
      const before = s.context?.[f.real.key]?.instructions ?? '';
      const parts = sentences(before);
      parts.splice(f.real.inst ?? 0, 1);
      actions.setContextInstructions(f.real.key, parts.join(' '));
      return () => actions.setContextInstructions(f.real!.key, before);
    }
    flag(`k:${f.id}`, true);
    return () => flag(`k:${f.id}`, false);
  };
  const remove = (f: Fact) => { const back = takeOut(f); setOpen(null); toast('Removed', back ? { action: { label: 'Undo', run: back } } : {}); };
  const save = (f: Fact, value: string) => {
    const text = value.trim().replace(/\s+/g, ' ');
    if (!text || text === f.text) return;
    if (f.real?.entryId) actions.editContext(f.real.key, f.real.entryId, text);
    else if (f.real) { const parts = sentences(s.context?.[f.real.key]?.instructions ?? ''); parts[f.real.inst ?? 0] = text; actions.setContextInstructions(f.real.key, parts.join(' ')); }
    else { const id = actions.addContext(f.key, { text, source: 'you' }); flag(`k:${f.id}`, true); if (id) setOpen(`${f.key}:${id}`); }
    toast('Saved');
  };
  const share = (f: Fact) => {
    const to = up(s, f.level);
    if (!to) return;
    const toKey = levelKey(s, to);
    const id = actions.addContext(toKey, { text: f.text, source: 'you', ...(f.level.kind === 'project' ? { projectId: f.level.id } : {}) });
    if (!id) return;
    const back = takeOut(f);
    setOpen(`${toKey}:${id}`);
    toast(`Now holds for ${to.kind === 'org' ? 'the organization' : levelName(s, to)}`, { action: { label: 'Undo', run: () => { actions.removeContext(toKey, id); back?.(); } } });
  };
  const review = (f: Fact) => { if (f.review) { flag(`old:${f.id}`, false); flag(`ok:${f.id}`, true); } else { flag(`ok:${f.id}`, false); flag(`old:${f.id}`, true); } };
  const add = () => {
    const text = q.trim();
    if (!text) return;
    const id = actions.addContext(key, { text, source: 'you' });
    if (!id) return;
    setQ(''); setFilter('all'); setOpen(`${key}:${id}`);
    toast(`Added to ${level.kind === 'org' ? 'the organization' : levelName(s, level)}`, { action: { label: 'Undo', run: () => actions.removeContext(key, id) } });
  };

  /* the way through the levels */
  const crumb = chain(s, home);
  const places: MenuItem[] = [
    { header: 'Folders' },
    ...sel.folders(s).map((f): MenuItem => ({ label: f.name, icon: 'folder' as IconName, checked: level.kind === 'folder' && level.id === f.id, onSelect: () => onLevel({ kind: 'folder', id: f.id }) })),
    { header: 'Projects' },
    ...sel.projects(s).filter((p) => sel.canSee(s, p)).map((p): MenuItem => ({ label: p.title, icon: 'projects' as IconName, checked: level.kind === 'project' && level.id === p.id, onSelect: () => onLevel({ kind: 'project', id: p.id }) })),
  ];
  const peek = pane?.kind === 'peek' ? all.find((f) => f.id === pane.id) : undefined;
  const chip = (id: Filter, label: string, n: number, mark: ReactNode) => (
    <button key={id} type="button" className={`bn-chip${filter === id ? ' is-on' : ''}`} aria-pressed={filter === id} data-src={id} onClick={() => setFilter(filter === id && id !== 'all' ? 'all' : id)}>
      {mark}<span>{label}</span><i>{num(n)}</i>
    </button>
  );

  return (
    <div className={`bn${page ? ' bn--page' : ''}`} data-level={level.kind}>
      <header className="bn-h">
        <nav className="bn-crumb" aria-label="Level">
          {crumb.map((l, i) => (
            <span key={levelKey(s, l)} className="bn-crumb-i">
              {i > 0 && <Icon name={'chevronRight' as IconName} size={14} />}
              <button type="button" className={sameLevel(l, level) ? 'is-on' : ''} aria-current={sameLevel(l, level) ? 'true' : undefined} onClick={() => onLevel(l)}>{levelName(s, l)}</button>
            </span>
          ))}
          <Menu
            trigger={(props) => <button type="button" className="ib sm bn-goto" aria-label="Go to a folder or a project" data-tip="Go to" {...props}><Icon name={'chevronDown' as IconName} size={16} /></button>}
            width={280} items={places}
          />
        </nav>
        <span className="bn-sum">{num(all.length)} things · {sources} sources</span>
        {onClose && <button type="button" className="ib sm" aria-label="Close" data-tip="Close" onClick={onClose}><Icon name={'close' as IconName} /></button>}
      </header>

      <div className="bn-find">
        <Icon name={'search' as IconName} size={18} />
        <input
          autoFocus={!page && typeof window !== 'undefined' && window.innerWidth > 760}
          value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search what AVA knows, or add something" aria-label="Search what AVA knows, or add something" spellCheck={false}
          onKeyDown={(e) => { if (e.key === 'Enter' && needle && (e.metaKey || e.ctrlKey || !shown.length)) { e.preventDefault(); add(); } }}
        />
        {needle && <button type="button" className="ib sm" aria-label="Clear" data-tip="Clear" onClick={() => setQ('')}><Icon name={'close' as IconName} size={16} /></button>}
      </div>

      <div className="bn-chips" role="group" aria-label="Sources">
        <div className="bn-chips-in">
        {chip('all', 'All', found.length, null)}
        {KINDS.filter((k) => counts.m.get(k.id)).map((k) => chip(k.id, k.name, counts.m.get(k.id) ?? 0, <Icon name={k.icon} size={14} />))}
        {connected.filter((i) => counts.m.get(i.id)).map((i) => chip(i.id, i.name, counts.m.get(i.id) ?? 0, <IntegrationMark id={i.id} size={14} />))}
        {counts.review > 0 && chip('review', 'To review', counts.review, <G d={D.clock} />)}
        </div>
        <button type="button" className="bn-chip bn-connect" onClick={() => setPane({ kind: 'ints' })}><Icon name={'plus' as IconName} size={14} /><span>Connect</span></button>
      </div>

      <div className="bn-body">
        {needle && (
          <button type="button" className="bn-add" onClick={add}>
            <Icon name={'plus' as IconName} size={16} /><span>Add “{q.trim()}”</span><kbd>{shown.length ? '⌘↵' : '↵'}</kbd>
          </button>
        )}
        {groups.map((g) => {
          const n = more[g.t] ?? 4;
          return (
            <section key={g.t} className="bn-g" aria-label={g.t}>
              <h4>{g.t}<span>{num(g.items.length)}</span></h4>
              {g.items.slice(0, n).map((f) => (
                <Row
                  key={f.id} s={s} f={f} q={needle} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)}
                  onSave={(v) => save(f, v)} onRemove={() => remove(f)} onShare={up(s, f.level) ? () => share(f) : undefined} onReview={() => review(f)}
                  onPeek={() => setPane({ kind: 'peek', id: f.id })} onLevel={onLevel}
                />
              ))}
              {g.items.length > n && <button type="button" className="bn-all" onClick={() => setMore({ ...more, [g.t]: n < 40 ? 40 : n + 80 })}>{n < 40 ? `Show all ${num(g.items.length)}` : `Show ${num(Math.min(80, g.items.length - n))} more`}</button>}
              {n > 4 && g.items.length <= n && g.items.length > 4 && <button type="button" className="bn-all" onClick={() => setMore({ ...more, [g.t]: 4 })}>Show fewer</button>}
            </section>
          );
        })}
      </div>

      {pane && (
        <div className="bn-pane" role="region" aria-label={pane.kind === 'ints' ? 'Integrations' : 'Source'}>
          <header className="bn-pane-h">
            <button type="button" className="bn-back" onClick={() => setPane(null)}><Icon name={'arrowLeft' as IconName} size={16} /><span>Back</span></button>
            <b>{pane.kind === 'ints' ? 'Integrations' : peek ? sourceTitle(s, peek) : ''}</b>
          </header>
          {pane.kind === 'ints' ? <Integrations s={s} at={pane.id} orgKey={orgKey} all={all} onFilter={(id) => { setFilter(id); setPane(null); }} /> : peek ? <Peek s={s} f={peek} all={all} /> : null}
        </div>
      )}
    </div>
  );
}

/* ---------- one line ---------- */
function sourceTitle(s: State, f: Fact): string {
  const v = sel.version(s, f.src.versionId);
  if (f.origin === 'comments') return v ? `Comment on v${v.n}` : 'Comment';
  if (f.origin === 'renders') return v ? `Render v${v.n}` : 'Render';
  if (f.origin === 'talks') return 'Conversation';
  if (f.origin === 'docs') return f.src.doc ?? 'Document';
  if (f.origin === 'rules') return 'Written here';
  return `${integration(f.origin).name}${f.src.channel ? ` ${f.src.channel}` : ''}`;
}
function Row({ s, f, q, here, open, onToggle, onSave, onRemove, onShare, onReview, onPeek, onLevel }: {
  s: State; f: Fact; q: string; here: Level; open: boolean; onToggle: () => void; onSave: (v: string) => void; onRemove: () => void; onShare?: () => void; onReview: () => void; onPeek: () => void; onLevel: (l: Level) => void;
}) {
  const away = !sameLevel(f.level, here);
  const v = sel.version(s, f.src.versionId);
  const who = f.src.who ? sel.person(s, f.src.who) : null;
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = area.current; if (open && el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }, [open, f.text]);
  const to = up(s, f.level);
  return (
    <div className={`bn-row${open ? ' is-open' : ''}${f.review ? ' is-old' : ''}`} data-id={f.id} data-origin={f.origin}>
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
            {v?.poster && <img src={v.poster} alt="" />}
            <div className="bn-src-b">
              <span className="bn-src-h"><Mark origin={f.origin} /><b>{sourceTitle(s, f)}</b>{who && <span>{who.short}</span>}{f.at && <span>{fmtAgo(f.at)}</span>}</span>
              {f.src.quote && f.origin !== 'rules' && <p>{f.src.quote}</p>}
            </div>
            {f.origin !== 'rules' && <button type="button" className="btn sm" onClick={onPeek}>Open</button>}
          </div>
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
function Peek({ s, f, all }: { s: State; f: Fact; all: Fact[] }) {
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
        v.src ? <video className="bn-peek-v" src={`${v.src}${f.src.t ? `#t=${Math.max(0, Math.floor(f.src.t))}` : ''}`} poster={v.poster} controls playsInline preload="metadata" /> : <img className="bn-peek-v" src={v.poster} alt="" />
      )}
      {f.origin === 'talks' && thread.length > 0 ? (
        <div className="bn-thread">
          {thread.map((m) => <p key={m.id} className={m.role === 'ava' ? 'is-ava' : ''}><b>{m.role === 'ava' ? 'AVA' : sel.person(s, m.authorId ?? s.viewer.personId).short}</b>{m.text}</p>)}
        </div>
      ) : f.origin === 'docs' ? (
        <div className="bn-doc">
          <span className="bn-doc-f"><Icon name={'doc' as IconName} size={22} /></span>
          <div><b>{f.src.doc}</b><span>{num(same.length)} lines kept from it here</span></div>
        </div>
      ) : said}
      <div className="bn-kept">
        <span>Kept as</span>
        {(same.length ? same : [f]).map((x) => <p key={x.id} className={x.id === f.id ? 'is-on' : ''}>{x.text}</p>)}
      </div>
    </div>
  );
}

/* ---------- integrations: Discord and Slack first ---------- */
function Integrations({ s, at, orgKey, all, onFilter }: { s: State; at?: IntegrationId; orgKey: string; all: Fact[]; onFilter: (id: IntegrationId) => void }) {
  const off = new Set(s.context?.[orgKey]?.off ?? []);
  const lead = INTEGRATIONS.filter((i) => i.id === 'discord' || i.id === 'slack');
  const rest = INTEGRATIONS.filter((i) => i.id !== 'discord' && i.id !== 'slack');
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (at) ref.current?.querySelector(`[data-int="${at}"]`)?.scrollIntoView({ block: 'center' }); }, [at]);
  const card = (i: Integration, big: boolean) => {
    const c = sel.connection(s, i.id);
    const paused = off.has(`pause:${i.id}`);
    const n = all.filter((f) => f.origin === i.id).length;
    return (
      <div key={i.id} className={`bn-int${big ? ' is-big' : ''}${c ? ' is-on' : ''}${at === i.id ? ' is-at' : ''}`} data-int={i.id}>
        <span className="bn-int-m"><IntegrationMark id={i.id} size={big ? 28 : 20} /></span>
        <div className="bn-int-b">
          <b>{i.name}</b>
          <span>{c ? `${c.account} · ${paused ? 'Paused' : `Read ${fmtAgo(new Date(Date.now() - 4 * 60_000).toISOString())}`}` : big ? i.gives : i.kind}</span>
        </div>
        {c ? (
          <div className="bn-int-a">
            {n > 0 && <button type="button" className="bn-int-n" data-tip="See what came from it" onClick={() => onFilter(i.id)}>{num(n)} things</button>}
            <button type="button" className="ib sm" aria-label={paused ? `Resume ${i.name}` : `Pause ${i.name}`} data-tip={paused ? 'Resume' : 'Pause'} onClick={() => actions.toggleContextOff(orgKey, `pause:${i.id}`, !paused)}><G d={paused ? D.play : D.pause} /></button>
            <button type="button" className="ib sm" aria-label={`Disconnect ${i.name}`} data-tip="Disconnect" onClick={() => { const d = actions.disconnect(i.id); if (d) toast(`${i.name} disconnected`, { action: { label: 'Undo', run: () => actions.connect(d.id, d.account) } }); }}><Icon name={'close' as IconName} size={16} /></button>
          </div>
        ) : (
          <button type="button" className="btn sm" onClick={() => { actions.connect(i.id, i.account); toast(`${i.name} connected`); }}>Connect</button>
        )}
        {c && i.channels && (
          <div className="bn-chs">
            {i.channels.map((ch) => {
              const out = off.has(`ch:${i.id}:${ch}`);
              return <button key={ch} type="button" className={`bn-ch${out ? '' : ' is-on'}`} aria-pressed={!out} onClick={() => actions.toggleContextOff(orgKey, `ch:${i.id}:${ch}`, !out)}>{ch}</button>;
            })}
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="bn-ints" ref={ref}>
      <div className="bn-ints-lead">{lead.map((i) => card(i, true))}</div>
      <div className="bn-ints-rest">{rest.map((i) => card(i, false))}</div>
    </div>
  );
}
