/* Context: what a project knows, and what a folder knows for every project in it.

   A project gathers knowledge as it goes: how it should be made, what clients said on its renders, how its
   renders did as ads. AVA and Claude keep it in mind in everything they make here. It lives beside the work, not
   in it: the project's three-dot menu opens it, and it closes again.

   A folder keeps the same three parts for all the projects in it. A project in a folder uses the folder's context
   on top of its own, so what a series, a client or a campaign needs is said once. The folder's context also lists
   what each of its projects has learned, and one press makes any of it the whole folder's.

   Three parts, in the order of how often they are touched:
   - Instructions: how this should be made, in the person's own words.
   - Memory: single things worth remembering, each with where it came from. One that came from a client's comment
     opens the render it was written on.
   - Sources: what feeds the memory by itself. Comments on renders today; ad results once that connection exists
     (the numbers shown for it are samples). */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, fmtAgo, getState, sel, useAppState } from '@/data/store';
import type { ContextEntry, Folder, Note, Project, ProjectContext, State, Version } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Sheet, Switch } from '@/ui/parts';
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
    return { v, name: renderName(s, v), hook: 22 + (h % 19), hold: 8 + ((h >> 5) % 11), ctr: Math.round((0.9 + ((h >> 9) % 14) / 10) * 10) / 10 };
  });
}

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
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.max(76, el.scrollHeight)}px`; }, [inst, open]);
  return <textarea ref={area} className="ctx-inst" value={inst} onChange={(e) => setInst(e.target.value)} onBlur={keep} placeholder={placeholder} aria-label={label} spellCheck />;
}

function AddLine({ onAdd, placeholder, label }: { onAdd: (text: string) => void; placeholder: string; label: string }) {
  const [draft, setDraft] = useState('');
  return (
    <form className="ctx-add" onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return; onAdd(draft); setDraft(''); }}>
      <Icon name="plus" size={16} />
      <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} aria-label={label} />
      {draft.trim() ? <button type="submit" className="btn xs ink">Remember</button> : null}
    </form>
  );
}

/** One remembered thing: where it came from, when, and the words. `holder` is the project or the folder that keeps it. */
function Entry({ holder, e, openAt, where, action }: { holder: string; e: ContextEntry; openAt: (versionId: string, noteId?: string) => void; /** the project it was learned in, said by a folder */ where?: string; action?: ReactNode }) {
  const s = useAppState();
  const [editing, setEditing] = useState(false);
  const v = e.versionId ? sel.version(s, e.versionId) : undefined;
  const who = e.by ? (e.by === s.viewer.personId ? 'You' : sel.person(s, e.by).short) : '';
  const tail = where ? ` · ${where}` : '';
  const remove = () => {
    const d = actions.removeContext(holder, e.id);
    if (d) toast('Forgotten', { action: { label: 'Undo', run: () => actions.restoreContext(holder, d) } });
  };
  return (
    <li className={`ctx-e is-${e.source}`}>
      <div className="ctx-e-h">
        {e.source === 'notes' ? (
          v ? <button type="button" className="ctx-from" onClick={() => openAt(v.id, e.noteId)} title="Open the render this was said on"><Icon name="note" size={14} /><span className="ellipsis">{who ? `${who}, on ` : 'On '}{renderName(s, v)}{tail}</span><Icon name="chevronRight" size={12} /></button>
            : <span className="ctx-from"><Icon name="note" size={14} /><span className="ellipsis">{who ? `${who}, in a comment` : 'From a comment'}{tail}</span></span>
        ) : e.source === 'ads' ? (
          <span className="ctx-from"><Icon name="filter" size={14} /><span className="ellipsis">Meta Ads{tail}</span></span>
        ) : e.source === 'ava' ? (
          <span className="ctx-from"><Icon name="star" size={14} /><span className="ellipsis">AVA noticed{tail}</span></span>
        ) : (
          <span className="ctx-from"><Icon name="user" size={14} /><span className="ellipsis">{who === 'You' ? 'You added this' : `Added by ${who || 'the studio'}`}{tail}</span></span>
        )}
        <time dateTime={e.at}>{fmtAgo(e.at)}</time>
        {action}
        <button type="button" className="ib sm ctx-x" onClick={remove} aria-label="Forget this" title="Forget this"><Icon name="close" /></button>
      </div>
      {editing ? (
        <EditEntry text={e.text} onDone={(t) => { if (t !== null) actions.editContext(holder, e.id, t); setEditing(false); }} />
      ) : (
        <p className="ctx-t" onClick={() => setEditing(true)} title="Click to edit">{e.text}</p>
      )}
    </li>
  );
}

/** what clients said on renders and is not remembered yet: offered, never added by itself */
function Offers({ notes, title, onRemember, openAt, where }: { notes: Note[]; title: string; onRemember: (n: Note) => void; openAt: (versionId: string, noteId?: string) => void; /** the project a comment was made in, said by a folder */ where?: (n: Note) => string | undefined }) {
  const s = useAppState();
  if (!notes.length) return null;
  return (
    <div className="ctx-offers">
      <h4>{title}</h4>
      {notes.map((n) => {
        const v = sel.version(s, n.versionId);
        return (
          <div key={n.id} className="ctx-o">
            <div>
              <p className="ctx-o-t">{n.body}</p>
              <button type="button" className="ctx-from" onClick={() => openAt(n.versionId, n.id)}><span className="ellipsis">{sel.person(s, n.authorId).short}{v ? `, on ${renderName(s, v)}` : ''}{where?.(n) ? ` · ${where(n)}` : ''}</span><Icon name="chevronRight" size={12} /></button>
            </div>
            <button type="button" className="btn xs" onClick={() => onRemember(n)}>Remember</button>
          </div>
        );
      })}
    </div>
  );
}

function AdsTable({ rows, first, openAt, onRemember }: { rows: AdRow[]; first: string; openAt: (versionId: string) => void; onRemember: (best: AdRow) => void }) {
  const best = rows.length ? [...rows].sort((a, b) => b.hook - a.hook)[0] : undefined;
  return (
    <div className="ctx-ads">
      <table>
        <thead><tr><th>{first}</th><th>Hook</th><th>Hold</th><th>CTR</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.v.id} className={r === best ? 'is-best' : ''}>
              <td><button type="button" className="ctx-from" onClick={() => openAt(r.v.id)}><span className="ellipsis">{r.name}</span></button></td>
              <td>{r.hook}%</td><td>{r.hold}%</td><td>{r.ctr}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ctx-ads-f">
        <span>Sample numbers. The real connection comes later.</span>
        {best ? <button type="button" className="btn xs" onClick={() => onRemember(best)}>Remember the best</button> : null}
      </div>
    </div>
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

  return (
    <Sheet open={open} onClose={onClose} label="Project context" className="ctx" width={620}>
      <header className="ctx-h">
        <div>
          <b>Project context</b>
          <span>What AVA and Claude keep in mind in {p.title.trim() || 'this project'}. It grows with the project.</span>
        </div>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>

      <div className="ctx-b">
        {folder ? <FromFolder folder={folder} onOpen={() => { onClose(); openFolderContext(folder.id); }} /> : null}

        <section className="ctx-s">
          <h3 className="label">Instructions</h3>
          <Instructions id={p.id} open={open} placeholder={folder ? 'How this project should be made, beyond what its folder already says.' : 'How this project should be made: the audience, the tone, what never to do.'} label="Instructions for this project" />
        </section>

        <section className="ctx-s">
          <h3 className="label">Memory{c.entries.length ? <span>{c.entries.length}</span> : null}</h3>
          <AddLine onAdd={(text) => actions.addContext(p.id, { text, source: 'you' })} placeholder="Add something worth remembering" label="Add to this project’s memory" />
          {c.entries.length ? (
            <ul className="ctx-list">
              {c.entries.map((e) => (
                <Entry key={e.id} holder={p.id} e={e} openAt={openAt} action={folder ? (
                  <button type="button" className="ib sm ctx-up" onClick={() => shareWithFolder(p.id, e, folder)} aria-label={`Share with the folder ${folder.name}`} title={`Share with the folder: every project in ${folder.name} will use it`}><Icon name="folder" /></button>
                ) : null} />
              ))}
            </ul>
          ) : (
            <p className="ctx-none">Nothing yet. What you add here, and what you keep from clients’ comments, is used in everything AVA makes for this project.</p>
          )}
          <Offers notes={offers} title="From clients’ comments, not remembered yet" openAt={openAt} onRemember={(n) => actions.addContext(p.id, { text: n.body, source: 'notes', versionId: n.versionId, noteId: n.id, by: n.authorId })} />
        </section>

        <section className="ctx-s">
          <h3 className="label">Sources</h3>
          <div className="ctx-src">
            <Icon name="note" size={18} />
            <div><b>Clients’ comments and drawings</b><span>What clients say on a render is offered here to remember, with the render it was said on.</span></div>
            <Switch checked={c.fromNotes} onChange={(on) => actions.setContextSource(p.id, 'fromNotes', on)} label="Offer clients’ comments" />
          </div>
          <div className="ctx-src">
            <Icon name="filter" size={18} />
            <div><b>Meta Ads results</b><span>How each render does as an ad, so the next one starts from what worked.</span></div>
            <Switch checked={c.ads} onChange={(on) => actions.setContextSource(p.id, 'ads', on)} label="Use Meta Ads results" />
          </div>
          {c.ads ? (
            ads.length ? (
              <AdsTable rows={ads} first="Render" openAt={(id) => openAt(id)} onRemember={(best) => actions.addContext(p.id, { text: `${best.name} keeps ${best.hook}% of viewers past three seconds, the best of ${ads.length} renders (sample numbers).`, source: 'ads', versionId: best.v.id })} />
            ) : <p className="ctx-none">Results appear here once this project has a render running as an ad.</p>
          ) : null}
        </section>
      </div>
    </Sheet>
  );
}

/** At the top of a project's context: what its folder already knows. It opens the folder's context, where it is changed. */
function FromFolder({ folder, onOpen }: { folder: Folder; onOpen: () => void }) {
  const s = useAppState();
  const c = ctxOf(s, folder.id);
  const n = projectsIn(s, folder.id).length;
  const inst = c.instructions.trim();
  const has = !!inst || c.entries.length > 0;
  return (
    <section className={`ctx-ff${has ? '' : ' is-empty'}`} aria-label={`From the folder ${folder.name}`}>
      <button type="button" className="ctx-ff-h" onClick={onOpen} title="Open the folder’s context">
        <Icon name="folder" size={18} />
        <span>
          <b className="ellipsis">From the folder {folder.name}</b>
          <small>{has ? `Used here too, and in ${n === 1 ? 'no other project yet' : n === 2 ? 'the other project in it' : `the other ${n - 1} projects in it`}.` : 'The folder keeps no context yet. What you add there is used in every project in it.'}</small>
        </span>
        <Icon name="chevronRight" size={14} />
      </button>
      {inst ? <p className="ctx-ff-i">{inst}</p> : null}
      {c.entries.length ? (
        <ul className="ctx-ff-l">
          {c.entries.slice(0, 3).map((e) => <li key={e.id}>{e.text}</li>)}
          {c.entries.length > 3 ? <li className="is-more">and {c.entries.length - 3} more</li> : null}
        </ul>
      ) : null}
    </section>
  );
}

/* ====================================================================================================
   a folder's context: for every project in it
   ==================================================================================================== */

export function FolderContextSheet({ folder: f, open, onClose }: { folder: Folder; open: boolean; onClose: () => void }) {
  const s = useAppState();
  const c = ctxOf(s, f.id);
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

  const learned = projects.map((p) => ({ p, pc: ctxOf(s, p.id) })).filter((x) => x.pc.instructions.trim() || x.pc.entries.length);

  return (
    <Sheet open={open} onClose={onClose} label="Folder context" className="ctx" width={620}>
      <header className="ctx-h">
        <div>
          <b>Folder context</b>
          <span>What AVA and Claude keep in mind in every project in {f.name}.{projects.length > 1 ? ` ${projects.length} projects share it.` : ''}</span>
        </div>
        <button type="button" className="ib" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      </header>

      <div className="ctx-b">
        <section className="ctx-s">
          <h3 className="label">Instructions</h3>
          <Instructions id={f.id} open={open} placeholder="How everything in this folder should be made: the client, the audience, the tone, what never to do." label="Instructions for every project in this folder" />
        </section>

        <section className="ctx-s">
          <h3 className="label">Memory{c.entries.length ? <span>{c.entries.length}</span> : null}</h3>
          <AddLine onAdd={(text) => actions.addContext(f.id, { text, source: 'you' })} placeholder="Add something every project here should remember" label="Add to this folder’s memory" />
          {c.entries.length ? (
            <ul className="ctx-list">
              {c.entries.map((e) => <Entry key={e.id} holder={f.id} e={e} openAt={openAt} where={title(e.projectId)} />)}
            </ul>
          ) : (
            <p className="ctx-none">Nothing yet. What you add here is used in every project in this folder, on top of what each project knows by itself.</p>
          )}
          <Offers notes={offers} title="From clients’ comments in this folder, not remembered yet" openAt={openAt} where={(n) => title(n.projectId)} onRemember={(n) => actions.addContext(f.id, { text: n.body, source: 'notes', versionId: n.versionId, noteId: n.id, by: n.authorId, projectId: n.projectId })} />
        </section>

        {learned.length ? (
          <section className="ctx-s">
            <h3 className="label">In its projects</h3>
            <p className="ctx-none">What each project knows by itself. Share any of it, and every project in the folder uses it.</p>
            {learned.map(({ p, pc }) => (
              <div key={p.id} className="ctx-p">
                <button type="button" className="ctx-p-h" onClick={() => { onClose(); navigate(routes.doc(p.id)); }} title="Open this project">
                  {p.poster ? <img src={p.poster} alt="" loading="lazy" decoding="async" /> : <i aria-hidden="true" />}
                  <b className="ellipsis">{p.title}</b>
                  <span>{pc.entries.length ? `${pc.entries.length} remembered` : 'Instructions'}</span>
                  <Icon name="chevronRight" size={12} />
                </button>
                {pc.instructions.trim() ? <p className="ctx-p-i">{pc.instructions}</p> : null}
                {pc.entries.length ? (
                  <ul className="ctx-list">
                    {pc.entries.map((e) => (
                      <Entry key={e.id} holder={p.id} e={e} openAt={openAt} action={
                        <button type="button" className="btn xs ctx-share" onClick={() => shareWithFolder(p.id, e, f)} title={`Every project in ${f.name} will use it`}>Share with folder</button>
                      } />
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </section>
        ) : null}

        <section className="ctx-s">
          <h3 className="label">Sources</h3>
          <div className="ctx-src">
            <Icon name="note" size={18} />
            <div><b>Clients’ comments and drawings</b><span>What clients say on any render in this folder is offered here, to remember for all of it.</span></div>
            <Switch checked={c.fromNotes} onChange={(on) => actions.setContextSource(f.id, 'fromNotes', on)} label="Offer clients’ comments" />
          </div>
          <div className="ctx-src">
            <Icon name="filter" size={18} />
            <div><b>Meta Ads results</b><span>How the folder’s renders do as ads, side by side, so every project starts from what worked.</span></div>
            <Switch checked={c.ads} onChange={(on) => actions.setContextSource(f.id, 'ads', on)} label="Use Meta Ads results" />
          </div>
          {c.ads ? (
            ads.length ? (
              <AdsTable rows={ads} first="Render" openAt={(id) => openAt(id)} onRemember={(best) => actions.addContext(f.id, { text: `${best.name} keeps ${best.hook}% of viewers past three seconds, the best in this folder (sample numbers).`, source: 'ads', versionId: best.v.id, projectId: best.v.projectId })} />
            ) : <p className="ctx-none">Results appear here once a project in this folder has a render running as an ad.</p>
          ) : null}
        </section>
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
      className="ctx-edit"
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
