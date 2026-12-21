/* Widgets on Home: what each kind is called, the ones the gallery starts from, and the days a chart stands on. */
import { sel } from '@/data/store';
import type { State, Widget, WidgetSize } from '@/data/types';
import { METRICS, type MetricId } from '@/data/metrics';

export type Draft = Omit<Widget, 'id'>;

export const SIZES: { value: WidgetSize; label: string; hint: string }[] = [
  { value: 's', label: 'Small', hint: 'One number' },
  { value: 'm', label: 'Medium', hint: 'The number and its days' },
  { value: 'l', label: 'Large', hint: 'Room for detail' },
];
export const PERIODS: { value: 7 | 14 | 30; label: string }[] = [{ value: 7, label: '7 days' }, { value: 14, label: '14 days' }, { value: 30, label: '30 days' }];

/** what a widget is called: in its own corner, in menus, and when it is read aloud */
export function nameOf(s: State, w: Draft): string {
  if (w.kind === 'metric') return `${METRICS[w.metric ?? 'delivered'].label}${w.compare ? ` next to ${METRICS[w.compare].label.toLowerCase()}` : ''}`;
  if (w.kind === 'board') return sel.board(s, w.boardId)?.name ?? 'Board';
  if (w.kind === 'next') return 'Up next';
  return 'Ad account';
}

/** the gallery: a few widgets ready to add, each one a starting point that can be changed */
export function presets(s: State): { title: string; say: string; draft: Draft }[] {
  const board = sel.boards(s)[0];
  return [
    { title: 'Videos delivered', say: 'How many videos the team delivered, day by day', draft: { kind: 'metric', size: 'm', metric: 'delivered', days: 7 } },
    { title: 'Delivered next to comments', say: 'Two numbers side by side, on the same days', draft: { kind: 'metric', size: 'm', metric: 'delivered', compare: 'comments', days: 7 } },
    ...(board ? [{ title: board.name, say: 'Where the work on a board stands', draft: { kind: 'board', size: 'm', boardId: board.id } as Draft }] : []),
    { title: 'Up next', say: 'What is yours, soonest first', draft: { kind: 'next', size: 'm' } },
    { title: 'Ad account', say: 'Spend, return and cost per result', draft: { kind: 'ads', size: 'm' } },
    { title: 'Renders made', say: 'One number, small', draft: { kind: 'metric', size: 's', metric: 'renders', days: 7 } },
  ];
}

export const same = (a: Draft, b: Draft) => a.kind === b.kind && a.size === b.size && a.metric === b.metric && a.compare === b.compare && (a.days ?? 7) === (b.days ?? 7) && a.boardId === b.boardId;

/** the question a widget hands to AVA */
export function questionOf(s: State, w: Draft): string {
  if (w.kind === 'metric') return METRICS[w.metric ?? 'delivered'].group === 'Ad account' ? 'How is the ad account doing this week?' : 'How is the team doing this week?';
  if (w.kind === 'board') return `Where does the ${sel.board(s, w.boardId)?.name ?? 'board'} board stand?`;
  if (w.kind === 'next') return 'What needs me today?';
  return 'How is the ad account doing this week?';
}

/** the last `days` days as dates, today last (the days a series stands on) */
export function daysBack(days: number): Date[] {
  return Array.from({ length: days }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - i)); return d; });
}
export const dayName = (d: Date, long = true) => d.toLocaleDateString(undefined, long ? { weekday: 'long', month: 'short', day: 'numeric' } : { weekday: 'narrow' });
export const METRIC_GROUPS = (['Production', 'Review', 'Ad account'] as const).map((g) => ({ group: g, ids: (Object.keys(METRICS) as MetricId[]).filter((id) => METRICS[id].group === g) }));
