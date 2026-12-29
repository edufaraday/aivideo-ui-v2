/* Ads: reading. What the ad account holds, what a campaign's settings say in words, where each one came from,
   what is worth knowing before a launch, and what the numbers mean once it runs.

   Nothing here changes anything (the changes are in actions.ts), so the conversation, the card under AVA's words,
   the review and the folder all say the same thing.

   AVA's rules, in one place:
   - "Best" among lead campaigns means the lowest cost per QUALIFIED lead when the CRM says which leads qualified.
     The cheapest lead is often the worst one.
   - A new campaign that starts from a reference copies everything, says what it changed, and keeps the words of
     the reference's best ad on every new creative, so the creative is the only thing being compared.
   - An ad is judged after it has spent twice what a result should cost. Weak: nothing by then, or twice the
     best ad's cost. Winning: three results or more at 25% under the campaign's average.
   - One change a day. Turning an ad off moves no money by hand: Meta gives its share to the others.
   - A budget is raised 20% at a time, once the ad set has left learning (about 50 results in a week).

   The ad account is a sample (account.ts). Results are worked out from the day, the money and how good each
   creative turns out to be (CampaignAd.q), the same way each time. */
import type { Connection, Library, LibraryItem, State } from '@/data/types';
import type {
  AccountAd, AccountAdSet, AccountCampaign, AdAccount, AdSetCfg, Attribution, Audience, Campaign, CampaignAd, CampaignCfg, Copy, CtaId, Destination, FieldKey, FormQuestion, From, Goal, LeadForm,
  Objective, Page, PlacementId, QuestionType, Ranked, Source, SpecialCategory, Stats, Where,
} from './types';

/* ---------- Meta's words ---------- */
export const OBJECTIVES: Record<Objective, { label: string; api: string; one: string; many: string }> = {
  leads: { label: 'Leads', api: 'OUTCOME_LEADS', one: 'lead', many: 'leads' },
  sales: { label: 'Sales', api: 'OUTCOME_SALES', one: 'purchase', many: 'purchases' },
  traffic: { label: 'Traffic', api: 'OUTCOME_TRAFFIC', one: 'visit', many: 'visits' },
  awareness: { label: 'Awareness', api: 'OUTCOME_AWARENESS', one: 'view', many: 'views' },
};
export const WHERES: Record<Where, string> = { form: 'Instant form', website: 'Website' };
export const GOALS: Record<Goal, { label: string; api: string }> = {
  leads: { label: 'Maximize number of leads', api: 'LEAD_GENERATION' },
  conversion_leads: { label: 'Maximize number of conversion leads', api: 'QUALITY_LEAD' },
  conversions: { label: 'Maximize number of conversions', api: 'OFFSITE_CONVERSIONS' },
  landing_page_views: { label: 'Maximize landing page views', api: 'LANDING_PAGE_VIEWS' },
  link_clicks: { label: 'Maximize link clicks', api: 'LINK_CLICKS' },
  thruplay: { label: 'Maximize ThruPlay views', api: 'THRUPLAY' },
};
export const CTAS: Record<CtaId, string> = {
  SIGN_UP: 'Sign up', LEARN_MORE: 'Learn more', GET_QUOTE: 'Get quote', APPLY_NOW: 'Apply now', SUBSCRIBE: 'Subscribe', DOWNLOAD: 'Download',
  SHOP_NOW: 'Shop now', BOOK_NOW: 'Book now', GET_OFFER: 'Get offer', CONTACT_US: 'Contact us',
};
/** the buttons Meta allows on an ad that opens an instant form */
export const FORM_CTAS: CtaId[] = ['SIGN_UP', 'LEARN_MORE', 'GET_QUOTE', 'APPLY_NOW', 'SUBSCRIBE', 'DOWNLOAD'];
export const SPECIALS: Record<SpecialCategory, { label: string; limits: string }> = {
  none: { label: 'None declared', limits: '' },
  financial: { label: 'Financial products and services', limits: 'No targeting by age, gender or ZIP code' },
  housing: { label: 'Housing', limits: 'No targeting by age, gender or ZIP code' },
  employment: { label: 'Employment', limits: 'No targeting by age, gender or ZIP code' },
  politics: { label: 'Social issues, elections or politics', limits: 'Needs an authorized advertiser and a disclaimer' },
};
export const PLACEMENTS: Record<PlacementId, { label: string; shape: 'reels' | 'stories' | 'feed' }> = {
  ig_reels: { label: 'Instagram Reels', shape: 'reels' }, ig_stories: { label: 'Instagram Stories', shape: 'stories' }, ig_feed: { label: 'Instagram Feed', shape: 'feed' },
  fb_reels: { label: 'Facebook Reels', shape: 'reels' }, fb_stories: { label: 'Facebook Stories', shape: 'stories' }, fb_feed: { label: 'Facebook Feed', shape: 'feed' },
};
export const ALL_PLACEMENTS = Object.keys(PLACEMENTS) as PlacementId[];
export const ATTRIBUTIONS: Record<Attribution, string> = { '7c1v': '7-day click, 1-day view', '7c': '7-day click', '1c': '1-day click' };
export const QUESTIONS: Record<QuestionType, { label: string; filled: boolean }> = {
  FULL_NAME: { label: 'Full name', filled: true }, FIRST_NAME: { label: 'First name', filled: true }, EMAIL: { label: 'Email', filled: true }, PHONE: { label: 'Phone number', filled: true },
  ZIP: { label: 'ZIP code', filled: true }, CITY: { label: 'City', filled: true }, COMPANY_NAME: { label: 'Company name', filled: true }, JOB_TITLE: { label: 'Job title', filled: true },
  CUSTOM: { label: 'Your own question', filled: false },
};
/** where Meta cuts text off: the primary text in Feed and in Reels, the headline, the description */
export const LIMITS = { primary: 125, reels: 72, headline: 40, feedHeadline: 27, description: 30 };
export const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Australia', 'Mexico', 'Spain', 'Germany', 'France', 'Brazil'];
export const CAPS = [100, 250, 500, 1000];
export const DEFAULT_CAP = 500;
export const MAX_ADS = 8;
/** what Meta's learning wants per ad set in a week */
export const LEARN = 50;
export const FROM: Record<From, string> = { reference: 'Copied', you: 'You', ava: 'AVA', account: 'Account' };

/* ---------- words and money ---------- */
export const usd = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
export const usd2 = (n: number): string => (n >= 100 ? usd(n) : `$${n.toFixed(2)}`);
export const pct = (x: number): string => `${Math.round(x * 100)}%`;
export const pct1 = (x: number): string => `${(x * 100).toFixed(1)}%`;
export const num = (n: number): string => Math.round(n).toLocaleString('en-US');
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
export const listOf = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const low = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
export const bare = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
export function monthName(offset = -1): string { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); return d.toLocaleString('en-US', { month: 'long' }); }
export const dateTag = (d = new Date()): string => d.toLocaleString('en-US', { month: 'short', day: 'numeric' });
export const dayName = (iso: string): string => new Date(`${iso}T12:00:00`).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export const resultsText = (o: Objective, n: number): string => `${num(n)} ${n === 1 ? OBJECTIVES[o].one : OBJECTIVES[o].many}`;

function rand(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/* ---------- the account ---------- */
export const accountOf = (s: State): AdAccount | undefined => s.adAccount;
export const metaOf = (s: State): Connection | undefined => (s.connections ?? []).find((c) => c.id === 'meta');
/** How far AVA takes a budget by itself, in total a day; 0 while it may only read. It bounds only what AVA
    changes on its own (“Manage it for me”): what a person launches, applies or types is their decision. */
export const capOf = (s: State): number => metaOf(s)?.manage?.cap ?? 0;
export const mayManage = (s: State): boolean => !!metaOf(s)?.manage;
export const accountCampaign = (s: State, id?: string | null): AccountCampaign | undefined => (id ? s.adAccount?.campaigns.find((c) => c.id === id) : undefined);
export const formOf = (s: State, id?: string | null): LeadForm | undefined => (id ? s.adAccount?.forms.find((f) => f.id === id) : undefined);
export const pageOf = (s: State, id?: string | null): Page | undefined => s.adAccount?.pages.find((p) => p.id === id) ?? s.adAccount?.pages[0];
export const audienceName = (s: State, id: string): string => s.adAccount?.audiences.find((a) => a.id === id)?.name ?? 'A saved audience';
export const formsOf = (s: State, pageId: string): LeadForm[] => (s.adAccount?.forms ?? []).filter((f) => f.pageId === pageId && f.status === 'active');

const ZERO: Stats = { spend: 0, shown: 0, clicks: 0, results: 0 };
const addStats = (a: Stats, b: Stats): Stats => ({ spend: a.spend + b.spend, shown: a.shown + b.shown, clicks: a.clicks + b.clicks, results: a.results + b.results, ...(a.qualified !== undefined && b.qualified !== undefined ? { qualified: a.qualified + b.qualified } : null) });
export const adsOfAccount = (c: AccountCampaign): AccountAd[] => c.adsets.flatMap((x) => x.ads);
/** a campaign's month: the last full one, or this one so far */
export function statsOf(c: AccountCampaign, period: 'last' | 'now' = 'last'): Stats {
  const all = adsOfAccount(c).map((a) => a[period]).filter((x) => x.spend > 0);
  return all.length ? all.slice(1).reduce(addStats, all[0]) : ZERO;
}
export const costOfStats = (t: Stats): number | null => (t.results > 0 ? t.spend / t.results : null);

export type Metric = 'quality' | 'cost' | 'volume';
/** closest to money first: the order that settles a tie between goals */
const GOAL_ORDER: Objective[] = ['sales', 'leads', 'traffic', 'awareness'];
export interface Ranking {
  ranked: Ranked[]; metric: Metric; label: string; objective?: Objective;
  /** no goal was named and the campaigns had several: only those of one goal were compared, the others were left out */
  narrowed?: { objective: Objective; others: Objective[] };
}
/** The campaigns of a month, best first. Leads are compared on what a qualified lead cost when the CRM tells. */
export function rankCampaigns(s: State, q: { objective?: Objective; productId?: string; period?: 'last' | 'now'; metric?: Metric }): Ranking {
  const acc = s.adAccount;
  if (!acc) return { ranked: [], metric: 'cost', label: '' };
  let pool = acc.campaigns.filter((c) => !q.objective || c.cfg.objective === q.objective);
  const same = q.productId ? pool.filter((c) => c.productId === q.productId) : [];
  if (same.length) pool = same;
  // What a result costs says nothing between campaigns with different goals: a view costs cents, a lead dollars.
  // When no goal was named, the campaigns compared are those of the goal most of the money went to.
  let narrowed: Ranking['narrowed'];
  if (!q.objective) {
    const spent = new Map<Objective, number>();
    pool.forEach((c) => { const v = statsOf(c, q.period ?? 'last').spend; if (v > 0) spent.set(c.cfg.objective, (spent.get(c.cfg.objective) ?? 0) + v); });
    if (spent.size > 1) {
      const goals = [...spent.entries()].sort((x, y) => y[1] - x[1] || GOAL_ORDER.indexOf(x[0]) - GOAL_ORDER.indexOf(y[0])).map(([o]) => o);
      narrowed = { objective: goals[0], others: goals.slice(1) };
      pool = pool.filter((c) => c.cfg.objective === goals[0]);
    }
  }
  const rows: Ranked[] = pool.map((c) => {
    const t = statsOf(c, q.period ?? 'last');
    return { id: c.id, name: c.cfg.name, spend: t.spend, results: t.results, cost: t.results ? t.spend / t.results : Infinity, qualified: t.qualified, rate: t.qualified !== undefined && t.results ? t.qualified / t.results : undefined, costQualified: t.qualified ? t.spend / t.qualified : undefined };
  }).filter((r) => r.spend > 0 && r.results > 0);
  const tells = !!acc.crm && rows.length > 0 && rows.every((r) => r.costQualified !== undefined);
  const metric: Metric = q.metric === 'quality' && !tells ? 'cost' : q.metric ?? (tells ? 'quality' : 'cost');
  rows.sort((a, b) => (metric === 'quality' ? (a.costQualified ?? Infinity) - (b.costQualified ?? Infinity) : metric === 'volume' ? b.results - a.results : a.cost - b.cost));
  const o = q.objective ?? (pool[0]?.cfg.objective ?? 'leads');
  const label = metric === 'quality' ? `cost per qualified ${OBJECTIVES[o].one}` : metric === 'volume' ? `number of ${OBJECTIVES[o].many}` : `cost per ${OBJECTIVES[o].one}`;
  return { ranked: rows, metric, label, objective: q.objective, narrowed };
}
/** the ad of a campaign that did best last month: by qualified results when they are known */
export function bestAdOf(c: AccountCampaign): AccountAd | undefined {
  const ads = adsOfAccount(c).filter((a) => a.last.results > 0);
  const score = (a: AccountAd) => (a.last.qualified ? a.last.spend / a.last.qualified : a.last.spend / a.last.results);
  return [...ads].sort((a, b) => score(a) - score(b))[0] ?? adsOfAccount(c)[0];
}
/** what one result should cost for a campaign: what its reference paid, else what the account usually pays */
const USUAL: Record<Objective, number> = { leads: 18, sales: 21, traffic: 1.4, awareness: 0.03 };
export function targetCost(s: State, c: Campaign): number {
  const ref = accountCampaign(s, c.target.kind === 'existing' ? c.target.campaignId : c.reference?.campaignId);
  const t = ref ? costOfStats(statsOf(ref, 'last')) ?? costOfStats(statsOf(ref, 'now')) : null;
  return t ?? USUAL[c.cfg.objective];
}
export const usualFor = (o: Objective): number => USUAL[o];

/* ---------- the folder ---------- */
/** a video in the Library, whoever put it there: made here, rendered from a project, or uploaded */
export const isVideo = (i: LibraryItem) => i.kind === 'file' && i.file?.type === 'video';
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
/** the campaign a folder runs: the one that is not over, else the last one */
export function campaignOf(s: State, libId?: string | null): Campaign | undefined {
  if (!libId) return undefined;
  const all = (s.campaigns ?? []).filter((c) => c.libraryId === libId);
  return all.find((c) => c.status !== 'ended') ?? all[all.length - 1];
}
export const folderOf = (s: State, c: Campaign): Library | undefined => s.libraries.find((l) => l.id === c.libraryId);
export const itemOf = (s: State, ad: CampaignAd): LibraryItem | undefined => s.library.find((i) => i.id === ad.itemId);
export const adName = (s: State, ad: CampaignAd): string => itemOf(s, ad)?.name ?? 'A creative that was deleted';
export const copyOfAd = (c: Campaign, ad: CampaignAd): Copy => ad.copy ?? c.copy;
export const perAd = (c: Campaign): boolean => c.ads.some((a) => !!a.copy);
/** the product a set of creatives sells: the one named by what was said, by the folder or by the videos */
export function productFor(s: State, lib: Library | undefined, items: LibraryItem[], said = ''): LibraryItem | undefined {
  const products = s.library.filter((i) => i.kind === 'product' && i.workspaceId === s.workspaceId);
  const hay = [said, lib?.name ?? '', lib?.description ?? '', ...items.map((i) => i.name)].map((x) => x.toLowerCase());
  for (const h of hay) {
    const hit = products.filter((p) => h.includes(p.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    if (hit) return hit;
  }
  return undefined;
}

/* ---------- settings in words ---------- */
export function audienceText(s: State, a: Audience, special: SpecialCategory = 'none'): string {
  const age = special !== 'none' && special !== 'politics' ? '18 and older' : a.ageMin <= 18 && a.ageMax >= 65 ? '18 and older' : a.ageMax >= 65 ? `${a.ageMin} and older` : `${a.ageMin} to ${a.ageMax}`;
  const who = a.gender === 'all' ? '' : a.gender === 'women' ? 'women' : 'men';
  const parts = [listOf(a.countries), [who, age].filter(Boolean).join(', ')];
  if (a.advantage) parts.push('Advantage+ audience'); else if (a.interests.length) parts.push(`interested in ${listOf(a.interests.map(low))}`);
  if (a.include.length) parts.push(`starting from ${listOf(a.include.map((id) => audienceName(s, id)))}`);
  if (a.exclude.length) parts.push(`not ${a.exclude.map((id) => audienceName(s, id)).join(' or ')}`);
  return parts.join(' · ');
}
export function placementsText(p: AdSetCfg['placements']): string {
  if (p === 'advantage') return 'Advantage+ placements';
  if (p.length === ALL_PLACEMENTS.length) return 'All six: Reels, Stories and Feed';
  const shapes = [...new Set(p.map((x) => PLACEMENTS[x].shape))];
  const both = (sh: string) => p.filter((x) => PLACEMENTS[x].shape === sh).length === 2;
  const names = (list: PlacementId[]) => listOf([...new Set(list.map((x) => PLACEMENTS[x].shape))].map((x) => x.charAt(0).toUpperCase() + x.slice(1)));
  if (shapes.every(both)) return `${names(p)} on Instagram and Facebook`;
  const ig = p.filter((x) => x.startsWith('ig')), fb = p.filter((x) => x.startsWith('fb'));
  if (!ig.length || !fb.length) return `${names(p)} on ${ig.length ? 'Instagram' : 'Facebook'}`;
  return listOf(p.map((x) => PLACEMENTS[x].label));
}
export function scheduleText(a: AdSetCfg): string {
  return `${a.start ? `Starts ${dayName(a.start)}` : 'Starts when you launch'}, ${a.end ? `ends ${dayName(a.end)}` : 'runs until you stop it'}`;
}
export const bidText = (c: CampaignCfg): string => (c.bid === 'cost' && c.bidAmount ? `Cost per result goal of ${usd2(c.bidAmount)}` : 'Highest volume');
export const questionLabel = (q: FormQuestion): string => (q.type === 'CUSTOM' ? q.label || 'Your own question' : QUESTIONS[q.type].label);
export function formLine(f: LeadForm): string {
  return `${f.kind === 'intent' ? 'Higher intent' : 'More volume'} · ${f.questions.length} ${plural(f.questions.length, 'question')} · ${f.isNew ? 'created when you launch' : `${num(f.leads)} leads so far`}`;
}
export function destinationText(s: State, d: Destination): string {
  if (d.kind === 'website') return bare(d.url);
  return formOf(s, d.formId)?.name ?? 'A form that was removed';
}
/** the address a tap opens, with the URL parameters as Meta will fill them */
export function fullUrl(url: string, tags: string, campaign: string, ad: string): string {
  if (!tags.trim()) return url;
  const filled = tags.replace(/\{\{campaign\.name\}\}/g, encodeURIComponent(campaign)).replace(/\{\{ad\.name\}\}/g, encodeURIComponent(ad)).replace(/\{\{adset\.name\}\}/g, 'ad-set').replace(/\{\{placement\}\}/g, 'Instagram_Reels');
  return `${url}${url.includes('?') ? '&' : '?'}${filled}`;
}

type Settings = Pick<Campaign, 'cfg' | 'adset' | 'copy' | 'destination' | 'urlTags' | 'enhance' | 'pageId'>;
/** every setting of a campaign as the words the review shows; the same function reads a reference, so two can be compared */
export function valuesOf(s: State, x: Settings): Record<Exclude<FieldKey, 'target' | 'name' | 'creatives'>, string> {
  const page = pageOf(s, x.pageId);
  const ds = s.adAccount?.dataset;
  return {
    objective: OBJECTIVES[x.cfg.objective].label,
    budget: `${usd(x.cfg.daily)} a day${x.cfg.budgetAt === 'campaign' ? '' : ', on the ad set'}`,
    bid: bidText(x.cfg),
    special: SPECIALS[x.cfg.special].label,
    where: WHERES[x.adset.where],
    goal: GOALS[x.adset.goal].label,
    audience: audienceText(s, x.adset.audience, x.cfg.special),
    placements: placementsText(x.adset.placements),
    schedule: scheduleText(x.adset),
    attribution: ATTRIBUTIONS[x.adset.attribution],
    delivery: x.adset.delivery === 'even' ? 'Evenly for the first 7 days, then Meta decides' : 'Meta decides',
    copy: x.copy.primary,
    cta: CTAS[x.copy.cta],
    identity: page ? page.name : 'Your Page',
    enhance: x.enhance ? 'On: Meta may adjust music, cropping and text' : 'Off: every ad runs exactly as previewed',
    destination: x.destination.kind === 'form' ? `Instant form: ${destinationText(s, x.destination)}` : destinationText(s, x.destination),
    tags: x.urlTags || 'None',
    event: x.adset.where === 'form' ? 'Someone submits the form' : `The ${x.adset.event ?? 'Lead'} event reaches ${ds?.name ?? 'the dataset'}`,
  };
}
/** a campaign of the account read as settings: its first ad set, its best ad's words and destination */
export function settingsOfAccount(c: AccountCampaign, adSetId?: string): Settings {
  const set = c.adsets.find((x) => x.id === adSetId) ?? c.adsets[0];
  const best = bestAdOf(c) ?? set.ads[0];
  return { cfg: c.cfg, adset: set.cfg, copy: best.copy, destination: best.destination, urlTags: c.urlTags, enhance: false, pageId: c.pageId };
}
export const LABELS: Record<FieldKey, string> = {
  target: 'Goes into', name: 'Campaign name', objective: 'Objective', budget: 'Budget', bid: 'Bid strategy', special: 'Special ad category',
  where: 'Conversion location', goal: 'Performance goal', audience: 'Audience', placements: 'Placements', schedule: 'Schedule', attribution: 'Attribution', delivery: 'Budget between the ads',
  creatives: 'Creatives', copy: 'Primary text', cta: 'Call to action', identity: 'Shown as', enhance: 'Advantage+ creative',
  destination: 'Destination', tags: 'URL parameters', event: 'Counted when',
};
export const referenceOf = (s: State, c: Campaign): AccountCampaign | undefined => accountCampaign(s, c.reference?.campaignId);
export const existingOf = (s: State, c: Campaign): { campaign: AccountCampaign; set: AccountAdSet } | undefined => {
  if (c.target.kind !== 'existing') return undefined;
  const campaign = accountCampaign(s, c.target.campaignId);
  const set = campaign?.adsets.find((x) => x.id === (c.target as { adSetId: string }).adSetId) ?? campaign?.adsets[0];
  return campaign && set ? { campaign, set } : undefined;
};

export interface Difference { key: FieldKey; label: string; was: string; now: string }
const COMPARED: Exclude<FieldKey, 'target' | 'name' | 'creatives'>[] = ['objective', 'budget', 'bid', 'special', 'where', 'goal', 'audience', 'placements', 'schedule', 'attribution', 'delivery', 'copy', 'cta', 'destination', 'tags'];
/** what a campaign does differently from the one it started from, apart from its name and its creatives */
export function differences(s: State, c: Campaign): Difference[] {
  const ref = referenceOf(s, c);
  if (!ref || c.target.kind === 'existing') return [];
  const was = valuesOf(s, settingsOfAccount(ref)), now = valuesOf(s, c);
  const out: Difference[] = COMPARED.filter((k) => was[k] !== now[k]).map((k) => ({ key: k, label: LABELS[k], was: was[k], now: now[k] }));
  if (perAd(c) && !out.some((d) => d.key === 'copy')) out.push({ key: 'copy', label: 'Primary text', was: was.copy, now: 'Written for each video' });
  return out;
}
/** "the same configuration as X, except the budget and the creatives" */
export function sameAs(s: State, c: Campaign): string {
  const ref = referenceOf(s, c);
  if (!ref) return '';
  const diff = differences(s, c).map((d) => low(d.label));
  return `Same configuration as ${ref.cfg.name}, except ${listOf([...diff, 'the creatives'])}`;
}

/* ---------- before the launch ---------- */
export interface Check { id: string; level: 'warn' | 'info' | 'ok'; text: string; fix?: { label: string; say: string } }
/** what this campaign should bring in a week, at what a result should cost */
export const weekly = (s: State, c: Campaign): number => (c.cfg.daily * 7) / targetCost(s, c);
const sameAudience = (a: Audience, b: Audience) => JSON.stringify({ ...a, interests: [] }) === JSON.stringify({ ...b, interests: [] });
/** What is worth knowing before this is launched: what a senior buyer would say looking over the plan. */
export function checksOf(s: State, c: Campaign): Check[] {
  const out: Check[] = [];
  const o = OBJECTIVES[c.cfg.objective];
  const ref = referenceOf(s, c);
  const ex = existingOf(s, c);
  const n = c.ads.length;
  if (!n) out.push({ id: 'empty', level: 'warn', text: 'There is no creative in it yet. Add at least one video from the folder.' });
  // Nothing said what the videos are for, and AVA chose what to copy: the words, the form and the audience are a guess.
  // (A real product would watch the videos; this prototype reads names.)
  if (c.productFrom === 'guess' && n) {
    const product = s.library.find((i) => i.id === c.productId);
    out.push({
      id: 'product', level: 'warn',
      text: ref && product ? `I could not tell from the folder what these videos advertise. The words, the form and the audience are the ones “${ref.cfg.name}” uses for ${product.name}. If they are for something else, say what.`
        : ref ? `I could not tell from the folder what these videos advertise. The words, the destination and the audience are the ones “${ref.cfg.name}” uses. If they do not fit, say what the videos are for.`
        : 'I could not tell from the folder what these videos advertise, so the words are general. Say what they are for and I write them for it.',
      fix: { label: 'They are for something else', say: 'These are for another product' },
    });
  }
  if (!mayManage(s)) out.push({ id: 'manage', level: 'info', text: 'So far AVA only reads this ad account. Launching lets it create this campaign; after that it changes nothing without your yes.' });
  if (ex) {
    // A campaign that is switched off delivers nothing, whatever is added to it. Launching into it is a
    // decision about the whole campaign, so it is said before anything else about the ads.
    const off = ex.campaign.status !== 'active';
    const has = ex.set.ads.length;
    if (off) out.push({ id: 'off', level: 'warn', text: `“${ex.campaign.cfg.name}” is paused. Launching adds the ${n} ${plural(n, 'ad')} and switches the whole campaign back on at ${usd(ex.campaign.cfg.daily)} a day, with the ${has} ${plural(has, 'ad')} it already has. “Create paused” adds ${n === 1 ? 'it' : 'them'} and leaves the campaign off.`, fix: { label: 'Make it a new campaign instead', say: 'Make it a new campaign instead' } });
    else out.push({ id: 'relearn', level: 'warn', text: `Adding ads to a running ad set is a significant edit: “${ex.set.cfg.name}” goes back into learning for a few days, and results usually swing while it does.` });
    out.push({ id: 'shared', level: 'info', text: off
      ? `The budget does not change: once the campaign runs, the ${plural(n, 'new ad')} ${n === 1 ? 'shares' : 'share'} its ${usd(ex.campaign.cfg.daily)} a day with the ${has} it already has.`
      : `The budget does not change: the ${plural(n, 'new ad')} ${n === 1 ? 'shares' : 'share'} the campaign’s ${usd(ex.campaign.cfg.daily)} a day with the ${ex.set.ads.filter((a) => a.status === 'active').length} that run now.` });
  } else if (ref && ref.status === 'active' && sameAudience(ref.adsets[0].cfg.audience, c.adset.audience)) {
    out.push({ id: 'overlap', level: 'warn', text: `“${ref.cfg.name}” is still running at ${usd(ref.cfg.daily)} a day for the same audience. The two campaigns will bid for the same people.`, fix: { label: 'Add the ads to that campaign instead', say: `Add them to ${ref.cfg.name} instead` } });
  }
  if (!ex) {
    const wk = weekly(s, c);
    const cost = targetCost(s, c);
    if (wk >= LEARN) out.push({ id: 'learn', level: 'ok', text: `At about ${usd2(cost)} a ${o.one}, ${usd(c.cfg.daily)} a day is about ${num(wk)} ${o.many} a week: enough for the ad set to leave learning (Meta wants about ${LEARN}).` });
    else out.push({ id: 'learn', level: 'warn', text: `At about ${usd2(cost)} a ${o.one}, ${usd(c.cfg.daily)} a day is about ${num(wk)} ${o.many} a week. Meta’s learning wants about ${LEARN}, so results will swing more and cost more until it gets there.`, fix: { label: `Make it ${usd(Math.ceil((LEARN * cost) / 7 / 10) * 10)} a day`, say: `Make the budget ${usd(Math.ceil((LEARN * cost) / 7 / 10) * 10)} a day` } });
  }
  if (c.adset.delivery === 'even' && n > 5) out.push({ id: 'even', level: 'warn', text: `An even test compares up to five ads at a time, and there are ${n}. Meta decides the split for the rest.` });
  if (c.adset.delivery === 'meta' && n > 1 && !ex) out.push({ id: 'split', level: 'info', text: `Meta will put most of the budget on the one or two ads it expects to do best, usually within two days.${ref && settingsOfAccount(ref).adset.delivery === 'meta' ? ' That is how the reference ran.' : ''}`, fix: { label: 'Test them evenly for 7 days', say: 'Test them evenly for the first 7 days' } });
  const texts = perAd(c) ? c.ads.map((a) => copyOfAd(c, a)) : [c.copy];
  const long = texts.filter((t) => t.primary.length > LIMITS.primary).length;
  if (long) out.push({ id: 'long', level: 'warn', text: `${perAd(c) ? `${long} of the primary texts ${long === 1 ? 'is' : 'are'}` : 'The primary text is'} over ${LIMITS.primary} characters. Feed cuts it there with “See more”, and Reels shows about ${LIMITS.reels}.`, fix: { label: 'Shorten it', say: 'Shorten the primary text' } });
  if (texts.some((t) => t.headline.length > LIMITS.headline)) out.push({ id: 'head', level: 'warn', text: `A headline over ${LIMITS.headline} characters is cut off in Feed.` });
  if (c.destination.kind === 'form') {
    const f = formOf(s, c.destination.formId);
    if (!f) out.push({ id: 'form', level: 'warn', text: 'The form it pointed to is gone. Choose a form or let me write one.', fix: { label: 'Write a new form', say: 'Create a new form' } });
    else if (f.status === 'archived') out.push({ id: 'form', level: 'warn', text: `“${f.name}” is archived on the Page. An ad cannot use an archived form.`, fix: { label: 'Write a new form', say: 'Create a new form' } });
    if (!FORM_CTAS.includes(c.copy.cta)) out.push({ id: 'cta', level: 'warn', text: `“${CTAS[c.copy.cta]}” cannot open an instant form. Meta allows ${listOf(FORM_CTAS.map((x) => `“${CTAS[x]}”`))}.`, fix: { label: 'Use “Sign up”', say: 'Use Sign up as the button' } });
    if (f && s.adAccount?.crm) out.push({ id: 'crm', level: 'ok', text: `Each lead reaches ${s.adAccount.crm.name} within a minute, with the ad and the form it came from.` });
    else if (f) out.push({ id: 'crm', level: 'warn', text: 'No CRM is connected. Leads stay on Meta for 90 days; I can export them, and speed matters: a lead called in the first minutes answers far more often.' });
  } else {
    const ev = s.adAccount?.dataset.events.find((e) => e.name === (c.adset.event ?? 'Lead'));
    if (!ev) out.push({ id: 'event', level: 'warn', text: `The dataset has never received a ${c.adset.event ?? 'Lead'} event, so Meta would have nothing to count or to learn from.` });
    else out.push({ id: 'event', level: 'ok', text: `${s.adAccount!.dataset.name} received the ${ev.name} event ${ev.last}${s.adAccount!.dataset.capi ? ', from the browser and from your server' : ''}.` });
  }
  if (c.cfg.special !== 'none') out.push({ id: 'special', level: 'info', text: `Declared as ${low(SPECIALS[c.cfg.special].label)}. ${SPECIALS[c.cfg.special].limits}.` });
  const order = { warn: 0, info: 1, ok: 2 } as const;
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/* ---------- AVA's own words for an ad ---------- */
const firstSentence = (x: string) => (x.match(/[^.!?]+[.!?]+/)?.[0] ?? x).trim();
const CARD_LINES: [string, string][] = [
  ['One rule for pocket money: it lives on a card, and you both see where it goes.', 'One rule, one card'],
  ['You set the weekly limit. They learn what a week costs.', 'You set the limit'],
  ['A month from now, the allowance talk is a two minute look at the app.', 'One month from now'],
  ['Every purchase shows up the moment it happens. That is the whole trick.', 'See every purchase'],
  ['Three things a first card should do: set a limit, show every purchase, build a habit.', 'What a first card does'],
  ['Their first debit card, with you in the loop.', 'A first card, done right'],
];
/** AVA's draft for one creative: a line about what the video shows, in the product's terms */
export function writeCopy(product: LibraryItem | undefined, i: number, base: Copy): Copy {
  const p = product?.name ?? 'it';
  if (product && /card/i.test(product.name)) { const [primary, headline] = CARD_LINES[i % CARD_LINES.length]; return { ...base, primary, headline }; }
  const about = product ? firstSentence(product.description) : '';
  const texts = [about || `See how ${p} works.`, `One week with ${p}, and the money talk gets shorter.`, `What changes in the first month with ${p}.`, `Set it up once. ${p} keeps track from there.`, `Before ${p} and after: the same week, twice.`, `${p}, in fifteen seconds.`];
  const heads = [`Meet ${p}`, `Start with ${p}`, 'See how it works', 'One minute to set up', 'The same week, twice', `${p} in 15 seconds`];
  return { ...base, primary: texts[i % texts.length], headline: heads[i % heads.length] };
}
/** the same thought in fewer characters: whole sentences while they fit, else whole words */
export function shorten(text: string, max = LIMITS.reels): string {
  if (text.length <= max) return text;
  const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [text];
  let out = '';
  for (const x of sentences) { if ((out + x).trim().length > max) break; out += x; }
  if (out.trim()) return out.trim();
  const words = text.split(/\s+/);
  let cut = '';
  for (const w of words) { if (`${cut} ${w}`.trim().length > max - 1) break; cut = `${cut} ${w}`.trim(); }
  return `${cut.replace(/[,:;]$/, '')}.`;
}

/* ---------- money over the days ---------- */
const CPM = 11.5;
/** DEMO ONLY. A launch needs something to find, so the sample account deals each creative one of these, best
    first: how many watch past three seconds, to the end, tap, do the thing, and turn out to be worth a call. */
const PROFILES: CampaignAd['q'][] = [
  { hook: 0.44, hold: 0.27, ctr: 0.0172, cvr: 0.057, qual: 0.46 },
  { hook: 0.38, hold: 0.22, ctr: 0.0142, cvr: 0.052, qual: 0.41 },
  { hook: 0.33, hold: 0.19, ctr: 0.0124, cvr: 0.048, qual: 0.36 },
  { hook: 0.31, hold: 0.17, ctr: 0.0112, cvr: 0.046, qual: 0.33 },
  { hook: 0.29, hold: 0.15, ctr: 0.0102, cvr: 0.043, qual: 0.3 },
  { hook: 0.2, hold: 0.1, ctr: 0.0078, cvr: 0.034, qual: 0.2 },
  { hook: 0.36, hold: 0.07, ctr: 0.0048, cvr: 0.019, qual: 0.12 },
];
const DEAL: Record<number, number[]> = { 1: [0], 2: [0, 5], 3: [0, 2, 6], 4: [0, 2, 5, 6], 5: [0, 1, 2, 5, 6], 6: [0, 1, 2, 3, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6], 8: [0, 1, 2, 3, 4, 4, 5, 6] };
export const SEEDED_QUALITY = PROFILES;
function nudge(q: CampaignAd['q'], seed: string, by = 0.05): CampaignAd['q'] {
  const k = (x: string) => 1 + (rand(`${seed}:${x}`) - 0.5) * 2 * by;
  return { hook: q.hook * k('h'), hold: q.hold * k('o'), ctr: q.ctr * k('c'), cvr: q.cvr * k('v'), qual: q.qual * k('q') };
}
/** how good each of n creatives turns out to be, dealt by the campaign's own seed */
export function dealQuality(seed: string, n: number): CampaignAd['q'][] {
  const order = [...(DEAL[Math.max(1, Math.min(MAX_ADS, n))] ?? DEAL[MAX_ADS])];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand(`${seed}:deal:${i}`) * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return order.map((p, i) => nudge(PROFILES[p], `${seed}:${i}`));
}

/** the day the campaign was launched (results begin the day after) */
export const startOf = (c: Campaign): number => [...c.log].reverse().find((e) => e.what === 'launched')?.day ?? 0;
export const isOn = (ad: CampaignAd, day: number): boolean => { let v = false; for (const p of ad.on) if (p.from <= day) v = p.on; return v; };
export const budgetAt = (c: Campaign, day: number): number => { let v = 0; for (const p of c.budget) if (p.from <= day) v = p.daily; return v; };
/** the money per day as things stand (what tomorrow spends) */
export const dailyNow = (c: Campaign): number => budgetAt(c, c.day + 1);
export const adsOn = (c: Campaign, day = c.day + 1): CampaignAd[] => c.ads.filter((a) => isOn(a, day));
const WEIGHTS = [0.42, 0.25, 0.15, 0.09, 0.05, 0.02, 0.01, 0.01];
/** an ad's part of a day's budget. An even test shares it equally for seven days; otherwise Meta explores for
    two days and then leans on what it expects to work. */
export function shareOf(c: Campaign, ad: CampaignAd, day: number): number {
  const on = c.ads.filter((a) => isOn(a, day));
  if (!on.includes(ad)) return 0;
  const even = 1 / on.length;
  const since = day - startOf(c);
  if (c.adset.delivery === 'even' && since <= 7) return even;
  const ranked = [...on].sort((a, b) => b.q.ctr * b.q.cvr - a.q.ctr * a.q.cvr);
  const w = ranked.map((_, i) => WEIGHTS[Math.min(i, WEIGHTS.length - 1)]);
  const total = w.reduce((a, b) => a + b, 0);
  const lean = w[ranked.indexOf(ad)] / total;
  const explore = c.adset.delivery === 'even' ? 0 : since <= 1 ? 0.7 : since === 2 ? 0.35 : 0;
  return explore * even + (1 - explore) * lean;
}

export interface Numbers { spend: number; shown: number; watched: number; held: number; clicks: number; results: number; qualified: number }
const NO: Numbers = { spend: 0, shown: 0, watched: 0, held: 0, clicks: 0, results: 0, qualified: 0 };
const sum = (a: Numbers, b: Numbers): Numbers => ({ spend: a.spend + b.spend, shown: a.shown + b.shown, watched: a.watched + b.watched, held: a.held + b.held, clicks: a.clicks + b.clicks, results: a.results + b.results, qualified: a.qualified + b.qualified });
/** what an ad has done from one day to another. A lead takes two days to be marked qualified in the CRM. */
export function numbersOf(s: State, c: Campaign, ad: CampaignAd, upTo = c.day, from = 1): Numbers {
  const k = USUAL.leads / targetCost(s, c);
  const part = c.target.kind === 'existing' ? 0.45 : 1;
  let spend = 0, shown = 0, clicks = 0, expect = 0, expectQ = 0;
  for (let d = Math.max(1, from); d <= upTo; d++) {
    const b = budgetAt(c, d) * shareOf(c, ad, d) * part;
    if (b <= 0) continue;
    const r = (x: string) => rand(`${c.id}:${ad.id}:${d}:${x}`);
    const sp = b * (0.93 + 0.07 * r('s'));
    const im = (sp / (CPM * (0.9 + 0.2 * r('m')))) * 1000;
    const cl = im * ad.q.ctr * (0.85 + 0.3 * r('c'));
    const res = cl * ad.q.cvr * k;
    spend += sp; shown += im; clicks += cl; expect += res;
    if (d <= c.day - 2) expectQ += res * ad.q.qual;
  }
  const results = Math.floor(expect + 0.5);
  return { spend, shown, watched: shown * ad.q.hook, held: shown * ad.q.hold, clicks, results, qualified: Math.min(results, Math.floor(expectQ + 0.5)) };
}
export const totalOf = (s: State, c: Campaign, upTo = c.day, from = 1): Numbers => c.ads.reduce((a, ad) => sum(a, numbersOf(s, c, ad, upTo, from)), NO);
export const costOf = (n: Numbers): number | null => (n.results > 0 ? n.spend / n.results : null);
/** whether the CRM tells which leads qualified, for this campaign */
export const tellsQuality = (s: State, c: Campaign): boolean => c.cfg.objective === 'leads' && !!s.adAccount?.crm;
/** results in the last seven days, against the fifty Meta's learning wants */
export function learningOf(s: State, c: Campaign): { got: number; done: boolean } {
  const got = totalOf(s, c, c.day, Math.max(1, c.day - 6)).results;
  return { got, done: got >= LEARN };
}

/* ---------- what the numbers mean ---------- */
export type Verdict = 'winning' | 'average' | 'early' | 'weak' | 'waiting' | 'review';
export const VERDICT: Record<Verdict, string> = { winning: 'Winning', average: 'Average', early: 'Too early', weak: 'Weak', waiting: 'Not launched', review: 'In review' };
export interface Standing {
  ad: CampaignAd; name: string; n: Numbers;
  cost: number | null;
  verdict: Verdict;
  /** it ran and was switched off */
  off: boolean;
  why: string;
  /** its part of today's budget */
  share: number;
  hook: number; hold: number; ctr: number;
}
export function standings(s: State, c: Campaign): Standing[] {
  const enough = 2 * targetCost(s, c);
  const rows = c.ads.map((ad) => ({ ad, n: numbersOf(s, c, ad) }));
  const ran = rows.filter((r) => r.n.spend > 0);
  const all = ran.reduce((a, r) => sum(a, r.n), NO);
  const avg = costOf(all);
  const best = Math.min(...ran.map((r) => costOf(r.n) ?? Infinity));
  const mean = (f: (q: CampaignAd['q']) => number) => (ran.length ? ran.reduce((a, r) => a + f(r.ad.q), 0) / ran.length : 0);
  const mHook = mean((q) => q.hook), mHold = mean((q) => q.hold), mCtr = mean((q) => q.ctr);
  const out = rows.map(({ ad, n }): Standing => {
    const cost = costOf(n);
    const started = ad.on.length > 0;
    const off = started && !isOn(ad, c.day + 1);
    let verdict: Verdict;
    if (!started) verdict = 'waiting';
    else if (n.spend <= 0) verdict = 'review';
    else if (n.results === 0 && n.spend >= enough) verdict = 'weak';
    else if (cost !== null && n.spend >= enough && Number.isFinite(best) && cost >= 2 * best) verdict = 'weak';
    else if (cost !== null && n.results >= 3 && avg !== null && cost <= 0.75 * avg) verdict = 'winning';
    else if (n.spend < enough) verdict = 'early';
    else verdict = 'average';
    const { hook, hold, ctr } = ad.q;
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
    return { ad, name: adName(s, ad), n, cost, verdict, off, why, share: budgetAt(c, c.day) > 0 ? shareOf(c, ad, c.day) : 0, hook, hold, ctr };
  });
  const rank: Record<Verdict, number> = { winning: 0, average: 1, early: 1, weak: 2, review: 3, waiting: 4 };
  return out.map((x, i) => ({ x, i })).sort((a, b) => {
    const ra = rank[a.x.verdict], rb = rank[b.x.verdict];
    if (ra !== rb) return ra - rb;
    if (ra >= 3) return a.i - b.i;
    return (a.x.cost ?? Infinity) - (b.x.cost ?? Infinity) || b.x.n.spend - a.x.n.spend || a.i - b.i;
  }).map((r) => r.x);
}

/* ---------- what follows from them ---------- */
/** `over`: a raise past what AVA takes a budget to by itself. It is proposed like any other and waits for a yes. */
export type Proposal = { kind: 'stop'; stop: string[]; all?: boolean; text: string } | { kind: 'raise'; to: number; over?: boolean; text: string };
/** The one change to decide today, or why there is none. */
export function propose(s: State, c: Campaign): { p?: Proposal; wait?: string } {
  if (c.status !== 'live') return {};
  const first = startOf(c);
  if (c.day <= first) return { wait: 'Meta is reviewing the ads. They usually start within a day.' };
  const last = [...c.log].reverse().find((e) => e.what === 'changed' || e.what === 'undone' || e.what === 'budget');
  if (last && last.what !== 'undone' && c.day - last.day < 2 && last.day >= first) return { wait: `I changed it on day ${last.day - first}. I am leaving it alone for two days: every edit sets Meta’s learning back, and the change has to show first.` };
  const o = OBJECTIVES[c.cfg.objective];
  const st = standings(s, c).filter((x) => !x.off && x.n.spend > 0);
  const weak = st.filter((x) => x.verdict === 'weak');
  const winners = st.filter((x) => x.verdict === 'winning');
  const target = targetCost(s, c);
  const daily = dailyNow(c);
  if (weak.length) {
    const names = listOf(weak.map((x) => `“${x.name}”`));
    const spent = weak.reduce((a, x) => a + x.n.spend, 0), got = weak.reduce((a, x) => a + x.n.results, 0);
    if (weak.length === st.length) return { p: { kind: 'stop', stop: weak.map((x) => x.ad.id), all: true, text: `Pause the campaign. Every ad has spent enough to be judged and none is working, so more days would only cost more.` } };
    const rest = st.length - weak.length;
    return { p: { kind: 'stop', stop: weak.map((x) => x.ad.id), text: `Turn off ${names}. ${weak.length === 1 ? 'It has' : 'Together they have'} spent ${usd(spent)} for ${got ? resultsText(c.cfg.objective, got) : `no ${o.one}`}. Meta gives ${weak.length === 1 ? 'its' : 'their'} share to the other ${rest === 1 ? 'ad' : rest}; the budget stays ${usd(daily)} a day.` } };
  }
  if (st.every((x) => x.verdict === 'early' || x.verdict === 'review')) return { wait: `Too early to change anything: no ad has spent the ${usd(2 * target)} it takes to judge one.` };
  const t = totalOf(s, c), cost = costOf(t);
  const learn = learningOf(s, c);
  const lastRaise = [...c.log].reverse().find((e) => e.what === 'budget');
  if (c.target.kind === 'new' && learn.done && cost !== null && cost <= target * 1.05 && (!lastRaise || c.day - lastRaise.day >= 3)) {
    const to = Math.round((daily * 1.2) / 5) * 5;
    const cap = capOf(s);
    const over = cap > 0 && to > cap;
    return { p: { kind: 'raise', to, ...(over ? { over } : null), text: `Raise the budget from ${usd(daily)} to ${usd(to)} a day. The ad set has left learning (${learn.got} ${o.many} in 7 days) and a ${o.one} costs ${usd2(cost)}, against ${usd2(target)} for the reference. 20% is a step small enough not to send it back into learning.${over && c.auto ? ` It is above the ${usd(cap)} a day I go to by myself, so this one waits for your yes.` : ''}` } };
  }
  if (!learn.done) return { wait: `Nothing to change today. The ad set is still learning: ${learn.got} of about ${LEARN} ${o.many} in the last 7 days.${winners.length ? ` ${listOf(winners.map((x) => `“${x.name}”`))} ${winners.length === 1 ? 'is' : 'are'} ahead.` : ''}` };
  return { wait: winners.length ? `${listOf(winners.map((x) => `“${x.name}”`))} ${winners.length === 1 ? 'is' : 'are'} ahead and nothing is failing, so there is nothing to turn off.` : 'Nothing to change today: no ad is failing, and none is clearly ahead.' };
}

/* ---------- a campaign in words ---------- */
export type CampaignState = 'draft' | 'review' | 'live' | 'paused' | 'ended';
export function stateOf(c: Campaign): CampaignState {
  if (c.status === 'draft') return 'draft';
  if (c.status === 'paused') return 'paused';
  if (c.status === 'ended') return 'ended';
  return c.day <= startOf(c) ? 'review' : 'live';
}
export const dayText = (c: Campaign): string => `Day ${Math.max(0, c.day - startOf(c))}`;
export const STATE: Record<CampaignState, string> = { draft: 'Not launched', review: 'In review', live: 'Active', paused: 'Paused', ended: 'Ended' };
/** the campaign's name as Meta has it: the one it joined, or its own */
export const nameOf = (s: State, c: Campaign): string => existingOf(s, c)?.campaign.cfg.name ?? c.cfg.name;
/** one line for a place with little room: the folder's pill, a card that was replaced */
export function summaryOf(s: State, c: Campaign): string {
  const st = stateOf(c);
  const n = c.ads.length;
  if (st === 'draft') return `Ready to review: ${n} ${plural(n, 'ad')}, ${c.target.kind === 'existing' ? `into ${nameOf(s, c)}` : `${usd(c.cfg.daily)} a day`}`;
  if (st === 'review') return 'Launched. Meta is reviewing the ads';
  const t = totalOf(s, c), cost = costOf(t);
  if (st === 'paused' && t.spend <= 0) return 'Created on Meta, switched off';
  const tail = `${usd(t.spend)} spent, ${resultsText(c.cfg.objective, t.results)}${cost !== null ? `, ${usd2(cost)} each` : ''}`;
  if (st === 'paused') return `Paused on day ${c.day - startOf(c)}: ${tail}`;
  if (st === 'ended') return `Ended: ${tail}`;
  return `${dayText(c)}: ${tail}`;
}
export function winnerOf(s: State, c: Campaign): Standing | undefined {
  return standings(s, c).filter((x) => x.n.spend > 0).find((x) => x.verdict === 'winning');
}
/** what a campaign taught, as one line the organization can keep */
export function lessonOf(s: State, c: Campaign): string | null {
  const st = standings(s, c).filter((x) => x.n.spend > 0);
  const win = winnerOf(s, c);
  if (!win || win.cost === null) return null;
  const worst = [...st].reverse().find((x) => x.verdict === 'weak' && x.ad.id !== win.ad.id);
  const product = c.productId ? s.library.find((i) => i.id === c.productId)?.name : undefined;
  return `Meta ads${product ? ` for ${product}` : ''}, ${st.length} creatives: “${win.name}” did best at ${usd2(win.cost)} a ${OBJECTIVES[c.cfg.objective].one} (${low(win.why)}).${worst ? ` The weakest was “${worst.name}”: ${low(worst.why)}.` : ''}`;
}
