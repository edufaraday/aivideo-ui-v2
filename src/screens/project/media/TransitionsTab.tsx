/* Transitions: each tile shows the move between two real frames of this project. At rest a tile holds the
   middle of its move, so the grid reads at a glance; hover (or keyboard focus) plays it. Reduced motion: still. */
import { useMemo } from 'react';
import { sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { colsStyle } from './frame';
import { place } from './place';
import type { TabProps } from './shared';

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

const FALLBACK = ['/media/poster/money_v3.jpg', '/media/poster/host.jpg'];

export function TransitionsTab({ project: p, where, cols }: TabProps) {
  const s = useAppState();
  /* two different frames from this project: the latest cut, then a take, a direction or a Library picture */
  const [a, b] = useMemo(() => {
    const pool = [
      sel.latest(s, p.id, where.tl ?? undefined)?.poster,
      p.poster,
      ...sel.generations(s, p.id).filter((g) => g.status === 'ready' && g.kind !== 'audio').map((g) => g.poster ?? (g.kind === 'image' ? g.src : undefined)),
      ...sel.directions(s, p.id).flatMap((d) => d.images),
      ...sel.versions(s, p.id).map((v) => v.poster),
      ...sel.library(s, undefined, p.workspaceId).filter((i) => i.usedIn.includes(p.id)).flatMap((i) => i.images),
    ].filter((x): x is string => !!x);
    const first = pool[0] ?? FALLBACK[0];
    const second = pool.find((x) => x !== first) ?? FALLBACK.find((x) => x !== first) ?? FALLBACK[1];
    return [first, second];
  }, [s, p.id, p.poster, p.workspaceId, where.tl]);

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
