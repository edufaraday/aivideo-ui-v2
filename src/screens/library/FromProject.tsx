/* A project and a folder of Storage, linked from either side (prefix lar-).

   A project is where a video is made; Storage is where its work is kept and found again. The two are joined in one
   window with two halves, and the window is the same whichever side it is opened from:

   - From Project (in a folder): the projects on the left, what the chosen project holds on the right. Tick what to
     bring, or let the folder keep in sync so new work arrives by itself.
   - Sync with Folder (in a project): the folders of Storage on the left, what of the project to sync on the right.

   What a project holds is said with the same five words in both: renders, generated assets, uploaded files, code,
   other. A render is never copied: the folder holds the project's own render, with the same comments. Everything
   else arrives as a file that knows where it came from, so nothing is brought twice. */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { actions, fmtAgo, fmtTime, getState, sel, syncKindsOf, useAppState } from '@/data/store';
import type { Library, MaterialKind, Project, State, Version } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { arOf, arStyle, RenderPic } from '@/screens/project/media/frame';
import { Icon } from '@/ui/Icon';
import { Dialog, Menu, Switch } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { useAssets, type Asset } from './assets';
import { everyFolderIn, folderLabel, foldersInside, type Scope } from './space';
import './from-project.css';

/* ---------- what a project holds ---------- */

export const KINDS: { key: MaterialKind; label: string; one: string; icon: string }[] = [
  { key: 'render', label: 'Renders', one: 'render', icon: 'render' },
  { key: 'generated', label: 'Generated assets', one: 'generated asset', icon: 'sparkle' },
  { key: 'uploaded', label: 'Uploaded files', one: 'uploaded file', icon: 'upload' },
  { key: 'code', label: 'Code', one: 'code file', icon: 'code' },
  { key: 'other', label: 'Other', one: 'file', icon: 'doc' },
];
const ALL: MaterialKind[] = KINDS.map((k) => k.key);
const TYPE_ICON: Record<Asset['type'], string> = { video: 'film', image: 'image', audio: 'wave', code: 'code', other: 'doc' };
const TYPE_WORD: Record<Asset['type'], string> = { video: 'Video', image: 'Image', audio: 'Audio', code: 'Code', other: 'File' };
/** inside a kind, the files stand by what they are: the pictures together, the sound together */
const TYPES: { key: Asset['type']; label: string }[] = [{ key: 'image', label: 'Images' }, { key: 'video', label: 'Video' }, { key: 'audio', label: 'Audio' }, { key: 'code', label: 'Code' }, { key: 'other', label: 'Files' }];

const rendersOf = (s: State, pid: string): Version[] => s.versions.filter((v) => v.projectId === pid).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
/** the newest render of each timeline: what a folder takes of a project's renders when the two are first synced */
const latestRenders = (s: State, pid: string): Version[] => sel.timelines(s, pid).map((tl) => rendersOf(s, pid).find((v) => v.timelineId === tl.id)).filter((v): v is Version => !!v);

const kindOf = (a: Asset): MaterialKind => (a.type === 'code' ? 'code' : a.type === 'other' ? 'other' : a.made === 'Generated' ? 'generated' : 'uploaded');
/** the id a material keeps wherever it is brought (a take of the project is known by its own id) */
const fromIdOf = (a: Asset): string => (a.id.startsWith('as_gen_') ? a.id.slice(3) : a.id);
const fileOf = (a: Asset) => ({
  fromId: fromIdOf(a), kind: kindOf(a), name: a.name, images: a.thumb ? [a.thumb] : [], video: a.type === 'video' ? a.src : undefined, audio: a.type === 'audio' ? a.src : undefined,
  file: { type: a.type, ext: a.ext, duration: a.duration, text: a.text }, by: a.by, projectId: a.projectId,
});

/** every file of every project that is not a render, by project (the same index Storage is searched through) */
function useMaterials(): Map<string, Asset[]> {
  const assets = useAssets();
  return useMemo(() => {
    const by = new Map<string, Asset[]>();
    assets.forEach((a) => { if (!a.projectId || a.made === 'Rendered' || a.made === 'Saved') return; const l = by.get(a.projectId); if (l) l.push(a); else by.set(a.projectId, [a]); });
    return by;
  }, [assets]);
}
const countsOf = (s: State, pid: string, files: Asset[]): Record<MaterialKind, number> => {
  const n: Record<MaterialKind, number> = { render: rendersOf(s, pid).length, generated: 0, uploaded: 0, code: 0, other: 0 };
  files.forEach((a) => { n[kindOf(a)] += 1; });
  return n;
};

/** "renders and generated assets", "everything" */
function saidKinds(kinds: MaterialKind[]): string {
  if (ALL.every((k) => kinds.includes(k))) return 'everything';
  const words = KINDS.filter((k) => kinds.includes(k.key)).map((k) => k.label.toLowerCase());
  return words.length <= 1 ? words[0] ?? 'nothing' : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export const syncedWith = (s: State, projectId: string): Library[] => s.libraries.filter((l) => l.workspaceId === s.workspaceId && (l.syncProjectIds ?? []).includes(projectId));

/** Bring what a project has now, of these kinds, into a folder. Returns the ids of the files it made. */
function bringNow(s: State, lib: Library, pid: string, kinds: MaterialKind[], files: Asset[]): string[] {
  const before = new Set(s.library.map((i) => i.id));
  if (kinds.includes('render')) actions.addRendersToLibrary(lib.id, latestRenders(s, pid).map((v) => v.id));
  actions.bringToFolder(lib.id, files.filter((a) => kinds.includes(kindOf(a))).map(fileOf));
  return getState().library.filter((i) => !before.has(i.id)).map((i) => i.id);
}

/* ---------- the parts both windows are made of ---------- */

function Tick({ on, mixed }: { on: boolean; mixed?: boolean }) {
  return <i className="lar-ck" aria-hidden="true">{mixed ? <Icon name="minus" size={13} /> : on ? <Icon name="check" size={13} /> : null}</i>;
}

/** The kinds of material as ticks: All, then each kind with how much of it the project has. */
function KindTicks({ value, counts, onChange }: { value: MaterialKind[]; counts: Record<MaterialKind, number>; onChange: (v: MaterialKind[]) => void }) {
  const all = ALL.every((k) => value.includes(k));
  const toggle = (k: MaterialKind) => onChange(value.includes(k) ? value.filter((x) => x !== k) : ALL.filter((x) => x === k || value.includes(x)));
  return (
    <div className="lar-kinds" role="group" aria-label="What to sync">
      <button type="button" role="checkbox" aria-checked={all ? true : value.length ? 'mixed' : false} className="lar-r lar-k is-all" onClick={() => onChange(all ? [] : ALL)}>
        <Tick on={all} mixed={!all && value.length > 0} />
        <span className="lar-kn">All</span>
      </button>
      {KINDS.map((k) => (
        <button key={k.key} type="button" role="checkbox" aria-checked={value.includes(k.key)} className="lar-r lar-k" onClick={() => toggle(k.key)}>
          <Tick on={value.includes(k.key)} />
          <span className="lar-ki"><Icon name={k.icon} size={16} /></span>
          <span className="lar-kn">{k.label}</span>
          <span className="lar-pc">{counts[k.key] || ''}</span>
        </button>
      ))}
    </div>
  );
}

function Search({ q, onQ, label }: { q: string; onQ: (v: string) => void; label: string }) {
  return <label className="lar-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => onQ(e.target.value)} placeholder={label} aria-label={label} spellCheck={false} /></label>;
}

function ProjectRow({ p, n, on, follows, onPick }: { p: Project; n: number; on: boolean; follows: boolean; onPick: () => void }) {
  return (
    <button type="button" role="option" aria-selected={on} className={`lar-p${on ? ' is-on' : ''}`} onClick={onPick}>
      <span className="lar-ppic">{p.poster ? <img src={p.poster} alt="" /> : <Icon name="film" size={14} />}</span>
      <span className="lar-pn ellipsis">{p.title}</span>
      {follows ? <Icon name="link" size={13} className="lar-pf" /> : <span />}
      <span className="lar-pc">{n || ''}</span>
    </button>
  );
}

/* ====================================================================================================
   From Project: in a folder of Storage
   ==================================================================================================== */

export function FromProjectDialog({ open, onClose, libraryId, sectionId, scope }: {
  open: boolean;
  onClose: () => void;
  /** the folder the work goes to; left out at the top of a space, where the dialog asks */
  libraryId?: string;
  sectionId?: string;
  scope: Scope;
}) {
  return open ? <FromProject onClose={onClose} libraryId={libraryId} sectionId={sectionId} scope={scope} /> : null;
}

function FromProject({ onClose, libraryId, sectionId, scope }: { onClose: () => void; libraryId?: string; sectionId?: string; scope: Scope }) {
  const s = useAppState();
  const mats = useMaterials();
  const projects = useMemo(() => sel.projects(s).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [s.projects, s.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const folders = everyFolderIn(s, scope);
  const [dest, setDest] = useState<string | undefined>(() => libraryId ?? folders.find((l) => s.library.some((i) => i.libraryId === l.id && i.renderId))?.id ?? folders[0]?.id);
  const lib = sel.libraryById(s, dest);
  const [pid, setPid] = useState<string | undefined>(() => sel.libraryById(s, dest)?.syncProjectIds?.[0] ?? projects[0]?.id);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const project = projects.find((p) => p.id === pid);
  const follows = !!(pid && lib?.syncProjectIds?.includes(pid));
  const [sync, setSync] = useState(follows);
  const [kinds, setKinds] = useState<MaterialKind[]>(() => (lib && pid && follows ? syncKindsOf(lib, pid) : ['render']));
  // another project or folder: the switch says what is true of that pair
  useEffect(() => { setSync(follows); setKinds(lib && pid && follows ? syncKindsOf(lib, pid) : ['render']); setPicked(new Set()); }, [pid, dest]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = useMemo(() => new Set(s.library.filter((i) => i.libraryId === dest).flatMap((i) => [i.renderId, i.fromId]).filter((x): x is string => !!x)), [s.library, dest]);
  const shown = projects.filter((p) => !q.trim() || p.title.toLowerCase().includes(q.trim().toLowerCase()));
  const tls = pid ? sel.timelines(s, pid) : [];
  const renders = pid ? rendersOf(s, pid) : [];
  const byTl = tls.map((tl) => ({ tl, list: renders.filter((v) => v.timelineId === tl.id) })).filter((g) => g.list.length);
  const files = (pid && mats.get(pid)) || [];
  const toggle = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setMany = (ids: string[], on: boolean) => setPicked((cur) => { const n = new Set(cur); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const latest = byTl.map((g) => g.list[0].id).filter((id) => !here.has(id));
  const allLatest = latest.length > 0 && latest.every((id) => picked.has(id));

  /** a kind of material as the window lists it: its head (a tick for all of it), then each thing */
  const group = (kind: MaterialKind, ids: string[], body: ReactNode, extra?: ReactNode) => {
    const free = ids.filter((id) => !here.has(id));
    const on = free.filter((id) => picked.has(id)).length;
    const k = KINDS.find((x) => x.key === kind)!;
    return (
      <section key={kind} className="lar-g" aria-label={k.label}>
        <div className="lar-gh">
          <button type="button" role="checkbox" aria-checked={free.length > 0 && on === free.length ? true : on ? 'mixed' : false} disabled={!free.length} className="lar-ght" onClick={() => setMany(free, on !== free.length)}>
            <Tick on={free.length > 0 && on === free.length} mixed={on > 0 && on < free.length} />
            <b>{k.label}</b><span className="lar-pc">{ids.length}</span>
          </button>
          {extra}
        </div>
        {body}
      </section>
    );
  };
  const fileRow = (a: Asset) => {
    const id = fromIdOf(a);
    const has = here.has(id);
    const on = picked.has(id);
    return (
      <button key={a.id} type="button" role="checkbox" aria-checked={has || on} disabled={has} className={`lar-r${on ? ' is-on' : ''}`} onClick={() => toggle(id)}>
        <Tick on={has || on} />
        <span className={`lar-pic is-${a.type}`} style={{ '--ar': a.type === 'video' || a.type === 'image' ? Math.max(0.5625, Math.min(1.5, a.ar)) : 1 } as CSSProperties}>{a.thumb ? <img src={a.thumb} alt="" loading="lazy" style={a.pos ? { objectPosition: a.pos } : undefined} /> : <Icon name={TYPE_ICON[a.type]} size={15} />}</span>
        <span className="lar-rb">
          <b><span className="ellipsis">{a.name}</span></b>
          <span>{TYPE_WORD[a.type]}{a.ext ? ` .${a.ext}` : ''} · {fmtAgo(a.at)}{a.duration ? ` · ${fmtTime(a.duration)}` : ''}</span>
        </span>
        {has ? <span className="lar-has">Already here</span> : null}
      </button>
    );
  };

  const newFolder = () => { const id = actions.createLibrary('Renders'); if (scope === 'mine') actions.setLibraryOwner(id, getState().viewer.personId); setDest(id); };
  const wasKinds = lib && pid && follows ? syncKindsOf(lib, pid) : [];
  const syncChanged = !!pid && (sync !== follows || (sync && (kinds.length !== wasKinds.length || kinds.some((k) => !wasKinds.includes(k)))));
  const changed = picked.size > 0 || syncChanged;
  const add = () => {
    if (!lib) return;
    const st = getState();
    const before = new Set(st.library.map((i) => i.id));
    const ids = [...picked];
    const vers = ids.filter((id) => renders.some((v) => v.id === id));
    if (vers.length) actions.addRendersToLibrary(lib.id, vers, sectionId);
    const brought = files.filter((a) => ids.includes(fromIdOf(a)));
    if (brought.length) actions.bringToFolder(lib.id, brought.map(fileOf), sectionId);
    const was = { on: follows, kinds: follows && pid ? syncKindsOf(lib, pid) : undefined };
    if (pid && syncChanged) actions.syncFolder(lib.id, pid, sync && kinds.length > 0, kinds);
    const made = getState().library.filter((i) => !before.has(i.id)).map((i) => i.id);
    onClose();
    const n = made.length;
    const said = [
      n ? `${n} ${n === 1 ? 'file is' : 'files are'} in ${lib.name}` : '',
      pid && syncChanged ? (sync && kinds.length ? `${lib.name} keeps ${saidKinds(kinds)} of ${project?.title} in sync` : `${lib.name} is no longer synced with ${project?.title}`) : '',
    ].filter(Boolean).join('. ');
    const undo = () => { made.forEach((id) => actions.deleteLibraryItem(id)); if (pid && syncChanged) actions.restoreSync(lib.id, pid, was); };
    if (said) toast(said, { action: libraryId ? { label: 'Undo', run: undo } : { label: 'Open', run: () => navigate(routes.library(lib.id)) } });
  };

  return (
    <Dialog
      open onClose={onClose} title="From Project" width={860}
      footer={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn ink" disabled={!changed || !lib} onClick={add}>{picked.size ? `Add ${picked.size}` : 'Done'}</button></>}
    >
      <div className="lar">
        <div className="lar-to">
          <span>To</span>
          {libraryId && lib ? <b className="ellipsis"><Icon name="folder" size={15} />{folderLabel(s, lib)}{sectionId ? ` · ${lib.sections.find((x) => x.id === sectionId)?.title ?? ''}` : ''}</b> : (
            <Menu
              width={300}
              items={[
                ...folders.map((l) => ({ label: folderLabel(s, l), icon: 'folder', checked: l.id === dest, onSelect: () => setDest(l.id) })),
                ...(folders.length ? ['sep' as const] : []),
                { label: 'A new folder', icon: 'plus', onSelect: newFolder },
              ]}
              trigger={(t) => <button type="button" className="lar-dest" {...t}><Icon name="folder" size={15} /><span className="ellipsis">{lib ? folderLabel(s, lib) : 'Choose a folder'}</span><Icon name="chevronDown" size={13} /></button>}
            />
          )}
        </div>
        <div className="lar-cols">
          <div className="lar-projects">
            <Search q={q} onQ={setQ} label="Search projects" />
            <div className="lar-plist" role="listbox" aria-label="Projects">
              {shown.map((p) => <ProjectRow key={p.id} p={p} n={rendersOf(s, p.id).length + (mats.get(p.id)?.length ?? 0)} on={p.id === pid} follows={!!lib?.syncProjectIds?.includes(p.id)} onPick={() => setPid(p.id)} />)}
              {!shown.length ? <p className="lar-none">No project matches.</p> : null}
            </div>
          </div>
          <div className="lar-renders">
            {project ? (
              <>
                <div className="lar-rh"><b className="ellipsis">{project.title}</b></div>
                <div className="lar-rlist">
                  {renders.length ? group('render', renders.map((v) => v.id), (
                    <>
                      {byTl.map((g) => (
                        <div key={g.tl.id} className="lar-tl">
                          {byTl.length > 1 ? <h4>{g.tl.name}</h4> : null}
                          {g.list.map((v, i) => {
                            const notes = s.notes.filter((n) => n.versionId === v.id).length;
                            const has = here.has(v.id);
                            const on = picked.has(v.id);
                            return (
                              <button key={v.id} type="button" role="checkbox" aria-checked={has || on} disabled={has} className={`lar-r${on ? ' is-on' : ''}`} onClick={() => toggle(v.id)}>
                                <Tick on={has || on} />
                                <span className="lar-pic" style={arStyle(arOf(v.aspect ?? g.tl.aspect))}>{v.poster ? <RenderPic v={v} aspect={v.aspect ?? g.tl.aspect} /> : <Icon name="film" size={15} />}</span>
                                <span className="lar-rb">
                                  <b>{byTl.length > 1 ? '' : `${g.tl.name} `}v{v.n}{i === 0 ? <em>Latest</em> : null}</b>
                                  <span>{fmtAgo(v.createdAt)} · {fmtTime(v.duration)}{notes ? ` · ${notes} ${notes === 1 ? 'comment' : 'comments'}` : ''}</span>
                                </span>
                                {has ? <span className="lar-has">Already here</span> : null}
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </>
                  ), latest.length && byTl.length > 1 ? <button type="button" className="btn xs ghost" onClick={() => setMany(latest, !allLatest)}>{allLatest ? 'Clear' : 'Latest of each timeline'}</button> : null) : null}
                  {KINDS.filter((k) => k.key !== 'render').map((k) => {
                    const list = files.filter((a) => kindOf(a) === k.key);
                    const types = TYPES.map((t) => ({ t, of: list.filter((a) => a.type === t.key) })).filter((g) => g.of.length);
                    return list.length ? group(k.key, list.map(fromIdOf), types.map((g) => (
                      <div key={g.t.key} className="lar-tl">
                        {types.length > 1 ? <h4>{g.t.label}</h4> : null}
                        {g.of.map(fileRow)}
                      </div>
                    ))) : null;
                  })}
                  {!renders.length && !files.length ? <p className="lar-none">Nothing in this project yet.</p> : null}
                </div>
              </>
            ) : <p className="lar-none">Choose a project.</p>}
          </div>
        </div>
        {project ? (
          <div className={`lar-sync${sync ? ' is-on' : ''}`}>
            <Switch checked={sync} onChange={(v) => { setSync(v); if (v && !kinds.length) setKinds(['render']); }} label={`Keep in sync with ${project.title}`} />
            <span className="lar-sync-t">
              <b>Keep this folder in sync</b>
              {sync ? (
                <span className="lar-chips" role="group" aria-label="What stays in sync">
                  <button type="button" aria-pressed={ALL.every((k) => kinds.includes(k))} onClick={() => setKinds(ALL.every((k) => kinds.includes(k)) ? ['render'] : ALL)}>All</button>
                  {KINDS.map((k) => <button key={k.key} type="button" aria-pressed={kinds.includes(k.key)} onClick={() => setKinds(kinds.includes(k.key) ? kinds.filter((x) => x !== k.key) : ALL.filter((x) => x === k.key || kinds.includes(x)))}>{k.label}</button>)}
                </span>
              ) : <span>New work of {project.title} arrives here by itself.</span>}
            </span>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/* ====================================================================================================
   Sync with Folder: in a project
   ==================================================================================================== */

export function SyncWithFolderDialog({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  return open ? <SyncWithFolder project={project} onClose={onClose} /> : null;
}

function SyncWithFolder({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const s = useAppState();
  const mats = useMaterials();
  const me = s.viewer.personId;
  const every = useMemo(() => s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === me)), [s.libraries, s.workspaceId, me]);
  const synced = every.filter((l) => (l.syncProjectIds ?? []).includes(p.id));
  const [dest, setDest] = useState<string | undefined>(synced[0]?.id);
  /** the folder whose folders are listed (none: the top of Storage) */
  const [at, setAt] = useState<string | undefined>(() => (synced[0]?.parentId && every.some((l) => l.id === synced[0].parentId) ? synced[0].parentId : undefined));
  const [q, setQ] = useState('');
  const [naming, setNaming] = useState<string | null>(null);
  const lib = every.find((l) => l.id === dest);
  const was = lib && (lib.syncProjectIds ?? []).includes(p.id) ? syncKindsOf(lib, p.id) : null;
  const [kinds, setKinds] = useState<MaterialKind[]>(was ?? ['render']);
  useEffect(() => { setKinds(was ?? ['render']); }, [dest]); // eslint-disable-line react-hooks/exhaustive-deps

  const files = mats.get(p.id) ?? [];
  const counts = countsOf(s, p.id, files);
  const here = every.find((l) => l.id === at);
  const term = q.trim().toLowerCase();
  const list = term ? every.filter((l) => l.name.toLowerCase().includes(term)) : every.filter((l) => (at ? l.parentId === at : !l.parentId || !every.some((x) => x.id === l.parentId)));
  const sorted = [...list].sort((a, b) => Number(!!a.ownerId) - Number(!!b.ownerId) || a.name.localeCompare(b.name));
  const up = () => setAt(here?.parentId && every.some((l) => l.id === here.parentId) ? here.parentId : undefined);
  const make = (name: string) => {
    const id = actions.createLibrary(name.trim() || p.title, undefined, at ? { parentId: at } : undefined);
    setNaming(null); setQ(''); setDest(id);
  };

  const changed = !!lib && (was ? kinds.length !== was.length || kinds.some((k) => !was.includes(k)) : kinds.length > 0);
  const label = was && !kinds.length ? 'Stop syncing' : was ? 'Save' : 'Sync';
  const apply = () => {
    if (!lib) return;
    const before = { on: !!was, kinds: was ?? undefined };
    actions.syncFolder(lib.id, p.id, kinds.length > 0, kinds);
    const fresh = was ? kinds.filter((k) => !was.includes(k)) : kinds;
    const made = fresh.length ? bringNow(getState(), lib, p.id, fresh, files) : [];
    onClose();
    const undo = () => { made.forEach((id) => actions.deleteLibraryItem(id)); actions.restoreSync(lib.id, p.id, before); };
    toast(kinds.length ? `${lib.name} keeps ${saidKinds(kinds)} of ${p.title} in sync${made.length ? `. ${made.length} ${made.length === 1 ? 'file' : 'files'} brought in` : ''}` : `${lib.name} is no longer synced with ${p.title}`, { action: { label: 'Undo', run: undo } });
  };

  return (
    <Dialog
      open onClose={onClose} title="Sync with Folder" width={860}
      footer={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn ink" disabled={!changed} onClick={apply}>{label}</button></>}
    >
      <div className="lar">
        <div className="lar-to">
          <span>From</span>
          <b className="ellipsis"><span className="lar-ppic sm">{p.poster ? <img src={p.poster} alt="" /> : <Icon name="film" size={12} />}</span>{p.title}</b>
        </div>
        <div className="lar-cols">
          <div className="lar-projects">
            <Search q={q} onQ={setQ} label="Search folders" />
            <div className="lar-plist" role="listbox" aria-label="Folders in Storage">
              {!term ? (
                <div className="lar-path">
                  {here ? <button type="button" className="ib sm" aria-label="Back" onClick={up}><Icon name="chevronLeft" /></button> : null}
                  <b className="ellipsis">{here ? folderLabel(s, here) : 'Storage'}</b>
                </div>
              ) : null}
              {sorted.map((l) => {
                const inside = foldersInside(s, l.id).filter((x) => every.some((e) => e.id === x.id)).length;
                const n = s.library.filter((i) => i.libraryId === l.id).length;
                return (
                  <div key={l.id} className={`lar-p lar-f${l.id === dest ? ' is-on' : ''}`} role="option" aria-selected={l.id === dest}>
                    <button type="button" className="lar-fb" onClick={() => setDest(l.id)} onDoubleClick={() => { if (inside) { setAt(l.id); setQ(''); } }}>
                      <span className="lar-ppic is-folder"><Icon name={l.ownerId ? 'lock' : 'folder'} size={15} /></span>
                      <span className="lar-pn ellipsis">{term ? folderLabel(s, l) : l.name}</span>
                      {(l.syncProjectIds ?? []).includes(p.id) ? <Icon name="link" size={13} className="lar-pf" /> : <span />}
                      <span className="lar-pc">{n || ''}</span>
                    </button>
                    {inside && !term ? <button type="button" className="ib sm lar-in" aria-label={`Open ${l.name}`} onClick={() => setAt(l.id)}><Icon name="chevronRight" /></button> : null}
                  </div>
                );
              })}
              {term && !sorted.length ? <p className="lar-none">No folder matches.</p> : null}
              {!term ? (
                naming !== null ? (
                  <form className="lar-p lar-newf" onSubmit={(e) => { e.preventDefault(); make(naming); }}>
                    <span className="lar-ppic is-folder"><Icon name="folder" size={15} /></span>
                    <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} onBlur={() => { if (!naming.trim()) setNaming(null); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); } }} aria-label="Folder name" placeholder="Folder name" spellCheck={false} />
                  </form>
                ) : (
                  <button type="button" className="lar-p lar-new" onClick={() => setNaming(p.title)}>
                    <span className="lar-ppic is-folder"><Icon name="plus" size={15} /></span>
                    <span className="lar-pn">New folder</span>
                  </button>
                )
              ) : null}
            </div>
          </div>
          <div className="lar-renders">
            <div className="lar-rh"><b className="ellipsis">{lib ? folderLabel(s, lib) : 'Choose a folder'}</b></div>
            <div className={`lar-rlist${lib ? '' : ' is-off'}`}>
              <KindTicks value={kinds} counts={counts} onChange={setKinds} />
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/* ---------- on the folder: what it is synced with ---------- */

/** A folder that is synced with projects says so, and each link can be changed or ended. */
export function Follows({ lib }: { lib: Library }) {
  const s = useAppState();
  const ids = (lib.syncProjectIds ?? []).filter((id) => sel.project(s, id));
  if (!ids.length) return null;
  return (
    <>
      {ids.map((id) => {
        const p = sel.project(s, id)!;
        const kinds = syncKindsOf(lib, id);
        return (
          <Menu
            key={id} width={250}
            items={[
              { label: 'Open the project', icon: 'film', onSelect: () => navigate(routes.project(id)) },
              'sep',
              { label: 'Stop syncing', icon: 'close', onSelect: () => { actions.syncFolder(lib.id, id, false); toast(`${lib.name} is no longer synced with ${p.title}`, { action: { label: 'Undo', run: () => actions.restoreSync(lib.id, id, { on: true, kinds }) } }); } },
            ]}
            trigger={(t) => <button type="button" className="lf-follows" title={`Keeps ${saidKinds(kinds)} of ${p.title} in sync`} {...t}><Icon name="link" size={13} />Synced with {p.title}</button>}
          />
        );
      })}
    </>
  );
}
