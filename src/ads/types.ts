/* Ads: the shapes.

   Two kinds of thing. The ad account is what exists on Meta: campaigns with their ad sets and ads, the lead
   forms of a Page, the dataset that counts conversions, the saved audiences. AVA reads it. A Campaign is what
   was prepared or launched from here: it belongs to a Library folder and to the conversation it is run from,
   and it carries the same settings Meta asks for, each with a note of where it came from.

   The words follow Meta's own (campaign, ad set, ad, performance goal, instant form), because a person who
   runs ads thinks in them and has to be able to check each one. */

export type Objective = 'leads' | 'sales' | 'traffic' | 'awareness';
/** where the result happens: on a form inside the ad, or on the website */
export type Where = 'form' | 'website';
export type Goal = 'leads' | 'conversion_leads' | 'conversions' | 'landing_page_views' | 'link_clicks' | 'thruplay';
export type CtaId = 'SIGN_UP' | 'LEARN_MORE' | 'GET_QUOTE' | 'APPLY_NOW' | 'SUBSCRIBE' | 'DOWNLOAD' | 'SHOP_NOW' | 'BOOK_NOW' | 'GET_OFFER' | 'CONTACT_US';
export type SpecialCategory = 'none' | 'financial' | 'housing' | 'employment' | 'politics';
export type PlacementId = 'ig_reels' | 'ig_stories' | 'ig_feed' | 'fb_reels' | 'fb_stories' | 'fb_feed';
export type Attribution = '7c1v' | '7c' | '1c';

export interface Audience {
  countries: string[];
  ageMin: number;
  /** 65 means 65 and older */
  ageMax: number;
  gender: 'all' | 'women' | 'men';
  /** Advantage+ audience: Meta may look beyond the suggestions; the countries and the exclusions still hold */
  advantage: boolean;
  /** saved audiences to start from, and to keep out, by id */
  include: string[];
  exclude: string[];
  interests: string[];
}

export interface CampaignCfg {
  name: string;
  objective: Objective;
  special: SpecialCategory;
  /** the budget is the campaign's (Meta moves it between ad sets) or each ad set's own */
  budgetAt: 'campaign' | 'adset';
  daily: number;
  /** highest volume, or a cost per result to hold */
  bid: 'volume' | 'cost';
  bidAmount?: number;
}

export interface AdSetCfg {
  name: string;
  where: Where;
  goal: Goal;
  audience: Audience;
  placements: PlacementId[] | 'advantage';
  attribution: Attribution;
  /** a website conversion is counted by an event of the dataset */
  event?: string;
  /** a day (YYYY-MM-DD); without one it starts with the launch and runs until it is stopped */
  start?: string;
  end?: string;
  /** how the budget is shared between the ads at first: Meta decides, or evenly for seven days */
  delivery: 'meta' | 'even';
}

export interface Copy {
  primary: string;
  headline: string;
  description: string;
  cta: CtaId;
}
export type Destination = { kind: 'form'; formId: string } | { kind: 'website'; url: string };

/* ---------- lead forms ---------- */
export type QuestionType = 'FULL_NAME' | 'FIRST_NAME' | 'EMAIL' | 'PHONE' | 'ZIP' | 'CITY' | 'COMPANY_NAME' | 'JOB_TITLE' | 'CUSTOM';
export interface FormQuestion { id: string; type: QuestionType; label?: string; options?: string[] }
export interface LeadForm {
  id: string;
  pageId: string;
  name: string;
  /** more volume: submit in two taps. Higher intent: a review step before it is sent */
  kind: 'volume' | 'intent';
  status: 'active' | 'archived';
  locale: string;
  /** the first screen, when it has one */
  intro?: { headline: string; lines: string[] };
  questions: FormQuestion[];
  privacy: { url: string; text: string };
  thanks: { headline: string; body: string; button: 'VIEW_WEBSITE' | 'DOWNLOAD' | 'CALL_BUSINESS' | 'NONE'; label: string; url?: string };
  createdAt: string;
  /** leads it has collected, and the ads that use it */
  leads: number;
  usedBy: number;
  /** written here and not on the Page yet: it is created with the launch */
  isNew?: boolean;
  /** the form it was copied from */
  copyOf?: string;
}

/* ---------- the ad account ---------- */
export interface Page { id: string; name: string; instagram: string; productId?: string }
export interface Dataset { id: string; name: string; events: { name: string; last: string; week: number }[]; capi: boolean; match: number }
export interface SavedAudience { id: string; name: string; size: number }
export interface Stats { spend: number; shown: number; clicks: number; results: number; qualified?: number }
export interface AccountAd {
  id: string;
  name: string;
  copy: Copy;
  destination: Destination;
  thumb: string;
  video?: string;
  /** the post it runs as: an ad can be reused by it, with its likes and comments */
  postId: string;
  status: 'active' | 'paused';
  /** last full month, and this month so far */
  last: Stats;
  now: Stats;
}
export interface AccountAdSet { id: string; cfg: AdSetCfg; ads: AccountAd[]; status: 'active' | 'paused'; learning: 'learning' | 'active' | 'limited' }
export interface AccountCampaign {
  id: string;
  cfg: CampaignCfg;
  pageId: string;
  productId?: string;
  urlTags: string;
  adsets: AccountAdSet[];
  status: 'active' | 'paused' | 'ended';
  createdAt: string;
}
export interface AdAccount {
  id: string;
  name: string;
  currency: 'USD';
  timezone: string;
  pages: Page[];
  dataset: Dataset;
  audiences: SavedAudience[];
  forms: LeadForm[];
  campaigns: AccountCampaign[];
  /** the URL parameters the account's ads carry */
  urlTags: string;
  /** where leads are sent, and the stage that counts as a qualified lead */
  crm?: { name: string; stage: string };
}

/* ---------- a campaign prepared or run from here ---------- */
export type From = 'reference' | 'you' | 'ava' | 'account';
/** where a setting came from; `why` is AVA's reason, or what the reference had */
export interface Source { from: From; why?: string }
export type FieldKey =
  | 'target' | 'name' | 'objective' | 'budget' | 'bid' | 'special'
  | 'where' | 'goal' | 'audience' | 'placements' | 'schedule' | 'attribution' | 'delivery'
  | 'creatives' | 'copy' | 'cta' | 'identity' | 'enhance'
  | 'destination' | 'tags' | 'event';

export interface CampaignAd {
  id: string; // ad_…
  /** the video in the folder that it shows */
  itemId: string;
  /** its own words; without them it runs with the campaign's */
  copy?: Copy;
  /** whether it runs, by the day each state began; empty until it is launched */
  on: { from: number; on: boolean }[];
  /** DEMO ONLY: how it turns out to do, which is what the sample account answers with */
  q: { hook: number; hold: number; ctr: number; cvr: number; qual: number };
}
export interface CampaignEvent {
  day: number; at: string; by: string;
  what: 'launched' | 'changed' | 'paused' | 'resumed' | 'ended' | 'undone' | 'budget';
  text: string;
}
/** one campaign of the comparison that found the reference */
export interface Ranked { id: string; name: string; spend: number; results: number; cost: number; qualified?: number; rate?: number; costQualified?: number }
export interface Campaign {
  id: string; // cmp_…
  workspaceId: string;
  /** the folder its creatives are in, and the conversation it is run from */
  libraryId: string;
  talkId?: string;
  by: string;
  createdAt: string;
  accountId: string;
  pageId: string;
  productId?: string;
  /** how the product was found: said by the person, read from the folder or its videos, taken from the campaign the
      person chose to copy, or guessed (nothing said it, and AVA chose what to copy) */
  productFrom?: 'you' | 'folder' | 'reference' | 'guess';
  /** where the ads go: a new campaign, or one that exists (one of its ad sets, or a new ad set in it) */
  target: { kind: 'new' } | { kind: 'existing'; campaignId: string; adSetId: string };
  /** the campaign whose configuration this one started from, how it was found, and what it was compared with */
  /** `others`: goals left out of the comparison, when the person named none and the account runs several */
  reference?: { campaignId: string; how: string; metric?: string; ranked?: Ranked[]; others?: Objective[] };
  cfg: CampaignCfg;
  adset: AdSetCfg;
  /** the words every ad runs with, unless an ad has its own */
  copy: Copy;
  destination: Destination;
  urlTags: string;
  /** Meta may adjust the creative (music, cropping, text) per viewer */
  enhance: boolean;
  sources: Partial<Record<FieldKey, Source>>;
  ads: CampaignAd[];
  status: 'draft' | 'live' | 'paused' | 'ended';
  /** created on Meta and left switched off */
  createdPaused?: boolean;
  launchedAt?: string;
  /** DEMO ONLY: how many days of results there are. The sample control moves it. */
  day: number;
  /** the money per day, by the day each amount began */
  budget: { from: number; daily: number }[];
  log: CampaignEvent[];
  /** AVA makes each day's change by itself, inside what was agreed, and says what it did */
  auto?: boolean;
  /** the state before the last change, kept until the next day so the change can be undone */
  undo?: { day: number; ads: CampaignAd[]; budget: Campaign['budget']; status: Campaign['status']; text: string };
}
