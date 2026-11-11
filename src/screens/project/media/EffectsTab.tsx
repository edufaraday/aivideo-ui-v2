/* Effects: the motion-design effects library, previewed on real renders, each whole inside the panel's square tile.
   Hover plays one (mouse only, muted) in the same box; click puts it on the effects lane at the playhead. */
import { memo, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Icon } from '@/ui/Icon';
import { reducedMotion } from '../playground/model';
import { arStyle, colsStyle, useTrueShape } from './frame';
import { place } from './place';
import type { TabProps } from './shared';

const FX = (f: string) => `/media/fx/${f}`;
type Effect = { id: string; name: string; what: string; tag: string };
export const EFFECTS: Effect[] = [
  { id: 'paper_cut', name: 'Paper cut', what: 'The speaker framed by layers of cut paper', tag: 'Hook' },
  { id: 'clone_chorus', name: 'Clone chorus', what: 'Copies of the speaker say the line together', tag: 'Hook' },
  { id: 'comic_panel', name: 'Comic panel', what: 'The frame turns into an inked comic panel', tag: 'Style' },
  { id: 'kinetic_captions', name: 'Kinetic captions', what: 'Words stack and move with the voice', tag: 'Text' },
  { id: 'phone_mockup', name: 'Phone mockup', what: 'The shot plays inside a phone screen', tag: 'Product' },
  { id: 'photo_collage', name: 'Photo collage', what: 'Photos fan out around the speaker', tag: 'Story' },
  { id: 'orbit', name: 'Orbit', what: 'Objects circle the speaker', tag: 'Product' },
  { id: 'headline_match_ugc', name: 'Headline match', what: 'Cuts to a headline that matches the line', tag: 'Proof' },
  { id: 'checklist', name: 'Checklist', what: 'Points tick off as they’re said', tag: 'List' },
  { id: 'light_painting', name: 'Light painting', what: 'Light trails write around the speaker', tag: 'Style' },
  { id: 'living_painting', name: 'Living painting', what: 'The shot becomes a moving painting', tag: 'Style' },
  { id: 'before_after', name: 'Before and after', what: 'A split that wipes from before to after', tag: 'Proof' },
];

export function EffectsTab({ where, cols }: TabProps) {
  return (
    <div className="md-pane">
      <section className="md-sec" aria-labelledby="md-fx-h">
        <h3 className="md-sh" id="md-fx-h"><span className="label">Video effects</span><span className="md-sh-m">{EFFECTS.length}</span></h3>
        <ul className="md-grid" style={colsStyle(cols)}>
          {EFFECTS.map((e) => <FxTile key={e.id} fx={e} onAdd={() => place({ lane: 'effect', label: e.name, src: FX(`${e.id}.mp4`) }, where, `${e.name} effect`)} />)}
        </ul>
      </section>
    </div>
  );
}

const FxTile = memo(function FxTile({ fx, onAdd }: { fx: Effect; onAdd: () => void }) {
  const [hot, setHot] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const enter = (e: RPointerEvent) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHot(true), 140);
  };
  const leave = () => { window.clearTimeout(timer.current); setHot(false); };
  const { ar, measure } = useTrueShape(fx.id, 9 / 16);
  return (
    <li data-id={`fx_${fx.id}`}>
      <button
        type="button"
        className="md-fx"
        onClick={onAdd}
        onPointerEnter={enter}
        onPointerLeave={leave}
        onFocus={() => { if (!reducedMotion()) setHot(true); }}
        onBlur={leave}
        aria-label={`${fx.name}: ${fx.what}. Add at the playhead`}
        title={`${fx.name} · ${fx.what}`}
      >
        <span className="md-frame">
          <span className="md-fit" aria-hidden="true">
            <span className="md-pic" style={arStyle(ar)}>
              <img src={FX(`${fx.id}.jpg`)} alt="" loading="lazy" decoding="async" draggable={false} onLoad={measure} />
              {hot ? <video src={FX(`${fx.id}.mp4`)} muted loop playsInline autoPlay preload="auto" onPlaying={(e) => e.currentTarget.classList.add('on')} /> : null}
            </span>
          </span>
          <span className="md-act" aria-hidden="true"><Icon name="plus" size={14} /></span>
        </span>
        <span className="md-lab" aria-hidden="true">{fx.name}</span>
      </button>
    </li>
  );
});
