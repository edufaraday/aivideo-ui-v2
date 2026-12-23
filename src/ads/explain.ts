/* Ads: plain answers.
   A question about how advertising on Meta works ("what is the learning phase?", "is higher intent better?",
   "how do you decide what is winning?", "is $150 a day enough?") gets a plain answer, with the campaign's or the
   ad account's own numbers wherever they say more than a rule of thumb. Nothing here changes a campaign: where
   an answer leads to a change, the change is offered as a reply to press.
   The rules of thumb are the ones the rest of the feature acts on (model.ts: when an ad is judged, when the
   budget is raised), so what AVA says it does is what it does. */
import type { State } from '@/data/types';
import {
  ATTRIBUTIONS, LEARN, OBJECTIVES, SPECIALS, accountCampaign, audienceText, bidText, costOf, costOfStats, dailyNow, destinationText, existingOf, formOf, learningOf,
  listOf, monthName, pct, pct1, placementsText, plural, propose, standings, startOf, stateOf, statsOf, targetCost, tellsQuality, totalOf, usd, usd2, usualFor,
} from './model';
import { moneyIn } from './read';
import type { AccountCampaign, Campaign } from './types';

export interface Plain {
  text: string;
  suggestions?: string[];
  /** the campaign's card goes under the words: the answer points at something on it */
  card?: boolean;
}
interface Ctx { s: State; c?: Campaign; L: string; raw: string }
interface Topic {
  re: RegExp;
  /** a word with other meanings ("learning", "frequency", "scale"): only taken with a campaign in the conversation, or an ad word in the line */
  loose?: boolean;
  /** only about a campaign that is in the conversation */
  own?: boolean;
  say: (x: Ctx) => Plain | undefined;
}

const AD = /\b(ads?|campaigns?|meta|facebook|instagram|ad sets?|creatives?|lead forms?|leads?|media buy\w*)\b/;
/** lower the first letter, unless the sentence opens with "I" or a name in quotes */
const low = (t: string) => (/^(?:I\b|“|\*\*|Advantage|Meta\b|Reels|Stories|Feed|Instagram|Facebook)/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
/** an amount as it was said: no cents on a round figure */
const money = (n: number) => (Number.isInteger(n) ? usd(n) : usd2(n));
const one = (c?: Campaign) => (c ? OBJECTIVES[c.cfg.objective].one : 'result');
const many = (c?: Campaign) => (c ? OBJECTIVES[c.cfg.objective].many : 'results');
const refOf = (s: State, c: Campaign): AccountCampaign | undefined => accountCampaign(s, c.target.kind === 'existing' ? c.target.campaignId : c.reference?.campaignId);
const isAre = (n: number) => (n === 1 ? 'is' : 'are');
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n: number) => (n >= 0 && n <= 12 ? WORDS[n] : String(n));
/** what the account's campaigns paid last month, each with its rates */
function rates(s: State) {
  return (s.adAccount?.campaigns ?? []).map((c) => ({ c, t: statsOf(c, 'last') })).filter((r) => r.t.shown > 0 && r.t.spend > 0)
    .map(({ c, t }) => ({ c, name: c.cfg.name, ctr: t.clicks / t.shown, cpm: (t.spend / t.shown) * 1000, cpc: t.clicks ? t.spend / t.clicks : 0, cost: costOfStats(t), costQ: t.qualified ? t.spend / t.qualified : undefined, rate: t.qualified !== undefined && t.results ? t.qualified / t.results : undefined }));
}
const range = (xs: number[], f: (n: number) => string) => { const lo = Math.min(...xs), hi = Math.max(...xs); return f(lo) === f(hi) ? f(lo) : `between ${f(lo)} and ${f(hi)}`; };
/** the lead campaigns of the account by where the lead is taken: the form inside the ad, or the website */
const leadBy = (s: State, where: 'form' | 'website') => rates(s).filter((r) => r.c.cfg.objective === 'leads' && r.c.adsets[0]?.cfg.where === where && r.cost !== null).sort((a, b) => (a.costQ ?? a.cost ?? 0) - (b.costQ ?? b.cost ?? 0))[0];

/* ---------- how Meta works ---------- */
function structure({ s, c }: Ctx): Plain {
  const here = c ? `\n\nHere: one campaign, one ad set, ${word(c.ads.length)} ${plural(c.ads.length, 'ad')}${existingOf(s, c) ? `, added to an ad set that is ${existingOf(s, c)!.campaign.status === 'active' ? 'running' : 'paused'}` : ''}.` : '';
  return { text: `Three levels.\n- The **campaign** holds the goal (leads, sales, traffic or awareness) and usually the budget.\n- The **ad set** holds who sees the ads, where, when, and what Meta optimizes for.\n- An **ad** is one creative with its words, its button and what happens after the tap.\n\nSo videos in one ad set are compared on the same people and the same money. Giving each video its own ad set splits the budget: every ad set needs about ${LEARN} results a week before Meta has learned who to show it to.${here}` };
}

function learning({ s, c, L }: Ctx): Plain {
  // "is it out of learning?": the answer first, then what it means for the campaign
  if (c && c.status === 'live' && stateOf(c) === 'live' && /^(?:(?:so|and|ok(?:ay)?|wait|hey|ava)[, ]+)*(?:is|has|did|does|are|have) (?:it|this|the (?:campaign|ad set)|they|we)\b/.test(L)) {
    const o = OBJECTIVES[c.cfg.objective];
    const l = learningOf(s, c);
    const out = /\b(?:out of|left|leave|exit\w*|finish\w*|done|past|through)\b/.test(L);
    const days = Math.max(1, Math.min(7, c.day - startOf(c)));
    const left = l.got > 0 ? Math.ceil(((LEARN - l.got) * days) / l.got) : 99;
    return {
      text: l.done
        ? `${out ? 'Yes' : 'No'}. It is out of learning: ${l.got} ${o.many} in the last 7 days, and it takes about ${LEARN}. From here the cost is steadier, and the budget can go up in steps of about 20% without starting it again.`
        : `${out ? 'No' : 'Yes'}. It is still learning: ${l.got} of about ${LEARN} ${o.many} in the last 7 days.${left <= 14 ? ` At this pace it gets there in about ${left} ${plural(left, 'day')}.` : ''} Until then the cost swings from day to day, so I change nothing that would start it again.`,
      card: true,
    };
  }
  const what = `Learning is Meta’s name for an ad set’s first days, while it finds out who responds to the ads. It ends after about ${LEARN} ${many(c)} in 7 days. Until then the cost swings from day to day, so I do not judge the campaign on it, and a big edit (a new ad, a new audience, a budget change of more than about 20%) starts it again.`;
  if (!c) return { text: what };
  const o = OBJECTIVES[c.cfg.objective];
  if (c.status === 'draft') {
    if (existingOf(s, c)) return { text: existingOf(s, c)!.campaign.status === 'active' ? `${what}\n\nHere: these ads join an ad set that is running. New ads are a big edit, so it will learn again for a few days.` : `${what}\n\nHere: these ads join an ad set that is paused. It learns again for a few days once it is switched back on.` };
    const t = targetCost(s, c);
    const wk = Math.round((c.cfg.daily * 7) / t);
    const floor = Math.ceil((LEARN * t) / 7 / 5) * 5;
    return { text: `${what}\n\nHere: at ${usd(c.cfg.daily)} a day and ${usd2(t)} a ${o.one}, this campaign should bring about ${wk} ${o.many} a week, ${wk >= LEARN ? 'enough to leave learning in the first week' : `short of the ${LEARN} it takes. About ${usd(floor)} a day would get there`}.` };
  }
  if (stateOf(c) === 'review') return { text: `${what}\n\nHere: Meta is still reviewing the ads, so learning has not started.` };
  const l = learningOf(s, c);
  if (c.status === 'paused') return { text: `${what}\n\nHere: it is paused. After a pause the ad set usually learns again for a few days.` };
  const days = Math.max(1, Math.min(7, c.day - startOf(c)));
  const left = l.got > 0 ? Math.ceil(((LEARN - l.got) * days) / l.got) : 99;
  return { text: `${what}\n\nHere: ${l.done ? `it is out of learning, with ${l.got} ${o.many} in the last 7 days.` : `it is still learning, with ${l.got} of about ${LEARN} ${o.many} in the last 7 days. ${left <= 14 ? `At this pace it gets there in about ${left} ${plural(left, 'day')}.` : `At this pace it will not get there: the budget is small for what a ${o.one} costs.`}`}` };
}

function judging({ s, c }: Ctx): Plain {
  const o = c ? OBJECTIVES[c.cfg.objective] : { one: 'result', many: 'results' };
  const t = c ? targetCost(s, c) : undefined;
  const enough = t !== undefined && c ? `${usd(2 * t)} here: a ${o.one} should cost ${usd2(t)}${refOf(s, c) ? ', what the reference pays' : ''}` : 'I take what the campaign you copied pays, or what the account usually pays';
  const rule = `I judge an ad only once it has spent twice what a ${o.one} should cost (${enough}). Before that it reads “Too early”: a day or two of numbers is mostly luck.\n- **Weak**: it spent that much and brought nothing, or a ${o.one} costs it twice what the best ad pays.\n- **Winning**: at least three ${o.many}, at 25% under the campaign’s average or better.\n- **Average**: everything else. I leave those running.\n\nA weak ad gets turned off: I propose it, or do it myself when I manage the campaign. A winner keeps its share, and the budget goes up once the ad set has left learning.`;
  if (!c || c.status === 'draft' || stateOf(c) === 'review') return { text: rule };
  const st = standings(s, c).filter((r) => r.n.spend > 0 && !r.off);
  const win = st.filter((r) => r.verdict === 'winning').map((r) => `“${r.name}”`), weak = st.filter((r) => r.verdict === 'weak').map((r) => `“${r.name}”`);
  const today = win.length || weak.length ? `Today: ${[win.length ? `${listOf(win)} ${isAre(win.length)} winning` : '', weak.length ? `${listOf(weak)} ${isAre(weak.length)} weak` : ''].filter(Boolean).join(', and ')}.` : 'Today no ad is clearly ahead and none is failing.';
  return { text: `${rule}\n\n${today}`, card: true };
}

function scaling({ s, c }: Ctx): Plain {
  const rule = `Scaling is giving more budget to what already works. Two rules keep it from breaking: wait until the ad set has left learning and a ${one(c)} costs no more than the reference, then raise about 20% at a time. A bigger jump sends the ad set back into learning and the cost usually climbs for days, which is how doubling a good campaign makes it a worse one.`;
  if (!c) return { text: rule };
  if (c.status === 'draft') return { text: `${rule}\n\nHere: it is not launched. It starts at ${usd(c.cfg.daily)} a day, and I propose the first raise when both rules hold.` };
  if (c.status === 'paused') return { text: `${rule}\n\nHere: it is paused, so there is nothing to scale until it is back on.`, suggestions: ['Switch it back on'] };
  const { p, wait } = propose(s, c);
  const here = p ? (p.kind === 'raise' ? `Here it is time: ${low(p.text)}` : `Here one thing comes first: ${low(p.text)}`) : wait ? `Here: ${low(wait)}` : '';
  return { text: `${rule}${here ? `\n\n${here}` : ''}`, card: !!p };
}

function budgetEnough({ s, c, L }: Ctx): Plain {
  const said = moneyIn(L);
  if (!c) {
    const best = rates(s).filter((r) => r.c.cfg.objective === 'leads' && r.cost !== null).sort((a, b) => (a.costQ ?? a.cost ?? 0) - (b.costQ ?? b.cost ?? 0))[0];
    const t = best?.cost ?? usualFor('leads');
    const floor = Math.ceil((LEARN * t) / 7 / 5) * 5;
    const d = said ? ` ${usd(said)} a day would bring about ${Math.round((said * 7) / t)} leads a week, ${(said * 7) / t >= LEARN ? 'which is enough' : 'which is short of that'}.` : '';
    return { text: `Enough is what lets an ad set leave learning: about ${LEARN} results a week. So the floor is about ${LEARN} times what a result costs, divided by 7. ${best ? `In ${monthName()} **${best.name}** paid ${usd2(t)} a lead` : `This account usually pays about ${usd2(t)} a lead`}, which makes the floor about ${usd(floor)} a day. Below it the ads still run, but Meta never gets enough results to learn who to show them to, and each lead costs more.${d}` };
  }
  const o = OBJECTIVES[c.cfg.objective];
  const ex = existingOf(s, c);
  if (ex) return { text: `These ads share the ${usd(ex.campaign.cfg.daily)} a day that **${ex.campaign.cfg.name}** already spends: adding them does not add budget. To spend more, raise that campaign’s budget, or run them as a campaign of their own.`, suggestions: c.status === 'draft' ? ['Make it a new campaign'] : [] };
  const t = targetCost(s, c), ref = refOf(s, c);
  const cur = c.status === 'draft' ? c.cfg.daily : dailyNow(c) || c.cfg.daily;
  const d = said && said >= 5 ? said : cur;
  const wk = Math.round((d * 7) / t);
  const floor = Math.ceil((LEARN * t) / 7 / 5) * 5;
  const enough = wk >= LEARN
    ? `That is enough: Meta wants about ${LEARN} ${o.many} a week in an ad set before it has learned who to show the ads to, and the floor for that is about ${usd(floor)} a day.`
    : `That is short of the ${LEARN} a week Meta wants before an ad set has learned who to show the ads to. About ${usd(floor)} a day gets there.`;
  const more = d > cur ? ` More budget usually buys ${o.many} a little dearer, because Meta reaches past the cheapest people first.` : '';
  const jump = c.status === 'live' && d > cur * 1.2 ? ` From ${usd(cur)} that is ${pct(d / cur - 1)} more in one step. More than about 20% sends the ad set back into learning, so I would get there in steps.` : '';
  const now = d !== cur ? ` It is ${usd(cur)} a day now.` : '';
  return { text: `${usd(d)} a day buys about ${wk} ${o.many} a week at ${usd2(t)} a ${o.one}${ref ? ` (what **${ref.cfg.name}** pays)` : ''}. ${enough}${more}${jump}${now}`, suggestions: d !== cur && wk >= LEARN ? [`Set the budget to ${usd(d)} a day`] : [] };
}

function bids({ c }: Ctx): Plain {
  return { text: `Three ways to tell Meta what a result may cost.\n- **Highest volume** (the default): spend the whole budget for as many results as it can find. No promise on the price.\n- **Cost per result goal**: keep the average near a figure you set. Meta may then spend less than the budget.\n- **Bid cap**: a hard ceiling in every auction. The most control, and the easiest way to get no delivery at all.\n\nFor new creatives I use highest volume: a goal only works once you know what a result really costs here. And one test should not mix them, or the ads are not compared on the same terms.${c ? `\n\nHere: ${low(bidText(c.cfg))}.` : ''}` };
}

function attribution({ s, c }: Ctx): Plain {
  const here = c ? `\n\nHere: ${ATTRIBUTIONS[c.adset.attribution]}${c.sources.attribution?.from === 'reference' && refOf(s, c) ? ', as the reference has it' : ''}.` : '';
  return { text: `Attribution is the rule for which results Meta counts as the ad’s. The default is 7-day click and 1-day view: a result counts when the person tapped the ad up to 7 days before, or only saw it the day before. A shorter window counts fewer results and makes Meta look for people who decide fast. With an instant form it matters little, because the form is sent on the spot; with a website it changes the numbers a lot, and it is why Meta’s count and your analytics never match exactly.${here}` };
}

function advantage({ s, c, L }: Ctx): Plain {
  const here = c ? `\n\nHere: ${audienceText(s, c.adset.audience, c.cfg.special)}.` : '';
  const used = (s.adAccount?.campaigns ?? []).some((x) => x.adsets.some((a) => a.cfg.audience.advantage));
  const look = /\blookalikes?\b/.test(L) ? 'A lookalike is an audience Meta builds from people who resemble a list you give it, such as your customers. It used to be the main way to find new people; Advantage+ audience now does that job by itself, and a lookalike is one more suggestion you can hand it. ' : '';
  return { text: `${look}With Advantage+ audience, what you describe (interests, a saved audience, an age range) is a suggestion: Meta starts there and looks further when it finds cheaper results elsewhere. Only four things stay hard limits: the location, the minimum age, the language and the people you exclude. It usually beats a hand-built audience once the ad set has some results${used ? ', and it is what your campaigns already run on' : ''}. Turning it off makes sense when the offer truly only fits a narrow group.${here}` };
}

function special({ c }: Ctx): Plain {
  const here = c && c.cfg.special !== 'none' ? `\n\nHere: declared as ${SPECIALS[c.cfg.special].label.toLowerCase()}${c.sources.special?.from === 'reference' ? ', as the reference is' : ''}. ${c.cfg.special === 'politics' ? SPECIALS.politics.limits : 'That is why the audience has no age range, gender or ZIP code'}.` : c ? '\n\nHere: none is declared.' : '';
  return { text: `A special ad category is Meta’s rule for ads about financial products and services, housing, employment, and social issues or politics. The campaign has to declare it, and in the first three the ads cannot be aimed by age, gender or ZIP code, and the saved audiences that work are limited. Leaving it out is the usual reason such ads are rejected or an account is restricted.${here}` };
}

function placements({ c }: Ctx): Plain {
  const here = c ? `\n\nHere: ${low(placementsText(c.adset.placements))}.` : '';
  return { text: `Placements are the places an ad can show: Reels, Stories and Feed, on Instagram and on Facebook. Advantage+ placements lets Meta choose among all of them by price, which is usually cheapest. The shape matters more than the choice: a 9:16 video fills Reels and Stories and is cropped in Feed, and in Reels only about 72 characters of the text show before “more”. The preview in the review shows each one as it will look.${here}` };
}

function forms({ s, c, L }: Ctx): Plain {
  const form = leadBy(s, 'form'), site = leadBy(s, 'website');
  const f = c && c.destination.kind === 'form' ? formOf(s, c.destination.formId) : undefined;
  const draft = c?.status === 'draft';
  const yours = form && site && form.cost !== null && site.cost !== null
    ? ` In ${monthName()} your form campaign paid ${usd2(form.cost)} a lead${form.costQ ? ` and ${usd2(form.costQ)} a qualified one` : ''}; the website campaign paid ${usd2(site.cost)}${site.costQ ? ` and ${usd2(site.costQ)}` : ''}.`
    : '';
  if (/\b(website|site|landing page|landing|url)\b/.test(L)) {
    const here = c ? `\n\nHere: ${c.destination.kind === 'form' ? `the instant form **${destinationText(s, c.destination)}**` : `the website, ${destinationText(s, c.destination)}`}.` : '';
    return {
      text: `An instant form opens inside Facebook or Instagram with the person’s details filled in, so more people send it: more leads, cheaper, and by default weaker ones. A website asks more of people: fewer and dearer leads that are usually better, and it needs the pixel or the Conversions API to report the lead.${yours} What decides it is the price of a qualified lead, not of a lead.${here}`,
      suggestions: draft && c ? [c.destination.kind === 'form' ? 'Send people to the website instead' : 'Use an instant form instead'] : [],
    };
  }
  const here = f ? `\n\nHere: **${f.name}**, ${f.kind === 'intent' ? 'higher intent' : 'more volume'}, ${word(f.questions.length)} ${plural(f.questions.length, 'question')}.` : c ? '\n\nHere: the ads send people to the website, so there is no form.' : '';
  return {
    text: `An instant form opens inside the ad, with name, email and phone filled in from the person’s profile. It comes in two kinds.\n- **More volume**: sent in two taps. The most leads, and more of them idle.\n- **Higher intent**: a review screen before it is sent. Fewer leads, dearer each, and usually cheaper per qualified lead.\n\nA question people must answer by hand does the same job as higher intent: it filters. Which is better is not a matter of taste when the CRM marks which leads qualified, as yours does: compare the price of a qualified lead.${here}`,
    suggestions: draft && f ? [f.kind === 'intent' ? 'Make the form more volume' : 'Make the form higher intent'] : [],
  };
}

function qualified({ s, c }: Ctx): Plain {
  const crm = s.adAccount?.crm;
  const best = rates(s).filter((r) => r.costQ !== undefined && r.cost !== null).sort((a, b) => (a.costQ ?? 0) - (b.costQ ?? 0))[0];
  const yours = best && best.cost !== null && best.costQ !== undefined && best.rate !== undefined ? ` In ${monthName()} **${best.name}** paid ${usd2(best.cost)} a lead, ${pct(best.rate)} of them qualified, so ${usd2(best.costQ)} a qualified lead: that last figure is the one I compare campaigns on.` : '';
  let here = '';
  if (c && c.status !== 'draft' && tellsQuality(s, c)) { const t = totalOf(s, c); if (t.results >= 5) here = `\n\nHere: ${t.qualified} of ${t.results} leads are marked qualified so far.`; }
  return { text: `A qualified lead is one your team marked as worth following up${crm ? ` (the stage “${crm.stage}” in ${crm.name})` : ' in the CRM'}. Meta only knows a form was sent; the CRM knows whether a real prospect sent it. A cheap lead nobody can sell to is the most expensive kind, so I judge on the price of a qualified lead wherever the CRM tells.${yours} A lead takes about two days to be marked, so the newest numbers always read low.${here}` };
}

function testing({ s, c }: Ctx): Plain {
  const draft = c?.status === 'draft';
  const n = c?.ads.length ?? 0;
  const here = c && !existingOf(s, c) ? `\n\nHere: ${c.adset.delivery === 'even' ? `an even test. Each of the ${word(n)} ads gets the same share for the first seven days` : 'Meta decides, as the reference ran'}.` : '';
  return {
    text: `Left alone, Meta puts most of the budget on the one or two ads it expects to do best, usually within two days. That is the cheapest way to get results now, but the other ads are never really tried. An even test gives every ad the same share for the first seven days, so each creative is judged on the same money; after that Meta decides. Use it when the point is to learn which creative works, and skip it when the point is the cheapest result this week. Either way the words, the form and the audience stay the same on every ad, or you cannot tell what made the difference.${here}`,
    suggestions: draft && c && c.adset.delivery !== 'even' && !existingOf(s, c) ? ['Test them evenly'] : [],
  };
}

function goodAd({ s, c }: Ctx): Plain {
  let here = '';
  if (c && c.status !== 'draft') {
    const st = standings(s, c).filter((r) => r.n.spend > 0);
    const win = st.find((r) => r.verdict === 'winning') ?? [...st].filter((r) => r.cost !== null).sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0))[0];
    if (win && win.cost !== null) here = `\n\nHere: “${win.name}” is ahead at ${usd2(win.cost)} a ${one(c)}. ${pct(win.hook)} watch past 3 seconds, ${pct(win.hold)} watch to the end and ${pct1(win.ctr)} tap.`;
  }
  return { text: `Three things I can measure, in the order they happen.\n- **The first three seconds**: the share of people who keep watching. A face, a question or a surprise in the first second does most of the work.\n- **Whether they stay**: the share who reach the end. One idea per video, and no slow middle.\n- **Whether they tap**: the offer and the button have to say what happens next.\n\nAn ad wins when one of these is well above the others in its ad set, and when it is weak I say which one failed. What I cannot measure from numbers is whether it fits the brand: that stays yours to judge.${here}` };
}

function fatigue({ c }: Ctx): Plain {
  return { text: `Frequency is how many times the average person has seen the ad. When it climbs, the same people are seeing it again: fewer respond and each ${one(c)} costs more. That is creative fatigue, and on a cold audience it usually starts to show past about three views a week. The cure is a new creative in the same ad set, not more budget and not a new audience. A good ad lasts weeks, not months, so the folder should keep getting new videos while the campaign runs.` };
}

function tracking({ s, c }: Ctx): Plain {
  const ds = s.adAccount?.dataset;
  const here = c ? `\n\nHere: ${c.destination.kind === 'form' ? `an instant form, so nothing has to be installed${s.adAccount?.crm ? `, and leads go to ${s.adAccount.crm.name}` : ''}` : `the website, counted by the event “${c.adset.event ?? 'Lead'}”${ds ? ` of ${ds.name}` : ''}`}.` : '';
  return { text: `It depends on where the result happens. With an instant form nothing has to be installed: Meta counts the form being sent and passes the lead on to the CRM. With a website, the page has to report the result back, through the Meta pixel in the browser and better also through the Conversions API from your server, which still works when the browser blocks the pixel. Without that, Meta cannot optimize for the result at all. The links carry URL parameters (utm_source and the rest), so your analytics can tell which campaign and which ad a visit came from.${ds ? ` Your account has ${ds.name}${ds.capi ? ', with the Conversions API connected' : ', without the Conversions API'}.` : ''}${here}` };
}

/* ---------- the numbers people ask about ---------- */
function metric({ s, c, L }: Ctx): Plain | undefined {
  const rs = rates(s);
  const month = monthName();
  if (/\bctr\b|\bclick.?through\b|\btap rate\b/.test(L)) {
    const top = [...rs].sort((a, b) => b.ctr - a.ctr)[0];
    return { text: `CTR is the share of people who were shown the ad and tapped it. No number is good everywhere: it depends on the placement, the audience and what the tap leads to, so the honest yardstick is your own account.${rs.length ? ` In ${month} your campaigns ran ${range(rs.map((r) => r.ctr), pct1)}${top && rs.length > 1 ? `, and **${top.name}** was highest` : ''}.` : ''} It is a clue and not the goal: an ad can be tapped a lot and bring nothing. I rank ads by what a ${one(c)} costs, and use the tap rate to say why one is weak.` };
  }
  if (/\bcpm\b|\bcost per (?:thousand|mille|1,?000)\b/.test(L)) {
    return { text: `CPM is the price of a thousand views of the ad. It is the price of the audience, not a result: a narrow audience costs more, and so do the weeks when every advertiser wants the same people, like these before the holidays.${rs.length ? ` In ${month} yours ran ${range(rs.map((r) => r.cpm), usd2)}.` : ''} A high CPM only matters when the cost per ${one(c)} rises with it; a dear audience that answers is cheaper than a cheap one that does not.` };
  }
  if (/\bcpc\b|\bcost per (?:click|tap)\b/.test(L)) {
    const have = rs.filter((r) => r.cpc > 0);
    return { text: `CPC is what one tap costs: what was spent, divided by the taps.${have.length ? ` In ${month} yours ran ${range(have.map((r) => r.cpc), usd2)}.` : ''} It tells you what attention costs, not what a result costs. Two ads with the same CPC can be far apart on cost per ${one(c)}, because what happens after the tap differs, so I use it only to explain a difference, never to rank.` };
  }
  if (/\broas\b|\breturn on ad spend\b/.test(L)) {
    return { text: `ROAS is the revenue the ads brought, divided by what they cost: 3 means three dollars back for each dollar spent. It needs purchase values, which only a sales campaign with the pixel or the Conversions API reports. A lead campaign has no revenue at the moment of the lead, so its honest figure is the cost of a qualified lead, set against what a customer is worth to you.` };
  }
  if (/\b(?:hook|hold|thumb.?stop|completion|watch) rate\b|\bthruplay\b/.test(L)) {
    return { text: `Two rates say how a video is watched. The hook rate is the share of people who keep watching past the first three seconds; the hold rate is the share who reach the end. With the tap rate they are the three places an ad can lose someone, in order, and when an ad is weak I say which of the three failed, because each has a different fix: a new opening, a shorter middle, or a clearer offer.` };
  }
  // what a result should cost
  const o = c ? OBJECTIVES[c.cfg.objective] : OBJECTIVES.leads;
  const best = rs.filter((r) => r.c.cfg.objective === (c?.cfg.objective ?? 'leads') && r.cost !== null).sort((a, b) => (a.costQ ?? a.cost ?? 0) - (b.costQ ?? b.cost ?? 0))[0];
  const yours = best && best.cost !== null ? ` In ${month} **${best.name}** paid ${usd2(best.cost)} a ${o.one}${best.costQ ? ` and ${usd2(best.costQ)} a qualified one` : ''}.` : '';
  let here = '';
  if (c && c.status !== 'draft') { const cost = costOf(totalOf(s, c)); const t = targetCost(s, c); if (cost !== null) here = `\n\nHere: ${usd2(cost)} a ${o.one} so far, ${cost <= t ? `${pct(1 - cost / t)} cheaper than` : `${pct(cost / t - 1)} more than`} the reference.`; }
  const said = moneyIn(L);
  const against = said !== undefined && best && best.cost !== null ? `${money(said)} a ${o.one} is ${said <= best.cost ? `${pct(1 - said / best.cost)} under` : `${pct(said / best.cost - 1)} over`} what your best ${o.one} campaign paid in ${month}. ` : '';
  return { text: `${against}No figure is good everywhere: it is good when a ${o.one === 'lead' ? 'qualified lead' : o.one} costs less than it is worth to you. So I compare against your own account, not an industry average.${yours} That is the figure a new campaign has to beat.${here}`, card: !!here };
}

/* ---------- about the campaign in the conversation ---------- */
function launching({ s, c }: Ctx): Plain | undefined {
  if (!c || c.status !== 'draft') return undefined;
  const ex = existingOf(s, c);
  const n = c.ads.length;
  const newForm = c.destination.kind === 'form' && formOf(s, c.destination.formId)?.isNew;
  const what = ex
    ? ex.campaign.status === 'active'
      ? `Launching adds ${word(n)} ${plural(n, 'ad')} to **${ex.campaign.cfg.name}**, which is running. They share its ${usd(ex.campaign.cfg.daily)} a day, and new ads are a big edit, so the ad set learns again for a few days.`
      : `**${ex.campaign.cfg.name}** is paused. Launching adds ${word(n)} ${plural(n, 'ad')} to it and switches the whole campaign back on at ${usd(ex.campaign.cfg.daily)} a day, with the ${word(ex.set.ads.length)} ${plural(ex.set.ads.length, 'ad')} it already has. The ad set learns again for a few days.`
    : `Launching creates the campaign on Meta with one ad set and ${word(n)} ${plural(n, 'ad')}${newForm ? ', and the new form on the Page' : ''}. From then on it can spend up to ${usd(c.cfg.daily)} a day until you stop it.`;
  return {
    text: `${what} Meta reviews the ads first, usually within a day, and the first numbers come with the first full day. Each morning I say how it stands and propose one change at most; nothing is changed without your yes unless you ask me to manage it. You can pause at any moment. “Create paused” makes everything on Meta and spends nothing until you switch it on, so you can look at it in Ads Manager first.`,
    suggestions: ['Launch it', 'Create it paused'],
    card: true,
  };
}

function standing({ s, c, L }: Ctx): Plain | undefined {
  if (!c) return undefined;
  const st = stateOf(c);
  const yesNo = (is: boolean) => (is ? 'Yes. ' : 'No. ');
  const askedPaused = /\b(paused|stopped|off)\b/.test(L);
  const why = /\bwhy\b/.test(L);
  if (st === 'draft') return { text: `${why || !askedPaused ? '' : 'No. '}It is not launched. Nothing exists on Meta yet and nothing is spent.`, card: true };
  if (st === 'paused') {
    const e = [...c.log].reverse().find((x) => x.what === 'paused');
    const who = !e ? '' : e.by === 'ava' ? 'I paused it' : e.by === s.viewer.personId ? 'You paused it' : 'It was paused';
    const when = e ? ` on day ${Math.max(0, e.day - startOf(c))}` : '';
    const reason = e && /:/.test(e.text) ? `, because ${e.text.split(':')[1].trim()}` : '';
    return { text: `${why ? '' : yesNo(askedPaused)}${c.createdPaused ? 'It was created switched off: it exists on Meta and has never run.' : `${who ? `${who}${when}${reason}.` : 'It is paused.'}`} Nothing is being spent, and everything is kept.`, suggestions: [c.createdPaused ? 'Switch it on' : 'Switch it back on'], card: true };
  }
  if (st === 'review') return { text: `${why ? '' : yesNo(!askedPaused)}It is launched, and Meta is still reviewing the ads. They usually start within a day.`, card: true };
  if (st === 'ended') return { text: `${why ? '' : yesNo(askedPaused)}It has ended. Nothing is being spent.`, card: true };
  return { text: `${why ? 'It is not paused. ' : yesNo(!askedPaused)}It is running at ${usd(dailyNow(c))} a day, day ${Math.max(0, c.day - startOf(c))}.`, card: true };
}

function howTo({ s, c, L }: Ctx): Plain | undefined {
  if (!c) return undefined;
  const live = c.status === 'live' || c.status === 'paused';
  const st = live ? standings(s, c).filter((r) => r.n.spend > 0 && !r.off) : [];
  const ex = st.find((r) => r.verdict === 'weak') ?? st[st.length - 1];
  if (live && /\b(?:stop|pause|turn off|switch off|kill|remove|drop|disable)\b[^.?!]*\b(?:an?|one|single|just one|some|individual|specific|a single) (?:ad|ads|creative|video|one)\b|\b(?:an?|one) (?:ad|creative) off\b/.test(L)) {
    return { text: `Say which one${ex ? `, for example “turn off ${ex.name}”` : ''}, or use the switch beside each ad under “Results by ad”. It stops from the next day, Meta gives its share to the others, and you can undo it until then.`, card: true };
  }
  if (live && /\b(?:pause|stop|halt)\b[^.?!]*\b(?:it|this|the campaign|everything|the whole thing)\b/.test(L)) {
    return { text: 'Say “pause it”, or press Pause on the card. Nothing is spent from the next day, everything is kept, and it can go on as it was.', suggestions: c.status === 'live' ? ['Pause it'] : ['Switch it back on'], card: true };
  }
  if (live && /\b(?:change|raise|lower|increase|reduce|set|edit|adjust)\b[^.?!]*\b(?:budget|spend)\b/.test(L)) {
    return { text: `Say the amount, for example “${usd(Math.round((dailyNow(c) * 1.2) / 5) * 5)} a day”. It applies from the next day. A step of more than about 20% sends the ad set back into learning, so I say so before a bigger one.`, card: true };
  }
  if (live && /\b(?:see|get|find|download|export|view|read)\b[^.?!]*\bleads\b/.test(L)) {
    return { text: `Ask “where do the leads go?” and I show them${s.adAccount?.crm ? `: they are sent to ${s.adAccount.crm.name} as they come in, and that is where they are marked qualified` : ''}.`, suggestions: ['Where do the leads go?'] };
  }
  if (/\bundo\b|\b(?:take|get) (?:it|that) back\b|\brevert\b/.test(L)) {
    return { text: live ? 'Say “undo”. A change I make or you apply takes effect the next day, and until then it can be undone in one word.' : 'Say “undo” and the last change to the campaign is taken back. Nothing is on Meta yet, so everything can still be changed.' };
  }
  return undefined;
}

function newOrExisting({ s, c }: Ctx): Plain | undefined {
  if (!c || c.status !== 'draft') return undefined;
  const ex = existingOf(s, c), ref = refOf(s, c);
  const text = `Both work, and they answer different questions.\n- **A new campaign** keeps the test clean: its own budget, its own learning, and the numbers are only these ads. The price is that it bids for the same people as the one that is running.\n- **Adding to the running one** keeps its history and its budget. But new ads are a big edit: the ad set learns again, and the new ads compete with ads Meta already trusts, so they may hardly be shown.\n\nI would use a new campaign to find out which creatives work, and move the winners into the running one afterwards.`;
  return {
    text: `${text}\n\nHere: ${ex ? `they are added to **${ex.campaign.cfg.name}**${ex.campaign.status === 'active' ? '' : ', which is paused and comes back on when you launch'}.` : `a new campaign${ref ? `, copied from **${ref.cfg.name}**` : ''}.`}`,
    suggestions: ex ? ['Make it a new campaign'] : ref && ref.status === 'active' ? [`Add them to ${ref.cfg.name} instead`] : [],
  };
}

/** in the order they are tried: the narrow ones first */
const TOPICS: Topic[] = [
  { re: /\bwhat (?:happens|will happen|would happen|is going to happen|do you do)\b[^.?!]*\b(?:when|if|after|once)\b[^.?!]*\b(?:launch|go live|press (?:it|launch|the button)|hit (?:it|launch)|click (?:it|launch)|say yes|confirm)\b|\bwhat (?:does|will|would) (?:launch(?:ing)?|"?launch"?|going live|the launch button) (?:do|mean|change|create)\b|\bwhat happens (?:next|then|after(?:wards)?|after (?:that|this|i launch|the launch))\b|\bthen what\b|\bwhat (?:exactly )?(?:gets|will be|is) created\b/, own: true, say: launching },
  { re: /\bwhy not\b[^.?!]*\b(?:running|existing|current|live|other|same|old)\b[^.?!]*\b(?:campaign|one|ad set)\b|\b(?:do|should|would) (?:i|we|you) (?:really )?(?:need|want|use|make|create|have)\b[^.?!]*\bnew campaign\b|\bnew (?:campaign )?or (?:an? |the )?(?:existing|running|current|old)\b|\b(?:existing|running|current) (?:campaign |one )?or (?:a )?new\b|\bwhy (?:a |is it a |did you (?:make|create|choose) a )?new campaign\b|\bshould (?:i|we|you|they|these|it)\b[^.?!]*\b(?:go|add|put|join)\b[^.?!]*\b(?:running|existing|current|live)\b|\bwhy not (?:just )?add\b/, own: true, say: newOrExisting },
  { re: /\b(?:differen(?:ce|t)|differ)\b[^.?!]*\b(?:campaign|ad ?sets?)\b[^.?!]*\b(?:campaign|ad ?sets?|ads?)\b|\bcampaigns? (?:vs\.?|versus|or|and) (?:an? )?ad ?sets?\b|\bad ?sets? (?:vs\.?|versus) (?:an? )?(?:ads?|campaigns?)\b|\bwhat (?:is|are) (?:an? |the )?ad ?sets?\b|\bwhat does (?:an? |the )?ad ?set (?:do|mean)\b|\bhow (?:is|are) (?:an? |the |my |our |meta )?(?:campaigns?|ad account|ads|meta ads) (?:structured|organi[sz]ed)\b|\bcampaign structure\b|\bwhy (?:only )?one ad ?set\b|\b(?:one|an) ad ?set (?:per|for each|each)\b|\bseparate ad ?sets\b/, say: structure },
  { re: /\blearning phase\b|\blearning limited\b|\b(?:out of|still|in|leaves?|left|exit\w*|finish\w*|done) learning\b|\blearning (?:take|last|end|mean)\w*\b|\bwhat is learning\b|\bwhy (?:is|does) (?:it|the ad set|the campaign)\b[^.?!]*\blearn/, say: learning },
  { re: /\blearning\b/, loose: true, say: (x) => (/\blearning (?:video|module|course|lesson|content|platform|material)\b/.test(x.L) ? undefined : learning(x)) },
  { re: /\bhow do you (?:decide|judge|pick|know|tell|choose|determine|rank|rate|score|measure|define)\b|\bhow (?:are|is) (?:the |an? )?(?:ads?|creatives?|winners?|videos?|they|it) (?:judged|ranked|rated|scored|picked|chosen|compared|measured)\b|\bwhat (?:does|do|is) (?:"|“)?(?:weak|winning|average|too early|in review)(?:"|”)? (?:mean|here)\b|\bwhat (?:is|makes|counts as|defines) (?:an? |the )?(?:ad )?(?:"|“)?(?:weak|winning|winner|loser|losing|average)\b|\bwhen (?:should|do|would|will) (?:i|you|we) (?:turn off|switch off|stop|kill|pause|cut|drop|give up on) (?:an?|the|one|weak|bad|losing|any)\b|\bhow (?:long|much|soon|many days)\b[^.?!]*\b(?:judge|kill|decide|call it|give up|turn (?:it|one|an ad) off|before you (?:stop|cut|turn))\b|\bwhen (?:is|do you call) an ad (?:weak|winning|a winner|a loser)\b|\bwhat (?:is|was|are) your (?:rules?|logic|method|criteria|criterion|thresholds?)\b|\bwhat do you do (?:every|each) (?:morning|day)\b/, loose: true, say: judging },
  { re: /\bwhat would \$?\s?[\d,.]+k?(?: dollars| bucks)?(?: a day)? (?:do|get|buy|bring|give)\b|\bis (?:\$?\s?[\d,.]+k?(?: dollars| bucks)?(?: a day)?|that|it|this|the budget|my budget) (?:budget )?(?:really )?(?:enough|too (?:much|little|low|high|small|big)|a good budget|the right budget|ok(?:ay)?|sufficient)\b|\bhow much (?:should|do|would) (?:i|we|you) (?:need to )?(?:spend|budget|put|start with|need)\b|\bwhat (?:budget|should the budget be|is (?:a |the )?(?:good|right|minimum|smallest|ideal) (?:daily )?budget)\b|\bminimum (?:daily )?budget\b|\bwhat (?:do|would|will) (?:i|we) get (?:for|with|at) \$?\s?[\d,.]+|\bcan (?:i|we) (?:start|run|launch)\b[^.?!]*\b(?:with|at|on|for) \$?\s?[\d,.]+/, loose: true, say: budgetEnough },
  { re: /\bwhat (?:does|is) scal(?:e|ing)\b|\bscal(?:e|ing) mean\b|\bhow (?:do|should|would|can|does) (?:i|we|you|one|scaling|it) (?:scale|work when scaling)\b|\bwhen (?:should|can|do|would|will) (?:i|we|you) (?:raise|increase|scale|double|bump|add (?:more )?budget)\b|\bis it (?:worth|time|safe|ok(?:ay)?|smart|wise|too early|a good idea)(?: to)? (?:doubl\w+|rais\w+|increas\w+|scal\w+|add\w* (?:more )?budget)\b|\bwhy (?:would|should|shouldn'?t|can'?t|not) (?:i|we|you)? ?(?:just )?(?:raise|increase|scale|double)\b|\bshould (?:i|we|you) (?:raise|increase|double|scale|bump|up)\b|\bcan (?:i|we) (?:just )?(?:double|triple|10x)\b|\bwhy (?:only )?20 ?(?:%|percent)\b|\bwhy (?:so )?(?:slow(?:ly)?|small steps?)\b/, loose: true, say: scaling },
  { re: /\bbid cap\b|\bcost cap\b|\bcost per result goal\b|\bhighest volume\b|\blowest cost\b|\bbid(?:ding)? strateg\w+\b|\broas goal\b|\bminimum roas\b|\bwhat is (?:a |the )?bid\b|\bhow does (?:the )?(?:bidding|auction) work\b/, say: bids },
  { re: /\battribution\b|\b[17].?day (?:click|view)\b|\b(?:click|view).?through window\b|\bwhy (?:do|does|don'?t|doesn'?t) (?:the |my |meta'?s? )?(?:numbers|results|leads|count)\b[^.?!]*\b(?:match|differ|different|agree)\b/, say: attribution },
  { re: /\bspecial (?:ad )?categor\w+\b|\bwhy (?:can'?t|cannot|can not|couldn'?t|no|not|is there no)\b[^.?!]*\b(?:age|gender|zip|women|men|moms|mothers|dads|fathers)\b|\btarget(?:ing)? by (?:age|gender|zip)\b|\b(?:can|could) (?:i|we|you) (?:target|aim at|pick|choose|narrow)\b[^.?!]*\b(?:age|gender|zip|women|men|moms|mothers|dads|fathers|\d\d ?(?:to|-) ?\d\d)\b|\bfinancial (?:products|category|ads)\b/, say: special },
  { re: /\badvantage ?(?:\+|plus)? audience\b|\bwhat is advantage\b|\badvantage ?(?:\+|plus)(?! placements)\b|\bbroad (?:audience|targeting)\b|\blookalikes?\b|\bwhy (?:is|so|such a) (?:the audience )?(?:so )?broad\b|\bhow (?:does|is) (?:the )?(?:targeting|audience) (?:work|chosen|picked|built)\b|\bwho (?:decides|picks|chooses) who sees\b/, say: advantage },
  { re: /\bwhat (?:is|are) (?:a |the )?placements?\b|\bplacements? mean\b|\badvantage ?(?:\+|plus) placements\b|\bwhat does (?:reels|stories|feed) mean\b|\b(?:difference|differ)\b[^.?!]*\b(?:reels|stories|feed)\b|\bwhich placements? (?:is|are|works?) best\b|\bwhy (?:all|every) placements?\b/, say: placements },
  { re: /\bhigher intent\b|\bmore volume\b|\brich creative\b|\bwhat is (?:an? |the )?(?:instant|lead) form\b|\b(?:instant|lead) form mean\b|\bhow (?:does|do) (?:an? |the )?(?:instant |lead )?forms? work\b|\bforms? (?:vs\.?|versus|or) (?:the |a |my |our )?(?:website|site|landing page)\b|\b(?:website|site|landing page) (?:vs\.?|versus|or) (?:the |a |an )?(?:instant |lead )?forms?\b|\b(?:should|would|could) (?:i|we|you|it)\b[^.?!]*\b(?:website|site|landing page)\b[^.?!]*\b(?:instead|better|rather)\b|\b(?:is|are) (?:the |a )?(?:website|site|landing page|forms?|instant forms?) (?:better|worse|cheaper)\b|\bwould (?:a )?(?:new|different|shorter|longer) form (?:be|do|work) better\b|\bwhich (?:kind|type) of form\b|\bwhy (?:a|an|the) (?:instant )?form\b/, say: forms },
  { re: /\bwhat (?:is|are|counts as|makes) (?:a |an )?(?:"|“)?qualified\b|\bqualified (?:lead )?mean\b|\bwhat does (?:"|“)?qualified\b|\bhow (?:do you|does (?:it|meta|the crm)) know (?:which|if|whether|a)\b[^.?!]*\b(?:leads?|qualified|good|real)\b|\bwhy (?:cost per )?qualified\b|\bmql\b|\bsql\b(?! (?:query|database|table))/, say: qualified },
  { re: /\bwhat (?:does|is|do you mean by) (?:"|“)?(?:test(?:ing)? (?:them )?evenly|an even (?:test|split)|even split|a creative test|creative testing|a\/?b test\w*|split test\w*)\b|\beven(?:ly)?\b[^.?!]*\bmean\b|\bshould (?:i|we|you) test (?:them |these )?(?:evenly|against each other|equally)\b|\bhow (?:do|does|should|would) (?:i|we|you|meta|it) (?:test|compare|split)\b|\bis (?:it|this|that) (?:a )?(?:fair|real|proper|true) test\b|\bwhy (?:does|is|did) (?:meta|it|one ad)\b[^.?!]*\b(?:most|all|more) of the (?:budget|money|spend)\b|\bwhy (?:is|does|did) one ad get\b|\bhow (?:is|does) the budget (?:split|shared|divided)\b/, loose: true, say: testing },
  { re: /\bwhat makes\b[^.?!]*\b(?:good|great|winning|strong|high.?converting|work)\b[^.?!]*\b(?:ads?|creatives?|videos?)\b|\bwhat makes (?:an? )?(?:ads?|creatives?) (?:good|great|work|win|convert)\b|\bhow (?:do|can|should) (?:i|we) make (?:a |an )?(?:better|good|great|winning) (?:ads?|creatives?)\b|\bwhy (?:do|are|does) some (?:ads|creatives)\b|\bwhat (?:do|does) (?:a |the )?(?:best|winning|good) ads? (?:have in common|look like|share)\b/, say: goodAd },
  { re: /\bfrequency\b|\b(?:creative |ad )fatigue\b|\bfatigue\b|\bburn(?:ed|t|s)? out\b|\bwor(?:n|e) out\b|\bhow long (?:do|will|can|does) (?:an? |the |these |my )?(?:ads?|creatives?|videos?) (?:last|work|keep working|run)\b|\bwhen (?:do|should|will) (?:i|we) need new (?:creatives?|ads|videos)\b/, loose: true, say: fatigue },
  { re: /\bpixel\b|\bconversions? api\b|\bcapi\b|\butm\b|\burl parameters?\b|\bhow (?:do|does|is|are|will) (?:you|it|meta|we|i|the (?:leads?|results?|conversions?|sales))\b[^.?!]*\b(?:track(?:ed|ing|s)?|count(?:ed|s)?|measured?)\b|\bdo (?:i|we) need (?:to install|a|the|any) (?:pixel|tracking|code|tag)\b|\bwhat (?:is|about) (?:conversion )?tracking\b/, say: tracking },
  { re: /\b(?:ctr|cpm|cpc|roas|thruplay)\b|\bclick.?through rate\b|\breturn on ad spend\b|\bcost per (?:thousand|mille|1,?000|click|tap)\b|\b(?:hook|hold|thumb.?stop|completion|watch|tap) rate\b/, say: metric },
  { re: /\bwhat (?:is|would be|counts as) (?:a |an )?(?:good|normal|average|typical|decent|fair|reasonable|high|low|bad|ok(?:ay)?) (?:cost per (?:lead|result|sale|purchase|visit|view)|cpl|cpa|price (?:for|per) a (?:lead|result))\b|\bwhat should (?:a |one )?(?:lead|result|sale|purchase) cost\b|\bis (?:\$?\s?[\d,.]+|that|it|this) (?:a )?(?:good|bad|high|low|normal|ok(?:ay)?|expensive|cheap|too (?:much|high|expensive))\b[^.?!]*\b(?:lead|cpl|cost per|result|price)\b|\bis (?:the |my |our )?(?:cost per (?:lead|result)|cpl) (?:good|bad|high|low|normal|ok(?:ay)?)\b|\bhow (?:much|expensive) (?:should|is) a (?:lead|result) (?:cost|be|supposed)\b|\bwhat is (?:a )?(?:cpl|cpa|cost per (?:lead|result|acquisition))\b|\bis \$?\s?[\d,.]+(?: dollars| bucks)?(?: a| per| for a| each)? (?:lead|result|sale|purchase)s? (?:a )?(?:good|bad|high|low|normal|ok(?:ay)?|expensive|cheap|too (?:much|high|expensive)|fine|great)\b/, say: metric },
  { re: /\b(?:is|are) (?:it|this|that|the campaign|the ads?|they|everything) (?:still |currently |already |now )?(?:paused|stopped|off|live|running|on|active|launched|going|up|spending)\b|\bwhy (?:is|was|did) (?:it|this|the campaign|they|the ads?) (?:get )?(?:paused|stopped|off|not (?:running|spending|live|launched))\b|\bwho (?:paused|stopped) (?:it|this|the campaign|them)\b|\bdid (?:it|this|the campaign|they) (?:launch|go live|start|stop)\b/, own: true, say: standing },
  { re: /\b(?:how (?:do|can|would|should) (?:i|we)|can (?:i|we)|could (?:i|we)|is (?:it|there) (?:possible|a way) to|where (?:do|can) (?:i|we))\b/, own: true, say: howTo },
];

/** A plain answer to a question about how advertising works, or about the campaign's state. Undefined when the
    question is not one of those: the reader then answers from the campaign itself. */
export function explain(s: State, L: string, raw: string, c?: Campaign): Plain | undefined {
  const x: Ctx = { s, c, L, raw };
  for (const t of TOPICS) {
    if (!t.re.test(L)) continue;
    if (t.own && !c) continue;
    if (t.loose && !c && !AD.test(L)) continue;
    const out = t.say(x);
    if (out) return out;
  }
  return undefined;
}
