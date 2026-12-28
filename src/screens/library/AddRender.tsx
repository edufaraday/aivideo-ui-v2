/* Add render: renders from the projects, kept in a folder of the Library (prefix lar-).

   A project is where a video is made; the Library is where it is kept and found again, beside everything else.
   So a render is never copied here: the folder holds the project's own render, and opening it opens the same
   render, with the same notes, as in the project.

   Two ways to fill a folder, in one dialog:
   - pick renders of a project (every timeline of it, newest first), or
   - let the folder follow the project, so each new render arrives by itself. */
import { useEffect, useMemo, useState } from 'react';
import { actions, fmtAgo, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Library, Project, State, Version } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { arOf, arStyle, RenderPic } from '@/screens/project/media/frame';
import { Icon } from '@/ui/Icon';
import { Dialog, Menu, Switch } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { everyFolderIn, folderLabel, type Scope } from './space';

const rendersOf = (s: State, pid: string): Version[] => s.versions.filter((v) => v.projectId === pid).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export function AddRenderDialog({ open, onClose, libraryId, sectionId, scope }: {
  open: boolean;
  onClose: () => void;
  /** the folder the renders go to; left out at the top of a space, where the dialog asks */
  libraryId?: string;
  sectionId?: string;
  scope: Scope;
}) {
  const s = useAppState();
  const projects = useMemo(() => sel.projects(s).filter((p) => s.versions.some((v) => v.projectId === p.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [s.projects, s.versions, s.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const folders = everyFolderIn(s, scope);
  const [dest, setDest] = useState<string | undefined>(libraryId);
  const [pid, setPid] = useState<string | undefined>();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sync, setSync] = useState(false);
  const [q, setQ] = useState('');
  const lib = sel.libraryById(s, dest);
  const project = projects.find((p) => p.id === pid);

  // each time it opens: the folder it was opened from (or the one that already keeps renders), the freshest project
  useEffect(() => {
    if (!open) return;
    const st = getState();
    const to = libraryId ?? everyFolderIn(st, scope).find((l) => st.library.some((i) => i.libraryId === l.id && i.renderId))?.id ?? everyFolderIn(st, scope)[0]?.id;
    setDest(to);
    setPicked(new Set()); setQ('');
    const first = sel.libraryById(st, to)?.syncProjectIds?.[0] ?? projects[0]?.id;
    setPid(first);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const follows = !!(pid && lib?.syncProjectIds?.includes(pid));
  useEffect(() => { setSync(follows); }, [pid, dest, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = useMemo(() => new Set(s.library.filter((i) => i.libraryId === dest && i.renderId).map((i) => i.renderId!)), [s.library, dest]);
  const shown = projects.filter((p) => !q.trim() || p.title.toLowerCase().includes(q.trim().toLowerCase()));
  const tls = pid ? sel.timelines(s, pid) : [];
  const renders = pid ? rendersOf(s, pid) : [];
  const groups = tls.map((tl) => ({ tl, list: renders.filter((v) => v.timelineId === tl.id) })).filter((g) => g.list.length);
  const toggle = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const latest = groups.map((g) => g.list[0].id).filter((id) => !here.has(id));
  const allLatest = latest.length > 0 && latest.every((id) => picked.has(id));

  const newFolder = () => { const id = actions.createLibrary('Renders'); if (scope === 'mine') actions.setLibraryOwner(id, getState().viewer.personId); setDest(id); };
  const add = () => {
    if (!lib) return;
    const before = new Set(getState().library.map((i) => i.id));
    const n = picked.size ? actions.addRendersToLibrary(lib.id, [...picked], sectionId) : 0;
    if (pid && sync !== follows) actions.syncFolder(lib.id, pid, sync);
    const made = getState().library.filter((i) => !before.has(i.id)).map((i) => i.id);
    onClose();
    const where = libraryId ? undefined : { label: 'Open', run: () => navigate(routes.library(lib.id)) };
    const said = [n ? `${n} ${n === 1 ? 'render is' : 'renders are'} in ${lib.name}` : '', pid && sync !== follows ? (sync ? `${lib.name} now follows ${project?.title}` : `${lib.name} no longer follows ${project?.title}`) : ''].filter(Boolean).join('. ');
    if (said) toast(said, { action: where ?? (made.length ? { label: 'Undo', run: () => made.forEach((id) => actions.deleteLibraryItem(id)) } : undefined) });
  };
  const changed = picked.size > 0 || (!!pid && sync !== follows);

  return (
    <Dialog
      open={open} onClose={onClose} title="Add renders" width={860}
      footer={<><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button type="button" className="btn ink" disabled={!changed || !lib} onClick={add}>{picked.size ? `Add ${picked.size} ${picked.size === 1 ? 'render' : 'renders'}` : changed ? 'Done' : 'Add renders'}</button></>}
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
                { label: 'A new folder, “Renders”', icon: 'plus', onSelect: newFolder },
              ]}
              trigger={(t) => <button type="button" className="lar-dest" {...t}><Icon name="folder" size={15} /><span className="ellipsis">{lib ? folderLabel(s, lib) : 'Choose a folder'}</span><Icon name="chevronDown" size={13} /></button>}
            />
          )}
        </div>
        <div className="lar-cols">
          <div className="lar-projects">
            <label className="lar-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects" aria-label="Search projects" spellCheck={false} /></label>
            <div className="lar-plist" role="listbox" aria-label="Projects">
              {shown.map((p) => <ProjectRow key={p.id} p={p} n={rendersOf(s, p.id).length} on={p.id === pid} follows={!!lib?.syncProjectIds?.includes(p.id)} onPick={() => setPid(p.id)} />)}
              {!shown.length ? <p className="lar-none">No project matches.</p> : null}
            </div>
          </div>
          <div className="lar-renders">
            {project ? (
              <>
                <div className="lar-rh">
                  <b className="ellipsis">{project.title}</b>
                  {latest.length ? <button type="button" className="btn xs ghost" onClick={() => setPicked((cur) => { const n = new Set(cur); latest.forEach((id) => (allLatest ? n.delete(id) : n.add(id))); return n; })}>{allLatest ? 'Clear' : groups.length > 1 ? 'Latest of each timeline' : 'Latest'}</button> : null}
                </div>
                <div className="lar-rlist">
                  {groups.map((g) => (
                    <div key={g.tl.id} className="lar-g">
                      {groups.length > 1 ? <h4>{g.tl.name}</h4> : null}
                      {g.list.map((v, i) => {
                        const notes = s.notes.filter((n) => n.versionId === v.id).length;
                        const has = here.has(v.id);
                        const on = picked.has(v.id);
                        return (
                          <button key={v.id} type="button" role="checkbox" aria-checked={has || on} disabled={has} className={`lar-r${on ? ' is-on' : ''}`} onClick={() => toggle(v.id)}>
                            <i className="lar-ck" aria-hidden="true">{has || on ? <Icon name="check" size={13} /> : null}</i>
                            <span className="lar-pic" style={arStyle(arOf(v.aspect ?? g.tl.aspect))}>{v.poster ? <RenderPic v={v} aspect={v.aspect ?? g.tl.aspect} /> : <Icon name="film" size={15} />}</span>
                            <span className="lar-rb">
                              <b>{groups.length > 1 ? '' : `${g.tl.name} `}v{v.n}{i === 0 ? <em>Latest</em> : null}</b>
                              <span>{fmtAgo(v.createdAt)} · {fmtTime(v.duration)}{notes ? ` · ${notes} ${notes === 1 ? 'comment' : 'comments'}` : ''}</span>
                            </span>
                            {has ? <span className="lar-has">Already here</span> : null}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </>
            ) : <p className="lar-none">Choose a project to see its renders.</p>}
          </div>
        </div>
        {project ? (
          <label className="lar-sync">
            <Switch checked={sync} onChange={setSync} label={`Keep in sync with ${project.title}`} />
            <span><b>Keep this folder in sync</b><span>Every new render of {project.title} arrives here by itself, with its comments.</span></span>
          </label>
        ) : null}
      </div>
    </Dialog>
  );
}

function ProjectRow({ p, n, on, follows, onPick }: { p: Project; n: number; on: boolean; follows: boolean; onPick: () => void }) {
  return (
    <button type="button" role="option" aria-selected={on} className={`lar-p${on ? ' is-on' : ''}`} onClick={onPick}>
      <span className="lar-ppic">{p.poster ? <img src={p.poster} alt="" /> : <Icon name="film" size={14} />}</span>
      <span className="lar-pn ellipsis">{p.title}</span>
      {follows ? <Icon name="link" size={13} className="lar-pf" /> : null}
      <span className="lar-pc">{n}</span>
    </button>
  );
}

/** A folder that follows projects says so, and each can be let go. */
export function Follows({ lib }: { lib: Library }) {
  const s = useAppState();
  const ids = (lib.syncProjectIds ?? []).filter((id) => sel.project(s, id));
  if (!ids.length) return null;
  return (
    <>
      {ids.map((id) => {
        const p = sel.project(s, id)!;
        return (
          <Menu
            key={id} width={250}
            items={[
              { label: 'Open the project', icon: 'film', onSelect: () => navigate(routes.project(id)) },
              'sep',
              { label: 'Stop syncing', icon: 'close', onSelect: () => { actions.syncFolder(lib.id, id, false); toast(`${lib.name} is no longer synced with ${p.title}`, { action: { label: 'Undo', run: () => actions.syncFolder(lib.id, id, true) } }); } },
            ]}
            trigger={(t) => <button type="button" className="lf-follows" title={`New renders of ${p.title} arrive here by themselves`} {...t}><Icon name="link" size={13} />Synced with {p.title}</button>}
          />
        );
      })}
    </>
  );
}
