/* "Fix with AVA": a quiet way to act on a note. The chat comes up and AVA starts the next version from the
   notes, beginning with this one. */
import { fmtTime, getState, sel } from '@/data/store';
import type { Note } from '@/data/types';
import { avaSend, threadKeyFor } from '@/ava/engine';
import { navigate, routes } from '@/app/router';
import { openChat } from '@/shell/side';

export function fixWithAva(n: Note, opts: { goToEditor?: boolean } = {}) {
  const s = getState();
  const who = sel.person(s, n.authorId).short;
  const v = sel.version(s, n.versionId);
  if (opts.goToEditor) navigate(routes.project(n.projectId, { v: v?.n, t: n.t, note: n.id }));
  const thread = threadKeyFor(getState(), n.projectId);
  openChat();
  // AVA's notes route answers "fix the notes"; this note leads
  avaSend(thread, `Fix the comments, starting with ${who}’s at ${fmtTime(n.t)}: “${n.body}”`);
}
