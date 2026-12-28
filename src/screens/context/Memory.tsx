/* Memory: what AVA knows at a level, on one page that reads as if AVA wrote it.

   People open it to see whether AVA knows them before they trust it with something, to find the line behind
   something it did, to teach it, or to see what it picked up lately. None of that needs a dashboard. So the page
   opens on almost nothing: one sentence for what this is, and one statement for each area it knows about (Brand,
   Editing, Client, Legal, Results, Team). That is the whole first glance, however much has been read.

   Depth comes only when it is asked for, and always in place:
   - a statement pressed opens its area: the few lines that matter most there, then all of them;
   - a line pressed opens itself: who said it, where and when, and only then what can be done to it;
   - the field at the foot is AVA. A question is answered on this page, and a sentence that is not a question is
     something to remember. "What have you learned from the client's feedback in three months" replaces a row of
     filters; "never use stock music" replaces a form.
   Where it all comes from (documents, connections) and what changed are two quiet words under the page. Nothing
   else stands on it. A file dropped anywhere is read. */
import { useEffect, useMemo, useRef, useState, type DragEvent as RDragEvent, type ReactNode } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { INTEGRATIONS, integration, isConnected, placesOf } from '@/data/integrations';
import { factsAt, type Fact, type FactOrigin } from '@/data/knowledge';
import { changesAt, dayKey, dayLabel, type Change } from '@/data/history';
import { area as areaById, areaOf, AREAS, essence, narrow, ranked, short, type AreaId, type Narrow } from '@/data/memory';
import { navigate, routes } from '@/app/router';
import { Chat } from '@/ava/Chat';
import { Icon, type IconName } from '@/ui/Icon';
import { Avatar } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { toast } from '@/ui/toast';
import { ChangeRow, D, G, KINDS, num, originName } from './kit';
import { docsAt, DocCover, IntegrationPane, type Reading, type SourceDoc } from './Sources';
import { Statement } from './Statement';
import { chain, levelKey, levelName, sameLevel, type Level } from './model';
import './brain.css';
import './memory.css';

export type MemoryView =
  | { k: 'essence' }
  /** every line, narrowed by what was asked for */
  | ({ k: 'list' } & Narrow)
  | { k: 'sources'; int?: IntegrationId }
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
  /** the area that stands open on the first page, and the one line that stands open anywhere */
  const [openArea, setOpenArea] = useState<AreaId | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /** the conversation started from this page */
  const [talk, setTalk] = useState<string | null>(null);
  const [cap, setCap] = useState(40);
  const [reading, setReading] = useState<Reading[]>([]);
  const [dropping, setDropping] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);

  const all = useMemo(() => factsAt(s, level), [s, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ess = useMemo(() => essence(s, level, all), [s, key, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => (view.k === 'history' ? changesAt(s, level, all) : []), [s, key, all, view.k]); // eslint-disable-line react-hooks/exhaustive-deps

  const top = () => root.current?.querySelector('.av-scroll')?.scrollTo({ top: 0 });
  const show = (v: MemoryView) => { setTalk(null); setView(v); setOpen(null); setCap(40); requestAnimationFrame(top); };
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setOpenArea(null); setOpen(null); setView({ k: 'essence' }); setTalk(null); }, [key]);
  /* Escape puts the nearest thing away first: the open line, the open area, the page inside; the window closes from rest */
  const deep = !!open || !!openArea || view.k !== 'essence' || !!talk;
  useEffect(() => {
    if (!deep) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.menu')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el as HTMLTextAreaElement).value) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (open) setOpen(null); else if (talk) setTalk(null); else if (view.k !== 'essence') show({ k: 'essence' }); else setOpenArea(null);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [deep, open, talk, view.k]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- documents: dropped anywhere, read page by page, kept as lines ---------- */
  const give = (files: { name: string; size: number }[]) => {
    if (!files.length || !studio) return;
    const fresh = files.map((f): Reading => {
      const pages = Math.max(2, Math.min(64, Math.round(f.size / 160_000) || 6));
      return { id: actions.addContextFile(key, { name: f.name, size: sizeText(f.size), pages }), key, name: f.name, pages, page: 0 };
    });
    setReading((r) => [...r, ...fresh]);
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

  /* ---------- the path: where this is, then what is open inside ---------- */
  const way = chain(s, home);
  const talkTitle = talk ? sel.talk(s, talk)?.title : undefined;
  const sub = talk ? talkTitle ?? 'New chat'
    : view.k === 'sources' ? (view.int ? integration(view.int).name : 'Sources')
    : view.k === 'history' ? 'History'
    : view.k === 'list' ? (view.area ? areaById(view.area).name : view.doc ?? 'Everything')
    : null;
  const name = (l: Level) => levelName(s, l);
  const where = level.kind === 'org' ? 'everything' : name(level);

  let surface: ReactNode;
  if (view.k === 'essence') {
    surface = (
      <div className="mem-ess" data-open={openArea ?? undefined}>
        {ess.head ? (
          <div className="mem-head">
            <Statement f={ess.head} here={level} open={open === ess.head.id} onToggle={() => setOpen(open === ess.head!.id ? null : ess.head!.id)} onMoved={setOpen} all={all} tag={false} lead />
          </div>
        ) : null}
        {ess.rows.length ? (
          <div className="mem-rows">
            {ess.rows.map((r) => {
              const on = openArea === r.area.id;
              if (!on) {
                return (
                  <button key={r.area.id} type="button" className="mem-row" data-area={r.area.id} aria-expanded={false} onClick={() => { setOpenArea(r.area.id); setOpen(null); }}>
                    <span className="mem-label">{r.area.name}</span>
                    <span className="mem-lead">{r.lead!.text}</span>
                  </button>
                );
              }
                            const lines = r.top;
              return (
                <section key={r.area.id} className="mem-row is-open" data-area={r.area.id} aria-label={r.area.name}>
                  <button type="button" className="mem-label" aria-expanded onClick={() => { setOpenArea(null); setOpen(null); }}>{r.area.name}</button>
                  <div className="mem-in">
                    {lines.map((f, i) => (
                      <Statement key={f.id} f={f} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} onMoved={setOpen} all={all} lead={i === 0} />
                    ))}
                    {r.items.length > lines.length ? (
                      <button type="button" className="mem-all" onClick={() => show({ k: 'list', area: r.area.id })}>All {num(r.items.length)}<Icon name={'chevronRight' as IconName} size={14} /></button>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <p className="mem-none">Nothing here yet.</p>
        )}
        {ess.total > 0 ? (
          <p className="mem-foot">
            <button type="button" onClick={() => show({ k: 'sources' })}>{short(ess.tokens)} tokens read</button>
            {ess.week > 0 ? <><i aria-hidden="true" /><button type="button" onClick={() => show({ k: 'history' })}>{num(ess.week)} new this week</button></> : null}
          </p>
        ) : null}
      </div>
    );
  } else if (view.k === 'list') {
    const found = narrow(s, all, view);
    const items = ranked(s, level, found);
    const shown = items.slice(0, cap);
    const drop = (k: keyof Narrow) => { const next = { ...view, [k]: undefined }; setView(next); setCap(40); };
    const chips: { k: keyof Narrow; label: string }[] = [
      ...(view.q ? [{ k: 'q' as const, label: `“${view.q}”` }] : []),
      ...(view.from ? [{ k: 'from' as const, label: view.from === 'feedback' ? 'Feedback' : view.from === 'campaigns' ? 'Campaigns' : originName(view.from as FactOrigin) }] : []),
      ...(view.written ? [{ k: 'written' as const, label: 'Written' }] : []),
      ...(view.who ? [{ k: 'who' as const, label: view.who === 'client' ? 'Client' : sel.person(s, view.who).short }] : []),
      ...(view.days ? [{ k: 'days' as const, label: view.days >= 60 ? `Last ${Math.round(view.days / 30)} months` : view.days === 7 ? 'This week' : `Last ${view.days} days` }] : []),
      ...(view.doc && view.area ? [{ k: 'doc' as const, label: view.doc }] : []),
    ];
    const groups = view.area ? [{ id: view.area, name: '', items: shown }] : AREAS.map((a) => ({ id: a.id, name: a.name, items: shown.filter((f) => areaOf(f) === a.id) })).filter((g) => g.items.length);
    surface = (
      <div className="mem-list">
        <header className="mem-sub">
          <h2>{view.area ? areaById(view.area).name : view.doc ?? 'Everything'}</h2>
          <span>{num(items.length)}</span>
          {chips.map((c) => <button key={c.k} type="button" className="mem-chip" onClick={() => drop(c.k)} aria-label={`Remove ${c.label}`}>{c.label}<Icon name={'close' as IconName} size={12} /></button>)}
        </header>
        {groups.map((g) => (
          <section key={g.id} className="mem-g" aria-label={g.name || undefined}>
            {g.name ? <h3>{g.name}</h3> : null}
            {g.items.map((f) => <Statement key={f.id} f={f} here={level} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} onMoved={setOpen} all={all} />)}
          </section>
        ))}
        {!items.length ? <p className="mem-none">Nothing here.</p> : null}
        {items.length > cap ? <button type="button" className="mem-all" onClick={() => setCap(cap + 80)}>{num(Math.min(80, items.length - cap))} more</button> : null}
      </div>
    );
  } else if (view.k === 'sources') {
    surface = view.int ? (
      <div className="mem-int">
        <IntegrationPane s={s} id={view.int} level={level} all={all} onList={(f) => show({ k: 'list', from: f.origin })} onUse={(refId) => { onClose?.(); navigate(`${routes.home()}?with=${encodeURIComponent(refId)}`); }} />
      </div>
    ) : (
      <SourcesList
        all={all} level={level} reading={reading} studio={studio}
        onInt={(id) => show({ k: 'sources', int: id })} onList={(f) => show({ k: 'list', ...f })}
        onUpload={() => fileRef.current?.click()} onRemoveDoc={removeDoc}
      />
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

  return (
    <div
      ref={root} className={`mem${page ? ' mem--page' : ''}`} data-level={level.kind} data-view={talk ? 'talk' : view.k}
      onDragEnter={(e) => { if (hasFiles(e) && studio) { depth.current++; setDropping(true); } }}
      onDragOver={(e) => { if (hasFiles(e) && studio) e.preventDefault(); }}
      onDragLeave={(e) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setDropping(false); } }}
      onDrop={(e) => { if (!hasFiles(e) || !studio) return; e.preventDefault(); depth.current = 0; setDropping(false); give([...e.dataTransfer.files].map((f) => ({ name: f.name, size: f.size }))); }}
    >
      <header className="mem-h">
        <nav className="mem-path" aria-label="Memory">
          <button type="button" className="mem-title" onClick={() => { onLevel(home); show({ k: 'essence' }); setOpenArea(null); }}>Memory</button>
          {way.map((l, i) => {
            const here = sameLevel(l, level) && !sub;
            return (
              <span key={levelKey(s, l)} className="mem-crumb">
                {i > 0 ? <i aria-hidden="true">/</i> : null}
                <button type="button" className={here ? 'is-on' : ''} aria-current={here ? 'true' : undefined} onClick={() => { if (sameLevel(l, level)) { show({ k: 'essence' }); setOpenArea(null); } else onLevel(l); }}>{name(l)}</button>
              </span>
            );
          })}
          {sub ? <span className="mem-crumb is-sub"><i aria-hidden="true">/</i><b className="is-on ellipsis">{sub}</b></span> : null}
        </nav>
        {onClose ? <button type="button" className="ib sm" aria-label="Close" data-tip="Close" onClick={onClose}><Icon name={'close' as IconName} /></button> : null}
      </header>
      <div className="mem-b talk-body">
        <Chat
          talkId={talk} place={{ kind: 'memory', key }} onTalk={setTalk}
          placeholder={studio ? 'Ask AVA, or teach it something' : 'Ask AVA what it knows'}
          start={() => (
            <div className="mem-surface" data-view={view.k}>
              {surface}
              {reading.length ? (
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

/* ---------- where it comes from: what was given, what is connected, what is picked up along the way ---------- */
function SourcesList({ all, level, reading, studio, onInt, onList, onUpload, onRemoveDoc }: {
  all: Fact[]; level: Level; reading: Reading[]; studio: boolean;
  onInt: (id: IntegrationId) => void;
  onList: (f: { from?: FactOrigin; doc?: string }) => void;
  onUpload: () => void;
  onRemoveDoc: (d: SourceDoc) => void;
}) {
  const s = useAppState();
  const [every, setEvery] = useState(false);
  const docs = useMemo(() => docsAt(s, level, all), [s, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = new Set(reading.map((r) => r.id));
  const shownDocs = docs.filter((d) => !busy.has(d.id));
  const count = (o: FactOrigin) => all.filter((f) => f.origin === o).length;
  const on = INTEGRATIONS.filter((i) => isConnected(s, i.id));
  const rest = INTEGRATIONS.filter((i) => !isConnected(s, i.id));
  const own = KINDS.filter((k) => k.id !== 'docs' && count(k.id) > 0);
  return (
    <div className="mem-src">
      <section className="mem-g" aria-label="Connected">
        <h3>Connected</h3>
        {on.map((i) => (
          <button key={i.id} type="button" className="mem-s" data-int={i.id} onClick={() => onInt(i.id)}>
            <span className="mem-s-m"><IntegrationMark id={i.id} size={20} /></span>
            <b>{i.name}</b>
            <span className="mem-s-l ellipsis">{placesOf(s, i.id).slice(0, 3).join(', ')}</span>
            <em>{num(count(i.id))}</em>
          </button>
        ))}
        {rest.length ? (
          <div className="mem-more" role="group" aria-label="Connect">
            {rest.map((i) => (
              <button key={i.id} type="button" data-int={i.id} onClick={() => onInt(i.id)} data-tip={`Connect ${i.name}`} aria-label={`Connect ${i.name}`}><IntegrationMark id={i.id} size={18} /><span>{i.name}</span></button>
            ))}
          </div>
        ) : null}
      </section>
      <section className="mem-g" aria-label="Documents">
        <h3>Documents<span>{num(docs.length)}</span>{studio ? <button type="button" className="mem-add" onClick={onUpload}><Icon name={'plus' as IconName} size={14} />Add</button> : null}</h3>
        {reading.map((r) => (
          <div key={r.id} className="mem-s is-reading"><span className="mem-s-m"><DocCover name={r.name} ext={(/\.([a-z0-9]{1,5})$/i.exec(r.name)?.[1] ?? 'file').toLowerCase()} reading={r.page / r.pages} /></span><b className="ellipsis">{r.name}</b><span className="mem-s-l">Reading page {Math.min(r.pages, r.page + 1)} of {r.pages}</span></div>
        ))}
        {(every ? shownDocs : shownDocs.slice(0, 6)).map((d) => (
          <div key={d.id} className="mem-s is-doc">
            <button type="button" className="mem-s-b" onClick={() => onList({ from: 'docs', doc: d.name })}>
              <span className="mem-s-m"><DocCover name={d.name} ext={d.ext} /></span>
              <b className="ellipsis">{d.name}</b>
              <span className="mem-s-l ellipsis">{d.by ? sel.person(s, d.by).short : ''}{d.pages ? ` · ${d.pages} pages` : ''}</span>
              <em>{num(d.n)}</em>
            </button>
            {studio ? <button type="button" className="ib sm mem-s-x" aria-label={`Remove ${d.name}`} data-tip="Remove" onClick={() => onRemoveDoc(d)}><Icon name={'close' as IconName} size={14} /></button> : null}
          </div>
        ))}
        {shownDocs.length > 6 && !every ? <button type="button" className="mem-all" onClick={() => setEvery(true)}>All {num(shownDocs.length)}</button> : null}
      </section>
      {own.length ? (
        <section className="mem-g" aria-label="Picked up as you work">
          <h3>Picked up as you work</h3>
          {own.map((k) => {
            const people = k.id === 'comments' || k.id === 'talks' ? [...new Set(all.filter((f) => f.origin === k.id && f.src.who).map((f) => f.src.who!))].slice(0, 4) : [];
            return (
              <button key={k.id} type="button" className="mem-s" onClick={() => onList({ from: k.id })}>
                <span className="mem-s-m"><Icon name={k.icon} size={18} /></span>
                <b>{k.name}</b>
                <span className="mem-s-l mem-s-who">{people.map((id) => <Avatar key={id} person={sel.person(s, id)} size="xs" />)}</span>
                <em>{num(count(k.id))}</em>
              </button>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}

