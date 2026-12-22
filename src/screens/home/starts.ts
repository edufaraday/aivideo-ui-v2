/* What the console offers when it has been entered and nothing has been said yet.

   Not a list of examples: sentences made from this person's own work, so that the first thing the console shows
   is that it knows what is going on. One way back into what was open last, then a few starts that each use
   something real (footage that arrived, a board with work waiting, a series with its own rules, a teammate) and
   each end in a different place (the cut, the board, the page). Choosing one writes it into the field with what it
   points at already on the tray: it can be sent as it is, or changed first. */
import { sel } from '@/data/store';
import type { Ref, State } from '@/data/types';
import { routes } from '@/app/router';
import type { Dest } from './glyphs';

export interface Start {
  id: string;
  /** 'continue' goes somewhere that exists; 'start' writes a sentence */
  kind: 'continue' | 'start';
  text: string;
  /** a quiet second half: why this, now */
  note?: string;
  refs: Ref[];
  dest: Dest;
  to?: string;
  image?: string;
}

export function startsFor(s: State): Start[] {
  const out: Start[] = [];
  const me = s.viewer.personId;
  const projects = sel.projects(s).filter((p) => sel.canSee(s, p));
  const recent = s.recent.map((id) => projects.find((p) => p.id === id)).find((p) => !!p) ?? projects[0];
  if (recent) {
    const open = sel.openNotes(s, recent.id).length;
    out.push({
      id: 'continue', kind: 'continue', text: recent.title, refs: [{ kind: 'project', id: recent.id }], dest: sel.landing(s, recent),
      note: open ? `${open} open comment${open === 1 ? '' : 's'}` : sel.statusLabel(s, recent),
      to: routes.project(recent.id), image: recent.poster || undefined,
    });
  }
  // footage that is in the Library and in no project yet; else the newest clip
  const clips = sel.library(s).filter((i) => i.kind === 'file' && i.file?.type === 'video' && !i.renderId);
  const clip = clips.find((i) => !i.usedIn.length) ?? clips.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (clip) out.push({ id: 'cut', kind: 'start', text: `Cut a 30-second teaser from ${clip.name}`, refs: [{ kind: 'thing', id: clip.id }], dest: 'editor', image: clip.images[0] });
  // a board with work still open
  const board = sel.boards(s).map((b) => {
    const done = new Set(b.columns.filter((c) => c.done).map((c) => c.id));
    return { b, open: sel.cards(s, b.id).filter((c) => !done.has(c.task?.col ?? '')).length };
  }).sort((a, b) => b.open - a.open)[0];
  if (board?.open) out.push({ id: 'board', kind: 'start', text: `Storyboard the next video on ${board.b.name}`, refs: [{ kind: 'board', id: board.b.id }], dest: 'canvas' });
  // a series that keeps its own rules
  const folder = sel.folders(s).find((f) => (s.context?.[f.id]?.instructions ?? '').trim());
  // a teammate to hand something to
  const mate = s.people.filter((x) => x.org === 'studio' && x.id !== me && x.id !== 'claude' && x.id !== 'ava');
  const editor = mate.find((x) => /editor/i.test(x.title)) ?? mate[0];
  const other = projects.find((p) => p.id !== recent?.id && p.versionIds.length > 0);
  if (editor && other) out.push({ id: 'hand', kind: 'start', text: `Make a 15-second cutdown of ${other.title}, @${editor.short} by Friday`, refs: [{ kind: 'project', id: other.id }], dest: 'doc' });
  else if (folder) out.push({ id: 'series', kind: 'start', text: `Write the script for the next video in ${folder.name}`, refs: [{ kind: 'folder', id: folder.id }], dest: 'doc' });
  return out.slice(0, 4);
}
