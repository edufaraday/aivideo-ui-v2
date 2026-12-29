/* Home · widgets (prefix wg-). Each person puts on their Home the few things they look at every day: a number day
   by day (alone, or next to another one), who made how much of it, a board, what is next for them. Three sizes on
   one grid.

   A widget is made by saying what you want to see (Maker.tsx): the sentence is read into a widget that follows the
   platform's own rules for form, type and colour (generate.ts). One that needs a source nobody connected says so
   and waits. A widget is dragged to another place, and its own menu changes, resizes or removes it. AVA adds one
   when asked, reading the sentence the same way. */
import { useEffect, useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { Widget } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { askAva } from '@/ava/ask';
import { WidgetView } from './WidgetView';
import { WidgetMaker } from './Maker';
import { nameOf, questionOf, SIZES, type Draft } from './model';
import './widgets.css';

const DRAG = 'application/x-aivideo-widget';
/** another part of Home asks for the pop-up (Customize, an empty Home) */
export const ADD_WIDGET = 'aivideo:add-widget';
const strip = ({ id: _id, ...rest }: Widget): Draft => rest;

export function Widgets({ onCustomize }: { onCustomize?: () => void }) {
  const s = useAppState();
  const list = sel.home(s).widgets;
  const [dialog, setDialog] = useState<{ id?: string } | null>(null);
  const [drag, setDrag] = useState<string | null>(null);

  useEffect(() => {
    const on = () => setDialog({});
    window.addEventListener(ADD_WIDGET, on);
    return () => window.removeEventListener(ADD_WIDGET, on);
  }, []);

  return (
    <section className="hm-sec hm-wg" aria-labelledby="hm-wg-h">
      <div className="hm-sec-h">
        <h2 id="hm-wg-h" className="hm-h">Widgets</h2>
        <span className="hm-sec-acts">
          {onCustomize ? <button type="button" className="hm-more" onClick={onCustomize}>Customize</button> : null}
          <button type="button" className="hm-more wg-add" onClick={() => setDialog({})}><Icon name="plus" size={14} />Add widget</button>
        </span>
      </div>
      {list.length ? (
        <ul className={`wg-grid${drag ? ' is-dragging' : ''}`}>
          {list.map((w, i) => (
            <Tile key={w.id} w={w} index={i} count={list.length} dragId={drag} onDrag={setDrag} onEdit={() => setDialog({ id: w.id })} />
          ))}
        </ul>
      ) : (
        <button type="button" className="wg-empty" onClick={() => setDialog({})}>
          <span className="wg-empty-i" aria-hidden="true"><Icon name="plus" /></span>
          <span className="wg-empty-b">
            <b>Put what matters to you here</b>
          </span>
        </button>
      )}
      <WidgetMaker open={!!dialog} editId={dialog?.id} onClose={() => setDialog(null)} />
    </section>
  );
}

function Tile({ w, index, count, dragId, onDrag, onEdit }: { w: Widget; index: number; count: number; dragId: string | null; onDrag: (id: string | null) => void; onEdit: () => void }) {
  const s = useAppState();
  const name = nameOf(s, w);
  const remove = () => {
    const d = actions.removeWidget(w.id);
    if (d) toast(`Removed ${name} from your Home`, { action: { label: 'Undo', run: () => actions.addWidget(strip(d.widget), d.index) } });
  };
  return (
    <li
      className={`wg${dragId === w.id ? ' is-drag' : ''}`} data-size={w.size} data-kind={w.kind} data-id={w.id} aria-label={name}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG, w.id); e.dataTransfer.setData('text/plain', name); e.dataTransfer.effectAllowed = 'move'; window.setTimeout(() => onDrag(w.id), 0); }}
      onDragEnd={() => onDrag(null)}
      // the others make room as it passes over them, the way icons do on a phone
      onDragOver={(e) => { if (!dragId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragId !== w.id) actions.moveWidget(dragId, index); }}
      onDrop={(e) => { if (dragId) e.preventDefault(); onDrag(null); }}
    >
      <WidgetView w={w} />
      <Menu
        align="end"
        width={220}
        items={[
          { label: 'Change', icon: 'edit', onSelect: onEdit },
          'sep', { header: 'Size' },
          ...SIZES.map((z) => ({ label: z.label, hint: z.hint, checked: w.size === z.value, onSelect: () => actions.updateWidget(w.id, { size: z.value }) })),
          'sep',
          ...(index > 0 ? [{ label: 'Move earlier', icon: 'arrowLeft', onSelect: () => actions.moveWidget(w.id, index - 1) }] : []),
          ...(index < count - 1 ? [{ label: 'Move later', icon: 'arrowRight', onSelect: () => actions.moveWidget(w.id, index + 1) }] : []),
          { label: 'Ask AVA about this', icon: 'sparkle', onSelect: () => askAva(questionOf(s, w)) },
          'sep',
          { label: 'Remove', icon: 'trash', danger: true, onSelect: remove },
        ]}
        trigger={(p) => <button type="button" className="ib sm wg-more" {...p} aria-label={`More for ${name}`} title="Edit, resize, remove"><Icon name="more" /></button>}
      />
    </li>
  );
}
