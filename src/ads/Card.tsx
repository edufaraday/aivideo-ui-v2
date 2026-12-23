/* The campaign under AVA's words (prefix adc-).

   Wherever AVA brings a campaign up, this is what is shown, and always as the campaign stands now.

   Before a launch it is the brief a media buyer would hand over: which campaign this is (a new one, or one that
   exists), what it was copied from, the creatives, and the four decisions that matter most (the money, who sees
   it, what the ad says, what a tap opens), each with a word for where it came from: copied, set by you, or
   chosen by AVA. One thing worth knowing before the launch, when there is one. One button opens the review,
   where every setting can be read and changed and the ad is shown as people will see it.

   Once it runs it is the result: what was spent and what it brought, how far Meta's learning is, each ad with its
   cost and standing, and the one change worth making today.

   A button here speaks: it sends the sentence a person would have typed, so the conversation stays the record
   of what was decided. */
import type { AvaPart, State } from '@/data/types';
import { useAppState } from '@/data/store';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { useChat } from '@/ava/picks';
import { useRunning } from '@/ava/engine';
import {
  CAPS, CTAS, DEFAULT_CAP, FROM, LEARN, OBJECTIVES, STATE, VERDICT, audienceText, bidText, campaignById, campaigns, capOf, checksOf, costOf, dailyNow, dayText, destinationText, existingOf, folderOf, itemOf, learningOf, nameOf, num, perAd,
  placementsText, plural, propose, referenceOf, standings, startOf, stateOf, targetCost, tellsQuality, totalOf, usd, usd2,
  type CampaignState, type Standing,
} from './model';
import { ads, advance } from './actions';
import { Menu, type MenuItem } from '@/ui/parts';
import { review, type Section } from './ui';
import type { Campaign, FieldKey } from './types';
import './ads.css';

const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
type Speak = (short: string, long: string) => void;

/** where the ads go and what they start from, in one line */
export function originLine(s: State, c: Campaign): { head: string; name?: string } {
  const ex = existingOf(s, c);
  if (ex) return { head: 'Into the existing campaign', name: ex.campaign.cfg.name };
  const ref = referenceOf(s, c);
  if (ref) return { head: 'New campaign · same configuration as', name: ref.cfg.name };
  return { head: 'New campaign · AVA’s own configuration' };
}

export function CampaignPart({ p }: { p: Extract<AvaPart, { k: 'campaign' }> }) {
  const s = useAppState();
  const { thread, onSend, studio } = useChat();
  const running = useRunning(thread);
  const c = campaignById(s, p.id);
  // an earlier card of the same campaign keeps only what it said; the newest one below it is the campaign
  if (p.was || !c) return <p className="adc-was">{p.was || 'This campaign was replaced by a newer one.'}</p>;
  const st = stateOf(c);
  const busy = running || !studio;
  const lib = folderOf(s, c);
  // in the conversation that runs this campaign a button says "Apply it"; anywhere else it names the folder
  const mine = [...campaigns(s)].reverse().find((x) => x.talkId === thread)?.id === c.id;
  const speak: Speak = (short, long) => { if (!busy) onSend(mine ? short : long); };
  const name = lib?.name ?? 'the';
  return (
    <div className={`adc is-${st}`} data-campaign={c.id}>
      <Head s={s} c={c} st={st} />
      {st === 'draft' ? <Brief s={s} c={c} busy={busy} speak={speak} /> : <Result s={s} c={c} st={st} busy={busy} speak={speak} name={name} />}
    </div>
  );
}

function Head({ s, c, st }: { s: State; c: Campaign; st: CampaignState }) {
  const o = originLine(s, c);
  const daily = dailyNow(c);
  const right = st === 'draft' ? STATE.draft : st === 'review' ? STATE.review : st === 'paused' ? (c.createdPaused ? 'Created, switched off' : `Paused on day ${c.day - startOf(c)}`) : st === 'ended' ? STATE.ended : `${dayText(c)}${daily > 0 && c.target.kind === 'new' ? ` · ${usd(daily)} a day` : ''}`;
  return (
    <div className="adc-h">
      <IntegrationMark id="meta" size={16} />
      <div className="adc-h-t">
        <button type="button" className="adc-h-n" onClick={() => review.open(c.id)} title="Open the campaign">{nameOf(s, c)}</button>
        <span className="adc-h-o">{st === 'draft' || !existingOf(s, c) ? o.head : 'Ads added to this campaign'}{o.name && !existingOf(s, c) ? <> <b>{o.name}</b></> : null}</span>
      </div>
      <span className="adc-h-s">{right}{c.auto && st === 'live' ? ' · AVA manages it' : ''}</span>
    </div>
  );
}

function Thumbs({ s, c, rows }: { s: State; c: Campaign; rows?: Standing[] }) {
  const list = rows ? rows.map((x) => x.ad) : c.ads;
  return (
    <ul className="adc-thumbs" aria-label="Creatives">
      {list.map((ad) => {
        const it = itemOf(s, ad);
        const x = rows?.find((r) => r.ad.id === ad.id);
        const quiet = !!x && (x.verdict === 'weak' || x.off);
        return (
          <li key={ad.id} className={quiet ? 'is-quiet' : x?.verdict === 'winning' ? 'is-win' : undefined}>
            <button type="button" onClick={() => review.open(c.id, { section: 'ads', screen: 'ad', ad: ad.id })} title={`${it?.name ?? 'A creative'}: see it as an ad`}>
              {it?.images[0] ? <img src={it.images[0]} alt="" draggable={false} loading="lazy" /> : null}
            </button>
            {x && x.n.spend > 0 ? <span><b>{x.cost !== null ? usd2(x.cost) : '–'}</b>{x.off ? 'Off' : VERDICT[x.verdict]}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- before the launch ---------- */
function Brief({ s, c, busy, speak }: { s: State; c: Campaign; busy: boolean; speak: Speak }) {
  const ex = existingOf(s, c);
  const n = c.ads.length;
  const src = (k: FieldKey) => (c.sources[k] ? FROM[c.sources[k]!.from] : '');
  const running = ex ? ex.set.ads.filter((a) => a.status === 'active').length : 0;
  const rows: { key: string; label: string; value: string; from: string; section: Section; screen?: 'ad' | 'click' }[] = [
    { key: 'budget', label: 'Budget', value: ex ? (ex.campaign.status === 'active' ? `Shares ${usd(ex.campaign.cfg.daily)} a day with the ${running} ${plural(running, 'ad')} that run now` : `The campaign is paused · ${usd(ex.campaign.cfg.daily)} a day once it is switched on`) : `${usd(c.cfg.daily)} a day · ${bidText(c.cfg)}${c.adset.delivery === 'even' ? ' · split evenly for 7 days' : ''}`, from: src('budget'), section: 'campaign' },
    { key: 'audience', label: 'Audience', value: `${audienceText(s, c.adset.audience, c.cfg.special)} · ${placementsText(c.adset.placements)}`, from: src('audience'), section: 'adset' },
    { key: 'copy', label: 'Ad copy', value: perAd(c) ? `Written for each video · button “${CTAS[c.copy.cta]}”` : `“${c.copy.primary}” · button “${CTAS[c.copy.cta]}”`, from: src('copy'), section: 'ads', screen: 'ad' },
    { key: 'click', label: 'After the click', value: c.destination.kind === 'form' ? `Instant form: ${destinationText(s, c.destination)}` : destinationText(s, c.destination), from: src('destination'), section: 'click', screen: 'click' },
  ];
  const checks = checksOf(s, c);
  const warn = checks.filter((x) => x.level === 'warn');
  const first = warn[0];
  return (
    <>
      <Thumbs s={s} c={c} />
      <div className="adc-rows">
        {rows.map((r) => (
          <button key={r.key} type="button" className="adc-row" onClick={() => review.open(c.id, { section: r.section, screen: r.screen })} title="Review and change">
            <span className="adc-row-l">{r.label}</span>
            <span className="adc-row-v">{r.value}</span>
            <span className="adc-from" data-from={r.from}>{r.from}</span>
          </button>
        ))}
      </div>
      {first ? (
        <p className="adc-warn">
          <i aria-hidden="true" />
          <span>{first.text}{first.fix ? <> <button type="button" className="pt-word" disabled={busy} onClick={() => speak(first.fix!.say, first.fix!.say)}>{first.fix.label}</button></> : null}</span>
        </p>
      ) : null}
      <div className="adc-acts">
        <button type="button" className="btn pri sm" onClick={() => review.open(c.id)}>Review and launch</button>
        <span className="adc-most">{warn.length > 1 ? `${warn.length} things to know before you launch. ` : ''}Nothing is created on Meta until you launch {n === 1 ? 'it' : 'them'}.</span>
      </div>
    </>
  );
}

/* ---------- once it is on Meta ---------- */
function Result({ s, c, st, busy, speak, name }: { s: State; c: Campaign; st: CampaignState; busy: boolean; speak: Speak; name: string }) {
  const o = OBJECTIVES[c.cfg.objective];
  const t = totalOf(s, c);
  const cost = costOf(t);
  const rows = standings(s, c);
  const ran = t.spend > 0;
  const learn = learningOf(s, c);
  const target = targetCost(s, c);
  const quality = tellsQuality(s, c);
  const { p, wait } = st === 'live' ? propose(s, c) : { p: undefined, wait: undefined };
  const changed = c.undo && c.undo.day === c.day ? [...c.log].reverse().find((e) => e.what === 'changed' || e.what === 'paused' || e.what === 'budget') : undefined;
  const cap = capOf(s) || DEFAULT_CAP;
  return (
    <>
      {ran ? (
        <dl className="pt-figs adc-figs">
          <div className="pt-fig"><dd>{usd(t.spend)}</dd><dt>spent</dt></div>
          <div className="pt-fig"><dd>{num(t.results)}</dd><dt>{t.results === 1 ? o.one : o.many}</dt></div>
          <div className="pt-fig"><dd>{cost !== null ? usd2(cost) : '–'}</dd><dt>a {o.one}<em>the reference pays {usd2(target)}</em></dt></div>
          {quality ? <div className="pt-fig"><dd>{num(t.qualified)}</dd><dt>qualified<em>in {s.adAccount?.crm?.name}</em></dt></div> : null}
        </dl>
      ) : null}
      {ran && st === 'live' ? (
        <div className="adc-learn" title="Meta’s delivery settles once an ad set gets about 50 results in a week">
          <span className="adc-learn-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (learn.got / LEARN) * 100)}%` }} /></span>
          <span>{learn.done ? `Out of learning: ${learn.got} ${o.many} in the last 7 days` : `Learning: ${learn.got} of about ${LEARN} ${o.many} in 7 days`}</span>
        </div>
      ) : null}
      <Thumbs s={s} c={c} rows={rows} />
      <div className="adc-do">
        {st === 'review' ? <p className="adc-note">Meta is reviewing the ads. They usually start within a day, and the first numbers come with the first full day.</p>
          : st === 'paused' ? <p className="adc-note">{c.createdPaused ? 'It exists on Meta and is switched off. Nothing is spent until it is switched on.' : 'Paused: nothing is being spent, and every number stays where it is.'}</p>
            : st === 'ended' ? <p className="adc-note">It has ended.</p>
              : changed ? <p className="adc-note">Changed today: {low(changed.text)}. It shows in tomorrow’s numbers.</p>
                : p ? <p className="adc-say">{p.text}</p>
                  : <p className="adc-note">{wait ?? 'Nothing to change today.'}</p>}
        <div className="adc-acts">
          {st === 'paused' ? <button type="button" className="btn pri sm" disabled={busy} onClick={() => speak(c.createdPaused ? 'Switch it on' : 'Switch it back on', `Switch the ${name} campaign ${c.createdPaused ? 'on' : 'back on'}`)}>{c.createdPaused ? 'Switch it on' : 'Switch it back on'}</button>
            : st === 'live' && changed ? <button type="button" className="btn line sm" disabled={busy} onClick={() => speak('Undo', `Undo the change to ${name}`)}>Undo</button>
              : st === 'live' && p ? <button type="button" className="btn pri sm" disabled={busy} onClick={() => speak('Apply it', `Apply the change to ${name}`)}>Apply</button> : null}
          <button type="button" className="pt-word" onClick={() => review.open(c.id)}>{ran ? 'Results by ad' : 'Open the campaign'}</button>
          {st === 'live' ? <button type="button" className="pt-word" disabled={busy} onClick={() => (c.auto ? speak('Ask me first', `Ask me first on the ${name} campaign`) : speak('Manage it for me', `Manage the ${name} campaign for me`))}>{c.auto ? 'Ask me first' : 'Manage it for me'}</button> : null}
          {st === 'live' && c.auto ? (
            // how far AVA takes the budget by itself, set where it matters; what a person sets is never held to it
            <Menu
              width={220}
              items={[...new Set([...CAPS, cap])].sort((x, y) => x - y).map((x): MenuItem => ({ label: `Up to ${usd(x)} a day`, checked: cap === x, onSelect: () => ads.allow(x) }))}
              trigger={(props) => <button type="button" className="pt-word" disabled={busy} title="How far AVA takes the budget by itself. What you set yourself is never held to it." {...props}>AVA’s limit: {usd(cap)} a day</button>}
            />
          ) : null}
          {st === 'live' ? <button type="button" className="pt-word" disabled={busy} onClick={() => speak('Pause the campaign', `Pause the ${name} campaign`)}>Pause</button> : null}
        </div>
      </div>
      {st === 'review' || st === 'live' ? (
        <div className="adc-sample">
          <span>Sample account</span>
          <button type="button" className="pt-word" disabled={busy} onClick={() => advance(c.id)} title="There is no real ad account behind this prototype: this moves the sample one on by a day">Next day</button>
        </div>
      ) : null}
    </>
  );
}
