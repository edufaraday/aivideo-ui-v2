/* Ads: a campaign is a Library folder with numbers on it.

   Every creative of a campaign is a video in that folder, running as one ad with its own daily money, so each
   one is tested fairly. A campaign is planned, launched, read and changed from a conversation with AVA; the
   folder shows the same numbers on its tiles. There is no page for campaigns and no table of them.

   This file is the model and nothing else: how a plan is sized, what the numbers are, what they mean (a verdict
   per creative) and what follows from them (one change to decide). It reads State and never changes it; the
   changes are in adsActions.ts. AVA's rules live here, so the conversation and the folder say the same thing:

   - A creative can be judged once it has spent twice what a result usually costs in the account.
   - A plan gives each creative four times that cost, so the test can tell a winner from a weak one.
   - Weak: enough spent and no result, or a result costing twice the best one.
   - Winning: three results or more, each costing 25% less than the campaign's average.
   - A change moves money and never adds any: what the weak ones were paid goes to the winners.
   - After a change the campaign is left alone for two days.

   The ad account is a sample. Nothing is created or spent anywhere: the numbers are worked out from the day, the
   money and how good each creative turns out to be (CampaignAd.q), the same way each time. */
import type { AdGoal, Campaign, CampaignAd, CampaignPlan, Connection, Library, LibraryItem, State } from './types';

/* ---------- the account ---------- */
/** what one result usually costs in this account, in dollars (the sample account's cost per result) */
export const USUAL = 18;
/** a test takes two to seven creatives */
export const MAX_ADS = 7;
export const MIN_ADS = 2;
/** the most AVA may spend a day when the permission is given without another number */
export const DEFAULT_CAP = 100;
export const CAPS = [50, 100, 250, 500];
export const DAY_CHOICES = [5, 7, 10, 14];
/** what a thousand views cost in the sample account */
const CPM = 11.5;

export const GOALS: Record<AdGoal, { label: string; one: string; many: string; cta: string }> = {
  signups: { label: 'Sign-ups', one: 'sign-up', many: 'sign-ups', cta: 'Sign up' },
  purchases: { label: 'Purchases', one: 'purchase', many: 'purchases', cta: 'Shop now' },
  visits: { label: 'Visits', one: 'visit', many: 'visits', cta: 'Learn more' },
};
/** how many of a goal a click gives, next to a sign-up: a visit is nearly every click */
const GOAL_K: Record<AdGoal, number> = { signups: 1, purchases: 1, visits: 14 };
export const usualOf = (goal: AdGoal) => USUAL / GOAL_K[goal];
/** what a creative has to spend before it can be judged */
export const enoughOf = (goal: AdGoal) => 2 * usualOf(goal);

export const metaOf = (s: State): Connection | undefined => (s.connections ?? []).find((c) => c.id === 'meta');
/** the most AVA may plan per day; 0 while it may only read */
export const capOf = (s: State): number => metaOf(s)?.manage?.cap ?? 0;
export const mayManage = (s: State): boolean => !!metaOf(s)?.manage;

/* ---------- words and money ---------- */
export const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
/** what one result costs: cents matter under a hundred dollars */
export const usd2 = (n: number): string => (n >= 100 ? usd(n) : `$${n.toFixed(2)}`);
export const pct = (x: number): string => `${Math.round(x * 100)}%`;
export const pct1 = (x: number): string => `${(x * 100).toFixed(1)}%`;
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
export const listOf = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const resultsText = (goal: AdGoal, n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? GOALS[goal].one : GOALS[goal].many}`;
/** "2 more sign-ups" */
export const moreText = (goal: AdGoal, n: number): string => `${n.toLocaleString('en-US')} more ${n === 1 ? GOALS[goal].one : GOALS[goal].many}`;

/* ---------- the same numbers every time ---------- */
function rand(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** DEMO ONLY. A test needs something to find, so the sample account deals each creative one of these, best first:
    how many watch past three seconds, how many watch to the end, how many tap, how many of those do the thing. */
const PROFILES: CampaignAd['q'][] = [
  { hook: 0.44, hold: 0.27, ctr: 0.0172, cvr: 0.057 },
  { hook: 0.38, hold: 0.22, ctr: 0.0142, cvr: 0.052 },
  { hook: 0.33, hold: 0.19, ctr: 0.0124, cvr: 0.048 },
  { hook: 0.31, hold: 0.17, ctr: 0.0112, cvr: 0.046 },
  { hook: 0.29, hold: 0.15, ctr: 0.0102, cvr: 0.043 },
  // the opening loses them
  { hook: 0.2, hold: 0.1, ctr: 0.0078, cvr: 0.034 },
  // watched, then left before the offer
  { hook: 0.36, hold: 0.07, ctr: 0.0048, cvr: 0.019 },
];
/** which of them a test of n creatives holds: always one that wins and the ones that fail, the middle as there is room */
const DEAL: Record<number, number[]> = { 1: [0], 2: [0, 5], 3: [0, 2, 6], 4: [0, 2, 5, 6], 5: [0, 1, 2, 5, 6], 6: [0, 1, 2, 3, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] };

/** how good each of n creatives turns out to be, dealt by the campaign's own seed */
export function dealQuality(seed: string, n: number): CampaignAd['q'][] {
  const order = [...(DEAL[Math.max(1, Math.min(MAX_ADS, n))] ?? DEAL[MAX_ADS])];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand(`${seed}:deal:${i}`) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.map((p, i) => nudge(PROFILES[p], `${seed}:${i}`));
}
/** the same creative again, a little different: no two tests give the same figures */
function nudge(q: CampaignAd['q'], seed: string, by = 0.05): CampaignAd['q'] {
  const k = (x: string) => 1 + (rand(`${seed}:${x}`) - 0.5) * 2 * by;
  return { hook: q.hook * k('h'), hold: q.hold * k('o'), ctr: q.ctr * k('c'), cvr: q.cvr * k('v') };
}
/** DEMO ONLY. Versions made from a winner: one opens better than it, one is close, one misses. */
export function variantQuality(seed: string, of: CampaignAd['q']): CampaignAd['q'][] {
  return [
    nudge({ hook: Math.min(0.6, of.hook * 1.16), hold: of.hold * 1.08, ctr: of.ctr * 1.14, cvr: of.cvr * 1.02 }, `${seed}:v0`, 0.03),
    nudge({ hook: of.hook * 0.97, hold: of.hold * 0.95, ctr: of.ctr * 0.9, cvr: of.cvr * 0.97 }, `${seed}:v1`, 0.03),
    nudge(PROFILES[5], `${seed}:v2`, 0.04),
  ];
}
export const SEEDED_QUALITY = PROFILES;

/* ---------- the folder ---------- */
const isVideo = (i: LibraryItem) => i.kind === 'file' && i.file?.type === 'video' && !!i.video;
/** the videos of a folder, in the order the folder shows them: section by section */
export function videosIn(s: State, libId: string): LibraryItem[] {
  const lib = s.libraries.find((l) => l.id === libId);
  if (!lib) return [];
  const mine = s.library.filter((i) => i.libraryId === libId && isVideo(i));
  const secs = [...lib.sections].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed = secs.flatMap((sec) => mine.filter((i) => i.sectionId === sec.id));
  return [...placed, ...mine.filter((i) => !placed.includes(i))];
}
export const campaigns = (s: State): Campaign[] => (s.campaigns ?? []).filter((c) => c.workspaceId === s.workspaceId);
export const campaignById = (s: State, id?: string | null): Campaign | undefined => (id ? (s.campaigns ?? []).find((c) => c.id === id) : undefined);
/** the campaign a folder is: the one that is not over, else the last one */
export function campaignOf(s: State, libId?: string | null): Campaign | undefined {
  if (!libId) return undefined;
  const all = (s.campaigns ?? []).filter((c) => c.libraryId === libId);
  return all.find((c) => c.status !== 'ended') ?? all[all.length - 1];
}
export const folderOf = (s: State, c: Campaign): Library | undefined => s.libraries.find((l) => l.id === c.libraryId);
export const itemOf = (s: State, ad: CampaignAd): LibraryItem | undefined => s.library.find((i) => i.id === ad.itemId);
export const adName = (s: State, ad: CampaignAd): string => itemOf(s, ad)?.name ?? 'A creative that was deleted';
/** the product a set of creatives sells: the one named by the folder or by the videos, else none */
export function productFor(s: State, lib: Library | undefined, items: LibraryItem[], said = ''): LibraryItem | undefined {
  const products = s.library.filter((i) => i.kind === 'product' && i.workspaceId === s.workspaceId);
  const hay = [said, lib?.name ?? '', lib?.description ?? '', ...items.map((i) => i.name)].map((x) => x.toLowerCase());
  for (const h of hay) {
    const hit = products.filter((p) => h.includes(p.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    if (hit) return hit;
  }
  return undefined;
}

/* ---------- money over the days ---------- */
/** what an ad was given for a day, by its own history */
export const payAt = (ad: CampaignAd, day: number): number => { let v = 0; for (const p of ad.pay) if (p.from <= day) v = p.daily; return v; };
/** what it spends on a day: nothing once the test is over */
const paidOn = (c: Campaign, ad: CampaignAd, day: number): number => (c.until !== undefined && day > c.until ? 0 : payAt(ad, day));
/** an ad's money per day as things stand (what tomorrow spends) */
export const dailyNow = (c: Campaign, ad: CampaignAd): number => paidOn(c, ad, c.day + 1);
/** the campaign's money per day as things stand */
export const dailyTotal = (c: Campaign): number => c.ads.reduce((a, ad) => a + dailyNow(c, ad), 0);
/** the test has run its days */
export const isOver = (c: Campaign): boolean => c.until !== undefined && c.day >= c.until;
/** the days the running test has left */
export const daysLeft = (c: Campaign): number => (c.until === undefined ? Infinity : Math.max(0, c.until - c.day));
/** the first day of the test that is running */
export const startOf = (c: Campaign): number => [...c.log].reverse().find((e) => e.what === 'launched')?.day ?? 0;

export interface Numbers { spend: number; shown: number; watched: number; held: number; clicks: number; results: number }
/** what an ad has done up to a day */
export function numbersOf(c: Campaign, ad: CampaignAd, upTo = c.day): Numbers {
  const k = GOAL_K[c.goal];
  const first = ad.pay.find((p) => p.daily > 0)?.daily ?? 0;
  let spend = 0, shown = 0, clicks = 0, expect = 0;
  for (let d = 1; d <= upTo; d++) {
    const b = paidOn(c, ad, d);
    if (b <= 0) continue;
    const r = (x: string) => rand(`${c.id}:${ad.id}:${d}:${x}`);
    const sp = b * (0.93 + 0.07 * r('s'));
    const im = (sp / (CPM * (0.9 + 0.2 * r('m')))) * 1000;
    // more money a day buys a little less with each dollar
    const eff = Math.min(1, Math.pow(first / b, 0.12));
    const cl = im * ad.q.ctr * (0.85 + 0.3 * r('c')) * eff;
    spend += sp; shown += im; clicks += cl; expect += cl * ad.q.cvr * k;
  }
  return { spend, shown, watched: shown * ad.q.hook, held: shown * ad.q.hold, clicks, results: Math.floor(expect + 0.5) };
}
const sum = (a: Numbers, b: Numbers): Numbers => ({ spend: a.spend + b.spend, shown: a.shown + b.shown, watched: a.watched + b.watched, held: a.held + b.held, clicks: a.clicks + b.clicks, results: a.results + b.results });
const ZERO: Numbers = { spend: 0, shown: 0, watched: 0, held: 0, clicks: 0, results: 0 };
export const totalOf = (c: Campaign, upTo = c.day): Numbers => c.ads.reduce((a, ad) => sum(a, numbersOf(c, ad, upTo)), ZERO);
export const costOf = (n: Numbers): number | null => (n.results > 0 ? n.spend / n.results : null);

/* ---------- what the numbers mean ---------- */
export type Verdict = 'winning' | 'average' | 'early' | 'weak' | 'waiting' | 'review';
export const VERDICT: Record<Verdict, string> = { winning: 'Winning', average: 'Average', early: 'Too early', weak: 'Weak', waiting: 'Not launched', review: 'In review' };

export interface Standing {
  ad: CampaignAd;
  name: string;
  n: Numbers;
  /** what one result costs; null while there is none */
  cost: number | null;
  verdict: Verdict;
  /** it ran and was switched off (a decision, or the whole campaign paused) */
  off: boolean;
  /** why, in a few words, from how the video itself is watched */
  why: string;
  /** its money per day as things stand */
  daily: number;
  /** of the times it was shown: watched past three seconds, watched to the end, tapped */
  hook: number; hold: number; ctr: number;
}

/** Every creative of a campaign with its numbers and its verdict, best first: winners, then by cost, then the
    ones that have nothing to show. Ads that wait for a launch come last, in the order they were added. */
export function standings(s: State, c: Campaign): Standing[] {
  const goal = c.goal;
  const enough = enoughOf(goal);
  const rows = c.ads.map((ad) => ({ ad, n: numbersOf(c, ad) }));
  const ran = rows.filter((r) => r.n.spend > 0);
  const all = ran.reduce((a, r) => sum(a, r.n), ZERO);
  const avg = costOf(all);
  const best = Math.min(...ran.map((r) => costOf(r.n) ?? Infinity));
  const mean = (f: (q: CampaignAd['q']) => number) => (ran.length ? ran.reduce((a, r) => a + f(r.ad.q), 0) / ran.length : 0);
  const mHook = mean((q) => q.hook), mHold = mean((q) => q.hold), mCtr = mean((q) => q.ctr);
  const over = isOver(c);
  const out = rows.map(({ ad, n }): Standing => {
    const cost = costOf(n);
    const started = ad.pay.some((p) => p.daily > 0);
    const daily = dailyNow(c, ad);
    const off = started && payAt(ad, c.day + 1) === 0;
    let verdict: Verdict;
    if (!started) verdict = 'waiting';
    else if (n.spend <= 0) verdict = 'review';
    else if (n.results === 0 && n.spend >= enough) verdict = 'weak';
    else if (cost !== null && n.spend >= enough && Number.isFinite(best) && cost >= 2 * best) verdict = 'weak';
    else if (cost !== null && n.results >= 3 && avg !== null && cost <= 0.75 * avg) verdict = 'winning';
    else if (n.spend < enough && !over) verdict = 'early';
    else verdict = 'average';
    const hook = ad.q.hook, hold = ad.q.hold, ctr = ad.q.ctr;
    let why = '';
    if (verdict === 'waiting') why = 'Not launched yet';
    else if (verdict === 'review') why = 'Meta is reviewing it';
    else if (verdict === 'early') why = `${usd(n.spend)} spent of the ${usd(enough)} it takes to judge one`;
    else if (verdict === 'winning') {
      const lead = [[hook / (mHook || 1), `${pct(hook)} watch past 3 seconds`], [hold / (mHold || 1), `${pct(hold)} watch to the end`], [ctr / (mCtr || 1), `${pct1(ctr)} tap through`]] as [number, string][];
      why = lead.sort((a, b) => b[0] - a[0])[0][1];
    } else if (verdict === 'weak') {
      const lag = [[hook / (mHook || 1), `Only ${pct(hook)} watch past 3 seconds`], [hold / (mHold || 1), `Watched, then left: ${pct(hold)} reach the end`], [ctr / (mCtr || 1), `Watched but not tapped: ${pct1(ctr)}`]] as [number, string][];
      why = lag.sort((a, b) => a[0] - b[0])[0][1];
    } else why = 'Close to the average';
    return { ad, name: adName(s, ad), n, cost, verdict, off, why, daily, hook, hold, ctr };
  });
  const rank: Record<Verdict, number> = { winning: 0, average: 1, early: 1, weak: 2, review: 3, waiting: 4 };
  return out.map((x, i) => ({ x, i })).sort((a, b) => {
    const ra = rank[a.x.verdict], rb = rank[b.x.verdict];
    if (ra !== rb) return ra - rb;
    if (ra >= 3) return a.i - b.i;
    const ca = a.x.cost ?? Infinity, cb = b.x.cost ?? Infinity;
    return ca - cb || b.x.n.spend - a.x.n.spend || a.i - b.i;
  }).map((r) => r.x);
}

/* ---------- what follows from them ---------- */
export interface Proposal {
  /** ads to stop (a stop is a pause on Meta: the ad and its numbers stay) */
  stop: string[];
  /** ads that get more, with their money per day before and after */
  scale: { id: string; from: number; to: number }[];
  /** the campaign's money per day, before and after */
  daily: { from: number; to: number };
  /** nothing left that works: the campaign stops */
  all?: boolean;
  /** the change in a sentence, and the names it is about */
  text: string;
}
/** The one change to decide today, or why there is none. */
export function propose(s: State, c: Campaign): { p?: Proposal; wait?: string } {
  if (c.status !== 'live' || c.plan) return {};
  if (c.until !== undefined && c.day <= startOf(c)) return { wait: 'Meta is reviewing the ads. They usually start within a day.' };
  if (isOver(c)) return {};
  // a change that was taken back is not a change: only one that stands asks for patience
  const last = [...c.log].reverse().find((e) => e.what === 'changed' || e.what === 'undone');
  if (last && last.what === 'changed' && c.day - last.day < 2 && last.day >= startOf(c)) return { wait: `I changed it on day ${last.day - startOf(c)}. I am leaving it alone for two days, so the change can show.` };
  const st = standings(s, c).filter((x) => x.daily > 0);
  const weak = st.filter((x) => x.verdict === 'weak');
  const winners = st.filter((x) => x.verdict === 'winning');
  const enough = enoughOf(c.goal);
  if (st.length === 1 && c.until === undefined && !weak.length) return { wait: `${st[0].name} runs by itself at ${usd(st[0].daily)} a day, until you stop it.` };
  if (!weak.length) {
    if (st.every((x) => x.verdict === 'early' || x.verdict === 'review')) return { wait: `Too early to change anything: no creative has spent the ${usd(enough)} it takes to judge one.` };
    if (winners.length) return { wait: `${listOf(winners.map((x) => x.name))} ${winners.length === 1 ? 'is' : 'are'} ahead. Nothing is failing, so there is nothing to stop.` };
    return { wait: 'Nothing to change today: no creative is failing, and none is clearly ahead.' };
  }
  const from = st.reduce((a, x) => a + x.daily, 0);
  const freed = weak.reduce((a, x) => a + x.daily, 0);
  const names = listOf(weak.map((x) => x.name));
  if (weak.length === st.length) {
    return { p: { stop: weak.map((x) => x.ad.id), scale: [], daily: { from, to: 0 }, all: true, text: `Stop all of them. ${st.length === 1 ? 'It has' : 'They have'} spent enough to be judged and none is working, so more days would only cost more.` } };
  }
  if (!winners.length) {
    return { p: { stop: weak.map((x) => x.ad.id), scale: [], daily: { from, to: from - freed }, text: `Stop ${names}. That saves ${usd(freed)} a day until there is a winner to give it to.` } };
  }
  const each = Math.floor(freed / winners.length);
  const scale = winners.map((x, i) => ({ id: x.ad.id, from: x.daily, to: x.daily + each + (i === 0 ? freed - each * winners.length : 0) }));
  return { p: { stop: weak.map((x) => x.ad.id), scale, daily: { from, to: from }, text: `Stop ${names}. ${weak.length === 1 ? 'Its' : 'Their'} ${usd(freed)} a day ${winners.length === 1 ? 'goes' : 'is split'} ${winners.length === 1 ? 'to' : 'between'} ${listOf(winners.map((x) => x.name))}. The total stays ${usd(from)} a day.` } };
}

/* ---------- a plan ---------- */
/** what each creative should get per day so the test can tell them apart */
export function perAdFor(goal: AdGoal, days: number): number {
  const need = (4 * usualOf(goal)) / Math.max(1, days);
  return Math.max(5, Math.round(need / 5) * 5);
}
/** the plan AVA proposes for n creatives, inside the limit */
export function sizePlan(goal: AdGoal, n: number, cap: number, days = 7): { days: number; daily: number } {
  const per = perAdFor(goal, days);
  const daily = Math.max(n * 5, Math.min(n * per, cap > 0 ? cap : n * per));
  return { days, daily };
}
export interface PlanRead {
  n: number;
  /** each creative's money per day, and what the whole plan can spend at most */
  each: number; most: number;
  /** results a creative can expect over the test */
  expect: number;
  /** how much the test can tell */
  power: 'clear' | 'rough' | 'thin';
  line: string;
  /** over the limit */
  over: boolean;
}
export function readPlan(c: Campaign, plan: CampaignPlan, cap: number): PlanRead {
  const n = Math.max(1, plan.ads.length);
  const each = plan.daily / n;
  const most = plan.daily * plan.days;
  const expect = (each * plan.days) / usualOf(c.goal);
  const power: PlanRead['power'] = expect >= 3.4 ? 'clear' : expect >= 2 ? 'rough' : 'thin';
  const many = GOALS[c.goal].many;
  const about = expect >= 3 ? Math.round(expect) : Math.round(expect * 2) / 2;
  const line = power === 'clear' ? `About ${about} ${many} per creative: enough to tell a winner from a weak one.`
    : power === 'rough' ? `About ${about} ${many} per creative: enough to find the best and the worst, not to rank the middle.`
      : `About ${about} ${about === 1 ? GOALS[c.goal].one : many} per creative: too thin to tell them apart. Fewer creatives, more days or more money would fix it.`;
  return { n, each, most, expect, power, line, over: cap > 0 && plan.daily > cap };
}

/* ---------- a campaign in words ---------- */
export type CampaignState = 'draft' | 'round' | 'review' | 'live' | 'paused' | 'ended';
/** where a campaign stands, as the card and the folder show it */
export function stateOf(c: Campaign): CampaignState {
  if (c.plan) return c.status === 'draft' ? 'draft' : 'round';
  if (c.status === 'paused') return 'paused';
  if (c.status === 'ended' || isOver(c)) return 'ended';
  if (c.status === 'live' && c.until !== undefined && c.day <= startOf(c)) return 'review';
  return c.status === 'draft' ? 'draft' : 'live';
}
/** "Day 4 of 7", "Day 12" */
export function dayText(c: Campaign): string {
  if (c.until === undefined) return `Day ${c.day}`;
  const first = startOf(c);
  const len = c.until - first;
  return `Day ${Math.min(len, Math.max(0, c.day - first))} of ${len}`;
}
/** one line for a place with little room: the folder's pill, a card that was replaced */
export function summaryOf(s: State, c: Campaign): string {
  const st = stateOf(c);
  const t = totalOf(c);
  if (st === 'draft') return c.plan ? `Plan: ${c.plan.ads.length} creatives, ${c.plan.days} days, ${usd(c.plan.daily)} a day` : 'Not launched';
  if (st === 'round') return c.plan ? `Next round: ${c.plan.ads.length} creatives, ${c.plan.days} days, ${usd(c.plan.daily)} a day` : '';
  if (st === 'review') return 'Launched. Meta is reviewing the ads';
  const cost = costOf(t);
  const tail = `${usd(t.spend)} spent, ${resultsText(c.goal, t.results)}${cost !== null ? `, ${usd2(cost)} each` : ''}`;
  if (st === 'paused') return `Paused on day ${c.day}: ${tail}`;
  if (st === 'ended') return `Test over: ${tail}`;
  return `${dayText(c)}: ${tail}`;
}
/** the creative that won a test, once there is one */
export function winnerOf(s: State, c: Campaign): Standing | undefined {
  const st = standings(s, c).filter((x) => x.n.spend > 0);
  return st.find((x) => x.verdict === 'winning') ?? (isOver(c) ? st.find((x) => x.cost !== null && x.verdict !== 'weak') : undefined);
}
/** What the change of a day bought: the results the campaign has, next to what it would have had if every ad had
    kept the money it started with. Worked out by running the same days again without the change. */
export function changeBought(c: Campaign): { more: number; same: boolean } | null {
  const changed = c.log.some((e) => e.what === 'changed');
  if (!changed) return null;
  const flat: Campaign = { ...c, ads: c.ads.map((ad) => ({ ...ad, pay: ad.pay.filter((p) => p.daily > 0).slice(0, 1) })) };
  const now = totalOf(c), was = totalOf(flat);
  return { more: now.results - was.results, same: Math.abs(now.spend - was.spend) < was.spend * 0.06 };
}
/** what a finished test taught, as one line the organization can keep */
export function lessonOf(s: State, c: Campaign): string | null {
  const st = standings(s, c).filter((x) => x.n.spend > 0);
  const win = winnerOf(s, c);
  if (!win || win.cost === null) return null;
  const worst = [...st].reverse().find((x) => x.verdict === 'weak' && x.ad.id !== win.ad.id);
  const product = c.productId ? s.library.find((i) => i.id === c.productId)?.name : undefined;
  const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  return `Meta ads test${product ? ` for ${product}` : ''}, ${st.length} creatives: “${win.name}” won at ${usd2(win.cost)} a ${GOALS[c.goal].one} (${win.why}).${worst ? ` The weakest was “${worst.name}”: ${low(worst.why)}.` : ''}`;
}

/* ---------- the words that run with an ad ---------- */
const firstSentence = (x: string) => (x.match(/[^.!?]+[.!?]+/)?.[0] ?? x).trim();
/** AVA's first draft of an ad's text and headline, from the product it sells */
export function copyFor(product: LibraryItem | undefined, i: number, goal: AdGoal): { text: string; headline: string } {
  const p = product?.name ?? 'it';
  const about = product ? firstSentence(product.description) : '';
  const texts = [
    about || `See how ${p} works.`,
    `One week with ${p}, and the money talk gets shorter.`,
    `What changes in the first month with ${p}.`,
    `Set it up once. ${p} keeps track from there.`,
    `The question every parent hears: where did it go? ${p} shows it.`,
    `Before ${p} and after: the same week, twice.`,
    `${p}, in fifteen seconds.`,
  ];
  const heads = [`Meet ${p}`, `Start with ${p}`, 'See how it works', 'One minute to set up', `Try ${p}`, 'The same week, twice', `${p} in 15 seconds`];
  return { text: texts[i % texts.length], headline: goal === 'purchases' && i % 3 === 0 ? `Get ${p}` : heads[i % heads.length] };
}
export const plural2 = plural;
