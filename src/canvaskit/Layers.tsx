/* The Layers panel: everything on the canvas in one list, grouped. The host's own content comes first (directions,
   the storyboard, library sections), then what people drew and dropped. A row selects and flies to its thing; the eye
   hides it; the lock keeps it from being moved by accident. */
import type { ReactNode } from 'react';
import { Icon } from '@/ui/Icon';
import { isLine, isShape, objLabel, type BoardObject } from './board';
import { CkIcon } from './icons';

/** A host entry in the Layers panel. `id` should be the key of its [data-ck-node] element. */
export type LayerEntry = {
  id: string;
  label: string;
  /** a src/ui/Icon name, or any node */
  icon?: string | ReactNode;
  /** heading the entry sits under (entries with the same group are listed together). Default: "On this canvas" */
  group?: string;
  /** what a click does. Default: select the node and fly to it */
  onSelect?: () => void;
  visible?: boolean;
  /** give the row an eye */
  onToggleVisible?: () => void;
};

const GROUPS: { label: string; test: (o: BoardObject) => boolean }[] = [
  { label: 'Frames', test: (o) => o.kind === 'frame' },
  { label: 'Shapes', test: (o) => isShape(o) || isLine(o) },
  { label: 'Text', test: (o) => o.kind === 'text' },
  { label: 'Sticky notes', test: (o) => o.kind === 'sticky' },
  { label: 'Images', test: (o) => o.kind === 'image' },
  { label: 'Comments', test: (o) => o.kind === 'comment' },
  { label: 'Stamps', test: (o) => o.kind === 'stamp' },
];

export function LayersPanel({ entries, objects, selection, canEdit, name, onPickEntry, onPickObj, onHide, onLock, onClose }: {
  entries: LayerEntry[];
  objects: BoardObject[];
  selection: ReadonlySet<string>;
  /** may this person change it at all (locked or not) */
  canEdit: (o: BoardObject) => boolean;
  name: (personId: string) => string;
  onPickEntry: (e: LayerEntry) => void;
  onPickObj: (o: BoardObject) => void;
  onHide: (o: BoardObject) => void;
  onLock: (o: BoardObject) => void;
  onClose: () => void;
}) {
  const hostGroups: { label: string; list: LayerEntry[] }[] = [];
  entries.forEach((e) => {
    const g = e.group ?? 'On this canvas';
    const found = hostGroups.find((x) => x.label === g);
    if (found) found.list.push(e); else hostGroups.push({ label: g, list: [e] });
  });
  // the top-most thing first, like any layers list
  const top = [...objects].reverse();
  const objGroups = GROUPS.map((g) => ({ label: g.label, list: top.filter(g.test) })).filter((g) => g.list.length);
  const total = entries.length + objects.length;

  return (
    <aside
      className="ck2-layers"
      aria-label="Layers"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}
    >
      <header className="ck2-layers-h">
        <h2 className="ck2-layers-t">Layers</h2>
        <span className="ck2-layers-n">{total}</span>
        <button type="button" className="ck2-tbb" aria-label="Close layers" title="Close  L" onClick={onClose}><CkIcon name="close" /></button>
      </header>
      <div className="ck2-layers-s">
        {!total ? <p className="ck2-layers-empty">Nothing on this canvas yet</p> : null}
        {hostGroups.map((g) => (
          <section key={`h-${g.label}`} className="ck2-lg" aria-label={g.label}>
            <h3 className="ck2-lg-t">{g.label}</h3>
            <ul>
              {g.list.map((e) => {
                const hidden = e.visible === false;
                return (
                  <li key={e.id} className={`ck2-lr${selection.has(e.id) ? ' is-sel' : ''}${hidden ? ' is-hidden' : ''}`} data-id={e.id}>
                    <button type="button" className="ck2-lr-main" aria-current={selection.has(e.id) ? 'true' : undefined} onClick={() => onPickEntry(e)}>
                      <span className="ck2-lr-ic">{typeof e.icon === 'string' ? <Icon name={e.icon} /> : e.icon ?? <CkIcon name="frame" />}</span>
                      <span className="ck2-lr-t">{e.label}</span>
                    </button>
                    {e.onToggleVisible ? (
                      <button
                        type="button" className={`ck2-lr-tg${hidden ? ' is-on' : ''}`} aria-pressed={hidden}
                        aria-label={hidden ? `Show ${e.label}` : `Hide ${e.label}`} title={hidden ? 'Show' : 'Hide'} onClick={e.onToggleVisible}
                      >
                        <CkIcon name={hidden ? 'eyeOff' : 'eye'} />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {objGroups.map((g) => (
          <section key={`o-${g.label}`} className="ck2-lg" aria-label={g.label}>
            <h3 className="ck2-lg-t">{g.label}</h3>
            <ul>
              {g.list.map((o) => {
                const label = objLabel(o, name);
                const ok = canEdit(o);
                return (
                  <li key={o.id} className={`ck2-lr${selection.has(o.id) ? ' is-sel' : ''}${o.hidden ? ' is-hidden' : ''}`} data-id={o.id}>
                    <button type="button" className="ck2-lr-main" aria-current={selection.has(o.id) ? 'true' : undefined} onClick={() => onPickObj(o)}>
                      <span className="ck2-lr-ic"><CkIcon name={iconOf(o)} /></span>
                      <span className="ck2-lr-t">{label}</span>
                    </button>
                    <button
                      type="button" className={`ck2-lr-tg${o.locked ? ' is-on' : ''}`} aria-pressed={!!o.locked} disabled={!ok}
                      aria-label={o.locked ? `Unlock ${label}` : `Lock ${label}`} title={o.locked ? 'Unlock' : 'Lock'} onClick={() => onLock(o)}
                    >
                      <CkIcon name={o.locked ? 'lock' : 'unlock'} />
                    </button>
                    <button
                      type="button" className={`ck2-lr-tg${o.hidden ? ' is-on' : ''}`} aria-pressed={!!o.hidden} disabled={!ok}
                      aria-label={o.hidden ? `Show ${label}` : `Hide ${label}`} title={o.hidden ? 'Show' : 'Hide'} onClick={() => onHide(o)}
                    >
                      <CkIcon name={o.hidden ? 'eyeOff' : 'eye'} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

function iconOf(o: BoardObject): string {
  switch (o.kind) {
    case 'sticky': return 'sticky';
    case 'image': return 'image';
    case 'comment': return 'comment';
    case 'stamp': return o.stamp;
    default: return o.kind;
  }
}
