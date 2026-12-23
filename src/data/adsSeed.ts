/* The ads the demo starts with, added in place so a saved demo keeps everything else.

   Two folders in the team's Library:
   - "Family Hub ads": five creatives that have been running for four days, with the conversation they were
     launched from. It is what "later" looks like: numbers on every creative and a change waiting to be decided.
   - "Greenlight Card ads": six creatives that have never run. It is the folder to say "launch a campaign with
     these" in.
   The permission to manage ads was given with that first launch, with a limit of $100 a day. */
import { SEEDED_QUALITY } from './ads';
import type { AvaMessage, AvaStep, AvaStepKind, Campaign, Library, LibraryItem, State, Talk } from './types';

const M = '/media';
const D = 24 * 60;
export const HUB_ADS = 'lbr_gl_hubads';
export const CARD_ADS = 'lbr_gl_cardads';
export const HUB_CAMPAIGN = 'cmp_hub';
export const HUB_TALK = 'c_hub_ads';

export function withAds(s: State): State {
  if (Array.isArray(s.campaigns)) return s;
  // the demo's own client: another workspace starts without campaigns
  if (!s.libraries?.some((l) => l.id === 'lbr_gl_videos') || s.libraries.some((l) => l.id === HUB_ADS)) return { ...s, campaigns: [] };
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const by = 'eduardo';
  const sec = (id: string, title: string) => ({ id, kind: 'custom' as const, title, x: 0, y: 0, w: 1000, h: 620 });
  const libraries: Library[] = [
    { id: HUB_ADS, workspaceId: 'greenlight', name: 'Family Hub ads', description: 'Five ways to open the Family Hub ad. They are running against each other on Meta.', createdAt: ago(6 * D), updatedAt: ago(4 * D), by, sectionId: 'ssc_gl_work', sections: [sec('sec_ha_all', 'Creatives')] },
    { id: CARD_ADS, workspaceId: 'greenlight', name: 'Greenlight Card ads', description: 'Six creatives for the card, ready to test.', createdAt: ago(2 * D), updatedAt: ago(20 * 60), by: 'ana', sectionId: 'ssc_gl_work', sections: [sec('sec_ca_all', 'Creatives')] },
  ];
  const file = (id: string, libraryId: string, sectionId: string, name: string, description: string, src: { video: string; img: string; duration: number }, who: string, min: number): LibraryItem => ({
    id, workspaceId: 'greenlight', libraryId, sectionId, kind: 'file', name, description, images: [src.img], video: src.video, tags: ['ad'], usedIn: [],
    createdAt: ago(min), updatedAt: ago(min), by: who, file: { type: 'video', ext: 'mp4', duration: src.duration },
  });
  const take = (n: string) => ({ video: `${M}/video/${n}.mp4`, img: `${M}/poster/${n}.jpg`, duration: 15.04 });
  const fx = (n: string) => ({ video: `${M}/fx/${n}.mp4`, img: `${M}/fx/${n}.jpg`, duration: 3.8 });
  const hub = (id: string, name: string, about: string, src: ReturnType<typeof take>, n: number) => file(id, HUB_ADS, 'sec_ha_all', name, about, src, by, 6 * D - n * 7);
  const card = (id: string, name: string, about: string, src: ReturnType<typeof take>, n: number) => file(id, CARD_ADS, 'sec_ca_all', name, about, src, 'ana', 2 * D - n * 9);
  const library: LibraryItem[] = [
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
    card('lib_ca_check', 'The checklist', 'Three boxes tick as Dana names them.', fx('checklist'), 5),
  ];
  const q = [0, 1, 2, 5, 6].map((i) => SEEDED_QUALITY[i]);
  const words: [string, string][] = [
    ['Where did the week go? Family Hub keeps the calendar, the chores and the allowance in one place.', 'Meet Family Hub'],
    ['Her side of the family calendar. Family Hub, on the kitchen counter.', 'One screen for everyone'],
    ['The same morning, before Family Hub and after.', 'The same morning, twice'],
    ['Family Hub: the calendar, the chores and the allowance. From $79.', 'From $79'],
    ['Set it up once. Family Hub keeps track from there.', 'One minute to set up'],
  ];
  const campaign: Campaign = {
    id: HUB_CAMPAIGN, workspaceId: 'greenlight', libraryId: HUB_ADS, talkId: HUB_TALK, by, createdAt: ago(4 * D + 9), launchedAt: ago(4 * D),
    account: 'Family Hub launch', productId: 'lib_pr_hub', goal: 'purchases', page: 'Family Hub page', cta: 'Shop now', audience: 'Parents in the United States',
    ads: ['lib_ha_jordan', 'lib_ha_mia', 'lib_ha_before', 'lib_ha_paper', 'lib_ha_dana'].map((itemId, i) => ({ id: `ad_hub_${i + 1}`, itemId, text: words[i][0], headline: words[i][1], pay: [{ from: 1, daily: 10 }], q: q[i] })),
    status: 'live', until: 7, day: 4,
    log: [{ day: 0, at: ago(4 * D), by, what: 'launched', text: 'Launched 5 creatives at $10 a day each, for 7 days' }],
  };
  const step = (id: string, kind: AvaStepKind, label: string, detail?: string): AvaStep => ({ id, kind, label, detail, status: 'done' });
  const talk: Talk = { id: HUB_TALK, workspaceId: 'greenlight', by, title: 'Family Hub ads on Meta', createdAt: ago(4 * D + 12), updatedAt: ago(4 * D), place: { kind: 'library', id: HUB_ADS } };
  const msgs: AvaMessage[] = [
    { id: 'am_ha1', role: 'user', authorId: by, createdAt: ago(4 * D + 12), text: 'Launch a Meta Ads campaign using the creatives in this folder and test them against each other.' },
    { id: 'am_ha2', role: 'ava', createdAt: ago(4 * D + 11), text: '', steps: [
      step('am_ha2_a', 'library', 'Looked at the 5 videos in Family Hub ads', 'All upright, 4 to 15 seconds: they fit Reels, Stories and Feed'),
      step('am_ha2_b', 'library', 'Read product: Family Hub'),
      step('am_ha2_c', 'search', 'Read 30 days of the ad account', 'A purchase usually costs about $18'),
      step('am_ha2_d', 'think', 'Sized the test', '$10 a day for each creative'),
    ] },
    { id: 'am_ha3', role: 'ava', createdAt: ago(4 * D + 10), text: 'Here is the test. Each creative runs as its own ad with its own money, so Meta cannot feed one and starve the others. Press a creative to see the ad I wrote for it.', parts: [{ k: 'campaign', id: HUB_CAMPAIGN, was: 'Plan: 5 creatives, 7 days, $50 a day' }] },
    { id: 'am_ha4', role: 'user', authorId: by, createdAt: ago(4 * D + 1), text: 'Launch it' },
    { id: 'am_ha5', role: 'ava', createdAt: ago(4 * D), text: '', steps: [
      step('am_ha5_a', 'edit', 'Created the campaign and 5 ads, all paused'),
      step('am_ha5_b', 'search', 'Checked each ad against Meta’s rules', 'Nothing to fix'),
      step('am_ha5_c', 'edit', 'Switched them on', 'Family Hub launch'),
    ] },
    { id: 'am_ha6', role: 'ava', createdAt: ago(4 * D), text: 'Launched. Meta reviews new ads first, usually within a day. I read the results every morning, and the numbers below are always today’s. When something should change, it is written under them with one button.', parts: [{ k: 'campaign', id: HUB_CAMPAIGN }] },
  ];
  return {
    ...s,
    campaigns: [campaign],
    libraries: [...s.libraries, ...libraries],
    library: [...library, ...s.library],
    talks: [talk, ...(s.talks ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    ava: { ...s.ava, [HUB_TALK]: msgs },
    connections: (s.connections ?? []).map((c) => (c.id === 'meta' && !c.manage ? { ...c, manage: { cap: 100, at: ago(4 * D), by } } : c)),
  };
}
