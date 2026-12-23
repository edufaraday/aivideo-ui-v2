/* Context: everything AVA knows at a level, and the one place it is looked after.

   People open it for one of a few reasons: to see what it knows before they ask it for something, to find the
   line behind something it did, to teach it (a rule, a brand book), to see what changed and who changed it, or
   to connect a place where the work is talked about. So the window opens on a picture of all of that (Overview),
   and two more views go as deep as each reason needs: every line, searchable and editable where it stands
   (Knowledge), and where it comes from and how that is managed (Sources).

   The head says where you are (Organization › folder › project), finds a line among thousands, and holds the one
   Add: a rule written by hand, a document, a connection. Nothing else on the window asks to be added to. A file
   dropped anywhere on it is read as a document. What a line points at, each connection, and the record of every
   change (History, reached from "Recently") open as a page inside the window with Back at its head, so the place
   in the list is never lost. */
import { useEffect, useMemo, useRef, useState, type DragEvent as RDragEvent } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { integration } from '@/data/integrations';
import { factsAt, type Fact } from '@/data/knowledge';
import { changesAt, type Change } from '@/data/history';
import { navigate, routes } from '@/app/router';
import { Icon, type IconName } from '@/ui/Icon';
import { Menu, type MenuItem } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { D, G, originName, sourceTitle } from './kit';
import { Overview } from './Overview';
import { applyFilter, Knowledge, NO_FILTER, Peek, up, type ListFilter } from './Knowledge';
import { IntegrationPane, Sources, type Reading, type SourceDoc } from './Sources';
import { History } from './History';
import { chain, levelKey, levelName, sameLevel, sentences, type Level } from './model';
import './brain.css';

export type BrainTab = 'overview' | 'knowledge' | 'sources' | 'history';
export interface BrainProps {
  /** the deepest level the window was opened at: the crumb shows the whole way down to it */
  home: Level;
  level: Level;
  onLevel: (l: Level) => void;
  onClose?: () => void;
  page?: boolean;
  /** open on one of its views, or on one connection */
  start?: { tab?: BrainTab; int?: IntegrationId };
}
type View = Exclude<BrainTab, 'history'>;
type Pane = { kind: 'peek'; id: string } | { kind: 'int'; id: IntegrationId } | { kind: 'history' } | null;
const TABS: { id: View; name: string }[] = [{ id: 'overview', name: 'Overview' }, { id: 'knowledge', name: 'Knowledge' }, { id: 'sources', name: 'Sources' }];

const sizeText = (bytes: number) => (bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
/** what reading a document leaves behind: what it is, and the lines kept from it */
function learnFrom(name: string): { about: string; lines: string[] } {
  const n = name.toLowerCase();
  if (/brand|guideline|style|identity/.test(n)) return { about: 'Brand rules', lines: ['Headlines are set in sentence case, never in capitals.', 'The logo keeps clear space equal to its own height on every side.', 'Deep green leads the palette, with off-white behind text.', 'Photography shows real families at home, never stock poses.', 'The voice is plain and warm: short sentences, no jargon.'] };
  if (/legal|claim|terms|compliance|disclaimer/.test(n)) return { about: 'Legal wording', lines: ['A price always carries "plus tax" under it, at the same size.', 'Savings are said in dollars, never as a percentage alone.', 'No testimonial runs without written consent on file.'] };
  if (/script|brief|treatment|outline/.test(n)) return { about: 'A brief', lines: ['The video opens on a question, not on the logo.', 'It runs 45 to 60 seconds.', 'It ends on the app, held for three seconds.', 'It speaks to parents of teens.'] };
  if (/shot|storyboard/.test(n)) return { about: 'A shot list', lines: ['The opening is a close-up of hands on a phone.', 'Every scene holds for at least two seconds.', 'The product is on screen by second six.'] };
  return { about: 'A reference', lines: ['Deliver in 9:16 first, then 1:1.', 'Captions stay above the lower third.', 'Music sits well under the voice.'] };
}

export function Brain({ home, level, onLevel, onClose, page, start }: BrainProps) {
  const s = useAppState();
  const key = levelKey(s, level);
  const orgKey = sel.orgKey(s);
  const [tab, setTab] = useState<View>(start?.tab === 'history' ? 'overview' : start?.tab ?? (start?.int ? 'sources' : 'overview'));
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ListFilter>(NO_FILTER);
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState<Record<string, number>>({});
  const [pane, setPane] = useState<Pane>(start?.int ? { kind: 'int', id: start.int } : start?.tab === 'history' ? { kind: 'history' } : null);
  /** a rule is being written by hand */
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState('');
  const [reading, setReading] = useState<Reading[]>([]);
  const [dropping, setDropping] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setOpen(null); setMore({}); setFilter(NO_FILTER); }, [key]);
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [tab, key]);
  /* Escape puts the nearest thing away first: the page inside, then the rule being written; the window only closes from rest */
  useEffect(() => {
    if (!pane && !writing) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); if (pane) setPane(null); else setWriting(false); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [pane, writing]);

  const all = useMemo(() => factsAt(s, level), [s, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => changesAt(s, level, all), [s, key, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = q.trim().toLowerCase();
  const found = useMemo(() => (needle ? all.filter((f) => f.hay.includes(needle) || originName(f.origin).toLowerCase().includes(needle)) : all), [all, needle]);
  const shown = applyFilter(found, filter);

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
    actions.noteContext({ kind: 'removed', key: f.key, text: f.text, entryId: f.id });
    return () => { flag(`k:${f.id}`, false); actions.unnoteContext('removed', f.id); };
  };
  const remove = (f: Fact) => { const back = takeOut(f); setOpen(null); toast('Removed', back ? { action: { label: 'Undo', run: back } } : {}); };
  const save = (f: Fact, value: string, said = 'Saved') => {
    const text = value.trim().replace(/\s+/g, ' ');
    if (!text || text === f.text) return;
    if (f.real?.entryId) actions.editContext(f.real.key, f.real.entryId, text);
    else if (f.real) { const parts = sentences(s.context?.[f.real.key]?.instructions ?? ''); parts[f.real.inst ?? 0] = text; actions.setContextInstructions(f.real.key, parts.join(' ')); }
    else {
      // a line AVA gathered, corrected by hand: from now on it stands as written, and the record keeps what it said
      const id = actions.addContext(f.key, { text, source: 'you', quiet: true });
      if (id) { flag(`k:${f.id}`, true); actions.noteContext({ kind: 'changed', key: f.key, text, before: f.text, entryId: id, from: f.id }); setOpen(`${f.key}:${id}`); }
    }
    toast(said);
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
  const add = (value: string) => {
    const text = value.trim();
    if (!text) return;
    const id = actions.addContext(key, { text, source: 'you' });
    if (!id) return;
    setQ(''); setDraft(''); setWriting(false); setFilter(NO_FILTER); setTab('knowledge'); setOpen(`${key}:${id}`);
    toast(`Added to ${level.kind === 'org' ? 'the organization' : levelName(s, level)}`, { action: { label: 'Undo', run: () => actions.removeContext(key, id) } });
  };
  const list = (f: Partial<ListFilter> & { open?: string }) => {
    const { open: id, ...rest } = f;
    setFilter({ ...NO_FILTER, ...rest });
    setQ(''); setTab('knowledge'); setPane(null); setOpen(id ?? null);
  };
  const write = () => { setTab('knowledge'); setPane(null); setWriting(true); };

  /* ---------- documents ---------- */
  const give = (files: { name: string; size: number }[]) => {
    if (!files.length) return;
    const fresh = files.map((f): Reading => {
      const pages = Math.max(2, Math.min(64, Math.round(f.size / 160_000) || 6));
      return { id: actions.addContextFile(key, { name: f.name, size: sizeText(f.size), pages }), key, name: f.name, pages, page: 0 };
    });
    setReading((r) => [...r, ...fresh]);
    setPane(null); setTab('sources');
  };
  const finish = (r: Reading) => {
    const { about, lines } = learnFrom(r.name);
    actions.readContextFile(r.key, r.id, about, lines);
    toast(`${lines.length} things learned from ${r.name}`, { action: { label: 'Show', run: () => list({ origin: 'docs', doc: r.name, scope: r.key }) } });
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
  // a window closed while a document is being read still keeps what it holds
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
    flag(what, true);
    actions.noteContext({ kind: 'forgot', key: d.key, name: d.name, n: d.n, entryId: what });
    toast(`Removed ${d.name}`, { action: { label: 'Undo', run: () => { flag(what, false); actions.unnoteContext('forgot', what); } } });
  };
  const hasFiles = (e: RDragEvent) => [...e.dataTransfer.types].includes('Files');
  const depth = useRef(0);

  /* ---------- the record ---------- */
  const restore = (c: Change) => {
    if (c.kind === 'changed' && c.before) {
      const f = c.factId ? all.find((x) => x.id === c.factId) : c.live?.entryId ? all.find((x) => x.real?.entryId === c.live!.entryId) : undefined;
      if (f) save(f, c.before, 'Restored'); else { actions.restoreLine(c.key, c.before); toast('Restored'); }
    } else if (c.kind === 'removed' && c.text) {
      if (c.live?.entryId?.startsWith('k_')) { flag(`k:${c.live.entryId}`, false); actions.noteContext({ kind: 'restored', key: c.key, text: c.text, entryId: c.live.entryId }); }
      else actions.restoreLine(c.key, c.text);
      toast('Restored');
    } else if (c.kind === 'disconnected' && c.integration) { actions.connect(c.integration, integration(c.integration).account); toast(`${integration(c.integration).name} connected`); }
    flag(`rs:${c.id}`, true);
  };
  const use = (refId: string) => { onClose?.(); navigate(`${routes.home()}?with=${encodeURIComponent(refId)}`); };

  /* the way through the levels */
  const crumb = chain(s, home);
  const places: MenuItem[] = [
    { header: 'Folders' },
    ...sel.folders(s).map((f): MenuItem => ({ label: f.name, icon: 'folder' as IconName, checked: level.kind === 'folder' && level.id === f.id, onSelect: () => onLevel({ kind: 'folder', id: f.id }) })),
    { header: 'Projects' },
    ...sel.projects(s).filter((p) => sel.canSee(s, p)).map((p): MenuItem => ({ label: p.title, icon: 'projects' as IconName, checked: level.kind === 'project' && level.id === p.id, onSelect: () => onLevel({ kind: 'project', id: p.id }) })),
  ];
  const adds: MenuItem[] = [
    { label: 'Write a rule', icon: 'edit' as IconName, onSelect: write },
    { label: 'Upload a document', icon: 'upload' as IconName, onSelect: () => fileRef.current?.click() },
    { label: 'Connect a source', icon: 'link' as IconName, onSelect: () => { setPane(null); setTab('sources'); } },
  ];
  const peek = pane?.kind === 'peek' ? all.find((f) => f.id === pane.id) : undefined;
  const where = level.kind === 'org' ? 'the organization' : levelName(s, level);

  return (
    <div
      className={`bn${page ? ' bn--page' : ''}`} data-level={level.kind} data-tab={tab}
      onDragEnter={(e) => { if (hasFiles(e)) { depth.current++; setDropping(true); } }}
      onDragOver={(e) => { if (hasFiles(e)) e.preventDefault(); }}
      onDragLeave={(e) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setDropping(false); } }}
      onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; setDropping(false); give([...e.dataTransfer.files].map((f) => ({ name: f.name, size: f.size }))); }}
    >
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
        <label className="bn-find">
          <Icon name={'search' as IconName} size={16} />
          <input
            value={q} placeholder="Search what AVA knows" aria-label="Search what AVA knows" spellCheck={false}
            onChange={(e) => { setQ(e.target.value); if (e.target.value && tab === 'overview') setTab('knowledge'); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && needle && tab === 'knowledge' && (e.metaKey || e.ctrlKey || !shown.length)) { e.preventDefault(); add(q); } }}
          />
          {needle && <button type="button" className="ib sm" aria-label="Clear" data-tip="Clear" onClick={() => setQ('')}><Icon name={'close' as IconName} size={14} /></button>}
        </label>
        <Menu
          trigger={(props) => <button type="button" className="btn sm bn-addb" {...props}><Icon name={'plus' as IconName} size={15} /><span>Add</span></button>}
          width={220} align="end" items={adds}
        />
        {onClose && <button type="button" className="ib sm" aria-label="Close" data-tip="Close" onClick={onClose}><Icon name={'close' as IconName} /></button>}
      </header>

      <nav className="bn-tabs" role="tablist" aria-label="Context">
        {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-on' : ''} onClick={() => { setTab(t.id); setPane(null); }}>{t.name}</button>)}
      </nav>

      <div className="bn-main" ref={bodyRef}>
        {tab === 'overview' ? (
          <Overview
            s={s} level={level} all={all} changes={changes} onLevel={onLevel} onList={list}
            onTab={(t) => (t === 'history' ? setPane({ kind: 'history' }) : setTab(t))} onReview={review} onRemove={remove}
          />
        ) : tab === 'knowledge' ? (
          <>
            {writing && (
              <div className="bn-write">
                <G d={D.pen} size={18} />
                <input
                  autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`A rule AVA always follows for ${where}`} aria-label="Write a rule"
                  onKeyDown={(e) => { if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); add(draft); } }}
                />
                <button type="button" className="btn sm ink" disabled={!draft.trim()} onClick={() => add(draft)}>Add</button>
                <button type="button" className="ib sm" aria-label="Cancel" data-tip="Cancel" onClick={() => { setWriting(false); setDraft(''); }}><Icon name={'close' as IconName} size={16} /></button>
              </div>
            )}
            <Knowledge
              s={s} level={level} q={q} found={found} filter={filter} setFilter={setFilter} open={open} setOpen={setOpen} more={more} setMore={setMore} changes={changes}
              onAdd={() => add(q)} onSave={save} onRemove={remove} onShare={share} onReview={review} onPeek={(f) => setPane({ kind: 'peek', id: f.id })} onLevel={onLevel}
            />
          </>
        ) : (
          <Sources s={s} level={level} all={all} q={q} reading={reading} onUpload={() => fileRef.current?.click()} onList={list} onInt={(id) => setPane({ kind: 'int', id })} onRemoveDoc={removeDoc} />
        )}
      </div>

      {pane && (
        <div className="bn-pane" role="region" aria-label={pane.kind === 'int' ? integration(pane.id).name : pane.kind === 'history' ? 'History' : 'Source'}>
          <header className="bn-pane-h">
            <button type="button" className="bn-back" onClick={() => setPane(null)}><Icon name={'arrowLeft' as IconName} size={16} /><span>Back</span></button>
            <b>{pane.kind === 'int' ? 'Sources' : pane.kind === 'history' ? 'History' : peek ? sourceTitle(s, peek) : ''}</b>
          </header>
          {pane.kind === 'int' ? <IntegrationPane s={s} id={pane.id} level={level} all={all} onList={list} onUse={use} />
            : pane.kind === 'history' ? <div className="bn-pane-b"><History s={s} level={level} all={all} changes={changes} q="" onOpen={(id) => list({ open: id })} onRestore={restore} /></div>
            : peek ? <Peek s={s} f={peek} all={all} /> : null}
        </div>
      )}

      {dropping && <div className="bn-drop" aria-hidden="true"><span><G d={D.drop} size={28} /><b>Drop to add it to {where}</b></span></div>}
      <input ref={fileRef} type="file" hidden multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.key,.txt,.md,.rtf,.csv,.pages" onChange={(e) => { give([...(e.target.files ?? [])].map((f) => ({ name: f.name, size: f.size }))); e.target.value = ''; }} />
    </div>
  );
}
