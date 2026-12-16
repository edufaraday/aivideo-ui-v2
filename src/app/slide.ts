/* Moving between a project's three frames. They stand side by side (Doc, Canvas, Editor), so going to one slides
   the room that way: the view you leave goes off one side as the next comes in from the other. The browser's own
   view transitions do the picture work; without them (or with reduced motion) the view simply changes. */
import { flushSync } from 'react-dom';
import { navigate } from './router';

type Doc = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

export function slideTo(to: string, dir: 'fwd' | 'back') {
  const d = document as Doc;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!d.startViewTransition || calm) { navigate(to); return; }
  const root = document.documentElement;
  root.dataset.slide = dir;
  const done = () => { delete root.dataset.slide; };
  try {
    d.startViewTransition(() => { flushSync(() => navigate(to)); }).finished.then(done, done);
  } catch {
    done();
    navigate(to);
  }
}
