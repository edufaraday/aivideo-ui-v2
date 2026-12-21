/* Home · making it yours (prefix hmc-). One small pop-up in the middle of the page: the parts of Home as a list.
   Drag a row, or use its arrows, to put the parts in your order; the switch shows or hides one. Every change is
   live on the page behind, and it is each person's own. Widgets are added from here too. */
import { useState } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { HomeSetup } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Dialog } from '@/ui/parts';
import { ADD_WIDGET } from './widgets/Widgets';

export type PartId = 'widgets' | 'projects' | 'notifications' | 'templates' | 'learn';
const PARTS: { id: PartId; name: string; hint: string }[] = [
  { id: 'widgets', name: 'Widgets', hint: 'The numbers and lists you look at every day' },
  { id: 'projects', name: 'Recent projects', hint: 'Pick up where you left off' },
  { id: 'notifications', name: 'Notifications', hint: 'Comments, tasks handed to you, new cuts' },
  { id: 'templates', name: 'Templates', hint: 'Videos to start from' },
  { id: 'learn', name: 'Tutorials', hint: 'Seven short lessons' },
];

/** the parts in this person's order, with whether each is shown; a part they never placed keeps its usual place */
export function partsOf(home: HomeSetup): { id: PartId; name: string; hint: string; on: boolean }[] {
  const known = home.order.filter((id): id is PartId => PARTS.some((p) => p.id === id));
  const order = [...known, ...PARTS.map((p) => p.id).filter((id) => !known.includes(id))];
  return order.map((id) => ({ ...PARTS.find((p) => p.id === id)!, on: !home.hidden.includes(id) }));
}

export function Customize({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useAppState();
  const home = sel.home(s);
  const parts = partsOf(home);
  const [drag, setDrag] = useState<PartId | null>(null);
  const ids = parts.map((p) => p.id);
  const changed = home.hidden.length > 0 || ids.some((id, i) => id !== PARTS[i].id);

  const move = (id: PartId, to: number) => {
    const from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || to === from) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    actions.setHomeLayout({ order: next });
  };
  const show = (id: PartId, on: boolean) => actions.setHomeLayout({ hidden: on ? home.hidden.filter((x) => x !== id) : [...home.hidden.filter((x) => x !== id), id] });
  const addWidget = () => {
    if (home.hidden.includes('widgets')) show('widgets', true);
    onClose();
    // the widgets part may only now be on the page: ask for its pop-up once it is
    window.setTimeout(() => window.dispatchEvent(new Event(ADD_WIDGET)), 80);
  };

  return (
    <Dialog
      open={open} onClose={onClose} title="Customize Home" width={480}
      footer={(
        <div className="hmc-foot">
          <button type="button" className="btn line" onClick={addWidget}><Icon name="plus" size={15} />Add widget</button>
          {changed ? <button type="button" className="btn ghost" onClick={() => actions.setHomeLayout({ order: [], hidden: [] })}>Reset</button> : null}
          <span className="spacer" />
          <button type="button" className="btn pri" onClick={onClose}>Done</button>
        </div>
      )}
    >
      <ul className="hmc-list" aria-label="The parts of your Home, in order">
        {parts.map((p, i) => (
          <li
            key={p.id} className={`hmc-row${drag === p.id ? ' is-drag' : ''}${p.on ? '' : ' is-off'}`} draggable
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.name); setDrag(p.id); }}
            onDragEnd={() => setDrag(null)}
            onDragOver={(e) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (drag !== p.id) move(drag, i); }}
            onDrop={(e) => { e.preventDefault(); setDrag(null); }}
          >
            <span className="hmc-grip" aria-hidden="true"><Icon name="grip" size={16} /></span>
            <span className="hmc-b">
              <span className="hmc-t">{p.name}</span>
              <span className="hmc-s">{p.hint}</span>
            </span>
            <span className="hmc-mv">
              <button type="button" className="ib sm" disabled={i === 0} onClick={() => move(p.id, i - 1)} aria-label={`Move ${p.name} up`} title="Move up"><Icon name="arrowUp" size={15} /></button>
              <button type="button" className="ib sm down" disabled={i === parts.length - 1} onClick={() => move(p.id, i + 1)} aria-label={`Move ${p.name} down`} title="Move down"><Icon name="arrowUp" size={15} /></button>
            </span>
            <button type="button" className="hmc-sw" role="switch" aria-checked={p.on} aria-label={`Show ${p.name} on Home`} title={p.on ? 'Shown' : 'Hidden'} onClick={() => show(p.id, !p.on)} />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
