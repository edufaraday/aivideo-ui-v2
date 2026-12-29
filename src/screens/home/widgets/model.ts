/* Widgets on Home: what each kind is called, the ones the gallery starts from, and the days a chart stands on. */
import { sel } from '@/data/store';
import type { State, Widget, WidgetSize } from '@/data/types';
import { METRICS, type MetricId } from '@/data/metrics';
import { pairName, sameView, viewName } from './view';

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
  if (w.kind === 'rank') return `${METRICS[w.metric ?? 'delivered'].label} by person`;
  if (w.kind === 'board') return sel.board(s, w.boardId)?.name ?? 'Board';
  if (w.kind === 'next') return 'Up next';
  if (w.kind === 'view' && w.view) return w.also ? pairName(s, w.view, w.also) : viewName(s, w.view);
  return 'Ad account';
}

/** ready made: a few widgets to start from, each one also a sentence that can be said differently */
export function presets(s: State): { title: string; icon: string; draft: Draft }[] {
  const board = sel.boards(s)[0];
  return [
    { title: 'Videos delivered', icon: 'chart', draft: { kind: 'metric', size: 'm', metric: 'delivered', days: 7 } },
    ...(board ? [{ title: board.name, icon: 'board', draft: { kind: 'board', size: 'm', boardId: board.id } as Draft }] : []),
    { title: 'Up next', icon: 'check', draft: { kind: 'next', size: 'm' } },
    { title: 'Comments received', icon: 'note', draft: { kind: 'metric', size: 's', metric: 'comments', days: 7 } },
    { title: 'Who delivered most', icon: 'users', draft: { kind: 'rank', size: 'm', metric: 'delivered', days: 30 } },
  ];
}

export const same = (a: Draft, b: Draft) => a.kind === b.kind && a.size === b.size && a.metric === b.metric && a.compare === b.compare && (a.days ?? 7) === (b.days ?? 7) && a.boardId === b.boardId && (a.form ?? 'bars') === (b.form ?? 'bars') && sameView(a.view, b.view) && sameView(a.also, b.also);

/** the question a widget hands to AVA */
export function questionOf(s: State, w: Draft): string {
  if (w.kind === 'metric' || w.kind === 'rank') return METRICS[w.metric ?? 'delivered'].group === 'Ad account' ? 'How is the ad account doing this week?' : 'How is the team doing this week?';
  if (w.kind === 'board') return `Where does the ${sel.board(s, w.boardId)?.name ?? 'board'} board stand?`;
  if (w.kind === 'next') return 'What needs me today?';
  if (w.kind === 'view') return w.view?.source === 'campaigns' || w.view?.source === 'adVideos' ? 'How is the ad account doing this week?' : w.view?.source === 'tasks' && w.view.who === s.viewer.personId ? 'What needs me today?' : 'How is the team doing this week?';
  return 'How is the ad account doing this week?';
}

/** the last `days` days as dates, today last (the days a series stands on) */
export function daysBack(days: number): Date[] {
  return Array.from({ length: days }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - i)); return d; });
}
export const dayName = (d: Date, long = true) => d.toLocaleDateString(undefined, long ? { weekday: 'long', month: 'short', day: 'numeric' } : { weekday: 'narrow' });
export const METRIC_GROUPS = (['Production', 'Review', 'Ad account'] as const).map((g) => ({ group: g, ids: (Object.keys(METRICS) as MetricId[]).filter((id) => METRICS[id].group === g) }));
