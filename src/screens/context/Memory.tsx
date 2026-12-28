/* Memory: what AVA knows at a level, and what feeds it.

   People open it to see whether AVA knows them before they trust it with something, to find where something it did
   came from, to teach it, to give it a file or connect a place it should read. So the first glance is one object and
   five plain words:
   - the dial is everything AVA knows here: six areas around it, one sentence in its middle. The pointer over the
     ring reads what is known there; a press opens that area (its rules first, then what was learned);
   - under it, what feeds Memory, by the names people look for: Rules, Your work, Files, Integrations, References,
     each showing its own things. One press opens any of them, and that is where a file is added, a place is
     connected, a rule is written;
   - the field at the foot is AVA: a question is answered here, and the dial lights what the answer drew on. A
     sentence that is not a question is something to remember.
   Once something is open, the dial stands small beside it: it says where one is, and takes one back. */
import { useEffect, useMemo, useRef, useState, type DragEvent as RDragEvent, type FormEvent, type ReactNode } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { INTEGRATIONS, integration, isConnected, placesOf } from '@/data/integrations';
import { factsAt, isIntegration, type Fact, type FactOrigin } from '@/data/knowledge';
import { changesAt, dayKey, dayLabel, type Change } from '@/data/history';
import { area as areaById, areaOf, AREAS, dial, isRule, narrow, ranked, referencesAt, WORK, type AreaId, type Narrow } from '@/data/memory';
import { navigate, routes } from '@/app/router';
import { Chat } from '@/ava/Chat';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { toast } from '@/ui/toast';
import { ChangeRow, D, G, KINDS, num, originName } from './kit';
import { docsAt, DocCover, IntegrationPane, type Reading, type SourceDoc } from './Sources';
import { Statement } from './Statement';
import { Dial } from './Dial';
import { chain, levelKey, levelName, sameLevel, type Level } from './model';
import './brain.css';
import './memory.css';

export type MemoryView =
  | { k: 'essence' }
  /** every line, narrowed by what was asked for */
  | ({ k: 'list' } & Narrow)
  | { k: 'rules' }
  | { k: 'work' }
  | { k: 'files' }
  | { k: 'integrations'; int?: IntegrationId }
  | { k: 'references' }
  | { k: 'history' };
export interface MemoryProps {
  /** the deepest level the page was opened at: the path shows the whole way down to it */
  home: Level;
  level: Level;
  onLevel: (l: Level) => void;
  onClose?: () => void;
  page?: boolean;
  start?: MemoryView;
}

const DAY = 86_400_000;
const sizeText = (bytes: number) => (bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
/** what reading a document leaves behind: what it is, and the lines kept from it */
function learnFrom(name: string): { about: string; lines: string[] } {
  const n = name.toLowerCase();
  if (/brand|guideline|style|identity/.test(n)) return { about: 'Brand rules', lines: ['Headlines are set in sentence case, never in capitals.', 'The logo keeps clear space equal to its own height on every side.', 'Deep green leads the palette, with off-white behind text.', 'Photography shows real families at home, never stock pictures.'] };
  if (/legal|claim|terms|compliance|disclaimer/.test(n)) return { about: 'Legal wording', lines: ['A price always carries "plus tax" under it, at the same size.', 'Savings are said in dollars, never as a percentage alone.', 'No testimonial runs without written consent on file.'] };
  if (/script|brief|treatment|outline/.test(n)) return { about: 'A brief', lines: ['The video opens on a question, not on the logo.', 'It runs 45 to 60 seconds.', 'It ends on the app, held for three seconds.', 'It speaks to parents of teens.'] };
  if (/shot|storyboard/.test(n)) return { about: 'A shot list', lines: ['The opening is a close-up of hands on a phone.', 'Every scene holds for at least two seconds.', 'The product is on screen by second six.'] };
  return { about: 'A reference', lines: ['Deliver in 9:16 first, then 1:1.', 'Captions stay above the lower third.', 'Music sits well under the voice.'] };
}

export function Memory({ home, level, onLevel, onClose, page, start }: MemoryProps) {
  const s = useAppState();
  const key = levelKey(s, level);
  const studio = s.viewer.role === 'studio';
  const [view, setView] = useState<MemoryView>(start ?? { k: 'essence' });
  /** the one line that stands open, and the line a press on the dial asked for */
  const [open, setOpen] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  /** the conversation started from this page */
  const [talk, setTalk] = useState<string | null>(null);
  const [cap, setCap] = useState(40);
  const [reading, setReading] = useState<Reading[]>([]);
  const [dropping, setDropping] = useState(false);
  /** the source the pointer is on: its marks light on the dial */
  const [from, setFrom] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);

  const all = useMemo(() => factsAt(s, level), [s, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ring = useMemo(() => dial(s, level, all), [s, key, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => (view.k === 'history' ? changesAt(s, level, all) : []), [s, key, all, view.k]); // eslint-disable-line react-hooks/exhaustive-deps
  const docs = useMemo(() => docsAt(s, level, all), [s, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const refs = useMemo(() => referencesAt(s, level), [s.library, s.libraries, s.projects, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const written = useMemo(() => ranked(s, level, all.filter(isRule)), [s, key, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const work = useMemo(() => all.filter((f) => WORK.includes(f.origin)), [all]);
  const connected = INTEGRATIONS.filter((i) => isConnected(s, i.id));

  const top = () => root.current?.querySelector('.av-scroll')?.scrollTo({ top: 0 });
  const show = (v: MemoryView, at?: string) => { setTalk(null); setView(v); setOpen(at ?? null); setFocus(at ?? null); setCap(40); setFrom(null); requestAnimationFrame(top); };
  const rest = () => show({ k: 'essence' });
  /* another level starts at rest (told by the key itself: an effect can run twice for one mount) */
  const lastKey = useRef(key);
  useEffect(() => { if (lastKey.current === key) return; lastKey.current = key; setOpen(null); setFocus(null); setView({ k: 'essence' }); setTalk(null); }, [key]);
  /* Escape puts the nearest thing away first: the open line, the conversation, what is open; the window closes from rest */
  const deep = !!open || view.k !== 'essence' || !!talk;
  useEffect(() => {
    if (!deep) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.menu')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el as HTMLTextAreaElement).value) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (open) setOpen(null); else if (talk) setTalk(null); else rest();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [deep, open, talk, view.k]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- what AVA's last answer drew on: those marks light on the dial ---------- */
  const msgs = talk ? sel.avaThread(s, talk) : [];
  const lastPart = [...msgs].reverse().find((m) => m.role === 'ava' && m.parts?.some((x) => x.k === 'memory'))?.parts?.find((x) => x.k === 'memory');
  const lit = useMemo(() => {
    if (!lastPart || lastPart.k !== 'memory') return null;
    const ids = new Set(lastPart.items.filter((i) => !i.gone).map((i) => i.id));
    if (lastPart.more?.to) {
      try {
        const q = new URL(lastPart.more.to, 'http://x').searchParams;
        const area = q.get('area');
        const days = Number(q.get('days'));
        narrow(s, all, { area: AREAS.some((a) => a.id === area) ? (area as AreaId) : undefined, q: q.get('q') ?? undefined, from: q.get('from') ?? undefined, who: q.get('who') ?? undefined, days: days > 0 ? days : undefined, doc: q.get('doc') ?? undefined, written: q.get('written') === 'true' || undefined }).forEach((f) => ids.add(f.id));
      } catch { /* a link that is not an address lights nothing more */ }
    }
    return ids;
  }, [lastPart, all]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- documents: dropped anywhere, read page by page, kept as lines ---------- */
  const give = (files: { name: string; size: number }[]) => {
    if (!files.length || !studio) return;
    const fresh = files.map((f): Reading => {
      const pages = Math.max(2, Math.min(64, Math.round(f.size / 160_000) || 6));
      return { id: actions.addContextFile(key, { name: f.name, size: sizeText(f.size), pages }), key, name: f.name, pages, page: 0 };
    });
    setReading((r) => [...r, ...fresh]);
    if (view.k !== 'files') show({ k: 'files' });
  };
  const finish = (r: Reading) => {
    const { about, lines } = learnFrom(r.name);
    actions.readContextFile(r.key, r.id, about, lines);
    toast(`${lines.length} things learned from ${r.name}`, { action: { label: 'Show', run: () => show({ k: 'list', doc: r.name }) } });
  };
  const busy = reading.length > 0;
  useEffect(() => {
    if (!busy) return;
    const id = window.setInterval(() => setReading((cur) => cur.map((r) => ({ ...r, page: Math.min(r.pages, r.page + Math.max(1, Math.ceil(r.pages / 10))) }))), 170);
    return () => window.clearInterval(id);
  }, [busy]);
  useEffect(() => {
    const done = reading.filter((r) => r.page >= r.pages);
    if (!done.length) return;
    done.forEach(finish);
    setReading((cur) => cur.filter((r) => r.page < r.pages));
  }, [reading]); // eslint-disable-line react-hooks/exhaustive-deps
  // a page left while a document is being read still keeps what it holds
  const left = useRef(reading);
  left.current = reading;
  useEffect(() => () => { left.current.forEach((r) => { const { about, lines } = learnFrom(r.name); actions.readContextFile(r.key, r.id, about, lines); }); }, []);
  const removeDoc = (d: SourceDoc) => {
    if (d.file) {
      const out = actions.removeContextFile(d.key, d.id);
      if (out) toast(`Removed ${d.name}`, { action: { label: 'Undo', run: () => actions.restoreContextFile(d.key, out) } });
      return;
    }
    const what = `doc:${d.key}:${d.name}`;
    const orgKey = sel.orgKey(s);
    actions.toggleContextOff(orgKey, what, true);
    actions.noteContext({ kind: 'forgot', key: d.key, name: d.name, n: d.n, entryId: what });
    toast(`Removed ${d.name}`, { action: { label: 'Undo', run: () => { actions.toggleContextOff(orgKey, what, false); actions.unnoteContext('forgot', what); } } });
  };
  const hasFiles = (e: RDragEvent) => [...e.dataTransfer.types].includes('Files');
  const depth = useRef(0);

  /* ---------- the record: put a change back ---------- */
  const restore = (c: Change) => {
    const orgKey = sel.orgKey(s);
    if (c.kind === 'changed' && c.before) { actions.restoreLine(c.key, c.before); toast('Restored'); }
    else if (c.kind === 'removed' && c.text) {
      if (c.live?.entryId?.startsWith('k_')) { actions.toggleContextOff(orgKey, `k:${c.live.entryId}`, false); actions.noteContext({ kind: 'restored', key: c.key, text: c.text, entryId: c.live.entryId }); }
      else actions.restoreLine(c.key, c.text);
      toast('Restored');
    } else if (c.kind === 'disconnected' && c.integration) { actions.connect(c.integration, integration(c.integration).account); toast(`${integration(c.integration).name} connected`); }
    actions.toggleContextOff(orgKey, `rs:${c.id}`, true);
  };

  /* ---------- a rule, written where the rules are ---------- */
  const [rule, setRule] = useState('');
  const addRule = (e: FormEvent) => {
    e.preventDefault();
    const text = rule.trim().replace(/\s+/g, ' ');
    if (!text) return;
    const id = actions.addContext(key, { text: /[.!?]$/.test(text) ? text : `${text}.`, source: 'you' });
    setRule('');
    if (id) toast('Added', { action: { label: 'Undo', run: () => actions.removeContext(key, id) } });
  };

  /* ---------- the path: where this is, then what is open inside ---------- */
  const way = chain(s, home);
  const talkTitle = talk ? sel.talk(s, talk)?.title : undefined;
  const NAMES: Record<string, string> = { rules: 'Rules', work: 'Your work', files: 'Files', references: 'References', history: 'History' };
  const sub = talk ? talkTitle ?? 'New chat'
    : view.k === 'integrations' ? (view.int ? integration(view.int).name : 'Integrations')
    : view.k === 'list' ? (view.area ? areaById(view.area).name : view.doc ?? 'Everything')
    : NAMES[view.k] ?? null;
  const name = (l: Level) => levelName(s, l);
  const where = level.kind === 'org' ? 'everything' : name(level);
  const mode = view.k === 'essence' && !talk ? 'rest' : 'open';
  /* the levels inside this one: an organization's folders and loose projects, a folder's projects */
  const inside = useMemo(() => {
    if (!page || level.kind === 'project') return [];
    const mine = s.projects.filter((p) => p.workspaceId === s.workspaceId);
    if (level.kind === 'folder') return mine.filter((p) => p.folderId === level.id).map((p) => ({ label: p.title, onSelect: () => onLevel({ kind: 'project', id: p.id }) }));
    const folders = s.folders.filter((f) => f.workspaceId === s.workspaceId);
    const loose = mine.filter((p) => !p.folderId).slice(0, 12);
    return [
      ...(folders.length ? [{ header: 'Folders' }, ...folders.map((f) => ({ label: f.name, icon: 'folder' as IconName, onSelect: () => onLevel({ kind: 'folder' as const, id: f.id }) }))] : []),
      ...(loose.length ? [{ header: 'Projects' }, ...loose.map((p) => ({ label: p.title, onSelect: () => onLevel({ kind: 'project' as const, id: p.id }) }))] : []),
    ];
  }, [s.projects, s.folders, key, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const line = (f: Fact, lead?: boolean) => (
    <Statement key={f.id} f={f} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} onMoved={setOpen} all={all} lead={lead} />
  );

  let surface: ReactNode;
  if (view.k === 'essence') {
    const people = [...new Set(work.filter((f) => f.src.who).map((f) => f.src.who!))].slice(0, 3);
    const faces = refs.map((i) => i.images[0]).filter((x): x is string => !!x).slice(0, 4);
    surface = (
      <nav className="mem-dock" aria-label="What feeds Memory" onPointerLeave={() => setFrom(null)}>
        <button type="button" data-k="rules" onClick={() => show({ k: 'rules' })} onPointerEnter={() => setFrom(['written'])}>
          <span className="mem-o"><i className="mem-o-n">{num(written.length)}</i></span>
          <b>Rules</b>
        </button>
        <button type="button" data-k="work" onClick={() => show({ k: 'work' })} onPointerEnter={() => setFrom(WORK)}>
          <span className="mem-o is-who">{people.length ? people.map((id) => <Avatar key={id} person={sel.person(s, id)} />) : <i className="mem-o-n">{num(work.length)}</i>}</span>
          <b>Your work</b>
        </button>
        <button type="button" data-k="files" onClick={() => show({ k: 'files' })} onPointerEnter={() => setFrom(['docs'])}>
          <span className="mem-o">{docs.length ? docs.slice(0, 3).map((d) => <i key={d.id} className="mem-o-doc" />) : <i className="mem-o-add"><Icon name={'plus' as IconName} size={15} /></i>}</span>
          <b>Files{docs.length ? <em>{num(docs.length)}</em> : null}</b>
        </button>
        <button type="button" data-k="integrations" onClick={() => show({ k: 'integrations' })} onPointerEnter={() => setFrom(connected.map((i) => i.id))}>
          <span className="mem-o">{connected.length ? connected.slice(0, 4).map((i) => <i key={i.id} className="mem-o-mk"><IntegrationMark id={i.id} size={16} /></i>) : <i className="mem-o-add"><Icon name={'plus' as IconName} size={15} /></i>}</span>
          <b>Integrations</b>
        </button>
        <button type="button" data-k="references" onClick={() => show({ k: 'references' })} onPointerEnter={() => setFrom(null)}>
          <span className="mem-o">{faces.length ? faces.map((src, i) => <img key={src + i} className="mem-o-th" src={src} alt="" draggable={false} />) : <i className="mem-o-add"><Icon name={'plus' as IconName} size={15} /></i>}</span>
          <b>References{refs.length ? <em>{num(refs.length)}</em> : null}</b>
        </button>
      </nav>
    );
  } else if (view.k === 'list') {
    const found = narrow(s, all, view);
    const items = ranked(s, level, found);
    const drop = (k: keyof Narrow) => { const next = { ...view, [k]: undefined }; setView(next); setCap(40); };
    const chips: { k: keyof Narrow; label: string }[] = [
      ...(view.q ? [{ k: 'q' as const, label: `“${view.q}”` }] : []),
      ...(view.from ? [{ k: 'from' as const, label: view.from === 'feedback' ? 'Feedback' : view.from === 'campaigns' ? 'Campaigns' : originName(view.from as FactOrigin) }] : []),
      ...(view.written ? [{ k: 'written' as const, label: 'Rules' }] : []),
      ...(view.who ? [{ k: 'who' as const, label: view.who === 'client' ? 'Client' : sel.person(s, view.who).short }] : []),
      ...(view.days ? [{ k: 'days' as const, label: view.days >= 60 ? `Last ${Math.round(view.days / 30)} months` : view.days === 7 ? 'This week' : `Last ${view.days} days` }] : []),
      ...(view.doc && view.area ? [{ k: 'doc' as const, label: view.doc }] : []),
    ];
    /* an area on its own reads as two plain groups: what people wrote, then what AVA picked up */
    const plain = !!view.area && !chips.length;
    const asked = focus ? items.find((f) => f.id === focus) : undefined;
    const rules = plain ? items.filter(isRule) : [];
    const learned = (plain ? items.filter((f) => !isRule(f)) : items).filter((f) => f !== asked || !plain);
    const shown = learned.slice(0, cap);
    const groups = plain
      ? [
        ...(asked && !rules.includes(asked) ? [{ id: 'asked', name: '', items: [asked] }] : []),
        ...(rules.length ? [{ id: 'rules', name: 'Rules', items: rules }] : []),
        ...(shown.length ? [{ id: 'learned', name: 'Learned', items: shown.filter((f) => f !== asked) }] : []),
      ]
      : view.area ? [{ id: view.area as string, name: '', items: shown }]
      : AREAS.map((a) => ({ id: a.id as string, name: a.name, items: shown.filter((f) => areaOf(f) === a.id) })).filter((g) => g.items.length);
    surface = (
      <div className="mem-list">
        <header className="mem-sub">
          <h2>{view.area ? areaById(view.area).name : view.doc ?? 'Everything'}</h2>
          <span>{num(items.length)}</span>
          {chips.map((c) => <button key={c.k} type="button" className="mem-chip" onClick={() => drop(c.k)} aria-label={`Remove ${c.label}`}>{c.label}<Icon name={'close' as IconName} size={12} /></button>)}
        </header>
        {groups.map((g) => (
          <section key={g.id} className="mem-g" aria-label={g.name || undefined}>
            {g.name ? <h3>{g.name}<span>{num(g.id === 'rules' ? rules.length : g.id === 'learned' ? learned.length : g.items.length)}</span></h3> : null}
            {g.items.map((f) => line(f))}
          </section>
        ))}
        {!items.length ? <p className="mem-none">Nothing here.</p> : null}
        {learned.length > cap ? <button type="button" className="mem-all" onClick={() => setCap(cap + 80)}>{num(Math.min(80, learned.length - cap))} more</button> : null}
      </div>
    );
  } else if (view.k === 'rules') {
    const groups = AREAS.map((a) => ({ a, items: written.filter((f) => areaOf(f) === a.id) })).filter((g) => g.items.length);
    surface = (
      <div className="mem-list">
        <header className="mem-sub"><h2>Rules</h2><span>{num(written.length)}</span></header>
        {studio ? (
          <form className="mem-new" onSubmit={addRule}>
            <Icon name={'plus' as IconName} size={16} />
            <input value={rule} onChange={(e) => setRule(e.target.value)} placeholder={`A rule for ${where}`} aria-label="A new rule" autoComplete="off" spellCheck />
          </form>
        ) : null}
        {ring.head ? <section className="mem-g">{line(ring.head, true)}</section> : null}
        {groups.map((g) => (
          <section key={g.a.id} className="mem-g" aria-label={g.a.name}>
            <h3>{g.a.name}</h3>
            {g.items.filter((f) => f !== ring.head).map((f) => line(f))}
          </section>
        ))}
        {!written.length ? <p className="mem-none">No rules yet.</p> : null}
      </div>
    );
  } else if (view.k === 'work') {
    const kinds = KINDS.filter((k) => WORK.includes(k.id));
    surface = (
      <div className="mem-src">
        <header className="mem-sub"><h2>Your work</h2><span>{num(work.length)}</span></header>
        <section className="mem-g">
          {kinds.map((k) => {
            const mine = work.filter((f) => f.origin === k.id);
            const people = [...new Set(mine.filter((f) => f.src.who).map((f) => f.src.who!))].slice(0, 4);
            return (
              <button key={k.id} type="button" className="mem-s" disabled={!mine.length} onClick={() => show({ k: 'list', from: k.id })}>
                <span className="mem-s-m"><Icon name={k.icon} size={18} /></span>
                <b>{k.name}</b>
                <span className="mem-s-l mem-s-who">{people.map((id) => <Avatar key={id} person={sel.person(s, id)} size="xs" />)}</span>
                <em>{num(mine.length)}</em>
              </button>
            );
          })}
        </section>
      </div>
    );
  } else if (view.k === 'files') {
    const busyIds = new Set(reading.map((r) => r.id));
    const shownDocs = docs.filter((d) => !busyIds.has(d.id));
    surface = (
      <div className="mem-src">
        <header className="mem-sub"><h2>Files</h2><span>{num(docs.length)}</span>{studio ? <button type="button" className="mem-add" onClick={() => fileRef.current?.click()}><Icon name={'plus' as IconName} size={14} />Add a file</button> : null}</header>
        <section className="mem-g">
          {reading.map((r) => (
            <div key={r.id} className="mem-s is-reading"><span className="mem-s-m"><DocCover name={r.name} ext={(/\.([a-z0-9]{1,5})$/i.exec(r.name)?.[1] ?? 'file').toLowerCase()} reading={r.page / r.pages} /></span><b className="ellipsis">{r.name}</b><span className="mem-s-l">Reading page {Math.min(r.pages, r.page + 1)} of {r.pages}</span></div>
          ))}
          {shownDocs.slice(0, cap).map((d) => (
            <div key={d.id} className="mem-s is-doc">
              <button type="button" className="mem-s-b" onClick={() => show({ k: 'list', from: 'docs', doc: d.name })}>
                <span className="mem-s-m"><DocCover name={d.name} ext={d.ext} /></span>
                <b className="ellipsis">{d.name}</b>
                <span className="mem-s-l ellipsis">{[d.by ? sel.person(s, d.by).short : '', d.pages ? `${d.pages} pages` : ''].filter(Boolean).join(' · ')}</span>
                {d.key !== key ? <i className="mem-s-at ellipsis">{name(d.level)}</i> : null}
                <em>{num(d.n)}</em>
              </button>
              {studio ? <button type="button" className="ib sm mem-s-x" aria-label={`Remove ${d.name}`} data-tip="Remove" onClick={() => removeDoc(d)}><Icon name={'close' as IconName} size={14} /></button> : null}
            </div>
          ))}
          {!docs.length && !reading.length ? <p className="mem-none">No files yet.</p> : null}
        </section>
      </div>
    );
  } else if (view.k === 'integrations') {
    const others = INTEGRATIONS.filter((i) => !isConnected(s, i.id));
    const count = (o: FactOrigin) => all.filter((f) => f.origin === o).length;
    surface = view.int ? (
      <div className="mem-int">
        <IntegrationPane s={s} id={view.int} level={level} all={all} onList={(f) => show({ k: 'list', from: f.origin })} onUse={(refId) => { onClose?.(); navigate(`${routes.home()}?with=${encodeURIComponent(refId)}`); }} />
      </div>
    ) : (
      <div className="mem-src">
        <header className="mem-sub"><h2>Integrations</h2><span>{num(connected.length)}</span></header>
        {connected.length ? (
          <section className="mem-g" aria-label="Connected">
            {connected.map((i) => (
              <button key={i.id} type="button" className="mem-s" data-int={i.id} onClick={() => show({ k: 'integrations', int: i.id })}>
                <span className="mem-s-m"><IntegrationMark id={i.id} size={20} /></span>
                <b>{i.name}</b>
                <span className="mem-s-l ellipsis">{placesOf(s, i.id).slice(0, 3).join(', ')}</span>
                <em>{num(count(i.id))}</em>
              </button>
            ))}
          </section>
        ) : null}
        {others.length ? (
          <section className="mem-g" aria-label="Connect">
            <h3>Connect</h3>
            <div className="mem-more" role="group" aria-label="Connect">
              {others.map((i) => (
                <button key={i.id} type="button" data-int={i.id} onClick={() => show({ k: 'integrations', int: i.id })} aria-label={`Connect ${i.name}`}><IntegrationMark id={i.id} size={18} /><span>{i.name}</span></button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    );
  } else if (view.k === 'references') {
    surface = (
      <div className="mem-src">
        <header className="mem-sub"><h2>References</h2><span>{num(refs.length)}</span><button type="button" className="mem-add" onClick={() => { onClose?.(); navigate('/library/shelf'); }}>Open Library<Icon name={'arrowRight' as IconName} size={14} /></button></header>
        {refs.length ? (
          <div className="mem-refs">
            {refs.slice(0, cap).map((i) => (
              <button key={i.id} type="button" className="mem-ref" onClick={() => { onClose?.(); navigate(routes.libraryItem(i.id, i.libraryId)); }}>
                <span className="mem-ref-p">{i.images[0] ? <img src={i.images[0]} alt="" loading="lazy" draggable={false} /> : <Icon name={'sound' as IconName} size={20} />}</span>
                <b className="ellipsis">{i.name}</b>
                <span>{i.kind === 'brand' ? 'Brand' : i.kind.charAt(0).toUpperCase() + i.kind.slice(1)}</span>
              </button>
            ))}
          </div>
        ) : <p className="mem-none">No references yet.</p>}
        {refs.length > cap ? <button type="button" className="mem-all" onClick={() => setCap(cap + 40)}>{num(Math.min(40, refs.length - cap))} more</button> : null}
      </div>
    );
  } else {
    const days: { key: string; label: string; items: Change[] }[] = [];
    changes.slice(0, cap * 2).forEach((c) => {
      const k = dayKey(c.at);
      const d = days[days.length - 1];
      if (d && d.key === k) d.items.push(c); else days.push({ key: k, label: dayLabel(c.at), items: [c] });
    });
    const put = new Set(s.context?.[sel.orgKey(s)]?.off ?? []);
    surface = (
      <div className="mem-hist">
        <header className="mem-sub"><h2>History</h2></header>
        {days.map((d) => (
          <section key={d.key} className="mem-day" aria-label={d.label}>
            <h3>{d.label}</h3>
            {d.items.map((c) => {
              const can = studio && !put.has(`rs:${c.id}`) && ((c.kind === 'changed' && !!c.before) || (c.kind === 'removed' && !!c.text) || (c.kind === 'disconnected' && !!c.integration));
              return (
                <ChangeRow
                  key={c.id} s={s} c={c} here={key}
                  action={can ? <button type="button" className="ib sm" aria-label="Put it back" data-tip={c.kind === 'changed' ? 'Restore the previous wording' : 'Put it back'} onClick={() => restore(c)}><G d={D.back} /></button> : undefined}
                />
              );
            })}
          </section>
        ))}
        {!changes.length ? <p className="mem-none">Nothing has changed yet.</p> : null}
        {changes.length > cap * 2 ? <button type="button" className="mem-all" onClick={() => setCap(cap + 40)}>Earlier</button> : null}
      </div>
    );
  }

  const docked = mode === 'open';
  const dialTitle = talk ? name(level) : sub ?? name(level);
  const dialFrom = view.k === 'rules' ? ['written'] : view.k === 'work' ? WORK : view.k === 'files' ? ['docs'] : view.k === 'integrations' ? (view.int ? [view.int] : connected.map((i) => i.id))
    : view.k === 'list' && view.from && !view.area ? (view.from === 'feedback' ? ['comments', 'slack', 'discord', 'whatsapp'] : isIntegration(view.from as FactOrigin) || KINDS.some((k) => k.id === view.from) ? [view.from] : null)
    : from;

  return (
    <div
      ref={root} className={`mem${page ? ' mem--page' : ''}`} data-level={level.kind} data-view={talk ? 'talk' : view.k} data-mode={mode}
      onDragEnter={(e) => { if (hasFiles(e) && studio) { depth.current++; setDropping(true); } }}
      onDragOver={(e) => { if (hasFiles(e) && studio) e.preventDefault(); }}
      onDragLeave={(e) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setDropping(false); } }}
      onDrop={(e) => { if (!hasFiles(e) || !studio) return; e.preventDefault(); depth.current = 0; setDropping(false); give([...e.dataTransfer.files].map((f) => ({ name: f.name, size: f.size }))); }}
    >
      <header className="mem-h">
        <nav className="mem-path" aria-label="Memory">
          <button type="button" className="mem-title" onClick={() => { onLevel(home); rest(); }}>Memory</button>
          {way.map((l, i) => {
            const here = sameLevel(l, level) && !sub;
            return (
              <span key={levelKey(s, l)} className="mem-crumb">
                {i > 0 ? <i aria-hidden="true">/</i> : null}
                <button type="button" className={here ? 'is-on' : ''} aria-current={here ? 'true' : undefined} onClick={() => { if (sameLevel(l, level)) rest(); else onLevel(l); }}>{name(l)}</button>
              </span>
            );
          })}
          {inside.length && !sub ? (
            <Menu
              width={260} search={inside.length > 8}
              items={inside}
              trigger={(p) => <button type="button" className="mem-down" aria-label={level.kind === 'org' ? 'Open a folder or a project' : 'Open a project'} data-tip={level.kind === 'org' ? 'A folder or a project' : 'A project'} {...p}><Icon name={'chevronDown' as IconName} size={15} /></button>}
            />
          ) : null}
          {sub ? <span className="mem-crumb is-sub"><i aria-hidden="true">/</i><b className="is-on ellipsis">{sub}</b></span> : null}
        </nav>
        {onClose ? <button type="button" className="ib sm" aria-label="Close" data-tip="Close" onClick={onClose}><Icon name={'close' as IconName} /></button> : null}
      </header>
      <div className="mem-b talk-body">
        <div className="mem-dial">
          <Dial
            data={ring} docked={docked} area={view.k === 'list' && !talk ? view.area ?? null : null} title={dialTitle}
            lit={talk ? lit : null} from={talk ? null : dialFrom}
            onArea={(id, at) => show({ k: 'list', area: id }, at)} onRest={rest} onNew={() => show({ k: 'history' })}
          />
        </div>
        <Chat
          talkId={talk} place={{ kind: 'memory', key }} onTalk={setTalk}
          placeholder={studio ? 'Ask AVA, or teach it something' : 'Ask AVA what it knows'}
          start={() => (
            <div className="mem-surface" data-view={view.k}>
              {surface}
              {reading.length && view.k !== 'files' ? (
                <div className="mem-reading" role="status">
                  {reading.map((r) => <span key={r.id}><DocCover name={r.name} ext={(/\.([a-z0-9]{1,5})$/i.exec(r.name)?.[1] ?? 'file').toLowerCase()} reading={r.page / r.pages} /><b className="ellipsis">{r.name}</b><em>Reading page {Math.min(r.pages, r.page + 1)} of {r.pages}</em></span>)}
                </div>
              ) : null}
            </div>
          )}
        />
      </div>
      {dropping ? <div className="mem-drop" aria-hidden="true"><span><G d={D.drop} size={28} /><b>Drop to add it to {where}</b></span></div> : null}
      <input ref={fileRef} type="file" hidden multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.key,.txt,.md,.rtf,.csv,.pages" onChange={(e) => { give([...(e.target.files ?? [])].map((f) => ({ name: f.name, size: f.size }))); e.target.value = ''; }} />
    </div>
  );
}
