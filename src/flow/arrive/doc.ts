/* The Doc's arrival (see MOTION.md, "Per view"). Shared code has already put the travelers on the clock:
   input → AVA's composer, chip → the Doc tab, the left edge → off the screen, and the header.

   The page is the stage. Its title and its lines come up through the dashboard's ghost from the top down, each
   rising a few pixels into place: a sheet being laid down, where the field used to be. Nothing comes in from a side.

   When the message gave the work to someone (@name), the page already holds their task: AVA only says where it
   went. Otherwise AVA writes a first outline under what was said, after the flow has settled. */
import { getState, fmtDue, sel } from '@/data/store';
import { draftBrief } from '@/ava/draft';
import type { ArriveCtx } from '../flow';
import { arriveAva } from './ava';

const DOC = {
  /** each line starts this much lower */
  rise: 10,
  /** lines after the eighth arrive with it: a long page does not take longer */
  cap: 8,
} as const;

export function arrive(ctx: ArriveCtx) {
  const { tl, T, E } = ctx;
  const parts = [ctx.q('.dv-title'), ...ctx.qa('.dv-b')].filter((x): x is HTMLElement => !!x);
  parts.forEach((el, i) => {
    const at = T.stage.at + Math.min(i, DOC.cap) * T.stage.stagger;
    tl.from(el, { opacity: 0 }, { at, duration: T.stage.fade + 60, easing: E.SOFT });
    tl.from(el, { transform: `translateY(${DOC.rise}px)` }, { at, duration: T.stage.duration, easing: E.ENTER });
  });

  // a page opened from one of the three names (no AVA): the caret is where the writing goes on
  if (!ctx.thread) {
    ctx.after(() => {
      const lines = ctx.qa('[data-edit]');
      const title = ctx.q('.dv-title');
      const last = lines[lines.length - 1];
      if (title && !title.textContent) title.focus();
      else if (last && !last.textContent) last.focus();
    });
    return;
  }
  const files = ctx.files;

  const s = getState();
  const task = sel.tasks(s, ctx.projectId).find((b) => b.assigneeId && b.assigneeId !== s.viewer.personId);
  if (task?.assigneeId) {
    const who = sel.person(s, task.assigneeId).short;
    const due = fmtDue(task.due);
    arriveAva(ctx, {
      reply: `It’s on **${who}’s** Home now${due ? `, due ${due.label.toLowerCase() === due.label ? due.label : due.label}` : ''}.\n${files.length ? `The ${files.length === 1 ? 'file is' : `${files.length} files are`} in the project’s media and on the page, so ${who} starts with everything.` : `${who} opens it on this page, with everything you wrote.`}`,
      suggestions: ['Write the rest of the brief', 'What needs me today?'],
    });
    return;
  }
  arriveAva(ctx, {
    reply: `I opened the **Doc** because ${ctx.analysis.reason}.\nWhat you said is its first line. I’m putting a first outline under it: change anything, it’s your page.`,
    suggestions: ['Start a board of directions', 'Who should make this?'],
  });
  // on every device, once the page is still
  ctx.after(() => { if (ctx.thread) draftBrief(ctx.projectId, ctx.prompt); });
}
