/* Sync Folder. A folder in Storage that is synced with a project receives each new render of it by itself. The link
   is made from either side, in the same short window: from the project (its three-dot menu, "Sync Folder": pick a
   folder, or make one named after the project) and from the folder (its own menu, "Sync Project": pick a project).
   Pressing a synced row ends the sync. */
import { actions, sel, useAppState } from '@/data/store';
import type { Library, Project } from '@/data/types';
import { Sheet } from '@/ui/parts';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import './sync.css';

export const syncedWith = (s: ReturnType<typeof useAppState>, projectId: string) => s.libraries.filter((l) => l.workspaceId === s.workspaceId && (l.syncProjectIds ?? []).includes(projectId));

export function SyncFolderSheet({ project: p, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const s = useAppState();
  const folders = s.libraries.filter((l) => l.workspaceId === s.workspaceId && !l.ownerId);
  const on = (id: string) => (folders.find((l) => l.id === id)?.syncProjectIds ?? []).includes(p.id);
  const set = (id: string, name: string, to: boolean) => {
    actions.syncFolder(id, p.id, to);
    toast(to ? `New renders now arrive in ${name}` : `${name} is no longer synced`, { action: { label: 'Undo', run: () => actions.syncFolder(id, p.id, !to) } });
  };
  const make = () => {
    const id = actions.createLibrary(p.title);
    if (id) set(id, p.title, true);
  };
  return (
    <Sheet open={open} onClose={onClose} label="Sync Folder" className="sy-sheet">
      <header className="sy-h"><h2>Sync Folder</h2><button type="button" className="ib sm" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
      <ul className="sy-list" role="listbox" aria-label="Folders in Storage" aria-multiselectable="true">
        {folders.map((l) => {
          const n = s.library.filter((i) => i.libraryId === l.id).length;
          return (
            <li key={l.id}>
              <button type="button" className="sy-row" role="option" aria-selected={on(l.id)} onClick={() => set(l.id, l.name, !on(l.id))}>
                <span className="sy-f" aria-hidden="true"><Icon name="folder" size={18} /></span>
                <b className="ellipsis">{l.name}</b>
                <span className="sy-n">{n || ''}</span>
                <span className="sy-on" aria-hidden="true">{on(l.id) ? <Icon name="check" size={16} /> : null}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="sy-new" onClick={make}><Icon name="plus" size={16} />New folder “{p.title}”</button>
    </Sheet>
  );
}

/** The same link, from the folder's side: the projects it can follow. */
export function SyncProjectSheet({ folder: lib, open, onClose }: { folder: Library; open: boolean; onClose: () => void }) {
  const s = useAppState();
  const projects = sel.projects(s).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const on = (id: string) => (lib.syncProjectIds ?? []).includes(id);
  const set = (p: Project, to: boolean) => {
    actions.syncFolder(lib.id, p.id, to);
    toast(to ? `New renders of ${p.title} now arrive in ${lib.name}` : `${lib.name} is no longer synced with ${p.title}`, { action: { label: 'Undo', run: () => actions.syncFolder(lib.id, p.id, !to) } });
  };
  return (
    <Sheet open={open} onClose={onClose} label="Sync Project" className="sy-sheet">
      <header className="sy-h"><h2>Sync Project</h2><button type="button" className="ib sm" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
      <ul className="sy-list" role="listbox" aria-label="Projects" aria-multiselectable="true">
        {projects.map((p) => {
          const n = s.versions.filter((v) => v.projectId === p.id).length;
          return (
            <li key={p.id}>
              <button type="button" className="sy-row" role="option" aria-selected={on(p.id)} onClick={() => set(p, !on(p.id))}>
                <span className="sy-p" aria-hidden="true">{p.poster ? <img src={p.poster} alt="" /> : <Icon name="film" size={16} />}</span>
                <b className="ellipsis">{p.title}</b>
                <span className="sy-n">{n || ''}</span>
                <span className="sy-on" aria-hidden="true">{on(p.id) ? <Icon name="check" size={16} /> : null}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
