/* AVA's arrival, shared by the Editor and the Canvas (see MOTION.md).

   The dock is already open and laid out when this runs (flow.ts opened it for the new project, with the prompt
   as the first message of the project's thread, and sent the caret to AVA's composer). Here its parts come in:
   the left hairline draws top → bottom, the header fades, the prompt lands as the person's first bubble. After the
   flow settles AVA answers, typed out: why this view, and what to do next, with a few suggestions.

   The input → AVA's composer traveler is shared code in flow.ts (ctx.travelers.input). */
import { avaReply } from '@/ava/engine';
import type { ArriveCtx } from '../flow';

export interface AvaArrival {
  /** one or two lines: why this view, what to do next. **bold** and [links](/path) work. */
  reply: string;
  /** two or three things to ask next (shown as chips under the reply; a click sends them to AVA) */
  suggestions?: string[];
}

export function arriveAva(ctx: ArriveCtx, o: AvaArrival) {
  const { tl, T, E, dock, thread } = ctx;

  // after settle, in every mode (on phones AVA is a sheet: the answer is there when it is opened)
  ctx.after(() => {
    // a skill that was run speaks for itself: its first step, not why this view
    const said = ctx.opening ?? o;
    if (thread) avaReply(thread, said.reply, { suggestions: said.suggestions });
  });
  if (!dock) return;

  // 580–920: the prompt, as the first thing said in this project
  const bubble = ctx.messageId ? dock.querySelector<HTMLElement>(`.av-u[data-id="${ctx.messageId}"]`) : dock.querySelector<HTMLElement>('.av-u');
  // It crosses with the same words fading in the pill: opacity on SOFT (on ENTER it is two thirds there in a
  // frame, a pop in a place the eye is not yet), the rise on the travelers' curve.
  if (bubble) {
    tl.from(bubble, { opacity: 0 }, { ...T.bubble, easing: E.SOFT });
    tl.from(bubble, { transform: 'translateY(8px)', filter: 'blur(3px)' }, { ...T.bubble, easing: E.TRAVEL });
  }

  // the dock was already open on the dashboard: it stays where it is, only the conversation is new
  if (!ctx.dockNew) return;

  // 540–960: the dock's left hairline draws top → bottom, then the real border takes over
  const dc = getComputedStyle(dock);
  const bw = parseFloat(dc.borderLeftWidth) || 1;
  const dr = ctx.rect(dock);
  const land = T.dockLine.at + T.dockLine.duration;
  const line = ctx.line({ x: dr.x, y: dr.y, w: bw, h: dr.h }, dc.borderLeftColor);
  line.style.transformOrigin = '50% 0';
  tl.between(line, T.dockLine.at, land);
  tl.add(line, { transform: ['scaleY(0)', 'scaleY(1)'] }, { ...T.dockLine, easing: E.SOFT });
  tl.step(dock, 'borderLeftColor', 'transparent', dc.borderLeftColor, land);

  // 560–840: its header (with the bubble, so the message never shows without its panel)
  const head = dock.querySelector<HTMLElement>('.av-head');
  if (head) tl.from(head, { opacity: 0 }, { ...T.dockHead, easing: E.SOFT });
}
