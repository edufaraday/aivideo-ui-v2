/* The sample ad account.

   No ad account is connected to this prototype, so this file is the account AVA reads: five campaigns made in
   Ads Manager, with their ad sets, their ads, last month's results and this month's so far; the lead forms of the
   Pages; the dataset that counts website conversions; the saved audiences; and where leads are sent.

   It is built to hold the things a real account holds and a first version of this feature ignored:
   - three lead campaigns that differ in what matters. One has the cheapest leads and the worst ones; one sends
     people to the website; one uses a form with a review step. "Best" has to be worked out, not looked up.
   - forms with their screens, so what happens after the click can be read.
   - a campaign that is still running to the audience a new one would use.

   Web addresses are on example.com: they stand in for the advertiser's own site. */
import type { AccountAd, AccountAdSet, AccountCampaign, AdAccount, AdSetCfg, Audience, CampaignCfg, Copy, Destination, LeadForm, Stats } from './types';

const M = '/media';
const D = 24 * 60;
const fx = (n: string) => ({ thumb: `${M}/fx/${n}.jpg`, video: `${M}/fx/${n}.mp4` });
const take = (n: string) => ({ thumb: `${M}/poster/${n}.jpg`, video: `${M}/video/${n}.mp4` });

/** results of a month from what was spent: views and taps follow from the price of a thousand views and the tap rate */
const st = (spend: number, results: number, qualified?: number, cpm = 13.2, ctr = 0.0148): Stats => {
  const shown = Math.round((spend / cpm) * 1000);
  return { spend, shown, clicks: Math.round(shown * ctr), results, ...(qualified !== undefined ? { qualified } : null) };
};
const NONE: Stats = { spend: 0, shown: 0, clicks: 0, results: 0 };

export const SITE = 'https://example.com';
export const URL_TAGS = 'utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.name}}';

const parents = (over: Partial<Audience> = {}): Audience => ({ countries: ['United States'], ageMin: 18, ageMax: 65, gender: 'all', advantage: true, include: [], exclude: ['aud_customers', 'aud_leads'], interests: ['Parenting', 'Family'], ...over });
const adset = (name: string, over: Partial<AdSetCfg>): AdSetCfg => ({ name, where: 'form', goal: 'leads', audience: parents(), placements: 'advantage', attribution: '7c1v', delivery: 'meta', ...over });
const cfg = (name: string, over: Partial<CampaignCfg>): CampaignCfg => ({ name, objective: 'leads', special: 'financial', budgetAt: 'campaign', daily: 100, bid: 'volume', ...over });

let n = 0;
const ad = (name: string, copy: Copy, destination: Destination, media: { thumb: string; video?: string }, last: Stats, now: Stats = NONE, status: AccountAd['status'] = 'active'): AccountAd =>
  ({ id: `mad_${++n}`, name, copy, destination, ...media, postId: `1203${String(41870000 + n * 7919)}`, status, last, now });
const set = (id: string, c: AdSetCfg, ads: AccountAd[], status: AccountAdSet['status'] = 'active', learning: AccountAdSet['learning'] = 'active'): AccountAdSet => ({ id, cfg: c, ads, status, learning });

export const FORM_WAIT = 'frm_card_wait';
export const FORM_QUICK = 'frm_card_quick';
export const CAMPAIGN_FORM = 'mc_card_form';

export function sampleAccount(): AdAccount {
  n = 0;
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const wait: Destination = { kind: 'form', formId: FORM_WAIT };
  const quick: Destination = { kind: 'form', formId: FORM_QUICK };
  const start: Destination = { kind: 'website', url: `${SITE}/card/start` };
  const hub: Destination = { kind: 'website', url: `${SITE}/family-hub` };

  const forms: LeadForm[] = [
    {
      id: FORM_WAIT, pageId: 'pg_card', name: 'Card waitlist | Higher intent | v3', kind: 'intent', status: 'active', locale: 'English (US)',
      intro: { headline: 'A first debit card, with you in the loop', lines: ['You set the weekly limit', 'Every purchase shows up in your app', 'Allowance and chores in one place'] },
      questions: [
        { id: 'q_name', type: 'FULL_NAME' }, { id: 'q_email', type: 'EMAIL' }, { id: 'q_phone', type: 'PHONE' },
        { id: 'q_kids', type: 'CUSTOM', label: 'How many kids will use the card?', options: ['1', '2', '3 or more'] },
      ],
      privacy: { url: `${SITE}/privacy`, text: 'Privacy policy' },
      thanks: { headline: 'You are on the list', body: 'We will email you when your card is ready to order.', button: 'VIEW_WEBSITE', label: 'See how it works', url: `${SITE}/card` },
      createdAt: ago(96 * D), leads: 1284, usedBy: 4,
    },
    {
      id: FORM_QUICK, pageId: 'pg_card', name: 'Card quick sign-up | More volume', kind: 'volume', status: 'active', locale: 'English (US)',
      questions: [{ id: 'q_first', type: 'FIRST_NAME' }, { id: 'q_email', type: 'EMAIL' }],
      privacy: { url: `${SITE}/privacy`, text: 'Privacy policy' },
      thanks: { headline: 'Thanks', body: 'Check your inbox for the next step.', button: 'VIEW_WEBSITE', label: 'Visit website', url: `${SITE}/card` },
      createdAt: ago(131 * D), leads: 2930, usedBy: 3,
    },
    {
      id: 'frm_hub_demo', pageId: 'pg_hub', name: 'Family Hub | Ask for a demo', kind: 'intent', status: 'active', locale: 'English (US)',
      intro: { headline: 'See Family Hub in your own kitchen', lines: ['A fifteen minute video call', 'Bring your questions'] },
      questions: [{ id: 'q_name', type: 'FULL_NAME' }, { id: 'q_email', type: 'EMAIL' }, { id: 'q_zip', type: 'ZIP' }],
      privacy: { url: `${SITE}/privacy`, text: 'Privacy policy' },
      thanks: { headline: 'We will be in touch', body: 'Expect an email with times to choose from.', button: 'VIEW_WEBSITE', label: 'Visit website', url: `${SITE}/family-hub` },
      createdAt: ago(58 * D), leads: 212, usedBy: 0,
    },
    {
      id: 'frm_card_v1', pageId: 'pg_card', name: 'Card waitlist | v1', kind: 'volume', status: 'archived', locale: 'English (US)',
      questions: [{ id: 'q_name', type: 'FULL_NAME' }, { id: 'q_email', type: 'EMAIL' }, { id: 'q_phone', type: 'PHONE' }],
      privacy: { url: `${SITE}/privacy`, text: 'Privacy policy' },
      thanks: { headline: 'Thank you', body: 'We will be in touch.', button: 'NONE', label: '' },
      createdAt: ago(240 * D), leads: 640, usedBy: 0,
    },
  ];

  const signUp = (primary: string, headline: string, description = 'Takes about a minute'): Copy => ({ primary, headline, description, cta: 'SIGN_UP' });
  const campaigns: AccountCampaign[] = [
    {
      id: CAMPAIGN_FORM, cfg: cfg('Card | Leads | Instant form | Parents US', { daily: 150 }), pageId: 'pg_card', productId: 'lib_pr_card', urlTags: URL_TAGS, status: 'active', createdAt: ago(84 * D),
      adsets: [set('mas_card_form', adset('Parents US | Advantage+ | Waitlist form', {}), [
        ad('UGC | Mia reads the limit', signUp('Their first debit card, with you in the loop. Set a weekly limit, see every purchase and pay allowance in the app.', 'Join the Greenlight Card waitlist'), wait, fx('headline_match_ugc'), st(2032, 158, 66), st(1548, 109, 37)),
        ad('Explainer | One rule', signUp('One rule that makes money talks easier: they spend what is on the card, and you see where it goes.', 'A debit card kids learn with', 'Parent controls included'), wait, fx('kinetic_captions'), st(1193, 84, 31), st(884, 59, 19)),
        ad('App demo | Where it goes', signUp('See where the allowance goes. Every purchase shows up in the app the moment it happens.', 'See every purchase'), wait, fx('phone_mockup'), st(751, 46, 15), st(566, 33, 9)),
        ad('Founder | Why we built it', { primary: 'We built the card we wanted for our own kids: limits you set, lessons they keep.', headline: 'Built by parents', description: 'Join the waitlist', cta: 'LEARN_MORE' }, wait, take('host'), st(442, 23, 6), st(312, 15, 3)),
      ])],
    },
    {
      id: 'mc_card_web', cfg: cfg('Card | Leads | Website | Parents US', { daily: 120 }), pageId: 'pg_card', productId: 'lib_pr_card', urlTags: URL_TAGS, status: 'paused', createdAt: ago(79 * D),
      adsets: [set('mas_card_web', adset('Parents US | Advantage+ | Website', { where: 'website', goal: 'conversions', event: 'Lead', audience: parents({ exclude: ['aud_customers'] }) }), [
        ad('UGC | Mia reads the limit', signUp('Their first debit card, with you in the loop. Start in a minute and set the weekly limit from your phone.', 'Start with the Greenlight Card', 'Set up in a minute'), start, fx('headline_match_ugc'), st(1780, 79, 43, 14.1, 0.0121)),
        ad('Checklist | Three things', signUp('Three things a first card should do: set a limit, show every purchase, teach a habit.', 'What a first card should do'), start, fx('checklist'), st(1140, 46, 24, 14.1, 0.0109)),
        ad('Collage | In one month', { primary: 'What changes in a month when the allowance lives on a card.', headline: 'One month in', description: 'See how it works', cta: 'LEARN_MORE' }, start, fx('photo_collage'), st(640, 23, 10, 14.1, 0.0094)),
      ], 'paused')],
    },
    {
      id: 'mc_card_quick', cfg: cfg('Card | Leads | Broad | Quick form', { daily: 80 }), pageId: 'pg_card', productId: 'lib_pr_card', urlTags: URL_TAGS, status: 'paused', createdAt: ago(61 * D),
      adsets: [set('mas_card_quick', adset('Broad US | Quick form', { audience: parents({ exclude: [], interests: [] }) }), [
        ad('Comic | One rule', signUp('One rule for pocket money. Tap to hear it first.', 'Hear it first', 'Two taps'), quick, fx('comic_panel'), st(1020, 96, 12, 11.4, 0.0188)),
        ad('Captions | One rule', signUp('The pocket money rule parents keep sharing.', 'Get the rule', 'Two taps'), quick, fx('kinetic_captions'), st(560, 49, 6, 11.4, 0.0176)),
        ad('Orbit | The card', signUp('The card, from every side.', 'Sign up for news', 'Two taps'), quick, fx('orbit'), st(351, 26, 3, 11.4, 0.0151)),
      ], 'paused')],
    },
    {
      id: 'mc_hub_sales', cfg: cfg('Family Hub | Sales | Advantage+', { objective: 'sales', special: 'none', daily: 250 }), pageId: 'pg_hub', productId: 'lib_pr_hub', urlTags: URL_TAGS, status: 'active', createdAt: ago(120 * D),
      adsets: [set('mas_hub_sales', adset('US | Advantage+ audience', { where: 'website', goal: 'conversions', event: 'Purchase', audience: parents({ ageMin: 25, exclude: ['aud_customers'], interests: ['Parenting', 'Smart home'] }) }), [
        ad('UGC | Jordan in the kitchen', { primary: 'Where did the week go? Family Hub keeps the calendar, the chores and the allowance in one place.', headline: 'Meet Family Hub', description: 'On the kitchen counter', cta: 'SHOP_NOW' }, hub, take('creator'), st(3366, 189, undefined, 15.6, 0.0131), st(2610, 141, undefined, 15.6, 0.0131)),
        ad('Before and after', { primary: 'The same morning, before Family Hub and after.', headline: 'The same morning, twice', description: 'Free shipping', cta: 'SHOP_NOW' }, hub, fx('before_after'), st(2094, 112, undefined, 15.6, 0.0122), st(1688, 86, undefined, 15.6, 0.0122)),
        ad('UGC | Mia and the calendar', { primary: 'Her side of the family calendar. Family Hub, on the kitchen counter.', headline: 'One screen for everyone', description: 'Free shipping', cta: 'SHOP_NOW' }, hub, take('teen'), st(1271, 61, undefined, 15.6, 0.0108), st(934, 43, undefined, 15.6, 0.0108)),
        ad('Paper cut | Opener', { primary: 'Family Hub: the calendar, the chores and the allowance.', headline: 'See Family Hub', description: 'Free shipping', cta: 'LEARN_MORE' }, hub, fx('paper_cut'), st(749, 30, undefined, 15.6, 0.0089), NONE, 'paused'),
      ])],
    },
    {
      id: 'mc_brand', cfg: cfg('Brand | Awareness | Video views | Q4', { objective: 'awareness', special: 'none', daily: 60 }), pageId: 'pg_hub', urlTags: URL_TAGS, status: 'ended', createdAt: ago(70 * D),
      adsets: [set('mas_brand', adset('US | Broad | ThruPlay', { where: 'website', goal: 'thruplay', audience: parents({ exclude: [], interests: [] }) }), [
        ad('Living painting', { primary: 'A kitchen that keeps up with the family.', headline: 'Family Hub', description: '', cta: 'LEARN_MORE' }, { kind: 'website', url: SITE }, fx('living_painting'), st(1074, 58900, undefined, 8.9, 0.0042)),
        ad('Light painting', { primary: 'Draw the week in light.', headline: 'Family Hub', description: '', cta: 'LEARN_MORE' }, { kind: 'website', url: SITE }, fx('light_painting'), st(716, 37500, undefined, 8.9, 0.0038)),
      ], 'paused')],
    },
  ];

  return {
    id: 'act_sample', name: 'Main ad account', currency: 'USD', timezone: 'America/New_York',
    pages: [{ id: 'pg_card', name: 'Greenlight Card', instagram: 'Greenlight Card', productId: 'lib_pr_card' }, { id: 'pg_hub', name: 'Family Hub', instagram: 'Family Hub', productId: 'lib_pr_hub' }],
    dataset: {
      id: 'ds_main', name: 'Main dataset', capi: true, match: 7.8,
      events: [
        { name: 'PageView', last: 'a moment ago', week: 48210 }, { name: 'ViewContent', last: '1 minute ago', week: 9120 }, { name: 'Lead', last: '4 minutes ago', week: 126 },
        { name: 'CompleteRegistration', last: '22 minutes ago', week: 71 }, { name: 'Purchase', last: '9 minutes ago', week: 148 },
      ],
    },
    audiences: [
      { id: 'aud_customers', name: 'Customers', size: 48200 }, { id: 'aud_leads', name: 'Leads, last 90 days', size: 6900 },
      { id: 'aud_site', name: 'Website visitors, last 30 days', size: 112000 }, { id: 'aud_engaged', name: 'Engaged on Instagram, last 365 days', size: 310000 },
    ],
    forms, campaigns, urlTags: URL_TAGS,
    crm: { name: 'HubSpot', stage: 'Sales qualified lead' },
  };
}
