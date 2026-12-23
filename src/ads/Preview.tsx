/* The ad as people will see it, and what a tap opens (prefix adp-).

   One phone. It shows an ad of the campaign in the placement chosen above it, with the words where that placement
   puts them and cut where that placement cuts them: Reels shows about 72 characters of the primary text, Feed
   about 125, Stories none at all. Pressing the ad's own button turns the phone to what happens next: the screens
   of the instant form, one after another, or the page the link opens with its parameters filled in.

   The frame is this product's own. No platform's look is imitated: what is true to Meta here is the layout of
   each placement and where text is cut, which is what has to be checked before a launch. With a live account
   Meta's own preview (the ad previews endpoint) would be shown in this place. */
import { useEffect, useState } from 'react';
import type { State } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { CTAS, LIMITS, PLACEMENTS, adName, bare, copyOfAd, formOf, fullUrl, itemOf, nameOf, pageOf, questionLabel, QUESTIONS } from './model';
import type { Campaign, CampaignAd, LeadForm, PlacementId } from './types';

export type Shape = 'reels' | 'stories' | 'feed';
export const SHAPES: { value: Shape; label: string }[] = [{ value: 'reels', label: 'Reels' }, { value: 'stories', label: 'Stories' }, { value: 'feed', label: 'Feed' }];
/** the placements a campaign runs in, as the three shapes an ad takes */
export function shapesOf(c: Campaign): Shape[] {
  if (c.adset.placements === 'advantage') return ['reels', 'stories', 'feed'];
  const on = new Set((c.adset.placements as PlacementId[]).map((p) => PLACEMENTS[p].shape));
  return (['reels', 'stories', 'feed'] as Shape[]).filter((x) => on.has(x));
}
const cut = (text: string, at: number): { head: string; more: boolean } => {
  if (text.length <= at) return { head: text, more: false };
  const slice = text.slice(0, at);
  return { head: slice.slice(0, Math.max(slice.lastIndexOf(' '), at - 14)).replace(/[,.;:]$/, ''), more: true };
};
const initial = (name: string) => name.replace(/^Greenlight\s+/i, '').charAt(0).toUpperCase();

function Who({ name, light }: { name: string; light?: boolean }) {
  return (
    <span className={`adp-who${light ? ' is-light' : ''}`}>
      <i aria-hidden="true">{initial(name)}</i>
      <span><b>{name}</b><small>Sponsored</small></span>
    </span>
  );
}

/** One ad in one placement. `onTap` is the ad's own button. */
export function AdPreview({ s, c, ad, shape, onTap }: { s: State; c: Campaign; ad: CampaignAd; shape: Shape; onTap: () => void }) {
  const item = itemOf(s, ad);
  const copy = copyOfAd(c, ad);
  const page = pageOf(s, c.pageId)?.name ?? 'Your Page';
  const media = item?.video ? <video key={item.video} src={item.video} poster={item.images[0]} muted loop playsInline autoPlay preload="metadata" /> : item?.images[0] ? <img src={item.images[0]} alt="" /> : <span className="adp-blank" />;
  const cta = CTAS[copy.cta];
  if (shape === 'feed') {
    const t = cut(copy.primary, LIMITS.primary);
    const h = cut(copy.headline, LIMITS.feedHeadline);
    return (
      <div className="adp-screen is-feed">
        <div className="adp-feed-h"><Who name={page} /></div>
        <p className="adp-feed-t">{t.head}{t.more ? <>… <em>See more</em></> : null}</p>
        <div className="adp-feed-m">{media}</div>
        <div className="adp-feed-b">
          <span className="adp-feed-w">
            <small>{c.destination.kind === 'form' ? 'Form' : bare(c.destination.url).split('/')[0]}</small>
            <b>{h.head}{h.more ? '…' : ''}</b>
            {copy.description ? <span>{copy.description}</span> : null}
          </span>
          <button type="button" className="adp-cta" onClick={onTap}>{cta}</button>
        </div>
      </div>
    );
  }
  if (shape === 'stories') {
    return (
      <div className="adp-screen is-tall">
        {media}
        <span className="adp-shade" aria-hidden="true" />
        <span className="adp-shade is-top" aria-hidden="true" />
        <div className="adp-story-h"><span className="adp-bar" aria-hidden="true"><i /></span><Who name={page} light /></div>
        <button type="button" className="adp-cta is-pill" onClick={onTap}><Icon name="chevronUp" size={14} />{cta}</button>
      </div>
    );
  }
  const t = cut(copy.primary, LIMITS.reels);
  return (
    <div className="adp-screen is-tall">
      {media}
      <span className="adp-shade" aria-hidden="true" />
      <span className="adp-rail" aria-hidden="true"><i /><i /><i /></span>
      <div className="adp-reel-b">
        <Who name={page} light />
        <p>{t.head}{t.more ? <>… <em>more</em></> : null}</p>
        <button type="button" className="adp-cta is-wide" onClick={onTap}>{cta}<Icon name="chevronRight" size={14} /></button>
      </div>
    </div>
  );
}
/** what a placement does to the words, in a line under the phone */
export function shapeNote(c: Campaign, ad: CampaignAd, shape: Shape): string {
  const copy = copyOfAd(c, ad);
  if (shape === 'stories') return 'Stories shows the video and the button. The text and the headline are not shown.';
  if (shape === 'reels') return copy.primary.length > LIMITS.reels ? `Reels shows about ${LIMITS.reels} characters of the text; the rest is behind “more”. The headline is not shown.` : 'Reels shows the whole text. The headline is not shown.';
  const head = copy.headline.length > LIMITS.feedHeadline ? ` and the headline at about ${LIMITS.feedHeadline}` : '';
  if (copy.primary.length > LIMITS.primary) return `Feed cuts the text at about ${LIMITS.primary} characters${head}. The video is cropped to 4:5.`;
  return head ? `Feed shows the whole text and cuts the headline at about ${LIMITS.feedHeadline} characters. The video is cropped to 4:5.` : 'Feed shows everything. The video is cropped to 4:5 around its middle.';
}

/* ---------- after the tap ---------- */
type Step = 'intro' | 'questions' | 'privacy' | 'review' | 'thanks';
const stepsOf = (f: LeadForm): Step[] => [...(f.intro ? ['intro' as const] : []), 'questions', 'privacy', ...(f.kind === 'intent' ? ['review' as const] : []), 'thanks'];
const STEP_LABEL: Record<Step, string> = { intro: 'Intro', questions: 'Questions', privacy: 'Privacy', review: 'Review', thanks: 'Thank you' };

/** The screens of an instant form, as a person goes through them. */
function FormScreens({ s, c, f, onBack }: { s: State; c: Campaign; f: LeadForm; onBack: () => void }) {
  const steps = stepsOf(f);
  const [at, setAt] = useState(0);
  useEffect(() => { setAt((x) => Math.min(x, steps.length - 1)); }, [steps.length]);
  const step = steps[Math.min(at, steps.length - 1)];
  const page = pageOf(s, c.pageId)?.name ?? 'Your Page';
  const next = () => setAt((x) => Math.min(steps.length - 1, x + 1));
  return (
    <>
      <div className="adp-screen is-form" data-step={step}>
        <div className="adp-form-h">
          <button type="button" onClick={() => (at === 0 ? onBack() : setAt(at - 1))} aria-label={at === 0 ? 'Back to the ad' : 'Back'}><Icon name="chevronLeft" size={16} /></button>
          <b>{page}</b>
          <button type="button" onClick={onBack} aria-label="Close the form"><Icon name="close" size={15} /></button>
        </div>
        <span className="adp-prog" aria-hidden="true"><i style={{ width: `${((at + 1) / steps.length) * 100}%` }} /></span>
        <div className="adp-form-b">
          {step === 'intro' && f.intro ? (
            <>
              <h4>{f.intro.headline}</h4>
              <ul>{f.intro.lines.map((x) => <li key={x}>{x}</li>)}</ul>
            </>
          ) : step === 'questions' ? (
            <>
              <h5>Contact information</h5>
              {f.questions.map((q) => (
                <label key={q.id} className="adp-q">
                  <span>{questionLabel(q)}</span>
                  {q.type === 'CUSTOM' && q.options?.length ? <span className="adp-opts">{q.options.map((o, i) => <i key={o} className={i === 0 ? 'on' : ''}>{o}</i>)}</span>
                    : <em>{q.type === 'CUSTOM' ? 'They type an answer' : QUESTIONS[q.type].filled ? 'Filled in from their profile' : ''}</em>}
                </label>
              ))}
            </>
          ) : step === 'privacy' ? (
            <>
              <h5>Privacy</h5>
              <p>By sending this, you agree that your information goes to {page}, who will use it under their privacy policy.</p>
              <p className="adp-link">{f.privacy.text}<small>{bare(f.privacy.url)}</small></p>
            </>
          ) : step === 'review' ? (
            <>
              <h5>Check your answers</h5>
              <p>This step is what makes a form “higher intent”: the person sees what they are about to send and confirms it.</p>
              <ul className="adp-review">{f.questions.map((q) => <li key={q.id}>{questionLabel(q)}</li>)}</ul>
            </>
          ) : (
            <>
              <h4>{f.thanks.headline}</h4>
              <p>{f.thanks.body}</p>
            </>
          )}
        </div>
        <div className="adp-form-f">
          {step === 'thanks' ? (f.thanks.button !== 'NONE' ? <span className="adp-cta is-wide is-still">{f.thanks.label || 'Visit website'}</span> : null)
            : <button type="button" className="adp-cta is-wide" onClick={next}>{step === 'privacy' && f.kind !== 'intent' ? 'Submit' : step === 'review' ? 'Submit' : 'Next'}</button>}
        </div>
      </div>
      <div className="adp-steps" role="tablist" aria-label="Screens of the form">
        {steps.map((x, i) => <button key={x} type="button" role="tab" aria-selected={i === at} onClick={() => setAt(i)}>{STEP_LABEL[x]}</button>)}
      </div>
      <p className="adp-note">
        {step === 'thanks' ? (f.thanks.button !== 'NONE' && f.thanks.url ? `The lead is already sent here. The button opens ${bare(f.thanks.url)}.` : 'The lead is sent. There is no button on this screen.')
          : step === 'questions' ? `${f.questions.length} ${f.questions.length === 1 ? 'question' : 'questions'}. Name, email and phone come from the person’s profile, so most people only confirm.`
            : 'The form opens inside the app: nobody leaves Instagram or Facebook.'}
      </p>
    </>
  );
}

/** The page a link opens, with the parameters each ad carries. */
function SiteScreen({ s, c, ad, onBack }: { s: State; c: Campaign; ad: CampaignAd; onBack: () => void }) {
  if (c.destination.kind !== 'website') return null;
  const url = fullUrl(c.destination.url, c.urlTags, nameOf(s, c), adName(s, ad));
  const [host, ...path] = bare(c.destination.url).split('/');
  return (
    <>
      <div className="adp-screen is-site">
        <div className="adp-form-h">
          <button type="button" onClick={onBack} aria-label="Back to the ad"><Icon name="chevronLeft" size={16} /></button>
          <b className="adp-url"><Icon name="lock" size={11} />{host}<span>{path.length ? `/${path.join('/')}` : ''}</span></b>
          <button type="button" onClick={onBack} aria-label="Close"><Icon name="close" size={15} /></button>
        </div>
        <div className="adp-site-b" aria-hidden="true"><i className="w60" /><i className="w90" /><i className="w80" /><span /><i className="w40" /><i className="w70" /><b /></div>
        <p className="adp-site-n">Your page opens here, in the app’s own browser.</p>
      </div>
      <p className="adp-note is-url"><b>Opens</b>{url}</p>
      <p className="adp-note">Meta counts a result when the {c.adset.event ?? 'Lead'} event reaches {s.adAccount?.dataset.name ?? 'the dataset'}.</p>
    </>
  );
}

/** What a tap on the ad opens. */
export function ClickPreview({ s, c, ad, onBack }: { s: State; c: Campaign; ad: CampaignAd; onBack: () => void }) {
  if (c.destination.kind === 'website') return <SiteScreen s={s} c={c} ad={ad} onBack={onBack} />;
  const f = formOf(s, c.destination.formId);
  if (!f) return <div className="adp-screen is-form"><div className="adp-form-b"><p>The form this campaign pointed to is gone. Choose another, or ask AVA to write one.</p></div></div>;
  return <FormScreens key={f.id} s={s} c={c} f={f} onBack={onBack} />;
}
