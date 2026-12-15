/* Where a project opens: on the work itself. The view this person last had it in; otherwise a video once there is
   one, the board when it holds directions, and the page when the project is still words. */
import { sel } from '@/data/store';
import type { Project, State } from '@/data/types';
import { routes } from './router';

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
