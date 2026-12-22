/* Context: the intelligence behind the work (the eleventh pass).

   One window, used at three levels: a project, a folder, the organization. Whatever the level, it answers the same
   questions in the same places:

   - The scope, drawn as shells one inside the other (the organization holds the folder, the folder holds the
     project). A shell that is lit feeds the level on screen; pressing one goes there without leaving the window.
   - Overview: what AVA keeps in mind here, a few lines under the sentence that leads them, woven to where each
     came from. On the right the sources, each as one number and one face; a thread runs from every line to its
     source, and lights when either end is touched. Under the lines, what is not known yet, with the one press
     that would change it.
   - Rules: what people said, here and in every level around it. Memory: what was learned from the work.
     Sources: what is read. Integrations: what the organization has connected, and whether this level uses it.
   - One search finds anything it knows, at any level. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fmtAgo, sel, useAppState } from '@/data/store';
import type { IntegrationId, State } from '@/data/types';
import { INTEGRATIONS, isConnected, isOnAt } from '@/data/integrations';
import { Icon } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { chain, ctxAt, filesAt, holds, inMind, levelKey, levelName, linesOf, ORIGIN, projectNotes, projectTalks, refsAt, sameLevel, sourcesAt, team, brandThings, usedThings, folderProjects, type Level, type Line, type Source } from './model';
import { IntegrationsTab, MemoryTab, RulesTab, SourcesTab } from './BrainTabs';
import './brain.css';

export type Tab = 'overview' | 'rules' | 'memory' | 'sources' | 'integrations';
const TABS: { id: Tab; name: string }[] = [
  { id: 'overview', name: 'Overview' },
  { id: 'rules', name: 'Rules' },
  { id: 'memory', name: 'Memory' },
  { id: 'sources', name: 'Sources' },
  { id: 'integrations', name: 'Integrations' },
];
/** where a press should land: a tab, and something in it to bring into view */
export type Spot = { tab: Tab; at?: string };

export interface BrainProps {
  /** the level the window was opened for: its chain stays in the scope */
  home: Level;
  level: Level;
  onLevel: (l: Level) => void;
  onClose?: () => void;
  /** a render lives in its project: how to open one from here */
  onOpenRender: (versionId: string, noteId?: string) => void;
  /** leave for somewhere else in the product (the window closes first) */
  onLeave: (to: string) => void;
  /** the organization's own page: no close, more room */
  page?: boolean;
  /** where to open */
  start?: Spot;
}

export const levelIcon = (l: Level) => (l.kind === 'org' ? 'org' : l.kind === 'folder' ? 'folder' : 'projects');
export const levelWord = (s: State, l: Level) => (l.kind === 'org' ? 'Organization' : levelName(s, l));

/* ---------- the scope: shells one inside the other ---------- */
function Scope({ home, level, onLevel }: { home: Level; level: Level; onLevel: (l: Level) => void }) {
  const s = useAppState();
  const levels = chain(s, home);
  const at = levels.findIndex((x) => sameLevel(x, level));
  const shell = (i: number): ReactNode => {
    const l = levels[i];
    if (!l) return null;
    const on = i === at;
    const n = holds(s, l);
    return (
      <span className="bn-lv" data-on={on || undefined} data-in={i <= at || undefined} data-kind={l.kind}>
        <button
          type="button" className="bn-lv-b" onClick={() => onLevel(l)} aria-current={on ? 'true' : undefined}
          data-tip={on ? undefined : i < at ? `${levelWord(s, l)}: also kept in mind here` : `Go into ${levelWord(s, l)}`}
        >
          <Icon name={levelIcon(l)} size={14} />
          <span className="ellipsis">{levelWord(s, l)}</span>
          <i>{n}</i>
        </button>
        {shell(i + 1)}
      </span>
    );
  };
  return <nav className="bn-scope" aria-label="Scope">{shell(0)}</nav>;
}

/* ---------- the window ---------- */
export function Brain({ home, level, onLevel, onClose, onOpenRender, onLeave, page, start }: BrainProps) {
  const s = useAppState();
  const [spot, setSpot] = useState<Spot>(start ?? { tab: 'overview' });
  useEffect(() => { if (start) setSpot(start); }, [start?.tab, start?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('');
  const [finding, setFinding] = useState(false);
  const tab = spot.tab;
  const key = levelKey(s, level);
  const own = linesOf(s, level);
  const src = sourcesAt(s, level);
  const counts: Partial<Record<Tab, number>> = {
    rules: own.filter((x) => x.origin === 'rules').length,
    memory: own.filter((x) => x.origin !== 'rules').length,
    integrations: INTEGRATIONS.filter((i) => isOnAt(s, i.id, level.kind === 'org' ? null : key)).length || undefined,
  };
  void src;
  const go = (to: Spot) => { setQ(''); setFinding(false); setSpot(to); };

  /* the line under the tab on screen */
  const tabs = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = tabs.current;
    const b = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !b) return;
    el.style.setProperty('--x', `${b.offsetLeft}px`);
    el.style.setProperty('--w', `${b.offsetWidth}px`);
  }, [tab, key, counts.rules, counts.memory, counts.integrations]);

  /* a new level starts at the top of the same tab */
  const body = useRef<HTMLDivElement | null>(null);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [key, tab]);
  useEffect(() => {
    if (!spot.at) return;
    const t = window.setTimeout(() => body.current?.querySelector(`[data-at="${spot.at}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    return () => window.clearTimeout(t);
  }, [spot]);

  /* the window takes the focus itself when it opens, so nothing in it wears a ring it did not earn */
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (!page) root.current?.focus({ preventScroll: true }); }, [page]);

  const query = q.trim();
  return (
    <div className={`bn${page ? ' is-page' : ''}`} data-level={level.kind} tabIndex={-1} ref={root}>
      <header className="bn-h">
        <Scope home={home} level={level} onLevel={(l) => { onLevel(l); }} />
        <span className="bn-h-r">
          <label className={`bn-find${finding || query ? ' is-open' : ''}`}>
            <button type="button" className="ib" aria-label="Search this context" title="Search  /" onClick={(e) => { setFinding(true); (e.currentTarget.nextElementSibling as HTMLInputElement | null)?.focus(); }}><Icon name="search" /></button>
            <input
              value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search everything known here" aria-label="Search everything known here"
              onFocus={() => setFinding(true)} onBlur={() => { if (!q.trim()) setFinding(false); }}
              onKeyDown={(e) => { if (e.key === 'Escape' && (q || finding)) { e.nativeEvent.stopPropagation(); e.stopPropagation(); setQ(''); setFinding(false); e.currentTarget.blur(); } }}
            />
          </label>
          {onClose ? <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button> : null}
        </span>
      </header>
      <div className="bn-tabs" role="tablist" aria-label="Context" ref={tabs} data-quiet={query ? 'true' : undefined}>
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={!query && tab === t.id} onClick={() => go({ tab: t.id })}>
            {t.name}{counts[t.id] !== undefined ? <i>{counts[t.id]}</i> : null}
          </button>
        ))}
        <i className="bn-tab-on" aria-hidden="true" />
      </div>
      <div className="bn-b" ref={body} role="tabpanel" key={`${key}:${query ? 'find' : tab}`}>
        {query ? <Found level={level} q={query} go={go} onLevel={onLevel} onOpenRender={onOpenRender} />
          : tab === 'overview' ? <Overview level={level} go={go} onLevel={onLevel} onOpenRender={onOpenRender} />
          : tab === 'rules' ? <RulesTab level={level} onLevel={onLevel} at={spot.at} />
          : tab === 'memory' ? <MemoryTab level={level} onLevel={onLevel} onOpenRender={onOpenRender} onLeave={onLeave} go={go} />
          : tab === 'sources' ? <SourcesTab level={level} onLevel={onLevel} onOpenRender={onOpenRender} onLeave={onLeave} />
          : <IntegrationsTab level={level} at={spot.at} />}
      </div>
    </div>
  );
}

/* ====================================================================================================
   Overview: what is in mind, woven to where it came from
   ==================================================================================================== */
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
/** one of each origin first, so the few lines shown tell of every source */
function varied(lines: Line[]): Line[] {
  const groups = new Map<string, Line[]>();
  lines.forEach((l) => { const g = groups.get(l.origin) ?? []; g.push(l); groups.set(l.origin, g); });
  const out: Line[] = [];
  for (let i = 0; out.length < lines.length; i++) groups.forEach((g) => { if (g[i]) out.push(g[i]); });
  return out;
}
/** the few lines the overview shows: mostly this level's, and always something from each level around it */
function pick(s: State, level: Level, skip: Set<string>, max: number): Line[] {
  const levels = [...chain(s, level)].reverse();
  const per = levels.map((l) => varied(linesOf(s, l).filter((x) => !skip.has(x.id))));
  const want = per.map((_, i) => (i === 0 ? Math.max(2, max - 2 * (levels.length - 1)) : 2));
  const out = per.map((p, i) => p.slice(0, want[i]));
  let left = max - out.reduce((n, x) => n + x.length, 0);
  for (let i = 0; i < per.length && left > 0; i++) { const more = per[i].slice(out[i].length, out[i].length + left); out[i].push(...more); left -= more.length; }
  return out.flat().slice(0, max);
}

/** how many lines the overview can show without scrolling, from the height of the window */
function useRoom(): number {
  const of = () => (window.innerHeight >= 880 ? 7 : window.innerHeight >= 790 ? 6 : window.innerHeight >= 700 ? 4 : 3);
  const [n, setN] = useState(of);
  useEffect(() => { const on = () => setN(of()); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  return n;
}

type Row = { id: string; name: string; icon: ReactNode; n: ReactNode; line: string; face?: ReactNode; run: () => void; level?: Level; off?: boolean };

function Overview({ level, go, onLevel, onOpenRender }: { level: Level; go: (to: Spot) => void; onLevel: (l: Level) => void; onOpenRender: (versionId: string, noteId?: string) => void }) {
  const s = useAppState();
  const key = levelKey(s, level);
  const c = ctxAt(s, level);
  const all = inMind(s, level);
  const lead = sentences(c.instructions).slice(0, 2);
  const skip = new Set(lead.map((_, i) => `${key}:i${i}`));
  const room = useRoom();
  const lines = useMemo(() => pick(s, level, skip, room), [s.context, key, room]); // eslint-disable-line react-hooks/exhaustive-deps
  const around = chain(s, level).slice(0, -1).reverse();
  const linkOf = (l: Line) => (sameLevel(l.level, level) ? (l.origin === 'feedback' ? 'feedback' : l.origin === 'talks' ? 'talks' : l.origin === 'files' ? 'files' : l.origin === 'integrations' ? 'integrations' : 'rules') : `lv:${levelKey(s, l.level)}`);

  const rows: Row[] = [
    ...sourcesAt(s, level).map((x): Row => ({
      id: x.id, name: x.name, icon: <Icon name={x.icon} size={16} />, n: x.of ? <>{x.n}<em>/{x.of}</em></> : x.n, line: c.off?.includes(`src:${x.id}`) ? 'Not read here' : x.line,
      face: c.off?.includes(`src:${x.id}`) ? undefined : <Face level={level} src={x} />, off: !!c.off?.includes(`src:${x.id}`),
      run: () => go(x.id === 'rules' ? { tab: 'rules' } : x.id === 'integrations' ? { tab: 'integrations' } : { tab: 'sources', at: x.id }),
    })),
    ...around.map((l): Row => ({
      id: `lv:${levelKey(s, l)}`, name: levelWord(s, l), icon: <Icon name={levelIcon(l)} size={16} />, n: holds(s, l), level: l,
      line: linesOf(s, l)[0]?.text ?? 'Nothing kept yet', run: () => onLevel(l),
    })),
  ];

  /* the weave: a thread from each line to its source, measured after layout */
  const box = useRef<HTMLDivElement | null>(null);
  const [threads, setThreads] = useState<{ id: string; to: string; d: string }[]>([]);
  const [hot, setHot] = useState<{ line?: string; src?: string } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const draw = () => {
      const r = el.getBoundingClientRect();
      const wide = getComputedStyle(el).getPropertyValue('--weave').trim() === '1';
      if (!wide) { setThreads([]); return; }
      const out: { id: string; to: string; d: string }[] = [];
      el.querySelectorAll<HTMLElement>('[data-line]').forEach((a) => {
        const to = a.dataset.to!;
        const b = el.querySelector<HTMLElement>(`[data-src="${to}"]`);
        if (!b) return;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const x1 = ra.right - r.left + 10, y1 = ra.top - r.top + Math.min(ra.height / 2, 19);
        const x2 = rb.left - r.left - 10, y2 = rb.top - r.top + rb.height / 2;
        const dx = (x2 - x1) * 0.55;
        out.push({ id: a.dataset.line!, to, d: `M${x1.toFixed(1)} ${y1.toFixed(1)}C${(x1 + dx).toFixed(1)} ${y1.toFixed(1)} ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}` });
      });
      setThreads(out);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    const t = window.setTimeout(draw, 320); // once the fonts and the opening motion have settled
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, [key, lines.length, rows.length, lead.join('')]); // eslint-disable-line react-hooks/exhaustive-deps

  const lineOn = (l: Line) => !!hot && (hot.line === l.id || hot.src === linkOf(l));
  const srcOn = (id: string) => !!hot && (hot.src === id || (!!hot.line && lines.some((l) => l.id === hot.line && linkOf(l) === id)));
  const missing = gaps(s, level);
  const fresh = (at?: string) => !!at && Date.now() - new Date(at).getTime() < 26 * 3600_000;

  return (
    <div className="bn-ov" ref={box} data-hot={hot ? 'true' : undefined}>
      <svg className="bn-weave" aria-hidden="true">
        {threads.map((t) => <path key={t.id} d={t.d} data-on={hot && (hot.line === t.id || hot.src === t.to) ? 'true' : undefined} />)}
      </svg>
      <section className="bn-mind" aria-label="In mind">
        <h3 className="label">In mind<span>{all.length}</span></h3>
        {lead.length ? (
          <button type="button" className="bn-lead" onClick={() => go({ tab: 'rules' })} data-line={`${key}:lead`} data-to="rules" onPointerEnter={() => setHot({ src: 'rules' })} onPointerLeave={() => setHot(null)}>{lead.join(' ')}</button>
        ) : (
          <button type="button" className="bn-lead is-empty" onClick={() => go({ tab: 'rules', at: 'write' })}>{level.kind === 'org' ? 'Say how everything here should be made' : level.kind === 'folder' ? 'Say how everything in this folder should be made' : 'Say how this should be made'}</button>
        )}
        <ul className="bn-lines">
          {lines.map((l) => {
            const to = linkOf(l);
            const outer = !sameLevel(l.level, level);
            const v = l.entry?.versionId ? sel.version(s, l.entry.versionId) : undefined;
            return (
              <li key={l.id}>
                <button
                  type="button" className="bn-line" data-line={l.id} data-to={to} data-on={lineOn(l) || undefined} data-outer={outer || undefined}
                  onPointerEnter={() => setHot({ line: l.id })} onPointerLeave={() => setHot(null)} onFocus={() => setHot({ line: l.id })} onBlur={() => setHot(null)}
                  onClick={() => (v && l.entry ? onOpenRender(v.id, l.entry.noteId) : outer ? onLevel(l.level) : go({ tab: l.origin === 'rules' ? 'rules' : 'memory', at: l.entry?.id }))}
                >
                  <span className="bn-mark" data-new={fresh(l.at) || undefined} data-tip={fresh(l.at) ? `Learned ${fmtAgo(l.at!)}` : undefined}><Icon name={outer ? levelIcon(l.level) : ORIGIN[l.origin].icon} size={15} /></span>
                  <span className="bn-line-t">{l.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {all.length > lines.length + lead.length ? <button type="button" className="bn-more" onClick={() => go({ tab: 'memory' })}>{all.length - lines.length - lead.length} more<Icon name="arrowRight" size={14} /></button> : null}
        {missing.length ? (
          <div className="bn-gaps">
            <h3 className="label">Not known yet</h3>
            <ul>
              {missing.map((g) => (
                <li key={g.id}>
                  <span className="bn-mark is-gap" aria-hidden="true" />
                  <span className="bn-gap-t">{g.text}</span>
                  <button type="button" className="bn-gap-b" onClick={() => go(g.to)}>{g.int ? <IntegrationMark id={g.int} size={15} /> : null}{g.act}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
      <section className="bn-from" aria-label="Drawn from">
        <h3 className="label">Drawn from</h3>
        <ul className="bn-srcs">
          {rows.map((r, i) => (
            <li key={r.id} className={r.level && !rows[i - 1]?.level ? 'is-first-level' : undefined}>
              <button
                type="button" className="bn-src" data-src={r.id} data-on={srcOn(r.id) || undefined} data-level={r.level ? 'true' : undefined} data-off={r.off || undefined} onClick={r.run}
                onPointerEnter={() => setHot({ src: r.id })} onPointerLeave={() => setHot(null)} onFocus={() => setHot({ src: r.id })} onBlur={() => setHot(null)}
              >
                <span className="bn-src-i">{r.icon}</span>
                <span className="bn-src-n">{r.name}</span>
                <b>{r.n}</b>
                <span className="bn-src-l ellipsis">{r.line}</span>
                {r.face ? <span className="bn-face">{r.face}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {level.kind !== 'project' ? <Inside level={level} onLevel={onLevel} /> : null}
    </div>
  );
}

/** What this level holds inside it, in the same shells as the scope: a folder with its projects, each with what it
    knows. One press goes in. */
function Inside({ level, onLevel }: { level: Level; onLevel: (l: Level) => void }) {
  const s = useAppState();
  const groups = level.kind === 'org'
    ? sel.folders(s).map((f) => ({ l: { kind: 'folder', id: f.id } as Level, name: f.name, inside: folderProjects(s, f.id) }))
    : level.kind === 'folder' ? folderProjects(s, level.id).map((p) => ({ l: { kind: 'project', id: p.id } as Level, name: p.title, inside: [] as ReturnType<typeof folderProjects> })) : [];
  if (!groups.length) return null;
  return (
    <section className="bn-inside" aria-label="Inside">
      <h3 className="label">Inside<span>{groups.length}</span></h3>
      <div className="bn-map">
        {groups.map((g) => (
          <span key={levelKey(s, g.l)} className="bn-lv" data-in="true" data-kind={g.l.kind}>
            <button type="button" className="bn-lv-b" onClick={() => onLevel(g.l)}>
              <Icon name={levelIcon(g.l)} size={14} /><span className="ellipsis">{g.name}</span><i>{holds(s, g.l)}</i>
            </button>
            {g.inside.slice(0, 3).map((p) => (
              <span key={p.id} className="bn-lv" data-kind="project">
                <button type="button" className="bn-lv-b" onClick={() => onLevel({ kind: 'project', id: p.id })}><span className="ellipsis">{p.title}</span><i>{holds(s, { kind: 'project', id: p.id })}</i></button>
              </span>
            ))}
            {g.inside.length > 3 ? <button type="button" className="bn-lv-b bn-lv-more" onClick={() => onLevel(g.l)}>+{g.inside.length - 3}</button> : null}
          </span>
        ))}
      </div>
    </section>
  );
}

/** the face of a source: a few of the things in it, small */
function Face({ level, src }: { level: Level; src: Source }) {
  const s = useAppState();
  const p = level.kind === 'project' ? sel.project(s, level.id) : undefined;
  const thumbs = (urls: (string | undefined)[]) => {
    const u = urls.filter((x): x is string => !!x).slice(0, 3);
    return u.length ? <span className="bn-thumbs">{u.map((x, i) => <img key={i} src={x} alt="" loading="lazy" decoding="async" />)}</span> : null;
  };
  if (src.id === 'feedback' && p) {
    const ids = [...new Set(projectNotes(s, p).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((n) => n.authorId))].slice(0, 3);
    return ids.length ? <span className="avs">{ids.map((id) => <Avatar key={id} person={sel.person(s, id)} size="xs" />)}</span> : null;
  }
  if (src.id === 'renders' && p) return thumbs(sel.versions(s, p.id).slice(-3).reverse().map((v) => v.poster));
  if (src.id === 'refs') return thumbs(refsAt(s, level).map((r) => r.image));
  if (src.id === 'library') return thumbs((p ? usedThings(s, p) : brandThings(s)).map((i) => i.images[0]));
  if (src.id === 'projects' && level.kind === 'folder') return thumbs(folderProjects(s, level.id).map((x) => x.poster));
  if (src.id === 'team') return <span className="avs">{team(s).slice(0, 4).map((x) => <Avatar key={x.id} person={x} size="xs" />)}</span>;
  if (src.id === 'files') { const f = filesAt(s, level); return f.length ? <span className="bn-exts">{f.slice(0, 2).map((x) => <i key={x.id}>{x.ext}</i>)}</span> : null; }
  if (src.id === 'integrations') {
    const key = level.kind === 'org' ? null : levelKey(s, level);
    const on = INTEGRATIONS.filter((i) => isOnAt(s, i.id, key));
    const show = on.length ? on : INTEGRATIONS.slice(0, 4);
    return <span className={`bn-ints${on.length ? '' : ' is-off'}`}>{show.slice(0, 4).map((i) => <IntegrationMark key={i.id} id={i.id} size={15} />)}</span>;
  }
  return null;
}

/** what is not known yet, and the press that would change it (never more than three) */
function gaps(s: State, level: Level): { id: string; text: string; act: string; to: Spot; int?: IntegrationId }[] {
  const out: { id: string; text: string; act: string; to: Spot; int?: IntegrationId }[] = [];
  const c = ctxAt(s, level);
  if (!c.instructions.trim()) out.push({ id: 'rules', text: level.kind === 'org' ? 'How everything here should be made' : 'How this should be made', act: 'Write it', to: { tab: 'rules', at: 'write' } });
  if (!isConnected(s, 'meta') && !isConnected(s, 'tiktok')) out.push({ id: 'ads', text: 'How the videos do once they run', act: 'Connect Meta Ads', to: { tab: 'integrations', at: 'meta' }, int: 'meta' });
  if (level.kind !== 'org' && !isConnected(s, 'whatsapp')) out.push({ id: 'wa', text: 'What clients say outside the review link', act: 'Connect WhatsApp', to: { tab: 'integrations', at: 'whatsapp' }, int: 'whatsapp' });
  if (level.kind === 'org' && !isConnected(s, 'github')) out.push({ id: 'gh', text: 'What the product is shipping next', act: 'Connect GitHub', to: { tab: 'integrations', at: 'github' }, int: 'github' });
  if (!filesAt(s, level).length && level.kind !== 'project') out.push({ id: 'files', text: 'The brand in writing', act: 'Add a document', to: { tab: 'sources', at: 'files' } });
  return out.slice(0, 3);
}

/* ====================================================================================================
   Search: anything it knows, at any level around this one
   ==================================================================================================== */
function mark(text: string, q: string): ReactNode {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  const from = Math.max(0, i - 60);
  return <>{from > 0 ? '…' : ''}{text.slice(from, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length, i + q.length + 120)}{text.length > i + q.length + 120 ? '…' : ''}</>;
}
function Found({ level, q, go, onLevel, onOpenRender }: { level: Level; q: string; go: (to: Spot) => void; onLevel: (l: Level) => void; onOpenRender: (versionId: string, noteId?: string) => void }) {
  const s = useAppState();
  const has = (t?: string) => !!t && t.toLowerCase().includes(q.toLowerCase());
  const lines = inMind(s, level).filter((l) => has(l.text));
  const p = level.kind === 'project' ? sel.project(s, level.id) : undefined;
  const kept = new Set(lines.map((l) => l.entry?.noteId).filter(Boolean));
  const notes = p ? projectNotes(s, p).filter((n) => has(n.body) && !kept.has(n.id)).slice(0, 6) : [];
  const talks = p ? projectTalks(s, p).flatMap((t) => sel.avaThread(s, t.key).filter((m) => has(m.text)).slice(0, 2).map((m) => ({ t, m }))).slice(0, 4) : [];
  const levels = chain(s, level);
  const files = levels.flatMap((l) => filesAt(s, l).filter((f) => has(f.name) || has(f.about)).map((f) => ({ l, f })));
  const refs = levels.flatMap((l) => refsAt(s, l).filter((r) => has(r.name)).map((r) => ({ l, r })));
  const ints = INTEGRATIONS.filter((i) => has(i.name) || has(i.gives) || has(i.kind));
  const n = lines.length + notes.length + talks.length + files.length + refs.length + ints.length;
  if (!n) return <div className="bn-none">Nothing known about “{q}”</div>;
  const where = (l: Level) => (sameLevel(l, level) ? null : <em className="bn-where"><Icon name={levelIcon(l)} size={12} />{levelWord(s, l)}</em>);
  return (
    <div className="bn-found">
      {lines.length ? (
        <section>
          <h3 className="label">In mind<span>{lines.length}</span></h3>
          <ul className="bn-lines">
            {lines.map((l) => (
              <li key={l.id}>
                <button type="button" className="bn-line" onClick={() => (sameLevel(l.level, level) ? go({ tab: l.origin === 'rules' ? 'rules' : 'memory', at: l.entry?.id }) : onLevel(l.level))}>
                  <span className="bn-mark"><Icon name={ORIGIN[l.origin].icon} size={15} /></span>
                  <span className="bn-line-t">{mark(l.text, q)}</span>
                  {where(l.level)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {notes.length ? (
        <section>
          <h3 className="label">Comments<span>{notes.length}</span></h3>
          <ul className="bn-lines">
            {notes.map((nt) => (
              <li key={nt.id}>
                <button type="button" className="bn-line" onClick={() => (nt.versionId ? onOpenRender(nt.versionId, nt.id) : go({ tab: 'sources', at: 'feedback' }))}>
                  <span className="bn-mark"><Avatar person={sel.person(s, nt.authorId)} size="xs" /></span>
                  <span className="bn-line-t">{mark(nt.body, q)}</span>
                  <em className="bn-where">{fmtAgo(nt.createdAt)}</em>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {talks.length ? (
        <section>
          <h3 className="label">Conversations<span>{talks.length}</span></h3>
          <ul className="bn-lines">
            {talks.map(({ t, m }) => (
              <li key={m.id}>
                <button type="button" className="bn-line" onClick={() => go({ tab: 'sources', at: 'talks' })}>
                  <span className="bn-mark"><Icon name="chat" size={15} /></span>
                  <span className="bn-line-t">{mark(m.text, q)}</span>
                  <em className="bn-where">{fmtAgo(m.createdAt)}</em>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {files.length || refs.length ? (
        <section>
          <h3 className="label">Documents and references<span>{files.length + refs.length}</span></h3>
          <ul className="bn-lines">
            {files.map(({ l, f }) => (
              <li key={f.id}><button type="button" className="bn-line" onClick={() => (sameLevel(l, level) ? go({ tab: 'sources', at: 'files' }) : onLevel(l))}><span className="bn-mark"><Icon name="doc" size={15} /></span><span className="bn-line-t">{mark(f.name, q)}</span>{where(l)}</button></li>
            ))}
            {refs.map(({ l, r }) => (
              <li key={r.key}><button type="button" className="bn-line" onClick={() => (sameLevel(l, level) ? go({ tab: 'sources', at: 'refs' }) : onLevel(l))}><span className="bn-mark"><Icon name={r.icon} size={15} /></span><span className="bn-line-t">{mark(r.name, q)}</span>{where(l)}</button></li>
            ))}
          </ul>
        </section>
      ) : null}
      {ints.length ? (
        <section>
          <h3 className="label">Integrations<span>{ints.length}</span></h3>
          <ul className="bn-lines">
            {ints.map((i) => (
              <li key={i.id}><button type="button" className="bn-line" onClick={() => go({ tab: 'integrations', at: i.id })}><span className="bn-mark"><IntegrationMark id={i.id} size={16} /></span><span className="bn-line-t">{mark(`${i.name}: ${i.gives}`, q)}</span><em className="bn-where">{isConnected(s, i.id) ? 'Connected' : 'Not connected'}</em></button></li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
