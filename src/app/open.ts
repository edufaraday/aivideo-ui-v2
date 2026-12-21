/* Where a project opens: on the work itself. The view this person last had it in; otherwise the Editor, or the
   board when all it holds so far is directions. A new project is made in one step and opens in the Editor. */
import { actions, sel } from '@/data/store';
import type { Project, State } from '@/data/types';
import { navigate, routes } from './router';

export type ProjectView = 'doc' | 'canvas' | 'editor';
const KEY = (s: State, id: string) => `aivideo.view.${s.viewer.personId}.${id}`;

export function rememberView(s: State, id: string, view: ProjectView) {
  try { localStorage.setItem(KEY(s, id), view); } catch { /* private mode */ }
}
function lastView(s: State, id: string): ProjectView | null {
  try { const v = localStorage.getItem(KEY(s, id)); return v === 'doc' || v === 'canvas' || v === 'editor' ? v : null; } catch { return null; }
}
export const viewPath = (id: string, view: ProjectView) => (view === 'editor' ? routes.project(id) : view === 'canvas' ? routes.canvas(id) : routes.doc(id));

export function openPath(s: State, p: Project): string {
  if (s.viewer.role !== 'studio') return p.versionIds.length ? routes.project(p.id) : sel.directions(s, p.id).length ? routes.present(p.id) : routes.doc(p.id);
  return viewPath(p.id, lastView(s, p.id) ?? sel.landing(s, p));
}

/** A new project, at once: no name asked, no view to choose. It opens in the Editor, and its name is the title in
    the bar (the first thing said to AVA in it names it, as a conversation is named). */
export function startProject(): string {
  const id = actions.createProject({ title: 'Untitled', kind: 'ad', brief: '' });
  navigate(routes.project(id));
  return id;
}
