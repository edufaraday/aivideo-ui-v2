/* Effects: the motion-design effects library. Every preview is drawn on the same reference frame (the speaker of
   /media/ref/a.svg, in the product's own pink and yellow), so the effect is the only thing that changes from tile to
   tile and nobody's footage stands in for a demo. Hover or keyboard focus plays one; click puts it on the effects
   lane at the playhead. */
import { memo, type ReactNode } from 'react';
import { Icon } from '@/ui/Icon';
import { colsStyle } from './frame';
import { place } from './place';
import { REF } from './refs';
import type { TabProps } from './shared';
import './previews.css';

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
      {/* the brushwork of "Living painting", once for the tab */}
      <svg className="fxp-defs" width="0" height="0" aria-hidden="true">
        <filter id="fxp-brush" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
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
  return (
    <li data-id={`fx_${fx.id}`}>
      <button type="button" className="md-fx" onClick={onAdd} aria-label={`${fx.name}: ${fx.what}. Add at the playhead`} title={`${fx.name} · ${fx.what}`}>
        <span className="md-frame">
          <span className="fxp" data-fx={fx.id} aria-hidden="true">{preview(fx.id)}</span>
          <span className="md-act" aria-hidden="true"><Icon name="plus" size={14} /></span>
        </span>
        <span className="md-lab" aria-hidden="true">{fx.name}</span>
      </button>
    </li>
  );
});

const Pic = ({ src, className }: { src: string; className?: string }) => <img className={className} src={src} alt="" loading="lazy" decoding="async" draggable={false} />;

/* what each effect does to the reference frame */
function preview(id: string): ReactNode {
  switch (id) {
    case 'paper_cut': return <><Pic src={REF.speaker} /><i className="fxp-paper p3" /><i className="fxp-paper p2" /><i className="fxp-paper p1" /></>;
    case 'clone_chorus': return <><Pic src={REF.stage} /><Pic src={REF.figure} className="fxp-clone c1" /><Pic src={REF.figure} className="fxp-clone c2" /><Pic src={REF.figure} className="fxp-clone c0" /></>;
    case 'comic_panel': return <><span className="fxp-panel k1"><Pic src={REF.speaker} /></span><span className="fxp-panel k2"><Pic src={REF.speaker} /></span></>;
    case 'kinetic_captions': return <><Pic src={REF.speaker} className="fxp-dim" /><span className="fxp-words"><b>Make</b><b>it</b><b>move</b></span></>;
    case 'phone_mockup': return <span className="fxp-phone"><Pic src={REF.speaker} /><i /></span>;
    case 'photo_collage': return <><Pic src={REF.speaker} /><span className="fxp-photo f1"><Pic src={REF.place} /></span><span className="fxp-photo f2"><Pic src={REF.stage} /></span><span className="fxp-photo f3"><Pic src={REF.place} /></span></>;
    case 'orbit': return <><Pic src={REF.stage} /><span className="fxp-orbit is-back"><i><b /><b /><b /></i></span><Pic src={REF.figure} /><span className="fxp-orbit is-front"><i><b /><b /><b /></i></span></>;
    case 'headline_match_ugc': return <><Pic src={REF.speaker} className="fxp-top" /><span className="fxp-head"><b><mark>Big</mark> news</b><i /><i /></span></>;
    case 'checklist': return <><Pic src={REF.speaker} className="fxp-dim" /><span className="fxp-list"><i /><i /><i /></span></>;
    case 'light_painting': return (
      <>
        <Pic src={REF.speaker} className="fxp-dark" />
        <svg className="fxp-light" viewBox="0 0 240 240" preserveAspectRatio="xMidYMid slice">
          <path className="fxp-light-g" d="M34 206C2 150 34 44 118 40s118 74 82 122-116 40-132-12 44-74 82-48" pathLength={100} />
          <path className="fxp-light-c" d="M34 206C2 150 34 44 118 40s118 74 82 122-116 40-132-12 44-74 82-48" pathLength={100} />
        </svg>
      </>
    );
    case 'living_painting': return <><Pic src={REF.speaker} className="fxp-paint" /><i className="fxp-weave" /><i className="fxp-gilt" /></>;
    case 'before_after': return <><Pic src={REF.speaker} className="fxp-before" /><span className="fxp-after"><Pic src={REF.speaker} /></span><i className="fxp-split" /></>;
    default: return <Pic src={REF.speaker} />;
  }
}
