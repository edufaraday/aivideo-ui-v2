/* The campaign under AVA's words (prefix pt-ad).

   A campaign is shown the same way wherever AVA brings it up, and always as it stands now: the creatives as a
   sheet of frames, best first, with what one result costs under each; one sentence that says what to do; one
   button that does it. Before the launch the sentence is the plan, and its terms can be pressed and changed.
   While it runs, it is the one change worth making today. When the test is over, it is what won and what to
   make next. There is no table and no settings page behind it.

   A button here speaks: it sends the sentence a person would have typed, so the conversation stays the record
   of what was decided. The terms of a plan change in place, because nothing has happened yet.

   Pressing a creative opens it large, as the ad that will run: the video with its text, its headline and its
   button, beside its numbers and the reason for its verdict. The frame around it is this product's own; no
   platform's look is imitated. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { sel, useAppState } from '@/data/store';
import type { AdGoal, AvaPart, Campaign, State } from '@/data/types';
import { getLocation, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu, type MenuItem } from '@/ui/parts';
import {
  DAY_CHOICES, DEFAULT_CAP, GOALS, MAX_ADS, MIN_ADS, VERDICT, campaignById, campaigns, capOf, changeBought, costOf, dailyTotal, dayText, folderOf, itemOf, mayManage, pct, pct1, propose, readPlan,
  moreText, standings, startOf, stateOf, totalOf, usd, usd2, usualOf, videosIn, winnerOf,
  type CampaignState, type Standing,
} from '@/data/ads';
import { ads, advance } from '@/data/adsActions';
import { MediaFrame } from './Frames';
import { useChat } from './picks';
import { useRunning } from './engine';
import './adcard.css';

const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const TALL = 9 / 16;

/** the creatives a card shows, in its order: a plan in the order it was made, anything that ran best first */
function shown(s: State, c: Campaign, st: CampaignState): Standing[] {
  const all = standings(s, c);
  if (st === 'draft') return [...all].sort((a, b) => Number(!c.plan?.ads.includes(a.ad.id)) - Number(!c.plan?.ads.includes(b.ad.id)));
  if (st === 'round') return (c.plan?.ads ?? []).map((id) => all.find((x) => x.ad.id === id)).filter((x): x is Standing => !!x);
  // a later round shows the creatives of that round, not everything the folder ever ran
  const first = startOf(c);
  const cur = all.filter((x) => x.ad.pay.some((p) => p.daily > 0 && p.from > first));
  return cur.length ? cur : all;
}

/** the word under a creative, and how it is drawn */
function mark(c: Campaign, st: CampaignState, x: Standing, winner?: string): { word: string; cls: string } {
  if (st === 'draft') return c.plan?.ads.includes(x.ad.id) ? { word: '', cls: '' } : { word: 'Left out', cls: ' is-off' };
  if (st === 'round') return x.n.spend > 0 ? { word: 'Winner', cls: ' is-win' } : { word: 'New', cls: '' };
  // the line above the sheet already says they are all in review
  if (st === 'review') return { word: '', cls: '' };
  if (st === 'ended') return x.ad.id === winner ? { word: 'Winner', cls: ' is-win' } : { word: VERDICT[x.verdict === 'winning' ? 'average' : x.verdict], cls: x.verdict === 'weak' ? ' is-weak' : '' };
  if (x.off && st !== 'paused') return { word: 'Stopped', cls: ' is-off' };
  return { word: VERDICT[x.verdict], cls: x.verdict === 'winning' ? ' is-win' : x.verdict === 'weak' ? ' is-weak' : '' };
}

export function CampaignPart({ p }: { p: Extract<AvaPart, { k: 'campaign' }> }) {
  const s = useAppState();
  const { thread, go, onSend, studio } = useChat();
  const busy = useRunning(thread);
  const [look, setLook] = useState<string | null>(null);
  const c = campaignById(s, p.id);
  // an earlier card of the same campaign keeps only what it said; the newest one below it is the campaign
  if (p.was || !c) return <p className="pt-ad-was">{p.was || 'This plan was replaced by a newer one.'}</p>;

  const st = stateOf(c);
  const lib = folderOf(s, c);
  const rows = shown(s, c, st);
  const g = GOALS[c.goal];
  const cap = capOf(s) || DEFAULT_CAP;
  const win = st === 'ended' || st === 'round' ? winnerOf(s, c) : undefined;
  // in the conversation that runs this campaign a button says "Launch it"; anywhere else it names the folder
  const mine = [...campaigns(s)].reverse().find((x) => x.talkId === thread)?.id === c.id;
  const name = lib?.name ?? 'the';
  const speak = (short: string, long: string) => { if (!busy) onSend(mine ? short : long); };
  const onFolder = !!lib && getLocation().path.startsWith(routes.library(lib.id));
  const t = totalOf(c);
  const cost = costOf(t);
  const n = rows.length;
  const cols = { '--n': n, '--nn': n <= 6 ? n : Math.ceil(n / 2) } as CSSProperties;
  const ran = st !== 'draft' && st !== 'round' && st !== 'review';
  const stateWord = st === 'draft' ? 'Plan' : st === 'round' ? 'Next round' : st === 'review' ? 'In review' : st === 'paused' ? `Paused on day ${c.day - startOf(c)}` : st === 'ended' ? 'Test over' : dayText(c);

  return (
    <div className={`pt-ad is-${st}`} data-campaign={c.id}>
      <div className="pt-ad-h">
        {lib && !onFolder ? <button type="button" className="pt-ad-h-n ellipsis" onClick={() => go(routes.library(lib.id))} title="Open the folder">{lib.name}</button> : <b className="pt-ad-h-n ellipsis">{lib?.name ?? 'Campaign'}</b>}
        <span className="pt-ad-h-s">{stateWord}{c.auto && st === 'live' ? ' · AVA manages it' : ''}</span>
        <span className="spacer" />
        {st === 'live' && dailyTotal(c) > 0 ? <span className="pt-ad-h-s">{usd(dailyTotal(c))} a day</span> : null}
      </div>

      {ran ? (
        <dl className="pt-figs pt-ad-figs">
          <div className="pt-fig"><dd>{usd(t.spend)}</dd><dt>spent</dt></div>
          <div className="pt-fig"><dd>{t.results.toLocaleString('en-US')}</dd><dt>{t.results === 1 ? g.one : g.many}</dt></div>
          <div className="pt-fig"><dd>{cost !== null ? usd2(cost) : '–'}</dd><dt>a {g.one}<em>usually {usd(usualOf(c.goal))}</em></dt></div>
        </dl>
      ) : null}

      <ul className="pt-ad-list" style={cols} aria-label="Creatives">
        {rows.map((x) => {
          const item = itemOf(s, x.ad);
          const m = mark(c, st, x, win?.ad.id);
          const price = !ran && st !== 'round' ? '' : x.cost !== null ? usd2(x.cost) : x.n.spend > 0 ? '–' : '';
          return (
            <li key={x.ad.id} className={`pt-ad-c${m.cls}`}>
              <MediaFrame kind="video" src={item?.video ?? ''} poster={item?.images[0]} ar={TALL} className="pt-ad-c-f" onOpen={() => setLook(x.ad.id)} label={`Look at ${x.name}`} />
              <button type="button" className="pt-ad-c-t" onClick={() => setLook(x.ad.id)} title={[x.name, ran ? x.why : ''].filter(Boolean).join(': ')}>
                {price ? <span className="pt-ad-c-v">{price}</span> : null}
                {m.word ? <span className="pt-ad-c-w">{m.word}</span> : null}
                <span className="pt-ad-c-n">{x.name}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {c.plan ? <Plan c={c} st={st} cap={cap} busy={busy || !studio} speak={speak} name={name} manage={mayManage(s)} />
        : st === 'review' ? <p className="pt-ad-note">Meta is reviewing the ads. They usually start within a day, and the first numbers come with the first full day.</p>
          : st === 'ended' ? <Ended s={s} c={c} win={win} busy={busy || !studio} speak={speak} name={name} go={go} />
            : <Running s={s} c={c} st={st} busy={busy || !studio} speak={speak} name={name} />}

      {(st === 'review' || st === 'live' || st === 'paused') && studio ? (
        <div className="pt-ad-sample">
          <span>Sample account</span>
          <button type="button" className="pt-word" disabled={busy} onClick={() => advance(c.id)} title="There is no real ad account behind this prototype: this moves the sample one on by a day">Next day</button>
        </div>
      ) : null}

      {look ? <AdLook c={c} st={st} rows={rows} id={look} winner={win?.ad.id} onNav={setLook} onClose={() => setLook(null)} speak={speak} busy={busy || !studio} go={go} /> : null}
    </div>
  );
}

type Speak = (short: string, long: string) => void;

/* ---------- before the launch: the plan as a sentence ---------- */
function Plan({ c, st, cap, busy, speak, name, manage }: { c: Campaign; st: CampaignState; cap: number; busy: boolean; speak: Speak; name: string; manage: boolean }) {
  const s = useAppState();
  const plan = c.plan!;
  const read = readPlan(c, plan, cap);
  const n = plan.ads.length;
  const first = st === 'draft';
  // each creative keeps its share when one comes or goes, inside the limit
  const each = plan.daily / Math.max(1, n);
  const withAds = (ids: string[]) => ads.setPlan(c.id, { ads: ids, daily: Math.min(cap, Math.max(ids.length * 5, Math.round(each * ids.length))) });
  const creatives: MenuItem[] = c.ads.filter((ad) => first || plan.ads.includes(ad.id) || !ad.pay.some((x) => x.daily > 0)).map((ad) => {
    const on = plan.ads.includes(ad.id);
    return { label: itemOf(s, ad)?.name ?? 'A creative', checked: on, disabled: (on && n <= MIN_ADS) || (!on && n >= MAX_ADS), onSelect: () => withAds(on ? plan.ads.filter((x) => x !== ad.id) : [...plan.ads, ad.id]) };
  });
  // before the first launch the folder's other videos can join too
  if (first) videosIn(s, c.libraryId).filter((v) => !c.ads.some((ad) => ad.itemId === v.id)).forEach((v) => creatives.push({
    label: v.name, checked: false, disabled: n >= MAX_ADS,
    onSelect: () => { ads.include(c.id, [v.id]); ads.setPlan(c.id, { daily: Math.min(cap, Math.max((n + 1) * 5, Math.round(each * (n + 1)))) }); },
  }));
  const days: MenuItem[] = [...new Set([...DAY_CHOICES, plan.days])].sort((a, b) => a - b).map((d) => ({ label: `${d} days`, checked: d === plan.days, onSelect: () => ads.setPlan(c.id, { days: d }) }));
  const sums = [...new Set([5, 10, 15, 20].map((x) => x * n).filter((x) => x <= cap).concat(plan.daily <= cap ? [plan.daily] : []))].sort((a, b) => a - b);
  const money: MenuItem[] = [
    ...sums.map((d) => ({ label: `${usd(d)} a day`, hint: `${usd2(d / n).replace(/\.00$/, '')} each`, checked: d === plan.daily, onSelect: () => ads.setPlan(c.id, { daily: d }) })),
    { header: `Your limit for AVA is ${usd(cap)} a day` },
  ];
  const goals: MenuItem[] = (Object.keys(GOALS) as AdGoal[]).map((k) => ({ label: GOALS[k].label, checked: k === c.goal, onSelect: () => ads.setGoal(c.id, k) }));
  const term = (label: string, items: MenuItem[]) => (busy ? <b>{label}</b> : <Menu items={items} search={false} trigger={(tr) => <button type="button" className="pt-ad-term" {...tr}>{label}</button>} />);
  return (
    <div className="pt-ad-do">
      <p className="pt-ad-say">
        {first ? 'Test ' : 'Run '}{term(`${n} ${n === 1 ? 'creative' : 'creatives'}`, creatives)} for {term(`${plan.days} days`, days)} at {term(`${usd(plan.daily)} a day`, money)}
        {first ? <>, counting {term(GOALS[c.goal].many, goals)}.</> : '.'}
      </p>
      <p className="pt-ad-note">
        {read.line}{first ? ` Shown to ${low(c.audience)}; each ad leads to the ${c.page}.` : ''}
        {read.over ? ` It is over the ${usd(cap)} a day you allow, so it cannot launch as it is.` : ''}
      </p>
      <div className="pt-ad-acts">
        <button type="button" className="btn pri sm" disabled={busy || read.over} onClick={() => (first ? (manage ? speak('Launch it', `Launch the ${name} campaign`) : speak('Allow and launch', `Allow and launch the ${name} campaign`)) : speak('Launch the round', `Launch the next round of ${name}`))}>
          {first ? (manage ? 'Launch' : 'Allow and launch') : 'Launch the round'}
        </button>
        <span className="pt-ad-most">At most {usd(read.most)}. Nothing is spent until you launch.</span>
      </div>
    </div>
  );
}

/* ---------- while it runs: the one change worth making today ---------- */
function Running({ s, c, st, busy, speak, name }: { s: State; c: Campaign; st: CampaignState; busy: boolean; speak: Speak; name: string }) {
  if (st === 'paused') {
    return (
      <div className="pt-ad-do">
        <p className="pt-ad-note">Paused: nothing is being spent, and every number stays where it is.</p>
        <div className="pt-ad-acts"><button type="button" className="btn line sm" disabled={busy} onClick={() => speak('Switch it back on', `Resume the ${name} campaign`)}>Switch it back on</button></div>
      </div>
    );
  }
  const { p, wait } = propose(s, c);
  const changed = c.undo && c.undo.day === c.day ? [...c.log].reverse().find((e) => e.what === 'changed' || e.what === 'paused') : undefined;
  return (
    <div className="pt-ad-do">
      {changed ? <p className="pt-ad-note">Changed today: {low(changed.text)}. It shows in tomorrow’s numbers.</p>
        : p ? <p className="pt-ad-say">{p.text}</p>
          : <p className="pt-ad-note">{wait ?? 'Nothing to change today.'}</p>}
      <div className="pt-ad-acts">
        {changed ? <button type="button" className="btn line sm" disabled={busy} onClick={() => speak('Undo', `Undo the change to ${name}`)}>Undo</button>
          : p ? <button type="button" className="btn pri sm" disabled={busy} onClick={() => speak('Apply it', `Apply the change to ${name}`)}>Apply</button> : null}
        <button type="button" className="pt-word" disabled={busy} onClick={() => (c.auto ? speak('Ask me first', `Ask me first on the ${name} campaign`) : speak('Manage it for me', `Manage the ${name} campaign for me`))}>{c.auto ? 'Ask me first' : 'Manage it for me'}</button>
        <button type="button" className="pt-word" disabled={busy} onClick={() => speak('Pause the campaign', `Pause the ${name} campaign`)}>Pause</button>
      </div>
    </div>
  );
}

/* ---------- after the test: what won, and what to make next ---------- */
function Ended({ s, c, win, busy, speak, name, go }: { s: State; c: Campaign; win?: Standing; busy: boolean; speak: Speak; name: string; go: (to: string) => void }) {
  const g = GOALS[c.goal];
  const bought = changeBought(c);
  const on = [...c.log].reverse().find((e) => e.what === 'changed');
  return (
    <div className="pt-ad-do">
      {win ? <p className="pt-ad-say"><b>{win.name}</b> won{win.cost !== null ? <> at {usd2(win.cost)} a {g.one}</> : null}: {low(win.why)}.</p> : <p className="pt-ad-say">No creative came out clearly ahead.</p>}
      <p className="pt-ad-note">
        {bought && bought.more > 0 && on ? `Moving the money on day ${on.day - startOf(c)} bought ${moreText(c.goal, bought.more)} than leaving it spread evenly would have. ` : ''}
        {win ? <>What this test taught is kept in <button type="button" className="pt-word" onClick={() => go('/context?tab=knowledge')}>Context</button>, so the next brief starts from it.</> : null}
      </p>
      {win ? (
        <div className="pt-ad-acts">
          <button type="button" className="btn pri sm" disabled={busy} onClick={() => speak('Make three versions of the winner', `Make three versions of the winner in ${name}`)}>Make versions of the winner</button>
          <button type="button" className="pt-word" disabled={busy} onClick={() => speak('Keep the winner running', `Keep the winner of ${name} running`)}>Keep the winner running</button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- one creative, large: the ad as it will run, and how it is doing ---------- */
function AdLook({ c, st, rows, id, winner, onNav, onClose, speak, busy, go }: {
  c: Campaign; st: CampaignState; rows: Standing[]; id: string; winner?: string; onNav: (id: string) => void; onClose: () => void; speak: Speak; busy: boolean; go: (to: string) => void;
}) {
  const s = useAppState();
  const i = Math.max(0, rows.findIndex((r) => r.ad.id === id));
  const x = rows[i];
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(x?.ad.text ?? '');
  const [head, setHead] = useState(x?.ad.headline ?? '');
  useEffect(() => { setText(x?.ad.text ?? ''); setHead(x?.ad.headline ?? ''); }, [x?.ad.id, x?.ad.text, x?.ad.headline]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    return () => { if (before && document.contains(before)) before.focus({ preventScroll: true }); };
  }, []);
  // the campaign's own average is the measure: a creative is read against the others it ran with
  const mean = useMemo(() => {
    const ran = rows.filter((r) => r.n.spend > 0);
    const of = (f: (r: Standing) => number) => (ran.length ? ran.reduce((a, r) => a + f(r), 0) / ran.length : 0);
    return { hook: of((r) => r.hook), hold: of((r) => r.hold), ctr: of((r) => r.ctr) };
  }, [rows]);
  if (!x) return null;
  const item = itemOf(s, x.ad);
  const lib = folderOf(s, c);
  const product = c.productId ? sel.libraryItem(s, c.productId) : undefined;
  const g = GOALS[c.goal];
  const m = mark(c, st, x, winner);
  const waiting = !x.ad.pay.some((p) => p.daily > 0);
  const inPlan = !!c.plan?.ads.includes(x.ad.id);
  const ran = x.n.spend > 0;
  const save = () => { if (text.trim() !== x.ad.text || head.trim() !== x.ad.headline) ads.setCopy(c.id, x.ad.id, { text, headline: head }); };
  const key = (e: RKeyboardEvent) => {
    const typing = (e.target as HTMLElement).closest('input, textarea');
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (typing) (e.target as HTMLElement).blur(); else onClose(); }
    else if (typing) return;
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); onNav(rows[i - 1].ad.id); }
    else if (e.key === 'ArrowRight' && i < rows.length - 1) { e.preventDefault(); onNav(rows[i + 1].ad.id); }
  };
  const bar = (label: string, v: number, avg: number, show: (v: number) => string) => (
    <li className="pt-ad-watch">
      <span className="pt-ad-watch-l">{label}</span>
      <span className="pt-ad-watch-bar" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.min(100, (v / Math.max(0.0001, avg * 2)) * 100))}%` }} /></span>
      <span className="pt-ad-watch-v">{show(v)}</span>
    </li>
  );
  const plan = c.plan;
  const each = plan ? plan.daily / Math.max(1, plan.ads.length) : 0;
  const cap = capOf(s) || DEFAULT_CAP;
  const toggle = () => {
    if (!plan) return;
    const ids = inPlan ? plan.ads.filter((a) => a !== x.ad.id) : [...plan.ads, x.ad.id];
    ads.setPlan(c.id, { ads: ids, daily: Math.min(cap, Math.max(ids.length * 5, Math.round(each * ids.length))) });
  };
  return createPortal(
    <div ref={root} className="pt-look pt-ad-look" role="dialog" aria-modal="true" aria-label={x.name} tabIndex={-1} onKeyDown={key}>
      <div className="pt-look-scrim" onClick={onClose} />
      <div className="pt-ad-look-in">
        <div className="pt-ad-look-stage">
          <div className="pt-ad-run">
            <video key={x.ad.id} src={item?.video} poster={item?.images[0]} autoPlay loop muted playsInline onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play().catch(() => undefined); else v.pause(); }} />
            <div className="pt-ad-run-t">
              <span className="pt-ad-run-who">
                {product?.images[0] ? <img src={product.images[0]} alt="" draggable={false} /> : <i aria-hidden="true" />}
                <b className="ellipsis">{product?.name ?? lib?.name ?? 'Your page'}</b>
                <em>Sponsored</em>
              </span>
              <span className="pt-ad-run-text">{text}</span>
              <span className="pt-ad-run-cta"><span className="ellipsis">{head}</span><b>{c.cta}</b></span>
            </div>
          </div>
        </div>
        <div className="pt-ad-look-side">
          <span className="pt-lead">{i + 1} of {rows.length}{lib ? ` · ${lib.name}` : ''}</span>
          <h3 className="pt-ad-look-n">{x.name}</h3>
          {ran ? (
            <>
              <p className="pt-ad-look-why"><b>{m.word}.</b> {x.why}.</p>
              <dl className="pt-figs pt-ad-look-figs">
                <div className="pt-fig"><dd>{usd(x.n.spend)}</dd><dt>spent</dt></div>
                <div className="pt-fig"><dd>{x.n.results}</dd><dt>{x.n.results === 1 ? g.one : g.many}</dt></div>
                <div className="pt-fig"><dd>{x.cost !== null ? usd2(x.cost) : '–'}</dd><dt>a {g.one}</dt></div>
              </dl>
              <ul className="pt-ad-watches" aria-label="How it is watched">
                {bar('Watch past 3 seconds', x.hook, mean.hook, pct)}
                {bar('Watch to the end', x.hold, mean.hold, pct)}
                {bar('Tap through', x.ctr, mean.ctr, pct1)}
              </ul>
              <p className="pt-ad-look-key">The line marks the average of the creatives it ran with.</p>
            </>
          ) : (
            <p className="pt-ad-look-why">{st === 'review' ? 'Meta is reviewing it. It usually starts within a day.' : waiting && plan ? (inPlan ? `It gets ${usd2(each).replace(/\.00$/, '')} a day in this ${st === 'round' ? 'round' : 'test'}.` : 'Left out of this plan.') : x.why}</p>
          )}
          <label className="pt-ad-field">
            <span className="pt-lead">Text</span>
            {waiting && !busy ? <textarea value={text} rows={3} maxLength={220} onChange={(e) => setText(e.target.value)} onBlur={save} /> : <span className="pt-ad-field-v">{x.ad.text}</span>}
          </label>
          <label className="pt-ad-field">
            <span className="pt-lead">Headline</span>
            {waiting && !busy ? <input value={head} maxLength={60} onChange={(e) => setHead(e.target.value)} onBlur={save} /> : <span className="pt-ad-field-v">{x.ad.headline}</span>}
          </label>
          <p className="pt-ad-look-key">{c.audience} · Reels, Stories and Feed · {c.cta} leads to the {c.page}{c.special ? ` · Declared: ${low(c.special)}` : ''}</p>
          <div className="pt-ad-acts">
            {plan && waiting && !busy ? <button type="button" className="btn line sm" disabled={inPlan && plan.ads.length <= MIN_ADS} onClick={toggle}>{inPlan ? 'Leave it out' : 'Put it back'}</button> : null}
            {!plan && st === 'live' && x.daily > 0 && !busy ? <button type="button" className="btn line sm" onClick={() => { onClose(); speak(`Stop ${x.name}`, `Stop ${x.name} in ${lib?.name ?? 'the campaign'}`); }}>Stop this one</button> : null}
            {item && lib ? <button type="button" className="pt-word" onClick={() => { onClose(); go(routes.libraryItem(item.id, lib.id)); }}>Open in the Library</button> : null}
          </div>
        </div>
        {i > 0 ? <button type="button" className="ib pt-look-prev" onClick={() => onNav(rows[i - 1].ad.id)} aria-label="The one before"><Icon name="chevronLeft" /></button> : null}
        {i < rows.length - 1 ? <button type="button" className="ib pt-look-next" onClick={() => onNav(rows[i + 1].ad.id)} aria-label="The next one"><Icon name="chevronRight" /></button> : null}
        <button type="button" className="ib pt-look-x" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </div>
    </div>,
    document.body,
  );
}
