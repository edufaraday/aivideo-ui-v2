/* Transitions: each tile shows the move from reference frame A to reference frame B (refs.ts), the same two in
   every tile, so the move is the only thing that differs. At rest a tile holds the middle of its move, so the grid
   reads at a glance; hover (or keyboard focus) plays it. Reduced motion: still. */
import { Icon } from '@/ui/Icon';
import { colsStyle } from './frame';
import { place } from './place';
import { REF } from './refs';
import type { TabProps } from './shared';
import './previews.css';

type Fx = { id: string; name: string; extra?: 'blur' | 'dip-black' | 'dip-white' };
const SECTIONS: { title: string; items: Fx[] }[] = [
  {
    title: 'Basic moves',
    items: [
      { id: 'fade', name: 'Fade' },
      { id: 'slide', name: 'Slide' },
      { id: 'slide-left', name: 'Slide left' },
      { id: 'slide-right', name: 'Slide right' },
      { id: 'slide-up', name: 'Slide up' },
      { id: 'slide-down', name: 'Slide down' },
      { id: 'wipe', name: 'Wipe' },
      { id: 'wipe-left', name: 'Wipe left' },
      { id: 'wipe-right', name: 'Wipe right' },
      { id: 'wipe-up', name: 'Wipe up' },
      { id: 'wipe-down', name: 'Wipe down' },
      { id: 'dip-black', name: 'Dip to black', extra: 'dip-black' },
      { id: 'dip-white', name: 'Dip to white', extra: 'dip-white' },
    ],
  },
  {
    title: 'Shapes and flips',
    items: [
      { id: 'flip', name: 'Flip' },
      { id: 'flip-left', name: 'Flip left' },
      { id: 'flip-right', name: 'Flip right' },
      { id: 'flip-up', name: 'Flip up' },
      { id: 'flip-down', name: 'Flip down' },
      { id: 'clock', name: 'Clock wipe' },
      { id: 'iris', name: 'Iris' },
    ],
  },
  {
    title: 'Motion and zoom',
    items: [
      { id: 'zoom-in', name: 'Zoom in' },
      { id: 'zoom-out', name: 'Zoom out' },
      { id: 'whip', name: 'Whip pan', extra: 'blur' },
      { id: 'spin', name: 'Spin' },
      { id: 'blur', name: 'Blur', extra: 'blur' },
    ],
  },
];

export function TransitionsTab({ where, cols }: TabProps) {
  const a = REF.a, b = REF.b;
  return (
    <div className="md-pane">
      {SECTIONS.map((sec) => (
        <section key={sec.title} className="md-sec" aria-label={sec.title}>
          <h3 className="md-sh"><span className="label">{sec.title}</span></h3>
          <ul className="md-grid" style={colsStyle(cols)}>
            {sec.items.map((fx) => (
              <li key={fx.id}>
                <button
                  type="button"
                  className="md-tr"
                  data-fx={fx.id}
                  onClick={() => place({ lane: 'transition', label: fx.name }, where, `${fx.name} transition`)}
                  aria-label={`${fx.name}. Add at the playhead`}
                  title={`${fx.name} · Add at the playhead`}
                >
                  <span className="md-frame" aria-hidden="true">
                    <span className="md-fit">
                      <span className="md-sq md-tr-stage">
                        <img className="md-tr-a" src={a} alt="" loading="lazy" decoding="async" draggable={false} />
                        {fx.extra === 'blur' ? <img className="md-tr-ab" src={a} alt="" loading="lazy" decoding="async" draggable={false} /> : null}
                        {fx.extra === 'dip-black' || fx.extra === 'dip-white' ? <span className="md-tr-dip" /> : null}
                        <img className="md-tr-b" src={b} alt="" loading="lazy" decoding="async" draggable={false} />
                        {fx.extra === 'blur' ? <img className="md-tr-bb" src={b} alt="" loading="lazy" decoding="async" draggable={false} /> : null}
                      </span>
                    </span>
                    <span className="md-act"><Icon name="plus" size={14} /></span>
                  </span>
                  <span className="md-lab" aria-hidden="true">{fx.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
