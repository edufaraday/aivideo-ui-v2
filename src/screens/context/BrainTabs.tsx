/* The four tabs behind the overview: what people said (Rules), what was learned (Memory), what is read (Sources)
   and what the organization has connected (Integrations). Each shows this level first and then, quieter, the
   levels around it, so the reach of every line is seen where it is read. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, fmtAgo, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { ContextEntry, IntegrationId, Note, Project, State, Version } from '@/data/types';
import { INTEGRATIONS, isConnected, type Integration } from '@/data/integrations';
import { routes } from '@/app/router';
import { openChat } from '@/shell/side';
import { Icon } from '@/ui/Icon';
import { Avatar, Menu, Switch } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { RefPicker } from '@/ui/RefPicker';
import { toast } from '@/ui/toast';
import { brandThings, chain, ctxAt, filesAt, folderProjects, holds, levelKey, levelName, linesOf, projectNotes, projectTalks, refsAt, team, usedThings, contextCount, type Level } from './model';
import type { Spot } from './Brain';

const levelIcon = (l: Level) => (l.kind === 'org' ? 'org' : l.kind === 'folder' ? 'folder' : 'projects');
const levelWord = (s: State, l: Level) => (l.kind === 'org' ? 'Organization' : levelName(s, l));
const MARK: Record<ContextEntry['source'], string> = { notes: 'note', ads: 'chart', ava: 'sparkle', you: 'flag', chat: 'chat', file: 'doc' };
const renderName = (s: State, v: Version) => {
  const tls = sel.timelines(s, v.projectId);
  const tl = tls.find((t) => t.id === v.timelineId);
  return `${tls.length > 1 && tl ? `${tl.name} ` : ''}v${v.n}`;
};

/* ---------- parts ---------- */
/** Instructions: typed freely, kept when the field is left or the window closes. */
function Instructions({ id, placeholder, label, focus }: { id: string; placeholder: string; label: string; focus?: boolean }) {
  const [inst, setInst] = useState(() => getState().context?.[id]?.instructions ?? '');
  const instRef = useRef(inst);
  instRef.current = inst;
  useEffect(() => { setInst(getState().context?.[id]?.instructions ?? ''); }, [id]);
  const keep = () => { if (instRef.current.trim() !== (getState().context?.[id]?.instructions ?? '')) actions.setContextInstructions(id, instRef.current.trim()); };
  useEffect(() => keep, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.max(64, el.scrollHeight)}px`; }, [inst]);
  useEffect(() => { if (focus) area.current?.focus(); }, [focus]);
  return <textarea ref={area} className="bn-inst" rows={2} value={inst} onChange={(e) => setInst(e.target.value)} onBlur={keep} placeholder={placeholder} aria-label={label} spellCheck data-at="write" />;
}

function AddLine({ onAdd, label, placeholder }: { onAdd: (text: string) => void; label: string; placeholder: string }) {
  const [draft, setDraft] = useState('');
  return (
    <li className="bn-row bn-add">
      <form onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return; onAdd(draft); setDraft(''); }}>
        <span className="bn-mark" aria-hidden="true"><Icon name="plus" size={15} /></span>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} aria-label={label} />
        {draft.trim() ? <kbd>↵</kbd> : null}
      </form>
    </li>
  );
}

function EditEntry({ text, onDone }: { text: string; onDone: (t: string | null) => void }) {
  const [v, setV] = useState(text);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = ref.current; if (!el) return; el.focus(); el.setSelectionRange(el.value.length, el.value.length); }, []);
  useEffect(() => { const el = ref.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }, [v]);
  return (
    <textarea
      ref={ref} className="bn-edit" rows={1} value={v} onChange={(e) => setV(e.target.value)} aria-label="Edit"
      onBlur={() => onDone(v.trim() && v.trim() !== text ? v.trim() : null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.nativeEvent.stopPropagation(); e.stopPropagation(); setV(text); onDone(null); }
      }}
    />
  );
}

/** One kept thing: where it came from (the mark), the words, and on hover what can be done with it. */
function Kept({ holder, e, openAt, where, share, locked }: {
  holder: string; e: ContextEntry; openAt?: (versionId: string, noteId?: string) => void;
  where?: string; share?: { label: string; run: () => void };
  /** read here, changed where it lives */ locked?: boolean;
}) {
  const s = useAppState();
  const [editing, setEditing] = useState(false);
  const v = e.versionId ? sel.version(s, e.versionId) : undefined;
  const who = e.by ? (e.by === s.viewer.personId ? 'You' : sel.person(s, e.by).short) : '';
  const file = e.fileId ? Object.values(s.context ?? {}).flatMap((c) => c.files ?? []).find((f) => f.id === e.fileId) : undefined;
  const from = e.source === 'notes' ? (v ? `${who ? `${who}, on ` : 'On '}${renderName(s, v)}` : who ? `${who}, in a comment` : 'From a comment')
    : e.source === 'ads' ? 'Meta Ads'
    : e.source === 'ava' ? 'AVA noticed'
    : e.source === 'file' ? (file ? file.name : 'From a document')
    : e.source === 'chat' ? `${who || 'Someone'}, in a conversation`
    : who === 'You' ? 'You wrote this' : `Written by ${who || 'the studio'}`;
  const tip = `${from}${where ? ` · ${where}` : ''} · ${fmtAgoLong(e.at)}`;
  const remove = () => {
    const d = actions.removeContext(holder, e.id);
    if (d) toast('Forgotten', { action: { label: 'Undo', run: () => actions.restoreContext(holder, d) } });
  };
  return (
    <li className={`bn-row is-${e.source}${locked ? ' is-locked' : ''}`} data-at={e.id}>
      {v && openAt ? <button type="button" className="bn-mark" onClick={() => openAt(v.id, e.noteId)} aria-label={`${tip}. Open the render`} data-tip={tip}><Icon name={MARK[e.source]} size={15} /></button>
        : <span className="bn-mark" data-tip={tip}><Icon name={MARK[e.source]} size={15} /></span>}
      {editing ? <EditEntry text={e.text} onDone={(t) => { if (t !== null) actions.editContext(holder, e.id, t); setEditing(false); }} />
        : <p className="bn-t" onClick={locked ? undefined : () => setEditing(true)}>{e.text}</p>}
      {locked ? null : (
        <span className="bn-acts">
          {share ? <button type="button" className="ib sm" onClick={share.run} aria-label={share.label} title={share.label}><Icon name="folder" /></button> : null}
          <button type="button" className="ib sm" onClick={remove} aria-label="Forget" title="Forget"><Icon name="close" /></button>
        </span>
      )}
    </li>
  );
}

/** a level around this one: its name is the way there, its lines are read here and changed there */
function Around({ level, onLevel, children, n }: { level: Level; onLevel: (l: Level) => void; children: ReactNode; n: number }) {
  const s = useAppState();
  if (!n) return null;
  return (
    <section className="bn-sec is-around">
      <button type="button" className="bn-lvl" onClick={() => onLevel(level)} data-tip="Change it there">
        <Icon name={levelIcon(level)} size={14} /><span className="ellipsis">{levelWord(s, level)}</span><i>{n}</i><Icon name="chevronRight" size={13} />
      </button>
      {children}
    </section>
  );
}

function shareWithFolder(projectId: string, e: ContextEntry, folderId: string, folderName: string) {
  const d = actions.shareContext(projectId, e.id, folderId);
  if (!d) return;
  const n = folderProjects(getState(), folderId).length;
  toast(`Now in the context of ${folderName}, for ${n === 1 ? 'its project' : `all ${n} projects`}`, { action: { label: 'Undo', run: () => actions.unshareContext(folderId, projectId, d) } });
}

/* ====================================================================================================
   Rules: what people said
   ==================================================================================================== */
export function RulesTab({ level, onLevel, at }: { level: Level; onLevel: (l: Level) => void; at?: string }) {
  const s = useAppState();
  const key = levelKey(s, level);
  const c = ctxAt(s, level);
  const rules = c.entries.filter((e) => e.source === 'you').reverse();
  const around = chain(s, level).slice(0, -1).reverse();
  const folder = level.kind === 'project' ? sel.folder(s, sel.project(s, level.id)?.folderId) : undefined;
  return (
    <div className="bn-doc">
      <section className="bn-sec">
        <Instructions
          id={key} focus={at === 'write'} label="Instructions"
          placeholder={level.kind === 'org' ? 'How everything here should be made: who it is for, the tone, what never to do.' : level.kind === 'folder' ? 'How everything in this folder should be made: the audience, the tone, what never to do.' : folder ? 'How this project should be made, beyond what its folder already says.' : 'How this project should be made: the audience, the tone, what never to do.'}
        />
        <ul className="bn-list">
          {rules.map((e) => <Kept key={e.id} holder={key} e={e} share={folder && level.kind === 'project' ? { label: `Use in every project of ${folder.name}`, run: () => shareWithFolder(level.id, e, folder.id, folder.name) } : undefined} />)}
          <AddLine onAdd={(text) => actions.addContext(key, { text, source: 'you' })} label="Add a rule" placeholder="Add a rule" />
        </ul>
      </section>
      {around.length ? <h3 className="label bn-also">Also follows</h3> : null}
      {around.map((l) => {
        const lc = ctxAt(s, l);
        const lr = lc.entries.filter((e) => e.source === 'you');
        return (
          <Around key={levelKey(s, l)} level={l} onLevel={onLevel} n={linesOf(s, l).filter((x) => x.origin === 'rules').length}>
            {lc.instructions.trim() ? <p className="bn-inst is-read">{lc.instructions}</p> : null}
            {lr.length ? <ul className="bn-list">{lr.map((e) => <Kept key={e.id} holder={levelKey(s, l)} e={e} locked />)}</ul> : null}
          </Around>
        );
      })}
    </div>
  );
}

/* ====================================================================================================
   Memory: what was learned from the work
   ==================================================================================================== */
type AdRow = { v: Version; name: string; hook: number };
function adRows(s: State, p: Project, max = 4): AdRow[] {
  const hash = (x: string) => [...x].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return s.versions.filter((v) => v.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, max).map((v) => ({ v, name: renderName(s, v), hook: 22 + (hash(v.id) % 19) }));
}

export function MemoryTab({ level, onLevel, onOpenRender, go }: { level: Level; onLevel: (l: Level) => void; onOpenRender: (versionId: string, noteId?: string) => void; onLeave: (to: string) => void; go: (to: Spot) => void }) {
  const s = useAppState();
  const key = levelKey(s, level);
  const c = ctxAt(s, level);
  const learned = c.entries.filter((e) => e.source !== 'you');
  const around = chain(s, level).slice(0, -1).reverse();
  const project = level.kind === 'project' ? sel.project(s, level.id) : undefined;
  const folder = level.kind === 'project' ? sel.folder(s, project?.folderId) : level.kind === 'folder' ? sel.folder(s, level.id) : undefined;
  const inside = level.kind === 'folder' ? folderProjects(s, level.id) : [];
  const offOf = c.off ?? [];

  /* what clients said and nobody kept yet */
  const offers: Note[] = useMemo(() => {
    if (offOf.includes('src:feedback') || level.kind === 'org') return [];
    const ps = project ? [project] : inside;
    const ids = new Set(ps.map((p) => p.id));
    const known = new Set([...c.entries, ...(folder ? ctxAt(s, { kind: 'folder', id: folder.id }).entries : []), ...ps.flatMap((p) => s.context?.[p.id]?.entries ?? [])].map((e) => e.noteId).filter(Boolean));
    return s.notes.filter((n) => ids.has(n.projectId) && n.versionId && !n.blockId && sel.isClientAuthor(s, n.authorId) && !known.has(n.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  }, [s.notes, s.context, key]); // eslint-disable-line react-hooks/exhaustive-deps
  /* once an ad account is connected: the render that holds viewers best (sample numbers) */
  const ad = useMemo(() => {
    if (!isConnected(s, 'meta') || offOf.includes('int:meta') || level.kind === 'org') return null;
    const rows = (project ? adRows(s, project) : inside.flatMap((p) => adRows(s, p, 2).map((r) => ({ ...r, name: `${p.title} ${r.name}` })))).sort((a, b) => b.hook - a.hook);
    const best = rows[0];
    if (!best) return null;
    const text = `${best.name} keeps ${best.hook}% of viewers past three seconds, the best of ${rows.length} renders (sample numbers).`;
    return c.entries.some((e) => e.source === 'ads' && e.text === text) ? null : { best, text };
  }, [s.connections, s.context, s.versions, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const kept = (entry: string | null | undefined | void) => { if (entry) toast('Remembered', { action: { label: 'Undo', run: () => { actions.removeContext(key, entry); } } }); };
  const theirs = inside.map((p) => ({ p, pc: s.context?.[p.id] })).filter((x) => x.pc?.entries.length);
  return (
    <div className="bn-doc">
      <section className="bn-sec">
        {learned.length ? (
          <ul className="bn-list">
            {learned.map((e) => (
              <Kept
                key={e.id} holder={key} e={e} openAt={onOpenRender} where={level.kind === 'folder' && e.projectId ? sel.project(s, e.projectId)?.title : undefined}
                share={folder && level.kind === 'project' ? { label: `Use in every project of ${folder.name}`, run: () => shareWithFolder(level.id, e, folder.id, folder.name) } : undefined}
              />
            ))}
          </ul>
        ) : <p className="bn-quiet">Nothing learned here yet</p>}
      </section>
      {offers.length || ad ? (
        <section className="bn-sec">
          <h3 className="label">AVA suggests</h3>
          <ul className="bn-list">
            {offers.map((n) => {
              const v = sel.version(s, n.versionId);
              const from = `${sel.person(s, n.authorId).short}${v ? `, on ${renderName(s, v)}` : ''}${level.kind === 'folder' ? ` · ${sel.project(s, n.projectId)?.title ?? ''}` : ''}`;
              return (
                <li key={n.id} className="bn-row is-offer">
                  <button type="button" className="bn-offer" onClick={() => kept(actions.addContext(key, { text: n.body, source: 'notes', versionId: n.versionId, noteId: n.id, by: n.authorId, ...(level.kind === 'folder' ? { projectId: n.projectId } : {}) }))} aria-label={`Remember: ${n.body}`}>
                    <span className="bn-mark" data-tip="Remember" data-tip-side="left"><Icon name="plus" size={15} /></span>
                    <span className="bn-t">{n.body}</span>
                  </button>
                  <span className="bn-acts">{v ? <button type="button" className="ib sm" onClick={() => onOpenRender(n.versionId, n.id)} aria-label={`${from}. Open the render`} title={from}><Icon name="note" /></button> : null}</span>
                </li>
              );
            })}
            {ad ? (
              <li className="bn-row is-offer">
                <button type="button" className="bn-offer" onClick={() => kept(actions.addContext(key, { text: ad.text, source: 'ads', versionId: ad.best.v.id, ...(level.kind === 'folder' ? { projectId: ad.best.v.projectId } : {}) }))} aria-label={`Remember: ${ad.text}`}>
                  <span className="bn-mark" data-tip="Remember" data-tip-side="left"><Icon name="plus" size={15} /></span>
                  <span className="bn-t">{ad.text}</span>
                </button>
                <span className="bn-acts"><button type="button" className="ib sm" onClick={() => go({ tab: 'integrations', at: 'meta' })} aria-label="Meta Ads" title="Meta Ads"><IntegrationMark id="meta" size={16} /></button></span>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
      {theirs.length ? (
        <section className="bn-sec">
          <h3 className="label">Learned in its projects</h3>
          {theirs.map(({ p, pc }) => (
            <div key={p.id} className="bn-theirs">
              <button type="button" className="bn-lvl" onClick={() => onLevel({ kind: 'project', id: p.id })}>
                {p.poster ? <img src={p.poster} alt="" loading="lazy" decoding="async" /> : <Icon name="projects" size={14} />}<span className="ellipsis">{p.title}</span><i>{pc!.entries.length}</i><Icon name="chevronRight" size={13} />
              </button>
              <ul className="bn-list">
                {pc!.entries.map((e) => <Kept key={e.id} holder={p.id} e={e} openAt={onOpenRender} share={folder ? { label: `Use in every project of ${folder.name}`, run: () => shareWithFolder(p.id, e, folder.id, folder.name) } : undefined} />)}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
      {around.some((l) => ctxAt(s, l).entries.some((e) => e.source !== 'you')) ? <h3 className="label bn-also">Also remembers</h3> : null}
      {around.map((l) => {
        const le = ctxAt(s, l).entries.filter((e) => e.source !== 'you');
        return (
          <Around key={levelKey(s, l)} level={l} onLevel={onLevel} n={le.length}>
            <ul className="bn-list">{le.map((e) => <Kept key={e.id} holder={levelKey(s, l)} e={e} openAt={onOpenRender} locked />)}</ul>
          </Around>
        );
      })}
    </div>
  );
}

/* ====================================================================================================
   Sources: what is read
   ==================================================================================================== */
function Sec({ id, name, n, children, action, level, canOff }: { id: string; name: string; n?: number; children: ReactNode; action?: ReactNode; level: Level; canOff?: boolean }) {
  const s = useAppState();
  const key = levelKey(s, level);
  const off = !!ctxAt(s, level).off?.includes(`src:${id}`);
  return (
    <section className={`bn-sec bn-source${off ? ' is-off' : ''}`} data-at={id}>
      <div className="bn-sec-h">
        <h3 className="label">{name}{n !== undefined ? <span>{n}</span> : null}</h3>
        <span className="bn-sec-a">
          {action}
          {canOff ? <button type="button" className="ib sm bn-eye" aria-pressed={off} aria-label={off ? `Read ${name.toLowerCase()} here` : `Stop reading ${name.toLowerCase()} here`} data-tip={off ? 'Not read here' : 'Read here'} onClick={() => actions.toggleContextOff(key, `src:${id}`, !off)}><Icon name={off ? 'eyeOff' : 'eye'} /></button> : null}
        </span>
      </div>
      {off ? null : children}
    </section>
  );
}

export function SourcesTab({ level, onLevel, onOpenRender, onLeave }: { level: Level; onLevel: (l: Level) => void; onOpenRender: (versionId: string, noteId?: string) => void; onLeave: (to: string) => void }) {
  const s = useAppState();
  const key = levelKey(s, level);
  const p = level.kind === 'project' ? sel.project(s, level.id) : undefined;
  const refs = refsAt(s, level);
  const files = filesAt(s, level);
  const addRef = useRef<HTMLButtonElement | null>(null);
  const [picking, setPicking] = useState(false);
  const fileIn = useRef<HTMLInputElement | null>(null);
  const [reading, setReading] = useState<string[]>([]);
  const [drop, setDrop] = useState(false);
  const take = (list: FileList | File[] | null) => {
    [...(list ?? [])].slice(0, 6).forEach((f) => {
      const size = f.size > 1_048_576 ? `${(f.size / 1_048_576).toFixed(f.size > 10_485_760 ? 0 : 1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`;
      const id = actions.addContextFile(key, { name: f.name, size });
      setReading((r) => [...r, id]);
      window.setTimeout(() => { actions.readContextFile(key, id, 'Read, and kept in mind here'); setReading((r) => r.filter((x) => x !== id)); }, 1700);
    });
  };
  const notes = p ? projectNotes(s, p).filter((n) => !n.blockId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const kept = new Set((ctxAt(s, level).entries ?? []).map((e) => e.noteId).filter(Boolean));
  const versions = p ? [...sel.versions(s, p.id)].reverse() : [];
  const talks = p ? projectTalks(s, p) : [];
  const things = p ? usedThings(s, p) : level.kind === 'org' ? brandThings(s) : [];
  const inside = level.kind === 'folder' ? folderProjects(s, level.id) : [];
  const folders = level.kind === 'org' ? sel.folders(s) : [];
  const people = level.kind === 'org' ? team(s) : [];
  return (
    <div className="bn-doc is-sources">
      {p ? (
        <Sec id="feedback" name="Comments" n={notes.length} level={level} canOff>
          {notes.length ? (
            <ul className="bn-items">
              {notes.slice(0, 5).map((n) => {
                const v = sel.version(s, n.versionId);
                const who = sel.person(s, n.authorId);
                return (
                  <li key={n.id} className="bn-item">
                    <button type="button" className="bn-item-b" onClick={() => (v ? onOpenRender(v.id, n.id) : undefined)}>
                      <Avatar person={who} size="xs" />
                      <span className="bn-item-t">{n.body}</span>
                      <span className="bn-item-m">{who.short}{v ? ` · ${renderName(s, v)}` : ''} · {fmtAgo(n.createdAt)}</span>
                    </button>
                    {kept.has(n.id) ? <span className="bn-kept" data-tip="Remembered"><Icon name="check" size={14} /></span>
                      : <button type="button" className="ib sm bn-keep" aria-label="Remember" title="Remember" onClick={() => { const id = actions.addContext(key, { text: n.body, source: 'notes', versionId: n.versionId || undefined, noteId: n.id, by: n.authorId }); if (id) toast('Remembered', { action: { label: 'Undo', run: () => { actions.removeContext(key, id); } } }); }}><Icon name="plus" /></button>}
                  </li>
                );
              })}
            </ul>
          ) : <p className="bn-quiet">No comments yet</p>}
        </Sec>
      ) : null}
      {p ? (
        <Sec id="renders" name="Renders" n={versions.length} level={level} canOff>
          {versions.length ? (
            <ul className="bn-strip">
              {versions.slice(0, 8).map((v) => (
                <li key={v.id}>
                  <button type="button" className="bn-shot" onClick={() => onOpenRender(v.id)} data-tip={`${renderName(s, v)} · ${fmtAgo(v.createdAt)}`}>
                    {v.poster ? <img src={v.poster} alt="" loading="lazy" decoding="async" /> : null}
                    <b>v{v.n}</b>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="bn-quiet">Nothing rendered yet</p>}
        </Sec>
      ) : null}
      {p ? (
        <Sec id="talks" name="Conversations" n={talks.length} level={level} canOff>
          {talks.length ? (
            <ul className="bn-items">
              {talks.map((t) => (
                <li key={t.key} className="bn-item">
                  <button type="button" className="bn-item-b" onClick={() => { actions.openChat(p.id, t.key.split('/')[1] ?? ''); onLeave(routes.project(p.id)); window.setTimeout(openChat, 80); }}>
                    <span className="bn-mark"><Icon name="chat" size={15} /></span>
                    <span className="bn-item-t">{t.title}</span>
                    <span className="bn-item-m">{t.n} {t.n === 1 ? 'line' : 'lines'} · {fmtAgo(t.at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="bn-quiet">No conversations yet</p>}
        </Sec>
      ) : null}
      {inside.length ? (
        <Sec id="projects" name="Projects" n={inside.length} level={level}>
          <ul className="bn-items">
            {inside.map((x) => (
              <li key={x.id} className="bn-item">
                <button type="button" className="bn-item-b" onClick={() => onLevel({ kind: 'project', id: x.id })}>
                  {x.poster ? <img className="bn-item-p" src={x.poster} alt="" loading="lazy" decoding="async" /> : <span className="bn-mark"><Icon name="projects" size={15} /></span>}
                  <span className="bn-item-t">{x.title}</span>
                  <span className="bn-item-m">{contextCount(s, x.id) ? `Knows ${contextCount(s, x.id)}` : 'Nothing of its own yet'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sec>
      ) : null}
      {level.kind === 'org' && folders.length ? (
        <Sec id="projects" name="Folders" n={folders.length} level={level}>
          <ul className="bn-items">
            {folders.map((f) => (
              <li key={f.id} className="bn-item">
                <button type="button" className="bn-item-b" onClick={() => onLevel({ kind: 'folder', id: f.id })}>
                  <span className="bn-mark"><Icon name="folder" size={15} /></span>
                  <span className="bn-item-t">{f.name}</span>
                  <span className="bn-item-m">{folderProjects(s, f.id).length} projects · knows {holds(s, { kind: 'folder', id: f.id })}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sec>
      ) : null}
      <Sec
        id="refs" name="References" n={refs.length} level={level}
        action={<button type="button" className="bn-act" ref={addRef} onClick={() => setPicking(true)} aria-expanded={picking}><Icon name="plus" size={14} />Add</button>}
      >
        {refs.length ? (
          <ul className="bn-cards">
            {refs.map((r) => (
              <li key={r.key} className="bn-card">
                <button type="button" className="bn-card-b" onClick={() => onLeave(r.href)} data-tip="Open">
                  <span className="bn-card-i">{r.image ? <img src={r.image} alt="" loading="lazy" decoding="async" /> : <Icon name={r.icon} size={18} />}</span>
                  <span className="bn-card-t"><b className="ellipsis">{r.name}</b><em className="ellipsis">{r.kind}</em></span>
                </button>
                <button type="button" className="ib sm bn-card-x" aria-label={`Remove ${r.name}`} title="Remove" onClick={() => actions.removeContextRef(key, r.ref)}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        ) : null}
        {picking ? (
          <RefPicker
            anchor={addRef.current} place="below" width={560} picked={refs.map((r) => r.key)}
            onPick={(info, keep) => { actions.addContextRef(key, info.ref); if (!keep) setPicking(false); }}
            onClose={() => setPicking(false)}
          />
        ) : null}
      </Sec>
      <Sec
        id="files" name="Documents" n={files.length} level={level}
        action={<button type="button" className="bn-act" onClick={() => fileIn.current?.click()}><Icon name="upload" size={14} />Upload</button>}
      >
        <input ref={fileIn} type="file" multiple hidden accept=".pdf,.doc,.docx,.txt,.md,.rtf,.ppt,.pptx,.key,.csv,.xlsx" onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
        <ul
          className={`bn-files${drop ? ' is-drop' : ''}`}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrop(true); } }}
          onDragLeave={() => setDrop(false)} onDrop={(e) => { e.preventDefault(); setDrop(false); take(e.dataTransfer.files); }}
        >
          {files.map((f) => {
            const busy = reading.includes(f.id);
            const learned = ctxAt(s, level).entries.filter((e) => e.fileId === f.id).length;
            return (
              <li key={f.id} className={`bn-file${busy ? ' is-reading' : ''}`}>
                <span className="bn-ext">{f.ext}</span>
                <span className="bn-file-t"><b className="ellipsis">{f.name}</b><em className="ellipsis">{busy ? 'Reading' : f.about}</em></span>
                <span className="bn-file-m">{f.pages ? `${f.pages} pages · ` : ''}{f.size}{learned ? ` · ${learned} kept` : ''}</span>
                <button type="button" className="ib sm bn-card-x" aria-label={`Remove ${f.name}`} title="Remove" onClick={() => actions.removeContextFile(key, f.id)}><Icon name="close" /></button>
              </li>
            );
          })}
          {!files.length ? <li className="bn-file is-empty"><button type="button" onClick={() => fileIn.current?.click()}><Icon name="upload" size={16} />A brand book, a brief, a script</button></li> : null}
        </ul>
      </Sec>
      {things.length ? (
        <Sec id="library" name={level.kind === 'org' ? 'Brand' : 'Library'} n={things.length} level={level} canOff={!!p}>
          <ul className="bn-cards">
            {things.slice(0, 8).map((i) => (
              <li key={i.id} className="bn-card">
                <button type="button" className="bn-card-b" onClick={() => onLeave(routes.libraryItem(i.id, i.libraryId))} data-tip="Open in the Library">
                  <span className="bn-card-i">{i.images[0] ? <img src={i.images[0]} alt="" loading="lazy" decoding="async" /> : <Icon name={i.kind === 'voice' ? 'wave' : 'library'} size={18} />}</span>
                  <span className="bn-card-t"><b className="ellipsis">{i.name}</b><em className="ellipsis">{i.kind}</em></span>
                </button>
              </li>
            ))}
          </ul>
        </Sec>
      ) : null}
      {people.length ? (
        <Sec id="team" name="Team" n={people.length} level={level}>
          <ul className="bn-cards">
            {people.map((x) => (
              <li key={x.id} className="bn-card is-person">
                <span className="bn-card-b"><Avatar person={x} size="sm" /><span className="bn-card-t"><b className="ellipsis">{x.name}</b><em className="ellipsis">{x.title}</em></span></span>
              </li>
            ))}
          </ul>
        </Sec>
      ) : null}
    </div>
  );
}

/* ====================================================================================================
   Integrations: connected once, for the organization; used or not at each level
   ==================================================================================================== */
export function IntegrationsTab({ level, at }: { level: Level; at?: string }) {
  const s = useAppState();
  const key = level.kind === 'org' ? null : levelKey(s, level);
  const [open, setOpen] = useState<IntegrationId | null>(null);
  const [busy, setBusy] = useState<IntegrationId | null>(null);
  const [just, setJust] = useState<IntegrationId | null>(null);
  useEffect(() => { if (at && INTEGRATIONS.some((i) => i.id === at) && !isConnected(getState(), at as IntegrationId)) setOpen(at as IntegrationId); }, [at]);
  const connect = (i: Integration) => {
    setBusy(i.id);
    window.setTimeout(() => { actions.connect(i.id, i.account); setBusy(null); setOpen(null); setJust(i.id); window.setTimeout(() => setJust(null), 1600); }, 1100);
  };
  const order = [...INTEGRATIONS].sort((a, b) => Number(isConnected(s, b.id)) - Number(isConnected(s, a.id)));
  return (
    <ul className="bn-ints-grid">
      {order.map((i) => {
        const con = sel.connection(s, i.id);
        const off = !!key && !!s.context?.[key]?.off?.includes(`int:${i.id}`);
        const isOpen = open === i.id && !con;
        return (
          <li key={i.id} className={`bn-int${con ? ' is-on' : ''}${isOpen ? ' is-open' : ''}${just === i.id ? ' is-just' : ''}${off ? ' is-off' : ''}`} data-at={i.id}>
            <div className="bn-int-h">
              <span className="bn-int-m"><IntegrationMark id={i.id} size={22} /></span>
              <span className="bn-int-t"><b>{i.name}</b><em>{con ? `${con.account} · ${fmtAgo(con.at)}` : i.kind}</em></span>
              {con ? (
                <span className="bn-int-a">
                  {key ? <span data-tip={off ? 'Not used here' : 'Used here'}><Switch checked={!off} onChange={(v) => actions.toggleContextOff(key, `int:${i.id}`, !v)} label={`Use ${i.name} here`} /></span> : null}
                  <Menu
                    trigger={(props) => <button type="button" className="ib sm" aria-label={`${i.name} options`} title="More" {...props}><Icon name="more" /></button>} align="end" width={220}
                    items={[{ label: 'Disconnect', icon: 'close', danger: true, onSelect: () => { const d = actions.disconnect(i.id); if (d) toast(`${i.name} disconnected`, { action: { label: 'Undo', run: () => actions.connect(d.id, d.account) } }); } }]}
                  />
                </span>
              ) : isOpen ? null : <button type="button" className="bn-int-c" onClick={() => setOpen(i.id)}>Connect</button>}
            </div>
            <p className="bn-int-g">{i.gives}</p>
            {isOpen ? (
              <div className="bn-int-step">
                <ul>{i.reads.map((r) => <li key={r}><Icon name="check" size={14} />{r}</li>)}</ul>
                <div className="bn-int-f">
                  <span className="bn-int-acc"><Icon name="org" size={14} />{i.account}</span>
                  <button type="button" className="btn ghost sm" onClick={() => setOpen(null)} disabled={busy === i.id}>Cancel</button>
                  <button type="button" className="btn ink sm" onClick={() => connect(i)} disabled={busy === i.id} data-busy={busy === i.id || undefined}>{busy === i.id ? 'Connecting' : 'Connect'}</button>
                </div>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
