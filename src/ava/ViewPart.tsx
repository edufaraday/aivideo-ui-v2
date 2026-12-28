/* An answer that is a view: what was asked to be seen, drawn as the widget it would be on Home, so the same
   sentence reads the same in a conversation and on a tile. */
import type { AvaPart } from '@/data/types';
import { WidgetView } from '@/screens/home/widgets/WidgetView';
import '@/screens/home/widgets/widgets.css';

export function ViewPart({ p }: { p: Extract<AvaPart, { k: 'view' }> }) {
  return (
    <div className="wg pt-view" data-size={p.size} data-kind="view">
      <WidgetView w={{ kind: 'view', size: p.size, view: p.view, also: p.also }} />
    </div>
  );
}
