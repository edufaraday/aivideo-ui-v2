/* Context, opened beside the work.

   A project's three-dot menu opens its context; a folder's Context chip opens the folder's; the account menu opens
   the organization's as a page of its own. All three are the same window (screens/context/Brain.tsx): this file
   only decides which level it opens at. Inside it the scope leads from one level to the next without closing. */
import { useEffect, useState } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { Folder, Note, Project } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { Brain } from '@/screens/context/Brain';
import { chain, sameLevel, type Level } from '@/screens/context/model';

export { contextCount, mindCount } from '@/screens/context/model';

export const OPEN_CONTEXT = 'aivideo:context';
/** open the context of the project on screen (the project's bar listens) */
export const openContext = () => window.dispatchEvent(new CustomEvent(OPEN_CONTEXT));
export const OPEN_FOLDER_CONTEXT = 'aivideo:folder-context';
/** open a folder's context, wherever a FolderContextHost is on screen (Projects, a project, the organization's page) */
export const openFolderContext = (folderId: string) => window.dispatchEvent(new CustomEvent(OPEN_FOLDER_CONTEXT, { detail: folderId }));

/** remember what a note says, with the render it was said on */
export function rememberNote(n: Note) {
  const s = getState();
  const id = actions.addContext(n.projectId, { text: n.body, source: 'notes', versionId: n.versionId || undefined, noteId: n.id, by: n.authorId });
  if (!id) { toast('Already in this project’s context', { action: { label: 'Open', run: openContext } }); return; }
  toast(`Remembered for ${sel.project(s, n.projectId)?.title ?? 'this project'}`, { action: { label: 'Open', run: openContext } });
}

/** The window at a level. Going deeper than where it opened (from a folder into one of its projects) moves its
    home there, so the scope always shows the whole way down to the level on screen. */
function ContextWindow({ start, open, onClose, onOpenRender }: { start: Level; open: boolean; onClose: () => void; onOpenRender?: (versionId: string, noteId?: string) => void }) {
  const s = useAppState();
  const [home, setHome] = useState<Level>(start);
  const [level, setLevel] = useState<Level>(start);
  const startKey = start.kind === 'org' ? 'org' : start.id;
  useEffect(() => { if (open) { setHome(start); setLevel(start); } }, [open, startKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (l: Level) => { if (!chain(s, home).some((x) => sameLevel(x, l))) setHome(l); setLevel(l); };
  /* a render lives in its project: from the project that is on screen it opens in place, from anywhere else it is a link */
  const openRender = (versionId: string, noteId?: string) => {
    const v = sel.version(s, versionId);
    if (!v) return;
    onClose();
    if (onOpenRender && start.kind === 'project' && start.id === v.projectId) onOpenRender(versionId, noteId);
    else navigate(`${routes.project(v.projectId)}?render=${v.id}${noteId ? `&note=${noteId}` : ''}`);
  };
  return (
    <Sheet open={open} onClose={onClose} label="Context" className="bn-sheet">
      <Brain home={home} level={level} onLevel={go} onClose={onClose} onOpenRender={openRender} onLeave={(to) => { onClose(); if (to !== window.location.pathname) navigate(to); }} />
    </Sheet>
  );
}

export function ContextSheet({ project: p, open, onClose, onOpenRender }: { project: Project; open: boolean; onClose: () => void; onOpenRender: (versionId: string, noteId?: string) => void }) {
  return <ContextWindow start={{ kind: 'project', id: p.id }} open={open} onClose={onClose} onOpenRender={onOpenRender} />;
}

export function FolderContextSheet({ folder: f, open, onClose }: { folder: Folder; open: boolean; onClose: () => void }) {
  return <ContextWindow start={{ kind: 'folder', id: f.id }} open={open} onClose={onClose} />;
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
