/* AVA writes on the page. No model runs in this prototype: the outline below is what a brief needs, in the
   prompt's own words where it can be, put down a line at a time so it reads as being written. */
import { actions, docText, getState, sel } from '@/data/store';
import type { DocBlock } from '@/data/types';

type Line = Omit<DocBlock, 'id'>;

function outline(prompt: string, aspect: string): Line[] {
  const making = /\b(commercial|advert|ad|spot|trailer|teaser|promo|reel|film|lesson|explainer|video)\b/i.exec(prompt)?.[1].toLowerCase() ?? 'video';
  const a = /^[aeiou]/.test(making) ? 'An' : 'A';
  return [
    { type: 'h', html: 'Deliverables' },
    { type: 'li', html: `${a} ${making} in ${aspect}, 15 to 30 seconds` },
    { type: 'li', html: 'A 6-second cut-down that opens on the hook' },
    { type: 'h', html: 'To do' },
    { type: 'task', html: 'Explore two or three directions', target: { view: 'canvas' } },
    { type: 'task', html: 'First cut', target: { view: 'editor' } },
  ];
}

/** Put a first outline under what the page already says. Returns how many lines it will write. */
export function draftBrief(projectId: string, prompt?: string): number {
  const s = getState();
  const p = sel.project(s, projectId);
  const doc = sel.doc(s, projectId);
  if (!p || !doc) return 0;
  const said = prompt ?? p.brief;
  const lines = outline(said, p.aspect);
  // after the last line that says something; an empty line stays last, ready to be written on
  let after: string | null = [...doc.blocks].reverse().find((b) => b.type === 'media' || b.type === 'frame' || docText(b.html))?.id ?? null;
  lines.forEach((l, i) => {
    window.setTimeout(() => {
      if (!sel.project(getState(), projectId)) return;
      after = actions.docInsert(projectId, after, l);
    }, 240 * i);
  });
  return lines.length;
}
