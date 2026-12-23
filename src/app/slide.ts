/* Moving between a project's three views (Doc, Canvas, Editor). They are three faces of one project, so the move
   says that and no more. The press is answered at once: the mark under the names glides to the one that was
   pressed (ProjectTopBar). Then the work area changes in place, and the new view comes up out of the dark in a
   fifth of a second (project.css, :root[data-swap]). Nothing travels sideways, nothing is seen twice, and the bar
   above stays still and sharp. */
import { navigate } from './router';

let clear = 0;

export function swapTo(to: string) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { navigate(to); return; }
  const root = document.documentElement;
  // the mark moves first (two frames), then the view is built: a heavy view never holds the answer back
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.dataset.swap = '';
    navigate(to);
    window.clearTimeout(clear);
    clear = window.setTimeout(() => { delete root.dataset.swap; }, 420);
  }));
}
