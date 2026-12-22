/* Context: what a project knows, and what a folder knows for every project in it.

   A project gathers knowledge as it goes: how it should be made, what clients said on its renders, how its
   renders did as ads. AVA and Claude keep it in mind in everything they make here. It lives beside the work, not
   in it: the project's three-dot menu opens it, and it closes again.

   A folder keeps the same for all the projects in it. A project in a folder uses the folder's context on top of
   its own, so what a series, a client or a campaign needs is said once.

   One calm page, read from the top like a note (the tenth pass):
   - Instructions: how this should be made, in the person's own words. No box: it is the first paragraph.
   - Remembered: single things, one line each. The mark at the start of a line says where it came from (a client's
     comment opens the render it was written on); hover gives forget, and in a project "use in the whole folder".
     The last line of the list is where a new one is typed.
   - Suggested: what could be remembered with one press, from the sources switched on beside the word: clients'
     comments, and ad results once that connection exists (its numbers are samples).
   - A folder ends with one closed line, "From its projects": what each project learned by itself, and one press
     makes any of it the whole folder's. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { ContextEntry, Folder, Note, Project, ProjectContext, State, Version } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import './context.css';

export const OPEN_CONTEXT = 'aivideo:context';
/** open the context of the project on screen (the project's bar listens) */
export const openContext = () => window.dispatchEvent(new CustomEvent(OPEN_CONTEXT));
export const OPEN_FOLDER_CONTEXT = 'aivideo:folder-context';
/** open a folder's context, wherever a FolderContextHost is on screen (Projects, and a project) */
export const openFolderContext = (folderId: string) => window.dispatchEvent(new CustomEvent(OPEN_FOLDER_CONTEXT, { detail: folderId }));

const EMPTY: ProjectContext = { instructions: '', entries: [], fromNotes: true, ads: false };
const ctxOf = (s: State, id: string): ProjectContext => s.context?.[id] ?? EMPTY;
/** how much a project or a folder knows: its instructions count as one thing */
export const contextCount = (s: State, id?: string | null): number => {
  const c = id ? s.context?.[id] : undefined;
  return c ? c.entries.length + (c.instructions.trim() ? 1 : 0) : 0;
};
const projectsIn = (s: State, folderId: string) => s.projects.filter((p) => p.folderId === folderId);

/** remember what a note says, with the render it was said on */
export function rememberNote(n: Note) {
  const s = getState();
  const id = actions.addContext(n.projectId, { text: n.body, source: 'notes', versionId: n.versionId || undefined, noteId: n.id, by: n.authorId });
  if (!id) { toast('Already in this project’s context', { action: { label: 'Open', run: openContext } }); return; }
  toast(`Remembered for ${sel.project(s, n.projectId)?.title ?? 'this project'}`, { action: { label: 'Open', run: openContext } });
}

const renderName = (s: State, v: Version) => {
  const tls = sel.timelines(s, v.projectId);
  const tl = tls.find((t) => t.id === v.timelineId);
  return `${tls.length > 1 && tl ? `${tl.name} ` : ''}v${v.n}`;
};

/* ---------- ad results: sample numbers until the real connection exists ---------- */
type AdRow = { v: Version; name: string; hook: number; hold: number; ctr: number };
function adRows(s: State, p: Project, max = 4): AdRow[] {
  const hash = (x: string) => [...x].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return s.versions.filter((v) => v.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, max).map((v) => {
    const h = hash(v.id);
    return { v, name: renderName(s, v), hook: 22 + (h % 19), hold: 8 + ((h >>> 5) % 11), ctr: Math.round((0.9 + ((h >>> 9) % 14) / 10) * 10) / 10 };
  });
}
const bestOf = (rows: AdRow[]) => (rows.length ? [...rows].sort((a, b) => b.hook - a.hook)[0] : undefined);

/* ====================================================================================================
   the parts both share
   ==================================================================================================== */

/** Instructions: typed freely, kept when the field is left or the pop-up closes. */
function Instructions({ id, open, placeholder, label }: { id: string; open: boolean; placeholder: string; label: string }) {
  const [inst, setInst] = useState(() => getState().context?.[id]?.instructions ?? '');
  const instRef = useRef(inst);
  instRef.current = inst;
  useEffect(() => { if (open) setInst(getState().context?.[id]?.instructions ?? ''); }, [open, id]);
  const keep = () => { if (instRef.current !== (getState().context?.[id]?.instructions ?? '')) actions.setContextInstructions(id, instRef.current.trim()); };
  useEffect(() => { if (!open) return; return keep; }, [open, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.max(48, el.scrollHeight)}px`; }, [inst, open]);
  return <textarea ref={area} className="cx-inst" rows={2} value={inst} onChange={(e) => setInst(e.target.value)} onBlur={keep} placeholder={placeholder} aria-label={label} spellCheck />;
}

/** the last line of the list: type, Enter, and it is remembered */
function AddLine({ onAdd, label }: { onAdd: (text: string) => void; label: string }) {
  const [draft, setDraft] = useState('');
  return (
    <li className="cx-row cx-add">
      <form onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return; onAdd(draft); setDraft(''); }}>
        <span className="cx-mark" aria-hidden="true"><Icon name="plus" size={15} /></span>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add something to remember" aria-label={label} />
        {draft.trim() ? <kbd>↵</kbd> : null}
      </form>
    </li>
  );
}

const MARK: Record<ContextEntry['source'], string> = { notes: 'note', ads: 'chart', ava: 'sparkle', you: 'user' };

/** One remembered thing: where it came from (the mark), the words, and on hover what can be done with it.
    `holder` is the project or the folder that keeps it. */
function Kept({ holder, e, openAt, where, share }: {
  holder: string; e: ContextEntry; openAt: (versionId: string, noteId?: string) => void;
  /** the project it was learned in, said by a folder */ where?: string;
  /** a project's line can be made its whole folder's */ share?: { label: string; run: () => void };
}) {
  const s = useAppState();
  const [editing, setEditing] = useState(false);
  const v = e.versionId ? sel.version(s, e.versionId) : undefined;
  const who = e.by ? (e.by === s.viewer.personId ? 'You' : sel.person(s, e.by).short) : '';
  const from = e.source === 'notes' ? (v ? `${who ? `${who}, on ` : 'On '}${renderName(s, v)}` : who ? `${who}, in a comment` : 'From a comment')
    : e.source === 'ads' ? 'Meta Ads'
    : e.source === 'ava' ? 'AVA noticed'
    : who === 'You' ? 'You added this' : `Added by ${who || 'the studio'}`;
  const tip = `${from}${where ? ` · ${where}` : ''} · ${fmtAgoLong(e.at)}`;
  const remove = () => {
    const d = actions.removeContext(holder, e.id);
    if (d) toast('Forgotten', { action: { label: 'Undo', run: () => actions.restoreContext(holder, d) } });
  };
  return (
    <li className={`cx-row is-${e.source}`}>
      {v ? <button type="button" className="cx-mark" onClick={() => openAt(v.id, e.noteId)} aria-label={`${tip}. Open the render`} title={tip}><Icon name={MARK[e.source]} size={15} /></button>
        : <span className="cx-mark" title={tip}><Icon name={MARK[e.source]} size={15} /></span>}
      {editing ? (
        <EditEntry text={e.text} onDone={(t) => { if (t !== null) actions.editContext(holder, e.id, t); setEditing(false); }} />
      ) : (
        <p className="cx-t" onClick={() => setEditing(true)}>{e.text}</p>
      )}
      <span className="cx-acts">
        {share ? <button type="button" className="ib sm" onClick={share.run} aria-label={share.label} title={share.label}><Icon name="folder" /></button> : null}
        <button type="button" className="ib sm" onClick={remove} aria-label="Forget" title="Forget"><Icon name="close" /></button>
      </span>
    </li>
  );
}

/** Something that could be remembered: the whole line is the press. */
function Offer({ text, from, icon, onKeep, onOpen, children }: { text: string; from: string; icon: string; onKeep: () => void; onOpen?: () => void; children?: ReactNode }) {
  return (
    <li className="cx-row is-offer">
      <button type="button" className="cx-offer" onClick={onKeep} aria-label={`Remember: ${text}`}>
        {/* the plus says what a press does; its slip stands in the margin, so it never lies over words being read */}
        <span className="cx-mark" data-tip="Remember" data-tip-side="left"><Icon name="plus" size={15} /></span>
        <span className="cx-t">{text}</span>
      </button>
      <span className="cx-acts">
        {children}
        {onOpen ? <button type="button" className="ib sm" onClick={onOpen} aria-label={`${from}. Open the render`} title={from}><Icon name={icon} /></button> : null}
      </span>
    </li>
  );
}

function AdsTable({ rows, openAt }: { rows: AdRow[]; openAt: (versionId: string) => void }) {
  const best = bestOf(rows);
  return (
    <li className="cx-ads">
      <table>
        <thead><tr><th>Render</th><th>Hook</th><th>Hold</th><th>CTR</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.v.id} className={r === best ? 'is-best' : ''}>
              <td><button type="button" onClick={() => openAt(r.v.id)}><span className="ellipsis">{r.name}</span></button></td>
              <td>{r.hook}%</td><td>{r.hold}%</td><td>{r.ctr}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
}

/** Suggested: what could be remembered, and beside the word the sources it comes from. */
function Suggested({ id, c, notes, ads, adText, where, openAt, keepNote, keepAd }: {
  id: string; c: ProjectContext; notes: Note[]; ads: AdRow[]; adText: (best: AdRow, n: number) => string;
  where?: (n: Note) => string | undefined; openAt: (versionId?: string, noteId?: string) => void;
  keepNote: (n: Note) => string | null | undefined | void; keepAd: (best: AdRow, text: string) => string | null | undefined | void;
}) {
  const s = useAppState();
  const [numbers, setNumbers] = useState(false);
  const best = bestOf(ads);
  const adLine = best ? adText(best, ads.length) : '';
  const adKept = !!best && c.entries.some((e) => e.source === 'ads' && e.text === adLine);
  const undo = (entry: string | null | undefined | void) => {
    if (!entry) return;
    toast('Remembered', { action: { label: 'Undo', run: () => { actions.removeContext(id, entry); } } });
  };
  return (
    <section className="cx-s">
      <div className="cx-l">
        <h3 className="label">Suggested</h3>
        <span className="cx-srcs" role="group" aria-label="Suggest from">
          <button type="button" className="cx-chip" aria-pressed={c.fromNotes} onClick={() => actions.setContextSource(id, 'fromNotes', !c.fromNotes)} title={c.fromNotes ? 'Stop suggesting from clients’ comments' : 'Suggest from clients’ comments and drawings'}><Icon name="note" size={14} />Comments</button>
          <button type="button" className="cx-chip" aria-pressed={c.ads} onClick={() => actions.setContextSource(id, 'ads', !c.ads)} title={c.ads ? 'Stop suggesting from Meta Ads results' : 'Suggest from Meta Ads results'}><Icon name="chart" size={14} />Meta Ads</button>
        </span>
      </div>
      {notes.length || (best && !adKept) ? (
        <ul className="cx-list">
          {notes.map((n) => {
            const v = sel.version(s, n.versionId);
            const from = `${sel.person(s, n.authorId).short}${v ? `, on ${renderName(s, v)}` : ''}${where?.(n) ? ` · ${where(n)}` : ''}`;
            return <Offer key={n.id} text={n.body} from={from} icon="note" onKeep={() => undo(keepNote(n))} onOpen={v ? () => openAt(n.versionId, n.id) : undefined} />;
          })}
          {best && !adKept ? (
            <Offer text={adLine} from={`Meta Ads · ${best.name}`} icon="chart" onKeep={() => undo(keepAd(best, adLine))}>
              <button type="button" className="ib sm cx-num" aria-expanded={numbers} onClick={() => setNumbers((x) => !x)} aria-label="The numbers" title={numbers ? 'Hide the numbers' : 'The numbers'}><Icon name="chevronDown" /></button>
            </Offer>
          ) : null}
          {best && !adKept && numbers ? <AdsTable rows={ads} openAt={(vid) => openAt(vid)} /> : null}
        </ul>
      ) : null}
    </section>
  );
}

/** One press makes something a project remembers the whole folder's. */
function shareWithFolder(projectId: string, e: ContextEntry, folder: Folder) {
  const d = actions.shareContext(projectId, e.id, folder.id);
  if (!d) return;
  const n = projectsIn(getState(), folder.id).length;
  toast(`Now in the context of ${folder.name}, for ${n === 1 ? 'its project' : `all ${n} projects`}`, { action: { label: 'Undo', run: () => actions.unshareContext(folder.id, projectId, d) } });
}

/* ====================================================================================================
   a project's context
   ==================================================================================================== */

export function ContextSheet({ project: p, open, onClose, onOpenRender }: { project: Project; open: boolean; onClose: () => void; onOpenRender: (versionId: string, noteId?: string) => void }) {
  const s = useAppState();
  const c = ctxOf(s, p.id);
  const folder = sel.folder(s, p.folderId);

  /* what clients said on renders and is not remembered yet, here or in the folder */
  const offers = useMemo(() => {
    if (!c.fromNotes) return [];
    const known = new Set([...c.entries, ...(folder ? ctxOf(s, folder.id).entries : [])].map((e) => e.noteId).filter(Boolean));
    return s.notes
      .filter((n) => n.projectId === p.id && n.versionId && !n.blockId && sel.isClientAuthor(s, n.authorId) && !known.has(n.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  }, [s.notes, s.context, c.fromNotes, p.id, folder?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const ads = c.ads ? adRows(s, p) : [];
  const openAt = (versionId?: string, noteId?: string) => { if (!versionId || !sel.version(s, versionId)) return; onClose(); onOpenRender(versionId, noteId); };
  const fc = folder ? contextCount(s, folder.id) : 0;
  /* oldest first: a new line lands just above the place it was typed */
  const kept = [...c.entries].reverse();

  return (
    <Sheet open={open} onClose={onClose} label="Project context" className="cx" width={680}>
      <header className="cx-h">
        <div>
          <b className="ellipsis">{p.title}</b>
          <span className="cx-sub">
            Context
            {folder ? (
              <button type="button" className="cx-up" onClick={() => { onClose(); openFolderContext(folder.id); }} title={`Open the context of ${folder.name}`}>
                <Icon name="folder" size={14} /><span className="ellipsis">with {folder.name}</span>{fc ? <i>{fc}</i> : null}<Icon name="chevronRight" size={12} />
              </button>
            ) : null}
          </span>
        </div>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>

      <div className="cx-b">
        <section className="cx-s">
          <h3 className="label">Instructions</h3>
          <Instructions id={p.id} open={open} placeholder={folder ? 'How this project should be made, beyond what its folder already says.' : 'How this project should be made: the audience, the tone, what never to do.'} label="Instructions for this project" />
        </section>

        <section className="cx-s">
          <h3 className="label">Remembered{c.entries.length ? <span>{c.entries.length}</span> : null}</h3>
          <ul className="cx-list">
            {kept.map((e) => (
              <Kept key={e.id} holder={p.id} e={e} openAt={openAt} share={folder ? { label: `Use in every project of ${folder.name}`, run: () => shareWithFolder(p.id, e, folder) } : undefined} />
            ))}
            <AddLine onAdd={(text) => actions.addContext(p.id, { text, source: 'you' })} label="Add to what this project remembers" />
          </ul>
        </section>

        <Suggested
          id={p.id} c={c} notes={offers} ads={ads} openAt={openAt}
          adText={(best, n) => `${best.name} keeps ${best.hook}% of viewers past three seconds, the best of ${n} renders (sample numbers).`}
          keepNote={(n) => actions.addContext(p.id, { text: n.body, source: 'notes', versionId: n.versionId, noteId: n.id, by: n.authorId })}
          keepAd={(best, text) => actions.addContext(p.id, { text, source: 'ads', versionId: best.v.id })}
        />
      </div>
    </Sheet>
  );
}

/* ====================================================================================================
   a folder's context: for every project in it
   ==================================================================================================== */

export function FolderContextSheet({ folder: f, open, onClose }: { folder: Folder; open: boolean; onClose: () => void }) {
  const s = useAppState();
  const c = ctxOf(s, f.id);
  const [theirs, setTheirs] = useState(false);
  const projects = useMemo(() => projectsIn(s, f.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [s.projects, f.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = (id?: string) => (id ? sel.project(s, id)?.title : undefined);
  /** a render lives in its project: going to it leaves this page */
  const openAt = (versionId?: string, noteId?: string) => {
    const v = versionId ? sel.version(s, versionId) : undefined;
    if (!v) return;
    onClose();
    navigate(`${routes.project(v.projectId)}?render=${v.id}${noteId ? `&note=${noteId}` : ''}`);
  };

  /* what clients said in any of its projects and nobody kept yet */
  const offers = useMemo(() => {
    if (!c.fromNotes) return [];
    const ids = new Set(projects.map((p) => p.id));
    const known = new Set([...c.entries, ...projects.flatMap((p) => ctxOf(s, p.id).entries)].map((e) => e.noteId).filter(Boolean));
    return s.notes
      .filter((n) => ids.has(n.projectId) && n.versionId && !n.blockId && sel.isClientAuthor(s, n.authorId) && !known.has(n.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  }, [s.notes, s.context, c.fromNotes, projects]); // eslint-disable-line react-hooks/exhaustive-deps

  /* the folder's renders side by side: the four that hold viewers best */
  const ads = useMemo(() => (c.ads
    ? projects.flatMap((p) => adRows(s, p, 2).map((r) => ({ ...r, name: `${p.title} ${r.name}` }))).sort((a, b) => b.hook - a.hook).slice(0, 4)
    : []), [c.ads, projects, s.versions]); // eslint-disable-line react-hooks/exhaustive-deps

  const learned = projects.map((p) => ({ p, pc: ctxOf(s, p.id) })).filter((x) => x.pc.entries.length);
  const learnedN = learned.reduce((n, x) => n + x.pc.entries.length, 0);

  return (
    <Sheet open={open} onClose={onClose} label="Folder context" className="cx" width={680}>
      <header className="cx-h">
        <div>
          <b className="ellipsis">{f.name}</b>
          <span className="cx-sub">Context for {projects.length === 1 ? 'its project' : `its ${projects.length} projects`}</span>
        </div>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>

      <div className="cx-b">
        <section className="cx-s">
          <h3 className="label">Instructions</h3>
          <Instructions id={f.id} open={open} placeholder="How everything in this folder should be made: the client, the audience, the tone, what never to do." label="Instructions for every project in this folder" />
        </section>

        <section className="cx-s">
          <h3 className="label">Remembered{c.entries.length ? <span>{c.entries.length}</span> : null}</h3>
          <ul className="cx-list">
            {[...c.entries].reverse().map((e) => <Kept key={e.id} holder={f.id} e={e} openAt={openAt} where={title(e.projectId)} />)}
            <AddLine onAdd={(text) => actions.addContext(f.id, { text, source: 'you' })} label="Add to what this folder remembers" />
          </ul>
        </section>

        <Suggested
          id={f.id} c={c} notes={offers} ads={ads} openAt={openAt} where={(n) => title(n.projectId)}
          adText={(best) => `${best.name} keeps ${best.hook}% of viewers past three seconds, the best in this folder (sample numbers).`}
          keepNote={(n) => actions.addContext(f.id, { text: n.body, source: 'notes', versionId: n.versionId, noteId: n.id, by: n.authorId, projectId: n.projectId })}
          keepAd={(best, text) => actions.addContext(f.id, { text, source: 'ads', versionId: best.v.id, projectId: best.v.projectId })}
        />

        {learned.length ? (
          <section className="cx-s cx-theirs">
            <button type="button" className="cx-fold" aria-expanded={theirs} onClick={() => setTheirs((x) => !x)}>
              <Icon name="chevronRight" size={14} /><span className="label">From its projects</span><span className="cx-n">{learnedN}</span>
            </button>
            {theirs ? learned.map(({ p, pc }) => (
              <div key={p.id} className="cx-p">
                <button type="button" className="cx-p-h" onClick={() => { onClose(); navigate(routes.doc(p.id)); }} title="Open this project">
                  {p.poster ? <img src={p.poster} alt="" loading="lazy" decoding="async" /> : <i aria-hidden="true" />}
                  <span className="ellipsis">{p.title}</span>
                </button>
                <ul className="cx-list">
                  {pc.entries.map((e) => (
                    <Kept key={e.id} holder={p.id} e={e} openAt={openAt} share={{ label: `Use in every project of ${f.name}`, run: () => shareWithFolder(p.id, e, f) }} />
                  ))}
                </ul>
              </div>
            )) : null}
          </section>
        ) : null}
      </div>
    </Sheet>
  );
}

/** The folder's context opens wherever it is asked for: from Projects, and from a project that lives in the folder. */
export function FolderContextHost() {
  const s = useAppState();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setId((e as CustomEvent<string>).detail);
    window.addEventListener(OPEN_FOLDER_CONTEXT, on);
    return () => window.removeEventListener(OPEN_FOLDER_CONTEXT, on);
  }, []);
  const f = sel.folder(s, id);
  return f ? <FolderContextSheet folder={f} open onClose={() => setId(null)} /> : null;
}

function EditEntry({ text, onDone }: { text: string; onDone: (text: string | null) => void }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = ref.current; if (!el) return; el.focus(); el.setSelectionRange(el.value.length, el.value.length); el.style.height = `${el.scrollHeight}px`; }, []);
  return (
    <textarea
      ref={ref}
      className="cx-edit"
      rows={1}
      defaultValue={text}
      aria-label="Edit what is remembered"
      onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }}
      onBlur={(e) => onDone(e.currentTarget.value.trim() && e.currentTarget.value.trim() !== text ? e.currentTarget.value : null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = text; e.currentTarget.blur(); }
      }}
    />
  );
}
