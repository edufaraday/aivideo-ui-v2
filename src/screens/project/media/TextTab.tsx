/* Text: three plain styles and twenty templates, each previewed live in CSS. Calls to action take the client's
   brand colours from the Library when it has them. */
import type { CSSProperties } from 'react';
import { sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { colsStyle } from './frame';
import { place } from './place';
import { brandColours, type TabProps } from './shared';

const BASIC = [
  { id: 'heading', label: 'Add heading', text: 'Heading' },
  { id: 'subheading', label: 'Add subheading', text: 'Subheading' },
  { id: 'paragraph', label: 'Add paragraph', text: 'Paragraph' },
] as const;

type Tpl = { id: string; name: string; text: string; cta?: boolean };
const TEMPLATES: Tpl[] = [
  { id: 'tiktok-card', name: 'TikTok card', text: 'Story time' },
  { id: 'tiktok-text', name: 'TikTok text', text: 'Watch this' },
  { id: 'outline', name: 'Outline', text: 'No way' },
  { id: 'dark', name: 'Dark', text: 'POV: this works' },
  { id: 'hook', name: 'Hook', text: 'Wait for it' },
  { id: 'subscribe', name: 'Subscribe', text: 'Subscribe', cta: true },
  { id: 'follow', name: 'Follow', text: 'Follow for more', cta: true },
  { id: 'bio-link', name: 'Bio link', text: 'Link in bio', cta: true },
  { id: 'save', name: 'Save', text: 'Save this', cta: true },
  { id: 'tap', name: 'Tap here', text: 'Tap here', cta: true },
  { id: 'comment', name: 'Comment', text: 'Replying to…' },
  { id: 'question', name: 'Question', text: 'Did you know?' },
  { id: 'step', name: 'Step', text: 'Step 1' },
  { id: 'listicle', name: 'Listicle', text: '5 things' },
  { id: 'before-after', name: 'Before and after', text: 'Before → After' },
  { id: 'countdown', name: 'Countdown', text: '3… 2… 1' },
  { id: 'versus', name: 'Versus', text: 'This vs that' },
  { id: 'stat', name: 'Stat', text: '3.2x faster' },
  { id: 'price', name: 'Price', text: '$19', cta: true },
  { id: 'sale', name: 'Sale', text: '50% off', cta: true },
];

export function TextTab({ project: p, where, cols }: TabProps) {
  const s = useAppState();
  const brand = brandColours(sel.library(s, 'brand', p.workspaceId));
  const gridStyle: CSSProperties = colsStyle(cols, brand ? { '--md-ba': brand.accent, '--md-bd': brand.deep } : undefined);

  return (
    <div className="md-pane">
      <section className="md-sec" aria-labelledby="md-text-basic">
        <h3 className="md-sh" id="md-text-basic"><span className="label">Basic</span></h3>
        <ul className="md-basic">
          {BASIC.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className={`md-basic-b ${b.id}`}
                onClick={() => place({ lane: 'text', label: b.text, style: b.id }, where, `A ${b.id}`)}
                aria-label={`${b.label} to the timeline`}
              >
                <span className="md-basic-plus" aria-hidden="true">+</span>
                <span>{b.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="md-sec" aria-labelledby="md-text-tpl">
        <h3 className="md-sh" id="md-text-tpl">
          <span className="label">Templates</span>
          {brand ? (
            <span className="md-brandnote" title="Calls to action use the brand colours from the Library">
              <span className="md-swatch" style={{ background: brand.accent }} aria-hidden="true" />
              Brand colours
            </span>
          ) : null}
        </h3>
        <ul className="md-grid" style={gridStyle}>
          {TEMPLATES.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className="md-tpl"
                onClick={() => place({ lane: 'text', label: t.text, style: t.id }, where)}
                aria-label={`${t.name}: “${t.text}”. Add to the timeline`}
                title={`${t.name} · Add to the timeline`}
              >
                <span className="md-frame" aria-hidden="true">
                  <span className="md-fit">
                    <span className="md-sq md-tpl-stage">
                      <span className={`md-tx md-tx-${t.id}${t.cta && brand ? ' brand' : ''}`}>
                        {t.id === 'tap' ? <span className="md-tx-hand">↓</span> : null}
                        {t.text}
                      </span>
                    </span>
                  </span>
                  <span className="md-act"><Icon name="plus" size={14} /></span>
                </span>
                <span className="md-lab" aria-hidden="true">{t.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
