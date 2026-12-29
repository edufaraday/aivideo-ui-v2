/* A campaign, reviewed (prefix adr-).

   One window, opened from the campaign's card in a conversation, from its folder, or by AVA when a sentence asks to
   see something. It is the whole answer to "what exactly will happen when I launch this?".

   Left: every decision, under Meta's own three levels (campaign, ad set, ads) and what happens after the click.
   Each line says what was decided and where it came from: copied from the reference campaign, set by you, chosen
   by AVA (with the reason), or given by the account. A line opens in place to be changed. Above them, what a
   senior buyer would say before this goes out.

   Right: the ad as people will see it, in each placement, with the words cut where that placement cuts them.
   Pressing the ad's own button shows what a tap opens: the form, screen by screen, or the page with its
   parameters.

   Below: a line to AVA (the same conversation, so a change can be said instead of clicked), and the launch.

   Once the campaign is on Meta the same window leads with its results, ad by ad, and the settings can only be
   read: what Meta lets be changed on a running campaign is done by saying so. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { State } from '@/data/types';
import { getLocation, navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { Menu, Segmented, Sheet, Switch, type MenuItem } from '@/ui/parts';
import { isPhone, side } from '@/shell/side';
import { avaSend, useRunning } from '@/ava/engine';
import { Rich } from '@/ava/Rich';
import {
  ALL_PLACEMENTS, ATTRIBUTIONS, COUNTRIES, CTAS, FORM_CTAS, FROM, GOALS, LABELS, LEARN, LIMITS, MAX_ADS, OBJECTIVES, PLACEMENTS, QUESTIONS, SPECIALS, STATE, VERDICT, WHERES,
  accountCampaign, adName, adsOfAccount, bare, campaignById, checksOf, copyOfAd, costOf, dailyNow, dayText, differences, existingOf, folderOf, formLine, formOf, fullUrl, itemOf, learningOf, monthName,
  nameOf, num, pageOf, pct, pct1, perAd, plural, propose, questionLabel, rankCampaigns, referenceOf, sameAs, standings, startOf, stateOf, statsOf, summaryOf, targetCost, tellsQuality, totalOf, usd, usd2,
  valuesOf, videosIn, weekly,
} from './model';
import { ads, advance } from './actions';
import { launchPressed } from './plans';
import { review, useReview, type ReviewAt, type Section } from './ui';
import { AdPreview, ClickPreview, SHAPES, shapeNote, shapesOf, type Shape } from './Preview';
import type { AccountCampaign, Attribution, Audience, Campaign, Copy, CtaId, FieldKey, Goal, LeadForm, Objective, PlacementId, QuestionType, Source, SpecialCategory, Where } from './types';
import './ads.css';

const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
/** set on the campaign or the ad set, so not open to change when ads join a campaign that exists */
const OWNED = new Set<FieldKey>(['name', 'objective', 'budget', 'bid', 'special', 'where', 'goal', 'audience', 'placements', 'schedule', 'attribution', 'delivery', 'event', 'identity']);
const goalsFor = (o: Objective, w: Where): Goal[] => (o === 'leads' ? (w === 'form' ? ['leads', 'conversion_leads'] : ['conversions', 'landing_page_views']) : o === 'sales' ? ['conversions'] : o === 'traffic' ? ['landing_page_views', 'link_clicks'] : ['thruplay']);
const GOAL_NOTE: Record<Goal, string> = {
  leads: 'The most forms sent for the budget',
  conversion_leads: 'People likely to become qualified in your CRM, not just to send the form',
  conversions: 'People likely to complete the event on your website',
  landing_page_views: 'People likely to wait for the page to load',
  link_clicks: 'The most clicks. Often the cheapest and the least valuable',
  thruplay: 'People likely to watch 15 seconds or to the end',
};

/* ---------- the conversation behind the window ---------- */
/** the conversation a campaign is run from; one is started when it has none yet */
function threadOf(c: Campaign): string {
  const s = getState();
  if (c.talkId && sel.talk(s, c.talkId)) return c.talkId;
  const id = actions.createTalk({ title: `${folderOf(s, c)?.name ?? 'Campaign'} on Meta`, place: { kind: 'library', id: c.libraryId } });
  ads.setTalk(c.id, id);
  return id;
}
/** bring that conversation into view: beside the page, or as the page on a phone */
function reveal(id: string) {
  if (getLocation().path === routes.talk(id)) return;
  if (isPhone()) navigate(routes.talk(id)); else { side.setTalk(id); side.setFree(true); }
}
/** say a line to AVA about this campaign */
function tell(c: Campaign, text: string, show = false): string {
  const id = threadOf(c);
  if (show) reveal(id);
  avaSend(id, text);
  return id;
}

/* ---------- small pieces ---------- */
function Row({ id, label, value, sub, src, open, onToggle, children }: { id: string; label: string; value: ReactNode; sub?: string; src?: Source; open?: boolean; onToggle?: () => void; children?: ReactNode }) {
  const can = !!children && !!onToggle;
  const from = src ? FROM[src.from] : '';
  const inner = (
    <>
      <span className="adr-row-l">{label}</span>
      <span className="adr-row-v"><span>{value}</span>{sub ? <small>{sub}</small> : null}</span>
      {from ? <span className="adc-from" data-from={from}>{from}</span> : <span />}
      {can ? <Icon name="chevronDown" size={14} /> : <span />}
    </>
  );
  return (
    <div className={`adr-row${open && can ? ' is-open' : ''}`} data-key={id}>
      {can ? <button type="button" className="adr-row-h" onClick={onToggle} aria-expanded={!!open}>{inner}</button> : <div className="adr-row-h">{inner}</div>}
      {open && can ? <div className="adr-row-e">{children}</div> : null}
    </div>
  );
}
/** one of a few choices, with a line that says what it means */
function Opt({ on, title, note, tag, onPick, disabled }: { on: boolean; title: ReactNode; note?: ReactNode; tag?: string; onPick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={`adr-opt${on ? ' is-on' : ''}`} role="radio" aria-checked={on} disabled={disabled} onClick={() => { if (!on) onPick(); }}>
      <i aria-hidden="true" />
      <span><b>{title}{tag ? <em>{tag}</em> : null}</b>{note ? <small>{note}</small> : null}</span>
    </button>
  );
}
function Chip({ on, children, onClick, disabled }: { on: boolean; children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className={`adr-chip${on ? ' is-on' : ''}`} aria-pressed={on} disabled={disabled} onClick={onClick}>{children}</button>;
}
/** a text that is saved a moment after the typing stops, so the preview follows */
function Field({ label, value, onCommit, max, also, rows, placeholder, mono }: { label: string; value: string; onCommit: (v: string) => void; max?: number; also?: string; rows?: number; placeholder?: string; mono?: boolean }) {
  const [v, setV] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setV(value); } }, [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const commit = (x: string) => { window.clearTimeout(timer.current); if (x !== last.current) { last.current = x; onCommit(x); } };
  const type = (x: string) => { setV(x); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => commit(x), 280); };
  const over = max !== undefined && v.length > max;
  return (
    <label className={`adr-field${mono ? ' is-mono' : ''}`}>
      <span className="adr-field-l">{label}{max !== undefined ? <em className={over ? 'is-over' : undefined}>{v.length} / {max}{also ? ` · ${also}` : ''}</em> : null}</span>
      {rows ? <textarea value={v} rows={rows} placeholder={placeholder} onChange={(e) => type(e.target.value)} onBlur={() => commit(v)} />
        : <input type="text" value={v} placeholder={placeholder} onChange={(e) => type(e.target.value)} onBlur={() => commit(v)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
    </label>
  );
}
function Money({ value, onCommit, label, tail = 'a day' }: { value: number; onCommit: (n: number) => void; label: string; tail?: string }) {
  const [v, setV] = useState(String(value));
  useEffect(() => { setV(String(value)); }, [value]);
  const commit = () => { const n = Math.round(Number(v.replace(/[^0-9.]/g, '')) * 100) / 100; if (Number.isFinite(n) && n >= 1 && n !== value) onCommit(n); else setV(String(value)); };
  return (
    <label className="adr-money">
      <span>$</span>
      <input inputMode="decimal" value={v} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <em>{tail}</em>
    </label>
  );
}

/* ---------- the window ---------- */
export function AdsReview() {
  const at = useReview();
  const s = useAppState();
  const c = at ? campaignById(s, at.id) : undefined;
  useEffect(() => { if (at && !c) review.close(); }, [at, c]);
  return (
    <Sheet open={!!at && !!c} onClose={review.close} label={c ? `Campaign: ${nameOf(s, c)}` : 'Campaign'} className="adr" width={1180}>
      {at && c ? <Body key={c.id} s={s} c={c} at={at} /> : null}
    </Sheet>
  );
}

function Body({ s, c, at }: { s: State; c: Campaign; at: ReviewAt }) {
  const st = stateOf(c);
  const draft = st === 'draft';
  const ex = existingOf(s, c);
  const ref = referenceOf(s, c);
  const shapes = shapesOf(c);
  const [open, setOpen] = useState<string | null>(draft && !at.section && c.reference?.ranked && c.reference.ranked.length > 1 ? 'reference' : null);
  const [shape, setShape] = useState<Shape>(shapes[0] ?? 'reels');
  const [adId, setAdId] = useState<string | undefined>(at.ad ?? c.ads[0]?.id);
  const [screen, setScreen] = useState<'ad' | 'click'>(at.screen ?? 'ad');
  const [pane, setPane] = useState<'settings' | 'preview'>(at.screen === 'click' && !at.section ? 'preview' : 'settings');
  const main = useRef<HTMLDivElement>(null);
  const ad = c.ads.find((a) => a.id === adId) ?? c.ads[0];
  const useShape: Shape = shapes.includes(shape) ? shape : shapes[0] ?? 'reels';

  // AVA or a card asked for a place in the review
  useEffect(() => {
    if (at.screen) setScreen(at.screen);
    if (at.ad) setAdId(at.ad);
    if (at.section) {
      const t = window.setTimeout(() => main.current?.querySelector(`[data-section="${at.section}"]`)?.scrollIntoView({ block: 'start', behavior: at.n > 1 ? 'smooth' : 'auto' }), 30);
      return () => window.clearTimeout(t);
    }
    return undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at.n]);
  const jump = (sec: Section) => main.current?.querySelector(`[data-section="${sec}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const toggle = (k: string) => setOpen((x) => (x === k ? null : k));
  const lock = (k: FieldKey) => !draft || (!!ex && OWNED.has(k));
  const see = (what: 'ad' | 'click', id?: string) => { setScreen(what); if (id) setAdId(id); setPane('preview'); };

  const v = valuesOf(s, c);
  const diff = useMemo(() => new Map(differences(s, c).map((d) => [d.key, d.was])), [s, c]);
  /** one setting: its value, where it came from and why, and its editor when it may be changed */
  const row = (k: FieldKey, editor?: ReactNode, o: { value?: ReactNode; sub?: string; label?: string } = {}) => {
    const src = c.sources[k];
    const was = diff.get(k);
    const sub = o.sub ?? (src?.from === 'you' && was && k !== 'copy' ? `The reference has ${low(was)}` : src?.why);
    return <Row key={k} id={k} label={o.label ?? LABELS[k]} value={o.value ?? v[k as keyof typeof v]} sub={sub} src={src} open={open === k} onToggle={lock(k) || !editor ? undefined : () => toggle(k)}>{lock(k) ? undefined : editor}</Row>;
  };
  const o = OBJECTIVES[c.cfg.objective];
  const acc = s.adAccount!;
  const wk = weekly(s, c);
  const special = c.cfg.special !== 'none' && c.cfg.special !== 'politics';
  const n = c.ads.length;
  const headLine = draft
    ? (ex ? `${n} new ${plural(n, 'ad')} into a campaign that is ${ex.campaign.status === 'active' ? 'running' : 'paused'}. Its own settings stay as they are.` : ref ? `${sameAs(s, c)}.` : 'A new campaign. No reference: each setting is AVA’s choice, with its reason.')
    : summaryOf(s, c);

  return (
    <>
      <header className="adr-h">
        <IntegrationMark id="meta" size={20} />
        <div className="adr-h-t">
          <h2>{nameOf(s, c)}</h2>
          <p>{headLine}</p>
        </div>
        <span className="adr-state" data-state={st}>{st === 'live' ? dayText(c) : st === 'paused' && c.createdPaused ? 'Created, switched off' : STATE[st]}</span>
        <button type="button" className="ib" aria-label="Close" onClick={review.close}><Icon name="close" size={18} /></button>
      </header>

      <div className="adr-b" data-pane={pane}>
        <div className="adr-main" ref={main}>
          <nav className="adr-nav" aria-label="Parts of the campaign">
            {!draft ? <button type="button" onClick={() => main.current?.scrollTo({ top: 0, behavior: 'smooth' })}>Results</button> : null}
            <button type="button" onClick={() => jump('campaign')}>Campaign</button>
            <button type="button" onClick={() => jump('adset')}>Ad set</button>
            <button type="button" onClick={() => jump('ads')}>Ads</button>
            <button type="button" onClick={() => jump('click')}>After the click</button>
            <button type="button" className="adr-nav-p" onClick={() => setPane('preview')}>Preview</button>
          </nav>

          {draft ? <Checks s={s} c={c} /> : <Results s={s} c={c} adId={ad?.id} onPick={(id) => see('ad', id)} />}

          <section className="adr-sec" data-section="campaign">
            <h3>Campaign</h3>
            {draft ? (
              <Row id="target" label={LABELS.target} value={ex ? <>Existing campaign: <b>{ex.campaign.cfg.name}</b></> : 'A new campaign'} sub={ex ? `In its ad set “${ex.set.cfg.name}”, beside the ${ex.set.ads.length} ads it has` : c.sources.target?.why} src={c.sources.target} open={open === 'target'} onToggle={() => toggle('target')}>
                <div className="adr-opts" role="radiogroup" aria-label="Where the ads go">
                  <Opt on={!ex} title="A new campaign" note="The campaigns that run now are not touched" onPick={() => ads.rebuild(c.id, ex ? { referenceId: ex.campaign.id, how: 'The campaign the ads were going into', newSaid: true } : {})} />
                  {acc.campaigns.filter((x) => x.status !== 'ended').map((x) => (
                    <Opt key={x.id} on={ex?.campaign.id === x.id} title={x.cfg.name} note={`${x.status === 'active' ? `Running at ${usd(x.cfg.daily)} a day` : 'Paused'} · ${OBJECTIVES[x.cfg.objective].label} · ${WHERES[x.adsets[0].cfg.where]} · ${adsOfAccount(x).length} ads`} onPick={() => ads.rebuild(c.id, { into: { campaignId: x.id } })} />
                  ))}
                </div>
              </Row>
            ) : null}
            {!ex ? (
              <Row id="reference" label="Configuration from" value={ref ? <b>{ref.cfg.name}</b> : 'No reference'} sub={ref ? c.reference?.how : 'Each setting below is AVA’s own choice'} open={open === 'reference'} onToggle={draft ? () => toggle('reference') : undefined}>
                {draft ? <RefTable s={s} c={c} /> : undefined}
              </Row>
            ) : null}
            {row('name', <Field label="Campaign name" value={c.cfg.name} onCommit={(x) => { if (x.trim()) ads.change(c.id, 'name', (d) => { d.cfg.name = x.trim(); }); }} />, { value: nameOf(s, c) })}
            {row('objective', (
              <div className="adr-opts" role="radiogroup" aria-label="Objective">
                {(Object.keys(OBJECTIVES) as Objective[]).map((k) => <Opt key={k} on={c.cfg.objective === k} title={OBJECTIVES[k].label} note={`Counts ${OBJECTIVES[k].many}`} onPick={() => ads.setObjective(c.id, k)} />)}
              </div>
            ))}
            {row('budget', (
              <div className="adr-edit">
                <Money value={c.cfg.daily} label="Daily budget" onCommit={(x) => ads.change(c.id, 'budget', (d) => { d.cfg.daily = Math.round(x); }, { from: 'you', why: ref ? `The reference runs at ${usd(ref.cfg.daily)} a day` : undefined })} />
                <p className="adr-hint">At about {usd2(targetCost(s, c))} a {o.one} that is about {num(wk)} {o.many} a week. {wk >= LEARN ? `Enough for the ad set to leave learning, which takes about ${LEARN}.` : `Meta’s learning wants about ${LEARN}, so results will swing until then.`} Meta may spend up to 75% more on a single day and evens it out over the week.</p>
              </div>
            ), ex ? { value: ex.campaign.status === 'active' ? `${usd(ex.campaign.cfg.daily)} a day, shared with the ads that run now` : `${usd(ex.campaign.cfg.daily)} a day once it is switched on, shared with the ads it has` } : undefined)}
            {row('bid', (
              <div className="adr-edit">
                <Segmented size="sm" label="Bid strategy" value={c.cfg.bid} options={[{ value: 'volume', label: 'Highest volume' }, { value: 'cost', label: 'Cost per result goal' }]} onChange={(b) => ads.change(c.id, 'bid', (d) => { d.cfg.bid = b; if (b === 'cost') d.cfg.bidAmount = d.cfg.bidAmount ?? Math.round(targetCost(s, c) * 1.1 * 100) / 100; else delete d.cfg.bidAmount; })} />
                {c.cfg.bid === 'cost' ? <Money value={c.cfg.bidAmount ?? targetCost(s, c)} label="Cost per result goal" tail={`a ${o.one}`} onCommit={(x) => ads.change(c.id, 'bid', (d) => { d.cfg.bidAmount = x; })} /> : null}
                <p className="adr-hint">{c.cfg.bid === 'cost' ? `Meta spends only where it expects to stay near the goal, so on some days it will not spend the whole budget. The reference pays ${usd2(targetCost(s, c))}.` : 'Meta spends the whole budget for as many results as it can get. The right start until there is a cost worth holding.'}</p>
              </div>
            ))}
            {row('special', (
              <div className="adr-opts" role="radiogroup" aria-label="Special ad category">
                {(Object.keys(SPECIALS) as SpecialCategory[]).map((k) => <Opt key={k} on={c.cfg.special === k} title={SPECIALS[k].label} note={SPECIALS[k].limits || 'Only when the ads are about none of these'} onPick={() => ads.setSpecial(c.id, k)} />)}
              </div>
            ), { sub: c.cfg.special !== 'none' ? SPECIALS[c.cfg.special].limits : c.sources.special?.why })}
          </section>

          <section className="adr-sec" data-section="adset">
            <h3>Ad set{ex ? <em>{ex.set.cfg.name}</em> : null}</h3>
            {row('where', c.cfg.objective === 'leads' ? (
              <div className="adr-opts" role="radiogroup" aria-label="Conversion location">
                <Opt on={c.adset.where === 'form'} title="Instant form" note="A form opens inside the app. Cheaper leads, and nobody waits for a page" onPick={() => ads.setWhere(c.id, 'form')} />
                <Opt on={c.adset.where === 'website'} title="Website" note="A tap opens your page, and a lead is counted by an event there. Fewer leads, usually better ones" onPick={() => ads.setWhere(c.id, 'website')} />
              </div>
            ) : undefined)}
            {row('goal', goalsFor(c.cfg.objective, c.adset.where).length > 1 ? (
              <div className="adr-opts" role="radiogroup" aria-label="Performance goal">
                {goalsFor(c.cfg.objective, c.adset.where).map((g) => <Opt key={g} on={c.adset.goal === g} title={GOALS[g].label} note={g === 'conversion_leads' ? `${GOAL_NOTE[g]}. Meta asks for 200 leads a month and lead stages sent back${acc.crm ? `: ${acc.crm.name} already sends them` : ', and no CRM is connected'}` : GOAL_NOTE[g]} disabled={g === 'conversion_leads' && !acc.crm} onPick={() => ads.change(c.id, 'goal', (d) => { d.adset.goal = g; })} />)}
              </div>
            ) : undefined)}
            {row('audience', <AudienceEditor s={s} c={c} special={special} />)}
            {row('placements', (
              <div className="adr-edit">
                <Segmented size="sm" label="Placements" value={c.adset.placements === 'advantage' ? 'advantage' : 'manual'} options={[{ value: 'advantage', label: 'Advantage+ placements' }, { value: 'manual', label: 'Choose' }]} onChange={(x) => ads.change(c.id, 'placements', (d) => { d.adset.placements = x === 'advantage' ? 'advantage' : [...ALL_PLACEMENTS]; })} />
                {c.adset.placements !== 'advantage' ? (
                  <div className="adr-chips">
                    {ALL_PLACEMENTS.map((id) => {
                      const cur = c.adset.placements as PlacementId[];
                      return <Chip key={id} on={cur.includes(id)} disabled={cur.includes(id) && cur.length === 1} onClick={() => ads.change(c.id, 'placements', (d) => { const p = d.adset.placements as PlacementId[]; d.adset.placements = p.includes(id) ? p.filter((x) => x !== id) : ALL_PLACEMENTS.filter((x) => p.includes(x) || x === id); })}>{PLACEMENTS[id].label}</Chip>;
                    })}
                  </div>
                ) : null}
                <p className="adr-hint">{c.adset.placements === 'advantage' ? 'Meta shows each ad wherever a result is cheapest. All the creatives are vertical, so they fill Reels and Stories and are cropped to 4:5 in Feed.' : 'Fewer placements usually means a higher cost: Meta has fewer places to find a cheap result.'}</p>
              </div>
            ))}
            {row('schedule', (
              <div className="adr-edit adr-dates">
                <label><span>Starts</span><input type="date" value={c.adset.start ?? ''} onChange={(e) => ads.change(c.id, 'schedule', (d) => { if (e.target.value) d.adset.start = e.target.value; else delete d.adset.start; })} /><em>{c.adset.start ? '' : 'When you launch'}</em></label>
                <label><span>Ends</span><input type="date" value={c.adset.end ?? ''} min={c.adset.start} onChange={(e) => ads.change(c.id, 'schedule', (d) => { if (e.target.value) d.adset.end = e.target.value; else delete d.adset.end; })} /><em>{c.adset.end ? '' : 'When you stop it'}</em></label>
              </div>
            ))}
            {row('attribution', (
              <div className="adr-opts" role="radiogroup" aria-label="Attribution">
                {(Object.keys(ATTRIBUTIONS) as Attribution[]).map((k) => <Opt key={k} on={c.adset.attribution === k} title={ATTRIBUTIONS[k]} note={k === '7c1v' ? 'Meta’s default. A result counts if it comes within 7 days of a click or a day of a view' : k === '7c' ? 'Clicks only: closer to what your analytics will show' : 'The strictest: only results on the day of the click'} onPick={() => ads.change(c.id, 'attribution', (d) => { d.adset.attribution = k; })} />)}
              </div>
            ))}
            {n > 1 ? row('delivery', (
              <div className="adr-opts" role="radiogroup" aria-label="Budget between the ads">
                <Opt on={c.adset.delivery === 'meta'} title="Meta decides" note="Most of the budget goes to the one or two ads Meta expects to do best, usually within two days" onPick={() => ads.change(c.id, 'delivery', (d) => { d.adset.delivery = 'meta'; })} />
                <Opt on={c.adset.delivery === 'even'} title="Evenly for the first 7 days" note={`A creative test: each ad gets ${usd(c.cfg.daily / Math.max(1, n))} a day, so every one is judged on the same money. Up to five ads`} onPick={() => ads.change(c.id, 'delivery', (d) => { d.adset.delivery = 'even'; })} />
              </div>
            )) : null}
          </section>

          <section className="adr-sec" data-section="ads">
            <h3>Ads<em>{n} {plural(n, 'creative')}, one ad each</em></h3>
            <Creatives s={s} c={c} adId={ad?.id} draft={draft} onPick={(id) => { setAdId(id); setScreen('ad'); }} />
            {ad ? <CopyEditor s={s} c={c} adId={ad.id} draft={draft} /> : null}
            {row('cta', (
              <div className="adr-chips">
                {(Object.keys(CTAS) as CtaId[]).map((k) => {
                  const ok = c.adset.where !== 'form' || FORM_CTAS.includes(k);
                  return <Chip key={k} on={c.copy.cta === k} disabled={!ok} onClick={() => ads.setCopy(c.id, { cta: k })}>{CTAS[k]}</Chip>;
                })}
                {c.adset.where === 'form' ? <p className="adr-hint">An ad that opens an instant form can carry one of six buttons. The others are for ads that lead to a website.</p> : null}
              </div>
            ))}
            {row('identity', undefined, { value: `${pageOf(s, c.pageId)?.name ?? 'Your Page'}, on Facebook and Instagram`, sub: 'The Page and the Instagram account the ads appear from' })}
            {row('enhance', (
              <div className="adr-edit adr-switch">
                <Switch checked={c.enhance} label="Advantage+ creative" onChange={(x) => ads.change(c.id, 'enhance', (d) => { d.enhance = x; })} />
                <p className="adr-hint">On, Meta may add music, crop the video for each placement and vary the text for each person, so what runs can differ from the preview. Off, every ad runs exactly as shown here.</p>
              </div>
            ), { value: c.enhance ? 'On' : 'Off', sub: c.enhance ? 'Meta may adjust music, cropping and text, so what runs can differ from the preview' : 'Every ad runs exactly as previewed' })}
          </section>

          <section className="adr-sec" data-section="click">
            <h3>After the click<em>{c.destination.kind === 'form' ? 'An instant form, inside the app' : 'Your website'}</em></h3>
            {c.destination.kind === 'form'
              ? <FormBlock s={s} c={c} draft={draft} onSee={() => see('click')} />
              : <SiteBlock s={s} c={c} draft={draft} adId={ad?.id} onSee={() => see('click')} />}
            {c.destination.kind === 'website' ? row('tags', <Field mono label="URL parameters" value={c.urlTags} onCommit={(x) => ads.change(c.id, 'tags', (d) => { d.urlTags = x.trim(); })} />, { sub: 'Added to every link, so your analytics can tell the campaigns and the ads apart' }) : null}
            {row('event', c.destination.kind === 'website' ? (
              <div className="adr-opts" role="radiogroup" aria-label="Counted when">
                {acc.dataset.events.filter((e) => e.name !== 'PageView').map((e) => <Opt key={e.name} on={(c.adset.event ?? 'Lead') === e.name} title={e.name} note={`Last received ${e.last} · ${num(e.week)} this week`} onPick={() => ads.change(c.id, 'event', (d) => { d.adset.event = e.name; })} />)}
              </div>
            ) : undefined, { sub: c.destination.kind === 'website' ? `${acc.dataset.name}${acc.dataset.capi ? ' · from the browser and from your server (Conversions API)' : ' · from the browser only'}` : 'Counted by Meta itself, so nothing depends on the website' })}
            {c.cfg.objective === 'leads' ? (
              <Row id="crm" label="Leads go to" value={acc.crm ? `${acc.crm.name}, within a minute of the form being sent` : 'Nowhere yet: they wait on Meta for 90 days'} sub={acc.crm ? `A lead counts as qualified when it reaches “${acc.crm.stage}”. That is what campaigns are compared on` : 'Connect a CRM in Context, under Sources'} src={{ from: 'account' }} />
            ) : null}
          </section>
        </div>

        <aside className="adr-side" aria-label="Preview">
          <div className="adr-side-h">
            <button type="button" className="adr-side-back" onClick={() => setPane('settings')}><Icon name="chevronLeft" size={15} />Settings</button>
            {screen === 'ad' ? <Segmented size="sm" label="Placement" value={useShape} options={SHAPES.filter((x) => shapes.includes(x.value))} onChange={setShape} />
              : <span className="adr-side-t">After the tap</span>}
          </div>
          {ad ? (
            <div className={`adp${screen === 'click' ? ' is-click' : ''}`}>
              {screen === 'ad' ? <AdPreview s={s} c={c} ad={ad} shape={useShape} onTap={() => setScreen('click')} /> : <ClickPreview s={s} c={c} ad={ad} onBack={() => setScreen('ad')} />}
            </div>
          ) : <p className="adr-hint">There is no creative in it yet.</p>}
          {ad && screen === 'ad' ? (
            <>
              <div className="adr-step">
                <button type="button" className="ib sm" aria-label="Previous ad" disabled={n < 2} onClick={() => setAdId(c.ads[(c.ads.indexOf(ad) - 1 + n) % n].id)}><Icon name="chevronLeft" size={15} /></button>
                <span><b>{adName(s, ad)}</b>{c.ads.indexOf(ad) + 1} of {n}</span>
                <button type="button" className="ib sm" aria-label="Next ad" disabled={n < 2} onClick={() => setAdId(c.ads[(c.ads.indexOf(ad) + 1) % n].id)}><Icon name="chevronRight" size={15} /></button>
              </div>
              <p className="adp-note">{shapeNote(c, ad, useShape)}</p>
              <button type="button" className="pt-word adr-tap" onClick={() => setScreen('click')}>See what a tap opens</button>
            </>
          ) : ad ? <button type="button" className="pt-word adr-tap" onClick={() => setScreen('ad')}>Back to the ad</button> : null}
        </aside>
      </div>

      <Foot s={s} c={c} />
    </>
  );
}

/* ---------- before the launch: what is worth knowing ---------- */
function Checks({ s, c }: { s: State; c: Campaign }) {
  const all = checksOf(s, c);
  const [more, setMore] = useState(false);
  const busy = useRunning(c.talkId ?? '');
  const head = all.filter((x) => x.level !== 'ok');
  const ok = all.filter((x) => x.level === 'ok');
  if (!all.length) return null;
  return (
    <section className="adr-checks" aria-label="Before you launch">
      <h3>Before you launch</h3>
      <ul>
        {[...head, ...(more ? ok : [])].map((x) => (
          <li key={x.id} data-level={x.level}>
            <i aria-hidden="true" />
            <span>{x.text}{x.fix ? <> <button type="button" className="pt-word" disabled={busy} onClick={() => tell(c, x.fix!.say)}>{x.fix.label}</button></> : null}</span>
          </li>
        ))}
      </ul>
      {ok.length ? <button type="button" className="pt-word adr-checks-m" onClick={() => setMore(!more)}>{more ? 'Show less' : `${ok.length} ${plural(ok.length, 'thing')} checked and in order`}</button> : null}
    </section>
  );
}

/* ---------- which campaign to start from ---------- */
function RefTable({ s, c }: { s: State; c: Campaign }) {
  const acc = s.adAccount!;
  const obj = c.cfg.objective;
  const best = c.reference?.ranked?.[0]?.id ?? rankCampaigns(s, { objective: obj, productId: c.productId }).ranked[0]?.id;
  const same = rankCampaigns(s, { objective: obj }).ranked.map((r) => accountCampaign(s, r.id)).filter((x): x is AccountCampaign => !!x);
  const rest = acc.campaigns.filter((x) => !same.includes(x) && statsOf(x, 'last').spend > 0);
  const quality = !!acc.crm && obj === 'leads';
  const pick = (id: string) => ads.rebuild(c.id, { referenceId: id, how: id === best && c.reference?.how && c.reference.campaignId === id ? c.reference.how : 'The campaign you chose', newSaid: c.sources.target?.from === 'you' });
  const line = (x: AccountCampaign) => {
    const t = statsOf(x, 'last');
    const one = OBJECTIVES[x.cfg.objective];
    const on = c.reference?.campaignId === x.id;
    return (
      <button key={x.id} type="button" className={`adr-ref${on ? ' is-on' : ''}`} role="radio" aria-checked={on} onClick={() => { if (!on) pick(x.id); }}>
        <i aria-hidden="true" />
        <span className="adr-ref-n"><b>{x.cfg.name}{x.id === best ? <em>Best</em> : null}</b><small>{x.status === 'active' ? `Running at ${usd(x.cfg.daily)} a day` : x.status === 'paused' ? 'Paused' : 'Ended'} · {WHERES[x.adsets[0].cfg.where]}</small></span>
        <span className="adr-ref-c"><b>{num(t.results)}</b><small>{one.many}</small></span>
        <span className="adr-ref-c"><b>{t.results ? usd2(t.spend / t.results) : '–'}</b><small>each</small></span>
        {quality ? <span className="adr-ref-c"><b>{t.qualified !== undefined && t.results ? pct(t.qualified / t.results) : '–'}</b><small>qualified</small></span> : null}
        {quality ? <span className="adr-ref-c is-key"><b>{t.qualified ? usd2(t.spend / t.qualified) : '–'}</b><small>per qualified</small></span> : null}
      </button>
    );
  };
  return (
    <div className="adr-refs" role="radiogroup" aria-label="Configuration from">
      <p className="adr-hint">{monthName()}, from the ad account{quality ? `. Qualified means the lead reached “${acc.crm!.stage}” in ${acc.crm!.name}; that cost is what “best” is judged on, because the cheapest lead is often the worst one.` : '.'}</p>
      {same.map(line)}
      {rest.length ? <p className="adr-refs-o">Other objectives</p> : null}
      {rest.map(line)}
      <button type="button" className={`adr-ref is-none${!c.reference ? ' is-on' : ''}`} role="radio" aria-checked={!c.reference} onClick={() => { if (c.reference) ads.rebuild(c.id, { fresh: true }); }}>
        <i aria-hidden="true" />
        <span className="adr-ref-n"><b>No reference</b><small>AVA chooses every setting and says why</small></span>
      </button>
    </div>
  );
}

/* ---------- who sees it ---------- */
function AudienceEditor({ s, c, special }: { s: State; c: Campaign; special: boolean }) {
  const a = c.adset.audience;
  const acc = s.adAccount!;
  const set = (fn: (a: Audience) => void) => ads.change(c.id, 'audience', (d) => fn(d.adset.audience));
  const ages = [18, 21, 25, 30, 35, 40, 45, 50, 55, 60, 65];
  const flip = (list: 'include' | 'exclude', id: string) => set((x) => {
    const other = list === 'include' ? 'exclude' : 'include';
    x[list] = x[list].includes(id) ? x[list].filter((y) => y !== id) : [...x[list], id];
    x[other] = x[other].filter((y) => y !== id);
  });
  return (
    <div className="adr-edit adr-aud">
      <div className="adr-g"><span>Countries</span>
        <div className="adr-chips">{COUNTRIES.map((name) => <Chip key={name} on={a.countries.includes(name)} disabled={a.countries.includes(name) && a.countries.length === 1} onClick={() => set((x) => { x.countries = x.countries.includes(name) ? x.countries.filter((y) => y !== name) : [...x.countries, name]; })}>{name}</Chip>)}</div>
      </div>
      <div className="adr-g"><span>Age and gender</span>
        {special ? <p className="adr-hint">18 and older, everyone. A campaign declared as {low(SPECIALS[c.cfg.special].label)} cannot be aimed by age, gender or ZIP code.</p> : (
          <div className="adr-ages">
            <select aria-label="Youngest" value={a.ageMin} onChange={(e) => set((x) => { x.ageMin = Number(e.target.value); if (x.ageMax < x.ageMin) x.ageMax = x.ageMin; })}>{ages.map((y) => <option key={y} value={y}>{y}</option>)}</select>
            <em>to</em>
            <select aria-label="Oldest" value={a.ageMax} onChange={(e) => set((x) => { x.ageMax = Number(e.target.value); if (x.ageMin > x.ageMax) x.ageMin = x.ageMax; })}>{ages.map((y) => <option key={y} value={y}>{y === 65 ? '65 and older' : y}</option>)}</select>
            <Segmented size="sm" label="Gender" value={a.gender} options={[{ value: 'all', label: 'Everyone' }, { value: 'women', label: 'Women' }, { value: 'men', label: 'Men' }]} onChange={(g) => set((x) => { x.gender = g; })} />
          </div>
        )}
      </div>
      <div className="adr-g adr-switch"><span>Advantage+ audience</span>
        <Switch checked={a.advantage} label="Advantage+ audience" onChange={(on) => set((x) => { x.advantage = on; })} />
        <p className="adr-hint">{a.advantage ? 'Meta looks for whoever is most likely to act, and treats the lists below as a place to start. The countries and the people kept out still hold.' : 'Only the people described here are reached. Smaller audiences cost more and tire sooner.'}</p>
      </div>
      <div className="adr-g"><span>Start from</span>
        <div className="adr-chips">{acc.audiences.map((x) => <Chip key={x.id} on={a.include.includes(x.id)} onClick={() => flip('include', x.id)}>{x.name}<em>{num(x.size)}</em></Chip>)}</div>
      </div>
      <div className="adr-g"><span>Keep out</span>
        <div className="adr-chips">{acc.audiences.map((x) => <Chip key={x.id} on={a.exclude.includes(x.id)} onClick={() => flip('exclude', x.id)}>{x.name}<em>{num(x.size)}</em></Chip>)}</div>
      </div>
    </div>
  );
}

/* ---------- the creatives and their words ---------- */
function Creatives({ s, c, adId, draft, onPick }: { s: State; c: Campaign; adId?: string; draft: boolean; onPick: (id: string) => void }) {
  const rest = draft ? videosIn(s, c.libraryId).filter((v) => !c.ads.some((a) => a.itemId === v.id)) : [];
  const more: MenuItem[] = rest.map((v) => ({ label: v.name, onSelect: () => ads.include(c.id, [v.id]) }));
  const lib = folderOf(s, c);
  return (
    <div className="adr-cre">
      <ul>
        {c.ads.map((ad) => {
          const it = itemOf(s, ad);
          return (
            <li key={ad.id} className={ad.id === adId ? 'is-on' : undefined}>
              <button type="button" className="adr-cre-b" onClick={() => onPick(ad.id)} aria-pressed={ad.id === adId} title="Show this ad in the preview">
                {it?.images[0] ? <img src={it.images[0]} alt="" draggable={false} /> : <span />}
                <b>{adName(s, ad)}</b>
              </button>
              {draft && c.ads.length > 1 ? <button type="button" className="adr-cre-x" aria-label={`Leave out ${adName(s, ad)}`} title="Leave it out" onClick={() => ads.exclude(c.id, [ad.id])}><Icon name="close" size={11} /></button> : null}
            </li>
          );
        })}
        {draft && more.length && c.ads.length < MAX_ADS ? (
          <li className="adr-cre-add">
            <Menu items={[{ header: lib ? `More videos in ${lib.name}` : 'More videos' }, ...more]} search={false} trigger={(tr) => <button type="button" className="adr-cre-b" {...tr}><span><Icon name="plus" size={16} /></span><b>Add</b></button>} />
          </li>
        ) : null}
      </ul>
    </div>
  );
}
function CopyEditor({ s, c, adId, draft }: { s: State; c: Campaign; adId: string; draft: boolean }) {
  const each = perAd(c);
  const ad = c.ads.find((a) => a.id === adId) ?? c.ads[0];
  const copy: Copy = copyOfAd(c, ad);
  const src = c.sources.copy;
  const from = src ? FROM[src.from] : '';
  const set = (patch: Partial<Copy>) => ads.setCopy(c.id, patch, each ? ad.id : undefined);
  return (
    <div className="adr-copy">
      <div className="adr-copy-h">
        <span className="adr-row-l">Ad copy</span>
        {draft && c.ads.length > 1 ? <Segmented size="sm" label="Whose words" value={each ? 'each' : 'same'} options={[{ value: 'same', label: 'Same on every ad' }, { value: 'each', label: 'Written for each ad' }]} onChange={(x) => ads.setPerAd(c.id, x === 'each', { from: 'you' })} />
          : <span className="adr-copy-m">{each ? 'Written for each ad' : c.ads.length > 1 ? 'The same on every ad' : ''}</span>}
        <span className="spacer" />
        {from ? <span className="adc-from" data-from={from}>{from}</span> : null}
      </div>
      <p className="adr-hint">{each ? `These are the words of “${adName(s, ad)}”. With different words on each ad, a winner tells you less: it may be the video or the words.` : src?.why ? `${src.why}. With the same words everywhere, the video is the only thing being compared.` : 'With the same words on every ad, the video is the only thing being compared.'}</p>
      {draft ? (
        <>
          <Field key={`p${each ? ad.id : ''}`} label="Primary text" rows={3} value={copy.primary} max={LIMITS.primary} also={`Reels shows ${LIMITS.reels}`} onCommit={(x) => set({ primary: x })} />
          <div className="adr-copy-2">
            <Field key={`h${each ? ad.id : ''}`} label="Headline" value={copy.headline} max={LIMITS.headline} onCommit={(x) => set({ headline: x })} />
            <Field key={`d${each ? ad.id : ''}`} label="Description" value={copy.description} max={LIMITS.description} placeholder="Optional. Shown in few placements" onCommit={(x) => set({ description: x })} />
          </div>
        </>
      ) : (
        <dl className="adr-read">
          <div><dt>Primary text</dt><dd>{copy.primary}</dd></div>
          <div><dt>Headline</dt><dd>{copy.headline}</dd></div>
          {copy.description ? <div><dt>Description</dt><dd>{copy.description}</dd></div> : null}
        </dl>
      )}
    </div>
  );
}

/* ---------- after the click: a form ---------- */
function FormBlock({ s, c, draft, onSee }: { s: State; c: Campaign; draft: boolean; onSee: () => void }) {
  const acc = s.adAccount!;
  const f = c.destination.kind === 'form' ? formOf(s, c.destination.formId) : undefined;
  const src = c.sources.destination;
  const from = src ? FROM[src.from] : '';
  const all = acc.forms.filter((x) => x.pageId === c.pageId);
  const choose: MenuItem[] = [
    { header: `Forms on ${pageOf(s, c.pageId)?.name ?? 'the Page'}` },
    ...all.map((x) => ({ label: x.name, hint: x.status === 'archived' ? 'Archived: cannot be used' : formLine(x), checked: x.id === f?.id, disabled: x.status === 'archived', onSelect: () => ads.change(c.id, 'destination', (d) => { d.destination = { kind: 'form', formId: x.id }; }) })),
    'sep',
    { label: 'Write a new form', icon: 'plus', hint: 'AVA drafts it; you edit it here', onSelect: () => { ads.newForm(c.id, 'intent'); onSee(); } },
  ];
  if (!f) {
    return (
      <div className="adr-form is-missing">
        <p className="adr-hint">The form this campaign pointed to is gone.</p>
        {draft ? <Menu items={choose} search={false} trigger={(tr) => <button type="button" className="btn line sm" {...tr}>Choose a form</button>} /> : null}
      </div>
    );
  }
  const edit = draft && !!f.isNew;
  const patch = (fn: (x: LeadForm) => void) => ads.patchForm(f.id, fn);
  const unused = (Object.keys(QUESTIONS) as QuestionType[]).filter((t) => t !== 'CUSTOM' && !f.questions.some((q) => q.type === t));
  const add: MenuItem[] = [
    ...unused.map((t) => ({ label: QUESTIONS[t].label, hint: 'Filled in from their profile', onSelect: () => ads.addQuestion(f.id, { type: t }) })),
    'sep',
    { label: 'Your own question', hint: 'With answers to choose from', onSelect: () => ads.addQuestion(f.id, { type: 'CUSTOM', label: 'Your question', options: ['Yes', 'No'] }) },
  ];
  const since = new Date(f.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return (
    <div className="adr-form">
      <div className="adr-form-h">
        <span className="adr-row-l">Instant form</span>
        <span className="adr-form-n"><b>{f.name}</b><small>{f.isNew ? (f.copyOf ? `A copy of “${formOf(s, f.copyOf)?.name ?? 'a form'}”, created on the Page when you launch` : 'New. It is created on the Page when you launch') : `On the Page since ${since} · ${num(f.leads)} leads · used by ${f.usedBy} ${plural(f.usedBy, 'ad')}`}</small></span>
        {from ? <span className="adc-from" data-from={from}>{from}</span> : null}
      </div>
      {edit ? (
        <div className="adr-form-e">
          <Field label="Form name" value={f.name} onCommit={(x) => { if (x.trim()) patch((d) => { d.name = x.trim(); }); }} />
          <div className="adr-g"><span>Type</span>
            <div className="adr-opts" role="radiogroup" aria-label="Form type">
              <Opt on={f.kind === 'volume'} title="More volume" note="Sent in two taps. More leads, more of them idle" onPick={() => patch((d) => { d.kind = 'volume'; })} />
              <Opt on={f.kind === 'intent'} title="Higher intent" note="A review step before it is sent. Fewer leads, better ones" onPick={() => patch((d) => { d.kind = 'intent'; })} />
            </div>
          </div>
          <div className="adr-g"><span>First screen</span>
            <Field label="Headline" value={f.intro?.headline ?? ''} max={60} placeholder="Leave empty for no first screen" onCommit={(x) => patch((d) => { if (x.trim()) d.intro = { headline: x.trim(), lines: d.intro?.lines ?? [] }; else delete d.intro; })} />
            {f.intro ? <Field label="Lines, one per row" rows={2} value={f.intro.lines.join('\n')} onCommit={(x) => patch((d) => { if (d.intro) d.intro.lines = x.split('\n').map((y) => y.trim()).filter(Boolean).slice(0, 5); })} /> : null}
          </div>
          <div className="adr-g"><span>Questions</span>
            <ul className="adr-qs">
              {f.questions.map((q) => (
                <li key={q.id}>
                  {q.type === 'CUSTOM' ? (
                    <div className="adr-q-own">
                      <Field label="Question" value={q.label ?? ''} max={80} onCommit={(x) => patch((d) => { const t = d.questions.find((y) => y.id === q.id); if (t) t.label = x.trim(); })} />
                      <Field label="Answers, separated by commas" value={(q.options ?? []).join(', ')} placeholder="Leave empty for a typed answer" onCommit={(x) => patch((d) => { const t = d.questions.find((y) => y.id === q.id); if (t) t.options = x.split(',').map((y) => y.trim()).filter(Boolean); })} />
                    </div>
                  ) : <span className="adr-q"><b>{questionLabel(q)}</b><small>Filled in from their profile</small></span>}
                  <button type="button" className="ib sm" aria-label={`Remove ${questionLabel(q)}`} disabled={f.questions.length <= 1} onClick={() => patch((d) => { d.questions = d.questions.filter((y) => y.id !== q.id); })}><Icon name="close" size={13} /></button>
                </li>
              ))}
            </ul>
            <Menu items={add} search={false} trigger={(tr) => <button type="button" className="btn line xs" {...tr}><Icon name="plus" size={13} />Add a question</button>} />
            {f.questions.length > 4 ? <p className="adr-hint">Every question after the third loses some people. The ones who finish are usually better leads.</p> : null}
          </div>
          <div className="adr-g"><span>Privacy policy</span>
            <Field mono label="Link" value={f.privacy.url} onCommit={(x) => { if (x.trim()) patch((d) => { d.privacy.url = x.trim(); }); }} />
          </div>
          <div className="adr-g"><span>Last screen</span>
            <Field label="Headline" value={f.thanks.headline} max={60} onCommit={(x) => patch((d) => { d.thanks.headline = x; })} />
            <Field label="Text" rows={2} value={f.thanks.body} onCommit={(x) => patch((d) => { d.thanks.body = x; })} />
            <div className="adr-copy-2">
              <Field label="Button" value={f.thanks.label} placeholder="Leave empty for no button" onCommit={(x) => patch((d) => { d.thanks.label = x.trim(); d.thanks.button = x.trim() ? 'VIEW_WEBSITE' : 'NONE'; })} />
              <Field mono label="It opens" value={f.thanks.url ?? ''} onCommit={(x) => patch((d) => { d.thanks.url = x.trim() || undefined; })} />
            </div>
          </div>
        </div>
      ) : (
        <dl className="adr-read">
          <div><dt>Type</dt><dd>{f.kind === 'intent' ? 'Higher intent: a review step before it is sent' : 'More volume: sent in two taps'}</dd></div>
          <div><dt>First screen</dt><dd>{f.intro ? `“${f.intro.headline}”` : 'None'}</dd></div>
          <div><dt>Questions</dt><dd>{f.questions.map((q) => (q.type === 'CUSTOM' ? `“${questionLabel(q)}”${q.options?.length ? ` (${q.options.join(', ')})` : ''}` : questionLabel(q))).join(' · ')}</dd></div>
          <div><dt>Privacy policy</dt><dd>{bare(f.privacy.url)}</dd></div>
          <div><dt>Last screen</dt><dd>“{f.thanks.headline}”{f.thanks.button !== 'NONE' && f.thanks.url ? <> · button “{f.thanks.label}” to {bare(f.thanks.url)}</> : null}</dd></div>
        </dl>
      )}
      <div className="adr-form-a">
        <button type="button" className="btn line xs" onClick={onSee}><Icon name="phone" size={13} />See every screen</button>
        {draft ? <Menu items={choose} search={false} trigger={(tr) => <button type="button" className="btn line xs" {...tr}>Use another form<Icon name="chevronDown" size={12} /></button>} /> : null}
        {draft && !f.isNew ? <button type="button" className="btn line xs" onClick={() => { ads.editableForm(c.id); }}><Icon name="edit" size={13} />Edit as a copy</button> : null}
        {draft && !f.isNew ? <span className="adr-hint">A published form cannot be changed on Meta, so edits make a copy. A form can be archived, never deleted.</span> : null}
      </div>
    </div>
  );
}

/* ---------- after the click: a page ---------- */
function SiteBlock({ s, c, draft, adId, onSee }: { s: State; c: Campaign; draft: boolean; adId?: string; onSee: () => void }) {
  if (c.destination.kind !== 'website') return null;
  const src = c.sources.destination;
  const from = src ? FROM[src.from] : '';
  const ad = c.ads.find((a) => a.id === adId) ?? c.ads[0];
  const url = c.destination.url;
  return (
    <div className="adr-form">
      <div className="adr-form-h">
        <span className="adr-row-l">Website</span>
        <span className="adr-form-n"><b>{bare(url)}</b><small>{src?.why ?? 'The page a tap opens, in the app’s own browser'}</small></span>
        {from ? <span className="adc-from" data-from={from}>{from}</span> : null}
      </div>
      {draft ? <Field mono label="Address" value={url} onCommit={(x) => { const t = x.trim(); if (t) ads.change(c.id, 'destination', (d) => { d.destination = { kind: 'website', url: /^https?:\/\//.test(t) ? t : `https://${t}` }; }); }} /> : null}
      <dl className="adr-read">
        <div><dt>Each ad opens</dt><dd className="is-mono">{fullUrl(url, c.urlTags, nameOf(s, c), ad ? adName(s, ad) : 'ad')}</dd></div>
      </dl>
      <div className="adr-form-a">
        <button type="button" className="btn line xs" onClick={onSee}><Icon name="phone" size={13} />See what opens</button>
        {draft && c.cfg.objective === 'leads' ? <button type="button" className="btn line xs" onClick={() => ads.setWhere(c.id, 'form')}>Use an instant form instead</button> : null}
      </div>
    </div>
  );
}

/* ---------- once it runs: the result, ad by ad ---------- */
function Results({ s, c, adId, onPick }: { s: State; c: Campaign; adId?: string; onPick: (id: string) => void }) {
  const st = stateOf(c);
  const o = OBJECTIVES[c.cfg.objective];
  const t = totalOf(s, c);
  const cost = costOf(t);
  const rows = standings(s, c);
  const learn = learningOf(s, c);
  const target = targetCost(s, c);
  const quality = tellsQuality(s, c);
  const busy = useRunning(c.talkId ?? '');
  const { p, wait } = st === 'live' ? propose(s, c) : { p: undefined, wait: undefined };
  const changed = c.undo && c.undo.day === c.day ? [...c.log].reverse().find((e) => e.what === 'changed' || e.what === 'paused' || e.what === 'budget') : undefined;
  const first = startOf(c);
  const log = [...c.log].reverse();
  const ran = t.spend > 0;
  return (
    <section className="adr-res" aria-label="Results">
      {ran ? (
        <dl className="pt-figs adr-figs">
          <div className="pt-fig"><dd>{usd(t.spend)}</dd><dt>spent{dailyNow(c) > 0 && c.target.kind === 'new' ? <em>{usd(dailyNow(c))} a day now</em> : null}</dt></div>
          <div className="pt-fig"><dd>{num(t.results)}</dd><dt>{t.results === 1 ? o.one : o.many}</dt></div>
          <div className="pt-fig"><dd>{cost !== null ? usd2(cost) : '–'}</dd><dt>a {o.one}<em>the reference pays {usd2(target)}</em></dt></div>
          {quality ? <div className="pt-fig"><dd>{num(t.qualified)}</dd><dt>qualified<em>{t.qualified ? `${usd2(t.spend / t.qualified)} each so far` : 'qualifying takes about two days'}</em></dt></div> : null}
        </dl>
      ) : null}
      {ran && st === 'live' ? (
        <div className="adc-learn">
          <span className="adc-learn-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (learn.got / LEARN) * 100)}%` }} /></span>
          <span>{learn.done ? `Out of learning: ${learn.got} ${o.many} in the last 7 days` : `Learning: ${learn.got} of about ${LEARN} ${o.many} in 7 days. Until then results swing, and every edit sets it back`}</span>
        </div>
      ) : null}
      <div className="adr-today">
        {st === 'review' ? <p>Meta is reviewing the ads. They usually start within a day, and the first numbers come with the first full day.</p>
          : st === 'paused' ? <p>{c.createdPaused ? 'It exists on Meta and is switched off. Nothing is spent until it is switched on.' : 'Paused: nothing is being spent, and every number stays where it is.'}</p>
            : st === 'ended' ? <p>It has ended.</p>
              : changed ? <p>Changed today: {low(changed.text)}. It shows in tomorrow’s numbers.</p>
                : p ? <p className="is-say"><b>Today.</b> {p.text}</p>
                  : <p>{wait ?? 'Nothing to change today.'}</p>}
        {st === 'live' && changed ? <button type="button" className="btn line sm" disabled={busy} onClick={() => tell(c, 'Undo')}>Undo</button>
          : st === 'live' && p ? <button type="button" className="btn pri sm" disabled={busy} onClick={() => tell(c, 'Apply it')}>Apply</button> : null}
      </div>
      {ran ? (
        <div className="adr-tbl" role="table" aria-label="Each ad" data-q={quality ? '' : undefined}>
          <div className="adr-tr is-h" role="row">
            <span role="columnheader">Ad</span><span role="columnheader">Spent</span><span role="columnheader">{o.many}</span><span role="columnheader">Cost</span>{quality ? <span role="columnheader">Qualified</span> : null}<span role="columnheader" title="Its share of today’s budget">Share</span><span role="columnheader" title="Of the people it was shown to, how many watched past 3 seconds">Past 3 s</span><span role="columnheader" title="Of the people it was shown to, how many watched to the end">To end</span><span role="columnheader" title="Of the people it was shown to, how many tapped the button">Tapped</span><span role="columnheader" />
          </div>
          {rows.map((x) => {
            const it = itemOf(s, x.ad);
            return (
              <div key={x.ad.id} className={`adr-tr${x.ad.id === adId ? ' is-on' : ''}${x.off || x.verdict === 'weak' ? ' is-quiet' : ''}`} role="row">
                <button type="button" className="adr-td-n" role="cell" onClick={() => onPick(x.ad.id)} title="Show this ad in the preview">
                  {it?.images[0] ? <img src={it.images[0]} alt="" draggable={false} /> : <i />}
                  <span><b>{x.name}</b><small>{x.off ? 'Switched off' : VERDICT[x.verdict]} · {low(x.why)}</small></span>
                </button>
                <span role="cell">{usd(x.n.spend)}</span>
                <span role="cell">{num(x.n.results)}</span>
                <span role="cell" className="is-key">{x.cost !== null ? usd2(x.cost) : '–'}</span>
                {quality ? <span role="cell">{x.n.results ? `${num(x.n.qualified)} · ${pct(x.n.qualified / x.n.results)}` : '–'}</span> : null}
                <span role="cell" className="adr-td-s"><i aria-hidden="true"><b style={{ width: `${Math.round(x.share * 100)}%` }} /></i>{pct(x.share)}</span>
                <span role="cell">{pct(x.hook)}</span>
                <span role="cell">{pct(x.hold)}</span>
                <span role="cell">{pct1(x.ctr)}</span>
                <span role="cell">{st === 'live' && !x.off && rows.filter((r) => !r.off).length > 1 ? <button type="button" className="pt-word" disabled={busy} onClick={() => tell(c, `Turn off “${x.name}”`)}>Turn off</button> : null}</span>
              </div>
            );
          })}
        </div>
      ) : null}
      {log.length ? (
        <details className="adr-log">
          <summary>What has been done ({log.length})</summary>
          <ul>{log.map((e, i) => <li key={i}><em>{e.day <= first ? 'Launch' : `Day ${e.day - first}`}</em><span>{e.text}</span><small>{e.by === 'ava' ? 'AVA' : 'You'}</small></li>)}</ul>
        </details>
      ) : null}
    </section>
  );
}

/* ---------- the line to AVA, and the launch ---------- */
function Foot({ s, c }: { s: State; c: Campaign }) {
  const st = stateOf(c);
  const draft = st === 'draft';
  const ex = existingOf(s, c);
  const thread = c.talkId ?? '';
  const busy = useRunning(thread);
  const [text, setText] = useState('');
  const [mark, setMark] = useState<number | null>(null);
  const msgs = thread ? s.ava[thread] ?? [] : [];
  const reply = mark !== null ? [...msgs.slice(mark)].reverse().find((m) => m.role === 'ava') : undefined;
  const n = c.ads.length;
  const warn = draft ? checksOf(s, c).filter((x) => x.level === 'warn' && (x.id === 'empty' || x.id === 'form' || x.id === 'cta')) : [];
  const blocked = warn.length > 0;
  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    setMark((getState().ava[threadOf(c)] ?? []).length);
    setText('');
    tell(c, t);
  };
  const go = (to: string) => { review.close(); navigate(to); };
  const launch = (paused: boolean) => { launchPressed(c.id); review.close(); tell(c, paused ? 'Create it paused' : ex ? 'Add them' : 'Launch it', true); };
  const daily = ex ? ex.campaign.cfg.daily : c.cfg.daily;
  return (
    <footer className="adr-f">
      {reply && (reply.text || reply.streaming) ? (
        <div className="adr-reply" aria-live="polite">
          <b>AVA</b>
          <div>{reply.text ? <Rich text={reply.text} go={go} live={reply.streaming} /> : <span className="adr-hint">Working on it…</span>}</div>
          <button type="button" className="ib sm" aria-label="Hide AVA’s answer" onClick={() => setMark(null)}><Icon name="close" size={13} /></button>
        </div>
      ) : null}
      <div className="adr-f-r">
        <form className="adr-tell" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <Icon name="sparkle" size={15} />
          <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={draft ? 'Tell AVA what to change, or ask why' : 'Ask AVA about the results, or say what to change'} aria-label="A line to AVA about this campaign" />
          <button type="submit" className="ib sm" aria-label="Send" disabled={!text.trim() || busy}><Icon name="arrowUp" size={15} /></button>
        </form>
        {draft ? (
          <>
            <span className="adr-f-m">{blocked ? warn[0].text : ex ? (ex.campaign.status === 'active' ? `Adds ${n} ${plural(n, 'ad')}. The budget stays ${usd(daily)} a day.` : `Adds ${n} ${plural(n, 'ad')} and switches the campaign back on at ${usd(daily)} a day.`) : `Up to ${usd(daily)} a day until you stop it.`}</span>
            <button type="button" className="btn line" disabled={blocked || busy} onClick={() => launch(true)} title="Everything is created on Meta and left switched off, so it can be checked in Ads Manager first">Create paused</button>
            <button type="button" className="btn pri" disabled={blocked || busy} onClick={() => launch(false)}>{ex ? (ex.campaign.status === 'active' ? `Add ${n} ${plural(n, 'ad')}` : `Add ${n} ${plural(n, 'ad')} and switch it on`) : 'Launch'}</button>
          </>
        ) : (
          <>
            {st === 'review' || st === 'live' ? <button type="button" className="pt-word" disabled={busy} onClick={() => advance(c.id)} title="There is no real ad account behind this prototype: this moves the sample one on by a day">Sample account: next day</button> : null}
            {st === 'live' ? <button type="button" className="btn line" disabled={busy} onClick={() => tell(c, 'Pause the campaign')}>Pause</button> : null}
            {st === 'paused' ? <button type="button" className="btn pri" disabled={busy} onClick={() => tell(c, c.createdPaused ? 'Switch it on' : 'Switch it back on')}>{c.createdPaused ? 'Switch it on' : 'Switch it back on'}</button> : null}
          </>
        )}
      </div>
    </footer>
  );
}
