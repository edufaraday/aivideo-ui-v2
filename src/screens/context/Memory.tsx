/* Memory: what AVA knows at a level.

   People open it to check what AVA knows before they trust it with something, to put right a thing it got wrong, or
   to give it something new. So it is a place like Storage, and it works like one:
   - it opens on five rows in the words people look for: Rules, Knowledge, Files, References, Integrations. A row
     says what is in it now, and how much, and leads with a small picture made of its own things: how many rules,
     who taught AVA, the pages of the files, the references themselves, the marks of what is connected;
   - a row opens a page, and the path at the top left (Memory / Rules) is the way back, as in Storage. A line opens
     where it stands;
   - the field at the foot is AVA. Asking, teaching, forgetting, attaching and connecting are a sentence to it, so
     none of them needs a control of its own.
   The same list is the window a project or a folder opens. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type FormEvent, type ReactNode } from 'react';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { IntegrationId, LibraryKind } from '@/data/types';
import { INTEGRATIONS, integration, isConnected, placesOf } from '@/data/integrations';
import { factsAt, isIntegration, type Fact, type FactOrigin } from '@/data/knowledge';
import { changesAt, dayKey, dayLabel, type Change } from '@/data/history';
import { area as areaById, areaOf, AREAS, isRule, narrow, ranked, referencesAt, type Narrow } from '@/data/memory';
import { navigate, routes } from '@/app/router';
import { Chat } from '@/ava/Chat';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar, Menu, type MenuItem } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { toast } from '@/ui/toast';
import { ChangeRow, D, G, num, originName } from './kit';
import { docsAt, DocCover, IntegrationPane, type Reading, type SourceDoc } from './Sources';
import { Statement } from './Statement';
import { MakeSheet, startMaking, type Making } from '@/screens/library/parts';
import { foldersIn } from '@/screens/library/space';
import { chain, levelKey, levelName, sameLevel, type Level } from './model';
// the window a reference is made in is the Library's own, so are its styles
import '@/screens/library/library.css';
import '@/screens/library/front.css';
import './brain.css';
import './memory.css';

export type MemoryView =
  | { k: 'front' }
  | { k: 'rules' }
  /** what AVA learned, by subject */
  | { k: 'knowledge' }
  /** lines: one subject, what one file left, or what a question narrowed down to */
  | ({ k: 'list' } & Narrow)
  | { k: 'files' }
  | { k: 'references' }
  | { k: 'integrations'; int?: IntegrationId }
  | { k: 'history' };
export interface MemoryProps {
  /** the deepest level the window was opened at: its levels are the ones the window offers */
  home: Level;
  level: Level;
  onLevel: (l: Level) => void;
  onClose?: () => void;
  /** a page of its own: what is open is part of the address */
  page?: boolean;
  start?: MemoryView;
  onView?: (v: MemoryView) => void;
}

/** what is open, as an address of the page */
export function memoryHref(levelId: string | undefined, v: MemoryView): string {
  const q = new URLSearchParams();
  if (levelId) q.set('in', levelId);
  if (v.k === 'list') {
    q.set('view', 'list');
    if (v.area) q.set('area', v.area);
    if (v.q) q.set('q', v.q);
    if (v.from) q.set('from', v.from);
    if (v.who) q.set('who', v.who);
    if (v.doc) q.set('doc', v.doc);
    if (v.days) q.set('days', String(v.days));
    if (v.written) q.set('written', 'true');
  } else if (v.k === 'integrations') {
    q.set('view', 'integrations');
    if (v.int) q.set('at', v.int);
  } else if (v.k !== 'front') q.set('view', v.k);
  const t = q.toString();
  return t ? `/memory?${t}` : '/memory';
}

type Cat = 'rules' | 'knowledge' | 'files' | 'references' | 'integrations';
const CATS: { k: Cat; name: string }[] = [
  { k: 'rules', name: 'Rules' },
  { k: 'knowledge', name: 'Knowledge' },
  { k: 'files', name: 'Files' },
  { k: 'references', name: 'References' },
  { k: 'integrations', name: 'Integrations' },
];
/** the page a page stands in */
const above = (v: MemoryView): MemoryView =>
  v.k === 'list' ? (v.doc && !v.area ? { k: 'files' } : { k: 'knowledge' }) : v.k === 'integrations' && v.int ? { k: 'integrations' } : { k: 'front' };

const WEEK = 7 * 86_400_000;
const sizeText = (bytes: number) => (bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
/** what reading a document leaves behind: what it is, and the lines kept from it */
function learnFrom(name: string): { about: string; lines: string[] } {
  const n = name.toLowerCase();
  if (/brand|guideline|style|identity/.test(n)) return { about: 'Brand rules', lines: ['Headlines are set in sentence case, never in capitals.', 'The logo keeps clear space equal to its own height on every side.', 'Deep green leads the palette, with one warm accent at most.', 'Photography shows real families, never stock poses.'] };
  if (/legal|claim|terms|compliance|disclaimer/.test(n)) return { about: 'Legal wording', lines: ['A price always carries "plus tax" under it, at the same size.', 'Savings are said in dollars, never as a percentage alone.', 'No testimonial runs without a signed release.'] };
  if (/script|brief|treatment|outline/.test(n)) return { about: 'A brief', lines: ['The video opens on a question, not on the logo.', 'It runs 45 to 60 seconds.', 'It ends on the app, held for three seconds.', 'It speaks to parents of teens.'] };
  if (/shot|storyboard/.test(n)) return { about: 'A shot list', lines: ['The opening is a close-up of hands on a phone.', 'Every scene holds for at least two seconds.', 'The product is on screen by second six.'] };
  return { about: 'A reference', lines: ['Deliver in 9:16 first, then 1:1.', 'Captions stay above the lower third.', 'Music sits well under the voice.'] };
}

/* A row's picture is made of the row's own things, small and overlapping: a number, people, pages, the marks of
   what is connected, pictures. Nothing in it is drawn for decoration. */
type Bit = { k: 'n'; n: number } | { k: 'who'; id: string } | { k: 'doc' } | { k: 'mark'; id: IntegrationId } | { k: 'thumb'; src: string } | { k: 'add' };
const ADD: Bit[] = [{ k: 'add' }];

/** who a set of lines was learned from, the most recent teacher first; then what is connected, then documents */
function taughtBy(facts: Fact[], known: (id: string) => boolean, max = 3): Bit[] {
  const last = new Map<string, string>();
  for (const f of facts) {
    const k = f.src.who && known(f.src.who) ? `who:${f.src.who}` : isIntegration(f.origin) ? `mark:${f.origin}` : f.origin === 'docs' ? 'doc:' : '';
    if (k && f.at > (last.get(k) ?? '')) last.set(k, f.at);
  }
  const order = ['who', 'mark', 'doc'];
  const kind = (k: string) => k.slice(0, k.indexOf(':'));
  return [...last.entries()]
    .sort((a, b) => order.indexOf(kind(a[0])) - order.indexOf(kind(b[0])) || (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0))
    .slice(0, max)
    .map(([k]): Bit => { const id = k.slice(k.indexOf(':') + 1); return kind(k) === 'who' ? { k: 'who', id } : kind(k) === 'mark' ? { k: 'mark', id: id as IntegrationId } : { k: 'doc' }; });
}

function Row({ name, gist, n, fresh, pic, at, onOpen }: { name: string; gist: string; n?: number; fresh?: number; pic: ReactNode; at: number; onOpen: () => void }) {
  return (
    <button type="button" className="mem-row" onClick={onOpen} style={{ '--r': at } as CSSProperties}>
      {pic}
      <span className="mem-row-b"><b>{name}{n ? <i>{num(n)}</i> : null}</b><span className="ellipsis">{gist}</span></span>
      {fresh ? <em className="mem-row-new">{num(fresh)} new</em> : null}
      <Icon name="chevronRight" size={16} />
    </button>
  );
}

export function Memory({ home, level, onLevel, onClose, page, start, onView }: MemoryProps) {
  const s = useAppState();
  const key = levelKey(s, level);
  const studio = s.viewer.role === 'studio';
  const [view, setView] = useState<MemoryView>(start ?? { k: 'front' });
  /** the one line that stands open */
  const [open, setOpen] = useState<string | null>(null);
  /** the conversation started from this page */
  const [talk, setTalk] = useState<string | null>(null);
  const [cap, setCap] = useState(40);
  const [reading, setReading] = useState<Reading[]>([]);
  const [dropping, setDropping] = useState(false);
  /** a rule is being written where the rules are */
  const [adding, setAdding] = useState(false);
  const [rule, setRule] = useState('');
  /** "New, Rule" from another page: the line opens once the rules are on screen */
  const wantRule = useRef(false);
  /** a reference is being made: the Library's own window, over this one */
  const [making, setMaking] = useState<Making | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);

  const all = useMemo(() => factsAt(s, level), [s, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = Date.now();
  const fresh = (f: Fact) => !!f.at && now - Date.parse(f.at) < WEEK;
  const written = useMemo(() => ranked(s, level, all.filter(isRule)), [s, key, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const learned = useMemo(() => all.filter((f) => !isRule(f)), [all]);
  /** the level's own first sentence says what the level is: it leads its rules */
  const head = useMemo(() => all.find((f) => f.key === key && !!f.real && f.real.inst === 0 && !f.real.entryId), [all, key]);
  const subjects = useMemo(() => AREAS.map((a) => {
    const items = ranked(s, level, learned.filter((f) => a.topics.includes(f.topic)));
    return { a, items, lead: items.find((f) => f.topic !== 'Other') ?? items[0] };
  }).filter((x) => x.items.length), [s, key, learned]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => (view.k === 'history' ? changesAt(s, level, all) : []), [s, key, all, view.k]); // eslint-disable-line react-hooks/exhaustive-deps
  const docs = useMemo(() => docsAt(s, level, all), [s, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const refs = useMemo(() => referencesAt(s, level), [s.library, s.libraries, s.projects, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const connected = INTEGRATIONS.filter((i) => isConnected(s, i.id));

  const top = () => root.current?.querySelector('.av-scroll')?.scrollTo({ top: 0 });
  /** open a page. On a page of its own the address carries it, so Back in the browser is a way back too. */
  const show = (v: MemoryView) => {
    setTalk(null); setOpen(null); setCap(40); setAdding(false);
    if (onView) onView(v); else setView(v);
    requestAnimationFrame(top);
  };
  /* another level, or another address, starts where it says */
  const startKey = `${key}|${JSON.stringify(start ?? null)}`;
  const lastStart = useRef(startKey);
  useEffect(() => {
    if (lastStart.current === startKey) return;
    lastStart.current = startKey;
    setOpen(null); setTalk(null); setCap(40); setAdding(wantRule.current);
    wantRule.current = false;
    setView(start ?? { k: 'front' });
    requestAnimationFrame(top);
  }, [startKey]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Escape puts the nearest thing away first: the open line, the conversation, then one page up. The window closes
     from the first page. */
  const deep = !!open || view.k !== 'front' || !!talk || adding;
  useEffect(() => {
    if (!deep) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || making || document.querySelector('.menu')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el as HTMLTextAreaElement).value) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (open) setOpen(null); else if (adding) setAdding(false); else if (talk) setTalk(null); else show(above(view));
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [deep, open, talk, adding, view, making]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- files: dropped anywhere or picked, read page by page, kept as lines ---------- */
  const give = (files: { name: string; size: number }[]) => {
    if (!files.length || !studio) return;
    const next = files.map((f): Reading => {
      const pages = Math.max(2, Math.min(64, Math.round(f.size / 160_000) || 6));
      return { id: actions.addContextFile(key, { name: f.name, size: sizeText(f.size), pages }), key, name: f.name, pages, page: 0 };
    });
    setReading((r) => [...r, ...next]);
  };
  const finish = (r: Reading) => {
    const { about, lines } = learnFrom(r.name);
    actions.readContextFile(r.key, r.id, about, lines);
    toast(`${lines.length} things learned from ${r.name}`, { action: { label: 'Show', run: () => show({ k: 'list', from: 'docs', doc: r.name }) } });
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
  // a page left while a file is being read still keeps what it holds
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
  const addRule = (e: FormEvent) => {
    e.preventDefault();
    const text = rule.trim().replace(/\s+/g, ' ');
    if (!text) return;
    const id = actions.addContext(key, { text: /[.!?]$/.test(text) ? text : `${text}.`, source: 'you' });
    setRule('');
    if (id) toast('Added', { action: { label: 'Undo', run: () => actions.removeContext(key, id) } });
  };

  const name = (l: Level) => levelName(s, l);
  const where = level.kind === 'org' ? 'everything' : name(level);
  /* what the field is for, shown once the field is being written in: the questions and orders people bring here */
  const asks = [
    ...(level.kind === 'org' ? [] : ['What creative guidelines are currently influencing this project?']),
    'What have you learned from this client’s feedback over the last three months?',
    'Update our editing preferences based on the latest approved videos.',
    ...(level.kind === 'org' ? ['What information from our previous campaigns are you considering?'] : []),
  ];
  const leave = (to: string) => { onClose?.(); navigate(to); };

  /* ---------- whose memory: the organization, a folder, a project ---------- */
  const scope = useMemo((): MenuItem[] => {
    const at = (l: Level): MenuItem => ({ label: name(l), checked: sameLevel(l, level), onSelect: () => onLevel(l) });
    if (!page) return chain(s, home).map(at);
    const folders = s.folders.filter((f) => f.workspaceId === s.workspaceId);
    const mine = s.projects.filter((p) => p.workspaceId === s.workspaceId && sel.canSee(s, p));
    return [
      at({ kind: 'org' }),
      ...(folders.length ? [{ header: 'Folders' }, ...folders.map((f) => at({ kind: 'folder', id: f.id }))] : []),
      ...(mine.length ? [{ header: 'Projects' }, ...mine.map((p) => at({ kind: 'project', id: p.id }))] : []),
    ];
  }, [s.projects, s.folders, key, page, home]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- the path: Memory, then what is open inside ---------- */
  /* what a question narrowed the lines down to, said in the path's last name */
  const filters: string[] = view.k !== 'list' ? [] : [
    ...(view.q ? [`“${view.q}”`] : []),
    ...(view.from && !(view.from === 'docs' && view.doc) ? [view.from === 'feedback' ? 'Feedback' : view.from === 'campaigns' ? 'Campaigns' : originName(view.from as FactOrigin)] : []),
    ...(view.written ? ['Rules'] : []),
    ...(view.who ? [view.who === 'client' ? 'Client' : sel.person(s, view.who).short] : []),
    ...(view.days ? [view.days >= 60 ? `Last ${Math.round(view.days / 30)} months` : view.days === 7 ? 'This week' : `Last ${view.days} days`] : []),
    ...(view.doc && view.area ? [view.doc] : []),
  ];
  const catMenu = (on: Cat): MenuItem[] => CATS.map((c) => ({ label: c.name, checked: c.k === on, onSelect: () => show({ k: c.k }) }));
  const crumbs: { label: string; to?: MemoryView; menu?: MenuItem[] }[] = [];
  if (view.k === 'list') {
    if (view.doc && !view.area) crumbs.push({ label: 'Files', to: { k: 'files' } }, { label: view.doc });
    else {
      crumbs.push({ label: 'Knowledge', to: { k: 'knowledge' } });
      if (view.area && !filters.length) crumbs.push({ label: areaById(view.area).name, menu: subjects.map((x) => ({ label: x.a.name, checked: x.a.id === view.area, onSelect: () => show({ k: 'list', area: x.a.id }) })) });
      else crumbs.push({ label: [view.area ? areaById(view.area).name : '', ...filters].filter(Boolean).join(', ') || 'Everything' });
    }
  } else if (view.k === 'integrations') {
    if (view.int) crumbs.push({ label: 'Integrations', to: { k: 'integrations' } }, { label: integration(view.int).name, menu: connected.length > 1 && connected.some((i) => i.id === view.int) ? connected.map((i) => ({ label: i.name, checked: i.id === view.int, onSelect: () => show({ k: 'integrations', int: i.id }) })) : undefined });
    else crumbs.push({ label: 'Integrations', menu: catMenu('integrations') });
  } else if (view.k === 'history') crumbs.push({ label: 'History' });
  else if (view.k !== 'front') crumbs.push({ label: CATS.find((c) => c.k === view.k)!.name, menu: catMenu(view.k) });
  if (talk) {
    const last = crumbs[crumbs.length - 1];
    if (last) { last.to = view; last.menu = undefined; }
    crumbs.push({ label: sel.talk(s, talk)?.title ?? 'New chat' });
  }

  const line = (f: Fact) => (
    <Statement key={f.id} f={f} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} onMoved={setOpen} all={all} />
  );

  /* ---------- a row's picture ---------- */
  const pic = (bits: Bit[]) => (
    <span className="mem-o" aria-hidden="true" style={{ '--n': bits.length } as CSSProperties}>
      {bits.map((b, i) => {
        const st = { '--i': i } as CSSProperties;
        return b.k === 'n' ? <i key={i} className="mem-o-n" style={st}>{num(b.n)}</i>
          : b.k === 'who' ? <i key={i} className="mem-o-who" style={st}><Avatar person={sel.person(s, b.id)} /></i>
          : b.k === 'doc' ? <i key={i} className="mem-o-doc" style={st} />
          : b.k === 'mark' ? <i key={i} className="mem-o-mk" style={st}><IntegrationMark id={b.id} size={16} /></i>
          : b.k === 'thumb' ? <img key={i} className="mem-o-th" style={st} src={b.src} alt="" draggable={false} />
          : <i key={i} className="mem-o-add" style={st}><Icon name="plus" size={15} /></i>;
      })}
    </span>
  );
  const known = (id: string) => s.people.some((p) => p.id === id && p.id !== 'claude' && p.id !== 'ava');
  /** the people and things a set of lines came from; with none of them to show, how many lines there are */
  const from = (facts: Fact[]): Bit[] => { const bits = taughtBy(facts, known); return bits.length ? bits : facts.length ? [{ k: 'n', n: facts.length }] : ADD; };

  let surface: ReactNode;
  if (view.k === 'front') {
    const faces = refs.map((i) => i.images[0]).filter((x): x is string => !!x).slice(0, 4);
    const marks = connected.slice(0, 3);
    surface = (
      <nav className="mem-rows" aria-label="What AVA knows">
        <Row at={0} name="Rules" pic={pic(written.length ? [{ k: 'n', n: written.length }] : ADD)} fresh={written.filter(fresh).length} gist={(head ?? written[0])?.text ?? 'None yet'} onOpen={() => show({ k: 'rules' })} />
        <Row at={1} name="Knowledge" n={learned.length} pic={pic(from(learned))} fresh={learned.filter(fresh).length} gist={subjects.map((x) => x.a.name).join(', ') || 'Nothing learned yet'} onOpen={() => show({ k: 'knowledge' })} />
        <Row at={2} name="Files" n={docs.length} pic={pic(docs.length ? docs.slice(0, 3).map((): Bit => ({ k: 'doc' })) : ADD)} gist={docs.slice(0, 3).map((d) => d.name).join(', ') || 'None yet'} onOpen={() => show({ k: 'files' })} />
        <Row at={3} name="References" n={refs.length} pic={pic(faces.length ? faces.map((src): Bit => ({ k: 'thumb', src })) : refs.length ? [{ k: 'n', n: refs.length }] : ADD)} gist={refs.slice(0, 4).map((i) => i.name).join(', ') || 'None yet'} onOpen={() => show({ k: 'references' })} />
        <Row at={4} name="Integrations" n={connected.length > marks.length ? connected.length : undefined} pic={pic(marks.length ? marks.map((i): Bit => ({ k: 'mark', id: i.id })) : ADD)} gist={connected.map((i) => i.name).join(', ') || 'None connected'} onOpen={() => show({ k: 'integrations' })} />
      </nav>
    );
  } else if (view.k === 'knowledge') {
    surface = subjects.length ? (
      <nav className="mem-rows" aria-label="Knowledge">
        {subjects.map((x, i) => <Row key={x.a.id} at={i} name={x.a.name} n={x.items.length} pic={pic(from(x.items))} fresh={x.items.filter(fresh).length} gist={x.lead?.text ?? ''} onOpen={() => show({ k: 'list', area: x.a.id })} />)}
      </nav>
    ) : <p className="mem-none">Nothing learned yet.</p>;
  } else if (view.k === 'list') {
    /* a subject on its own is what AVA learned there; anything narrower reads every line, the rules too */
    const plain = !!view.area && !filters.length;
    const items = ranked(s, level, narrow(s, plain ? learned : all, view));
    const shown = items.slice(0, cap);
    const groups = view.area || view.doc ? [{ id: 'all', name: '', items: shown }]
      : AREAS.map((a) => ({ id: a.id as string, name: a.name, items: shown.filter((f) => areaOf(f) === a.id) })).filter((g) => g.items.length);
    surface = (
      <div className="mem-list">
        {groups.map((g) => (
          <section key={g.id} className="mem-g" aria-label={g.name || undefined}>
            {g.name ? <h3>{g.name}</h3> : null}
            {g.items.map(line)}
          </section>
        ))}
        {!items.length ? <p className="mem-none">Nothing here.</p> : null}
        {items.length > cap ? <button type="button" className="mem-all" onClick={() => setCap(cap + 80)}>{num(Math.min(80, items.length - cap))} more</button> : null}
      </div>
    );
  } else if (view.k === 'rules') {
    const groups = AREAS.map((a) => ({ a, items: written.filter((f) => f !== head && areaOf(f) === a.id) })).filter((g) => g.items.length);
    surface = (
      <div className="mem-list">
        {adding ? (
          <form className="mem-new" onSubmit={addRule}>
            <Icon name={'plus' as IconName} size={16} />
            <input
              autoFocus value={rule} onChange={(e) => setRule(e.target.value)} placeholder={`A rule for ${where}`} aria-label="A new rule" autoComplete="off" spellCheck
              onBlur={() => { if (!rule.trim()) setAdding(false); }}
            />
          </form>
        ) : null}
        {head ? <section className="mem-g">{line(head)}</section> : null}
        {groups.map((g) => (
          <section key={g.a.id} className="mem-g" aria-label={g.a.name}>
            <h3>{g.a.name}</h3>
            {g.items.map(line)}
          </section>
        ))}
        {!written.length && !adding ? <p className="mem-none">No rules yet.</p> : null}
      </div>
    );
  } else if (view.k === 'files') {
    const busyIds = new Set(reading.map((r) => r.id));
    const shownDocs = docs.filter((d) => !busyIds.has(d.id));
    surface = (
      <div className="mem-src">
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
                <em>{num(d.n)} learned</em>
              </button>
              {studio ? <button type="button" className="ib sm mem-s-x" aria-label={`Remove ${d.name}`} data-tip="Remove" onClick={() => removeDoc(d)}><Icon name={'close' as IconName} size={14} /></button> : null}
            </div>
          ))}
          {!docs.length && !reading.length ? <p className="mem-none">No files yet.</p> : null}
        </section>
        {shownDocs.length > cap ? <button type="button" className="mem-all" onClick={() => setCap(cap + 40)}>{num(Math.min(40, shownDocs.length - cap))} more</button> : null}
      </div>
    );
  } else if (view.k === 'integrations') {
    const others = INTEGRATIONS.filter((i) => !isConnected(s, i.id));
    const count = (o: FactOrigin) => all.filter((f) => f.origin === o).length;
    surface = view.int ? (
      <div className="mem-int">
        <IntegrationPane s={s} id={view.int} level={level} all={all} onList={(f) => show({ k: 'list', from: f.origin })} onUse={(refId) => leave(`${routes.home()}?with=${encodeURIComponent(refId)}`)} />
      </div>
    ) : (
      <div className="mem-src">
        {connected.length ? (
          <section className="mem-g" aria-label="Connected">
            {connected.map((i) => (
              <button key={i.id} type="button" className="mem-s" data-int={i.id} onClick={() => show({ k: 'integrations', int: i.id })}>
                <span className="mem-s-m"><IntegrationMark id={i.id} size={20} /></span>
                <b>{i.name}</b>
                <span className="mem-s-l ellipsis">{placesOf(s, i.id).slice(0, 3).join(', ')}</span>
                <em>{num(count(i.id))} learned</em>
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
        {refs.length ? (
          <div className="mem-refs">
            {refs.slice(0, cap).map((i) => (
              <button key={i.id} type="button" className="mem-ref" onClick={() => leave(routes.libraryItem(i.id, i.libraryId))}>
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

  /* ---------- a reference is made the way the Library makes one, and lands in the Library ---------- */
  const make = (k: LibraryKind) => {
    const team = foldersIn(s, 'team');
    const to = team.find((l) => l.sections.some((x) => x.kind === k)) ?? team.find((l) => l.sections.some((x) => x.kind === 'custom')) ?? team[0];
    setMaking(startMaking(k, to?.id ?? actions.createLibrary('Library')));
  };
  const made = (id: string, libId: string) => {
    const now = getState();
    const it = sel.libraryItem(now, id);
    const lib = sel.libraryById(now, libId);
    // made from a project's memory, it is one of the project's references from the start
    if (level.kind === 'project') actions.useLibraryItem(id, level.id);
    if (it && lib) toast(`${it.name} is in ${lib.name}`, { action: { label: 'Show', run: () => show({ k: 'references' }) } });
  };

  /* ---------- New: the four things a person gives Memory ---------- */
  const newItems: MenuItem[] = [
    { label: 'Rule', icon: 'flag', onSelect: () => { wantRule.current = !!onView && view.k !== 'rules'; show({ k: 'rules' }); setAdding(true); } },
    { label: 'File', icon: 'doc', onSelect: () => fileRef.current?.click() },
    { label: 'Reference', icon: 'library', items: (['character', 'style', 'voice', 'product'] as LibraryKind[]).map((k) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => make(k) })) },
    { label: 'Integration', icon: 'bolt', onSelect: () => show({ k: 'integrations' }) },
  ];

  return (
    <div
      ref={root} className={`mem${page ? ' mem--page' : ''}`} data-level={level.kind} data-view={talk ? 'talk' : view.k}
      onDragEnter={(e) => { if (hasFiles(e) && studio) { depth.current++; setDropping(true); } }}
      onDragOver={(e) => { if (hasFiles(e) && studio) e.preventDefault(); }}
      onDragLeave={(e) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setDropping(false); } }}
      onDrop={(e) => { if (!hasFiles(e) || !studio) return; e.preventDefault(); depth.current = 0; setDropping(false); give([...e.dataTransfer.files].map((f) => ({ name: f.name, size: f.size }))); }}
    >
      <header className="mem-top">
        {crumbs.length ? (
          <nav className="mem-crumbs" aria-label="Where this is">
            <button type="button" data-tip="Back to Memory" onClick={() => show({ k: 'front' })}><Icon name="chevronLeft" size={15} />Memory</button>
            {crumbs.map((c, i) => (
              <span key={`${i}:${c.label}`} className="mem-crumb">
                <i aria-hidden="true">/</i>
                {c.menu ? (
                  <Menu width={200} items={c.menu} trigger={(p) => <button type="button" className="is-here" {...p}><span className="ellipsis">{c.label}</span><Icon name="chevronDown" size={14} /></button>} />
                ) : c.to ? (
                  <button type="button" onClick={() => show(c.to!)}><span className="ellipsis">{c.label}</span></button>
                ) : <b className="is-here"><span className="ellipsis">{c.label}</span></b>}
              </span>
            ))}
          </nav>
        ) : page ? <h1 className="place-title">Memory</h1> : <h2 className="mem-title">Memory</h2>}
        <span className="spacer" />
        <Menu
          align="end" width={260} items={scope}
          trigger={(p) => <button type="button" className="mem-scope" aria-label="Whose memory" data-tip="Organization, folder or project" {...p}><span className="ellipsis">{name(level)}</span><Icon name="chevronDown" size={14} /></button>}
        />
        <button type="button" className={`ib${view.k === 'history' && !talk ? ' is-on' : ''}`} aria-label="History" data-tip="History" onClick={() => show({ k: 'history' })}><Icon name="history" size={18} /></button>
        {studio ? (
          <Menu align="end" width={200} items={newItems} trigger={(t) => <button type="button" className="btn ink sm place-new" {...t}><Icon name="plus" size={15} />New</button>} />
        ) : null}
        {onClose ? <button type="button" className="ib sm" aria-label="Close" data-tip="Close" onClick={onClose}><Icon name={'close' as IconName} /></button> : null}
      </header>
      <div className="mem-b talk-body">
        <Chat
          talkId={talk} place={{ kind: 'memory', key }} onTalk={setTalk}
          placeholder={studio ? 'Ask AVA, or teach it something' : 'Ask AVA what it knows'}
          start={(say) => (
            <div className="mem-surface" data-view={view.k}>
              {surface}
              {reading.length && view.k !== 'files' ? (
                <div className="mem-reading" role="status">
                  {reading.map((r) => <span key={r.id}><DocCover name={r.name} ext={(/\.([a-z0-9]{1,5})$/i.exec(r.name)?.[1] ?? 'file').toLowerCase()} reading={r.page / r.pages} /><b className="ellipsis">{r.name}</b><em>Reading page {Math.min(r.pages, r.page + 1)} of {r.pages}</em></span>)}
                </div>
              ) : null}
              {view.k === 'front' && studio ? (
                <div className="mem-asks">
                  {asks.map((q) => <button key={q} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => say(q)}>{q}</button>)}
                </div>
              ) : null}
            </div>
          )}
        />
      </div>
      {dropping ? <div className="mem-drop" aria-hidden="true"><span><G d={D.drop} size={28} /><b>Drop to add it to {where}</b></span></div> : null}
      {making ? <MakeSheet making={making} onChange={setMaking} onDone={made} /> : null}
      <input ref={fileRef} type="file" hidden multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.key,.txt,.md,.rtf,.csv,.pages" onChange={(e) => { give([...(e.target.files ?? [])].map((f) => ({ name: f.name, size: f.size }))); e.target.value = ''; }} />
    </div>
  );
}
