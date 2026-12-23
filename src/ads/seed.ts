/* The ads the demo starts with, added in place so a saved demo keeps everything else.

   - The ad account itself (account.ts): what exists on Meta and what it did last month.
   - "Greenlight Card ads": five creatives that have never run. It is the folder to say "launch these five using
     the same configuration as our best lead campaign from last month" in.
   - "Family Hub ads": five creatives launched from here four days ago, with the conversation it was done in. It
     is what "later" looks like: results on every ad, and a change waiting to be decided.

   ADS_V is this file's own version: a demo saved with an earlier shape of campaigns gets these again, and
   nothing else in it is touched. */
import type { AvaMessage, AvaStep, AvaStepKind, Library, LibraryItem, State, Talk } from '@/data/types';
import { sampleAccount } from './account';
import { SEEDED_QUALITY, accountCampaign, bestAdOf, monthName, num, settingsOfAccount, statsOf, usd, usd2 } from './model';
import type { Campaign, Source } from './types';

const M = '/media';
const D = 24 * 60;
export const ADS_V = 2;
export const HUB_ADS = 'lbr_gl_hubads';
export const CARD_ADS = 'lbr_gl_cardads';
export const HUB_CAMPAIGN = 'cmp_hub';
export const HUB_TALK = 'c_hub_ads';

export function withAds(s: State): State {
  if (s.adsV === ADS_V) return s;
  // the demo's own client: another workspace starts without an ad account
  if (!s.libraries?.some((l) => l.id === 'lbr_gl_videos')) return { ...s, campaigns: [], adsV: ADS_V };
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const by = 'eduardo';
  const sec = (id: string, title: string) => ({ id, kind: 'custom' as const, title, x: 0, y: 0, w: 1000, h: 620 });
  const folders: Library[] = [
    { id: HUB_ADS, workspaceId: 'greenlight', name: 'Family Hub ads', description: 'Five ways to open the Family Hub ad. They are running on Meta.', createdAt: ago(6 * D), updatedAt: ago(4 * D), by, sectionId: 'ssc_gl_work', sections: [sec('sec_ha_all', 'Creatives')] },
    { id: CARD_ADS, workspaceId: 'greenlight', name: 'Greenlight Card ads', description: 'Five creatives for the card, ready to launch.', createdAt: ago(2 * D), updatedAt: ago(20 * 60), by: 'ana', sectionId: 'ssc_gl_work', sections: [sec('sec_ca_all', 'Creatives')] },
  ];
  const file = (id: string, libraryId: string, sectionId: string, name: string, description: string, src: { video: string; img: string; duration: number }, who: string, min: number): LibraryItem => ({
    id, workspaceId: 'greenlight', libraryId, sectionId, kind: 'file', name, description, images: [src.img], video: src.video, tags: ['ad'], usedIn: [],
    createdAt: ago(min), updatedAt: ago(min), by: who, file: { type: 'video', ext: 'mp4', duration: src.duration },
  });
  const take = (n: string) => ({ video: `${M}/video/${n}.mp4`, img: `${M}/poster/${n}.jpg`, duration: 15.04 });
  const fx = (n: string) => ({ video: `${M}/fx/${n}.mp4`, img: `${M}/fx/${n}.jpg`, duration: 3.8 });
  const hub = (id: string, name: string, about: string, src: ReturnType<typeof take>, n: number) => file(id, HUB_ADS, 'sec_ha_all', name, about, src, by, 6 * D - n * 7);
  const card = (id: string, name: string, about: string, src: ReturnType<typeof take>, n: number) => file(id, CARD_ADS, 'sec_ca_all', name, about, src, 'ana', 2 * D - n * 9);
  const items: LibraryItem[] = [
    hub('lib_ha_jordan', 'Jordan in the kitchen', 'Jordan asks where the week went, with Family Hub behind him.', take('creator'), 0),
    hub('lib_ha_mia', 'Mia and the family calendar', 'Mia shows her side of the calendar.', take('teen'), 1),
    hub('lib_ha_before', 'Before and after', 'The same morning twice, split down the middle.', fx('before_after'), 2),
    hub('lib_ha_paper', 'Paper cut opener', 'A paper cut title, then the product.', fx('paper_cut'), 3),
    hub('lib_ha_dana', 'Dana at the desk', 'Dana walks through the setup at her desk.', take('host'), 4),
    card('lib_ca_comic', 'One rule, as a comic', 'The one-rule line drawn as a comic panel.', fx('comic_panel'), 0),
    card('lib_ca_caps', 'One rule, in captions', 'The one-rule line with big moving captions.', fx('kinetic_captions'), 1),
    card('lib_ca_limit', 'The weekly limit', 'Mia reads the weekly limit off the headline behind her.', fx('headline_match_ugc'), 2),
    card('lib_ca_month', 'In one month', 'What changes in a month, as a photo collage.', fx('photo_collage'), 3),
    card('lib_ca_where', 'Where the money goes', 'Dana with the app on screen beside her.', fx('phone_mockup'), 4),
  ];
  const adAccount = sampleAccount();
  const withAccount = { ...s, adAccount };

  // the campaign that is running: started from the account's sales campaign for Family Hub, as an even test
  const ref = accountCampaign(withAccount, 'mc_hub_sales')!;
  const base = settingsOfAccount(ref);
  const best = bestAdOf(ref);
  const last = statsOf(ref, 'last');
  const copied: Source = { from: 'reference' };
  const q = [0, 1, 2, 5, 6].map((i) => SEEDED_QUALITY[i]);
  const started = new Date(Date.now() - 4 * D * 60_000).toLocaleString('en-US', { month: 'short', day: 'numeric' });
  const campaign: Campaign = {
    id: HUB_CAMPAIGN, workspaceId: 'greenlight', libraryId: HUB_ADS, talkId: HUB_TALK, by, createdAt: ago(4 * D + 9), launchedAt: ago(4 * D),
    accountId: adAccount.id, pageId: ref.pageId, productId: 'lib_pr_hub',
    target: { kind: 'new' },
    reference: { campaignId: ref.id, how: `Your best sales campaign for Family Hub in ${monthName()}, by cost per purchase`, metric: 'cost per purchase' },
    cfg: { ...structuredClone(base.cfg), name: `${ref.cfg.name} | Creative test | ${started}`, daily: 120 },
    adset: { ...structuredClone(base.adset), delivery: 'even' },
    copy: structuredClone(base.copy), destination: structuredClone(base.destination), urlTags: ref.urlTags, enhance: false,
    sources: {
      ...Object.fromEntries(['objective', 'bid', 'special', 'where', 'goal', 'audience', 'placements', 'attribution', 'tags', 'event', 'cta'].map((k) => [k, copied])),
      target: { from: 'ava', why: 'A new campaign leaves the one that is running untouched' },
      name: { from: 'ava', why: 'The reference’s name, with what this is and the date' },
      budget: { from: 'ava', why: `$24 a day for each of the five: about nine purchases each in a week, enough to tell them apart. The reference runs at ${usd(ref.cfg.daily)}` },
      delivery: { from: 'you', why: 'You asked to test them against each other' },
      schedule: { from: 'ava', why: 'It starts with the launch and has no end date, like the reference' },
      creatives: { from: 'you' },
      copy: { from: 'reference', why: best ? `The words of its best ad, “${best.name}”, on every new ad` : undefined },
      destination: { from: 'reference', why: 'Where its ads lead' },
      identity: { from: 'account' },
      enhance: { from: 'ava', why: 'Off, so every ad runs exactly as previewed' },
    },
    ads: ['lib_ha_jordan', 'lib_ha_mia', 'lib_ha_before', 'lib_ha_paper', 'lib_ha_dana'].map((itemId, i) => ({ id: `ad_hub_${i + 1}`, itemId, on: [{ from: 1, on: true }], q: q[i] })),
    status: 'live', day: 4, budget: [{ from: 1, daily: 120 }],
    log: [{ day: 0, at: ago(4 * D), by, what: 'launched', text: 'Launched 5 ads at $120 a day' }],
  };

  const step = (id: string, kind: AvaStepKind, label: string, detail?: string): AvaStep => ({ id, kind, label, detail, status: 'done' });
  const talk: Talk = { id: HUB_TALK, workspaceId: 'greenlight', by, title: 'Family Hub ads on Meta', createdAt: ago(4 * D + 12), updatedAt: ago(4 * D), place: { kind: 'library', id: HUB_ADS } };
  const msgs: AvaMessage[] = [
    { id: 'am_ha1', role: 'user', authorId: by, createdAt: ago(4 * D + 12), text: 'Launch a Meta Ads campaign using the creatives in this folder and test them against each other.' },
    { id: 'am_ha2', role: 'ava', createdAt: ago(4 * D + 11), text: '', steps: [
      step('am_ha2_a', 'library', 'Looked at the 5 videos in Family Hub ads', 'All upright, 4 to 15 seconds: they fit Reels, Stories and Feed'),
      step('am_ha2_b', 'library', 'Read product: Family Hub'),
      step('am_ha2_c', 'search', `Read ${monthName()}’s campaigns in the ad account`, '5 campaigns, 1 of them for Family Hub'),
      step('am_ha2_d', 'search', `Read the configuration of ${ref.cfg.name}`, '1 ad set, 4 ads, all leading to the product page'),
      step('am_ha2_e', 'edit', 'Prepared the campaign', 'Nothing is created on Meta yet'),
    ] },
    { id: 'am_ha3', role: 'ava', createdAt: ago(4 * D + 10), text: `I started from **${ref.cfg.name}**, your sales campaign for Family Hub: ${num(last.results)} purchases at ${usd2(last.spend / last.results)} in ${monthName()}. The new campaign copies its audience, placements, tracking and the words of its best ad, so the five videos are the only thing being compared.\n\nTwo things are different: $120 a day, and an even split for the first seven days, because you asked to test them against each other. Left alone, Meta would put most of the money on one or two of them within two days.`, parts: [{ k: 'campaign', id: HUB_CAMPAIGN, was: 'Ready to review: 5 ads, $120 a day' }] },
    { id: 'am_ha4', role: 'user', authorId: by, createdAt: ago(4 * D + 1), text: 'Launch it' },
    { id: 'am_ha5', role: 'ava', createdAt: ago(4 * D), text: '', steps: [
      step('am_ha5_a', 'edit', 'Created the campaign and its ad set, switched off'),
      step('am_ha5_b', 'edit', 'Uploaded 5 videos and created 5 ads'),
      step('am_ha5_c', 'search', 'Checked each ad against Meta’s rules', 'Nothing to fix'),
      step('am_ha5_d', 'edit', 'Switched it on'),
    ] },
    { id: 'am_ha6', role: 'ava', createdAt: ago(4 * D), text: 'Launched. Meta reviews new ads first, usually within a day. I read the results every morning. When something should change, it is written on the campaign with one button.', parts: [{ k: 'campaign', id: HUB_CAMPAIGN }] },
  ];

  const mine = new Set([HUB_ADS, CARD_ADS]);
  const ids = new Set(items.map((i) => i.id));
  return {
    ...s,
    adsV: ADS_V,
    adAccount,
    campaigns: [campaign],
    libraries: [...s.libraries.filter((l) => !mine.has(l.id)), ...folders],
    // the sample creatives as they ship: a video someone added to these folders stays
    library: [...items, ...s.library.filter((i) => !ids.has(i.id) && i.id !== 'lib_ca_check')],
    talks: [talk, ...(s.talks ?? []).filter((t) => t.id !== HUB_TALK)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    ava: { ...s.ava, [HUB_TALK]: msgs },
    connections: (s.connections ?? []).map((c) => (c.id === 'meta' ? { ...c, manage: { cap: 500, at: c.manage?.at ?? ago(4 * D), by: c.manage?.by ?? by } } : c)),
  };
}
