/* A widget is made from a sentence.

   "Show me how many videos our team has delivered each day over the last month" is read into the few things a
   widget is made of: what is counted, what it stands next to, over how long, in which form, at which size. The
   person decides what to see; the form it takes is the platform's, so every widget looks like it belongs here.

   THE RULES every generated widget follows (also what `notes` reports when a request had to be bent to fit):
   1. One of five forms: a number, columns by day, a line by day, a ranking by person, a board's stages. Counts are
      columns, rates are lines; a pie is never drawn (parts of a whole are one bar).
   2. Two numbers at most, and never on one axis: each gets its own figure and its own chart on the same days.
   3. At most 30 marks in a chart (30 days). Longer periods are shown as their last 30 days.
   4. One ink for the marks, the accent only for today; green and red only for a change that is good or bad.
   5. Three sizes on one grid (small: one number; medium: the number and its days; large: room for detail). The
      type scale, spacing and corner radius are the tile's, never the request's.
   6. A title is the name of what is counted, never a sentence. No legends where a label can sit beside the mark.
   7. Nothing is shown from a source that is not connected: the widget says what it needs, and waits. */
import { sel } from '@/data/store';
import type { IntegrationId, State, WidgetSize } from '@/data/types';
import { METRICS, type MetricId } from '@/data/metrics';
import { missingFor } from '@/data/integrations';
import type { Draft } from './model';

export const RULES: { t: string; d: string }[] = [
  { t: 'Five forms', d: 'A number, columns by day, a line by day, a ranking, a board’s stages' },
  { t: 'Two numbers at most', d: 'Each on its own chart, never two scales on one' },
  { t: 'Thirty days at most', d: 'A chart holds what can be read at a glance' },
  { t: 'One ink', d: 'The accent marks today, colour marks only good and bad' },
  { t: 'Three sizes, one grid', d: 'Type, spacing and corners belong to the tile' },
  { t: 'Only what is connected', d: 'A widget waits for its source instead of inventing it' },
];

const WORDS: [MetricId, RegExp][] = [
  ['spend', /\b(?:ad(?:vertising|s)? ?spend(?:ing)?|advertising (?:budget|costs?)|spen[dt] on ad(?:vertising|s)|media spend|ad budget|spend)\b/],
  ['roas', /\broas\b|\breturn on ad\b/],
  ['ctr', /\bctr\b|\bclick.?through\b/],
  ['cpa', /\bcpa\b|\bcost per (?:result|acquisition|action|lead)\b/],
  ['approved', /\bapprov\w*/],
  ['resolved', /\b(?:comments?|notes?|feedback) (?:resolved|closed|addressed|fixed)\b|\bresolved\b/],
  ['comments', /\bcomments?\b|\bnotes?\b|\bfeedback\b/],
  ['tasks', /\btasks? (?:done|completed|finished|closed)\b|\bcompleted tasks?\b/],
  ['renders', /\brenders?\b|\bexports?\b/],
  ['delivered', /\bdeliver\w*|\bvideos? (?:a|per|each|every) day\b|\bshipped\b|\boutput\b|\bvideos? (?:made|finished|done)\b/],
];

export interface Made { draft: Draft; notes: string[]; needs: IntegrationId[] }

/** what a widget is waiting for before it can show anything */
export function needsOf(s: State, w: Draft): IntegrationId[] {
  if (w.kind === 'ads') return missingFor(s, ['spend']);
  if (w.kind === 'metric' || w.kind === 'rank') return missingFor(s, [w.metric, w.kind === 'metric' ? w.compare : undefined]);
  return [];
}

/** the widget a sentence asks for, or null when nothing in it can be shown */
export function generate(text: string, s: State): Made | null {
  const lower = ` ${text.toLowerCase().replace(/[’']/g, '’')} `;
  const notes: string[] = [];
  const boards = sel.boards(s);

  /* what is counted: in the order it is said, one thing per phrase */
  const taken: [number, number][] = [];
  const found: { id: MetricId; at: number }[] = [];
  WORDS.forEach(([id, re]) => {
    const m = new RegExp(re.source, 'g');
    let hit: RegExpExecArray | null;
    while ((hit = m.exec(lower))) {
      const a = hit.index, b = a + hit[0].length;
      if (taken.some(([x, y]) => a < y && b > x)) continue;
      taken.push([a, b]);
      if (!found.some((f) => f.id === id)) found.push({ id, at: a });
    }
  });
  found.sort((a, b) => a.at - b.at);
  const ids = found.map((f) => f.id);

  /* over how long */
  let days: 7 | 14 | 30 = 7;
  if (/\b(?:quarter|90 days|ninety days|three months|3 months|year|12 months|six months|6 months)\b/.test(lower)) { days = 30; notes.push('Shown over the last 30 days: a chart holds 30 at most'); }
  else if (/\b(?:30|thirty) days\b|\bmonth(?:ly)?\b|\b4 weeks\b|\bfour weeks\b/.test(lower)) days = 30;
  else if (/\b(?:14|fourteen) days\b|\btwo weeks\b|\b2 weeks\b|\bfortnight\b/.test(lower)) days = 14;

  /* at which size */
  const size: WidgetSize = /\b(?:small|tiny|compact|little)\b|\bjust (?:the|a|one) number\b|\bone number\b|\bin total\b/.test(lower) ? 's' : /\b(?:large|big|detailed|detail)\b/.test(lower) ? 'l' : 'm';

  if (/\bpie\b|\bdonut\b|\bdoughnut\b/.test(lower)) notes.push('Drawn by day: there are no pies here');
  if (ids.length > 2) notes.push(`A widget holds two numbers: ${METRICS[ids[0]].label.toLowerCase()} and ${METRICS[ids[1]].label.toLowerCase()}`);

  const done = (draft: Draft): Made => ({ draft: { ...draft, prompt: text.trim() || undefined }, notes, needs: needsOf(s, draft) });

  if (ids.length) {
    const metric = ids[0];
    const who = /\bwho\b|\b(?:per|by|each|every) (?:person|editor|member|teammate|creator)\b|\bleaderboard\b|\branking\b|\btop (?:editors?|people|creators?)\b/.test(lower);
    if (who) {
      if (METRICS[metric].sum && METRICS[metric].group !== 'Ad account') return done({ kind: 'rank', size: size === 's' ? 'm' : size, metric, days });
      notes.push('Shown by day: this number is not split by person');
    }
    const compare = ids[1] && ids[1] !== metric ? ids[1] : undefined;
    if (compare && size === 's') notes.push('Medium, so both numbers fit');
    const line = /\b(?:trend|line|curve|over time|evolution|evolv\w*)\b/.test(lower);
    return done({ kind: 'metric', size: compare && size === 's' ? 'm' : size, metric, ...(compare ? { compare } : null), days, ...(line && METRICS[metric].sum ? { form: 'line' as const } : null) });
  }
  if (/\bad account\b|\bads?\b|\badvertising\b|\bmeta\b|\bcampaigns?\b/.test(lower)) return done({ kind: 'metric', size, metric: 'spend', compare: size === 's' ? undefined : 'roas', days });
  const board = [...boards].sort((a, b) => b.name.length - a.name.length).find((b) => lower.includes(b.name.toLowerCase()));
  if (board || /\b(?:board|pipeline|kanban|stages?|columns?|in production|in review)\b/.test(lower)) return boards.length ? done({ kind: 'board', size, boardId: (board ?? boards[0]).id }) : null;
  if (/\b(?:up next|what’s next|next for me|my tasks|to.?dos?|due|mine|deadlines?|on my plate)\b/.test(lower)) return done({ kind: 'next', size });
  return null;
}

/** a widget said as a sentence: what its prompt reads when it was made by choosing, not by typing */
export function sentenceOf(s: State, w: Draft): string {
  const over = `over the last ${w.days ?? 7} days`;
  if (w.kind === 'metric') return `${METRICS[w.metric ?? 'delivered'].label} each day${w.compare ? `, next to ${METRICS[w.compare].label.toLowerCase()}` : ''}, ${over}${w.form === 'line' ? ', as a line' : ''}`;
  if (w.kind === 'rank') return `Who made the most ${METRICS[w.metric ?? 'delivered'].noun}, ${over}`;
  if (w.kind === 'board') return `Where the ${sel.board(s, w.boardId)?.name ?? 'board'} board stands`;
  if (w.kind === 'next') return 'What is due next for me';
  return `Ad spend next to ROAS, ${over}`;
}
