/* Demo data. Greenlight is the client in focus; its media comes from the AIVideo Brain. Times are relative to
   the moment the seed is built, so "2m ago" stays true. */
import type { Activity, AvaMessage, AvaStepKind, Board, ClaudeSession, ContextEntry, Direction, Doc, DocBlock, DocMedia, Folder, Format, Generation, HomeSetup, Library, LibraryItem, Note, Person, Project, State, Talk, TaskPlace, Timeline, Version, Widget, Workspace } from './types';

import { longTalk } from './seedTalk';
const M = '/media';
/** The shape of the saved demo. The seed and the store read the same number, so a saved demo is either
    current or replaced by a fresh one; bump it when the seed changes in a way saved demos should pick up. */
export const STATE_VERSION = 24;

/** which section of the Projects page a project sits under */
const PROJECT_SECTION: Record<string, string> = { prj_spring_teaser: 'psc_gl_spring', prj_spring_parent: 'psc_gl_spring', prj_spring_goal: 'psc_gl_spring' };

export const media = {
  video: (n: string) => `${M}/video/${n}.mp4`,
  poster: (n: string) => `${M}/poster/${n}.jpg`,
  img: (n: string) => `${M}/img/${n}`,
  fx: (n: string) => `${M}/fx/${n}`,
  /** widescreen pieces (16:9) */
  wide: (n: string) => `${M}/wide/${n}`,
  audio: (n: string) => `${M}/audio/${n}.mp3`,
};

/** What a new generation resolves to in this prototype (no model runs locally). */
export const POOLS = {
  image: ['prop_calendar.webp', 'prop_hourglass_1.webp', 'prop_coins_1.webp', 'prop_envelope.webp', 'prop_giftboxes.webp', 'prop_padlock_1.webp', 'prop_stopwatch.webp', 'prop_receipts.webp', 'prop_phone_apps.webp', 'prop_banknotes.webp', 'prop_suitcase.webp', 'prop_magnifier.webp', 'prop_alarm.webp', 'prop_goalflag.webp'].map((f) => media.img(f)),
  video: [
    ...['canvas', 'charts', 'flow', 'numbers', 'speed', 'to3d', 'ui', 'misc'].map((c) => ({ src: media.video('clip_' + c), poster: media.poster('clip_' + c), duration: 5.17 })),
    ...['paper_cut', 'clone_chorus', 'comic_panel', 'kinetic_captions', 'phone_mockup', 'light_painting', 'living_painting', 'orbit', 'checklist', 'headline_match_ugc'].map((f) => ({ src: media.fx(f + '.mp4'), poster: media.fx(f + '.jpg'), duration: 3.8 })),
  ],
  audio: [media.audio('narrator'), media.audio('voice_creator'), media.audio('voice_host'), media.audio('voice_teen'), media.audio('music')],
};

/** Folders on the Projects page, and which seed projects sit in them (the rest stay loose). */
/** who started each seeded project (the Projects page filters a team folder by this) */
const OWNER: Record<string, string> = {
  prj_money_lesson: 'eduardo', prj_spend: 'sofia', prj_holiday: 'ana', prj_hub_ugc: 'marco', prj_safekids: 'marco', prj_effects: 'eduardo', prj_hub_launch: 'eduardo',
  prj_spring_teaser: 'eduardo', prj_spring_parent: 'eduardo', prj_spring_goal: 'eduardo',
};

export function seedFolders(now = Date.now()): { folders: Folder[]; assign: Record<string, string> } {
  const ago = (d: number) => new Date(now - d * 24 * 60 * 60_000).toISOString();
  return {
    folders: [
      { id: 'fld_gl_lessons', workspaceId: 'greenlight', name: 'Money lessons', createdAt: ago(30), by: 'eduardo', access: 'team' },
      { id: 'fld_gl_ads', workspaceId: 'greenlight', name: 'Paid social', createdAt: ago(22), by: 'sofia', access: 'team', shared: { eduardo: 'edit' } },
      { id: 'fld_gl_mine', workspaceId: 'greenlight', name: 'My experiments', createdAt: ago(6), by: 'eduardo', access: 'private' },
      { id: 'fld_asp_weekly', workspaceId: 'aspire', name: 'Weekly batches', createdAt: ago(14), by: 'eduardo', access: 'team' },
    ],
    assign: {
      prj_money_lesson: 'fld_gl_lessons', prj_spend: 'fld_gl_lessons',
      prj_safekids: 'fld_gl_ads', prj_effects: 'fld_gl_ads', prj_hub_ugc: 'fld_gl_ads', prj_hub_launch: 'fld_gl_mine',
      prj_aspire_w1: 'fld_asp_weekly',
    },
  };
}

export function seed(now = Date.now()): State {
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  const H = 60, D = 24 * 60;

  const workspaces: Workspace[] = [
    { id: 'greenlight', name: 'Greenlight', initials: 'GL', bg: '#003835', ink: '#00D9B4', about: 'Debit card and money app for families. We make Money lessons, UGC ads and statics for their growth team.' },
    { id: 'aspire', name: 'Aspire', initials: 'AS', bg: '#2B1A4A', ink: '#E7C46B', about: 'Business education. Weekly batches of ads cut from live-event footage.' },
    { id: 'wows', name: 'Wealth Outside Wall Street', initials: 'WW', bg: '#0F2A1C', ink: '#5FD38D', about: 'Personal-finance book launch: key art, trailer and social cut-downs.' },
    { id: 'lumen', name: 'Lumen Skin', initials: 'LS', bg: '#3A1020', ink: '#FF9CC0', about: 'Skincare. Serum UGC ads for paid social.' },
  ];

  const studio = { org: 'studio', role: 'studio' as const, color: '#2C2C2E', ink: '#F7F7F7' };
  const gl = { org: 'greenlight', role: 'client' as const, color: '#003835', ink: '#00D9B4' };
  const people: Person[] = [
    { id: 'eduardo', name: 'Eduardo Álvarez', short: 'Eduardo', initials: 'EA', title: 'Creative director', ...studio },
    { id: 'marco', name: 'Marco Rossi', short: 'Marco', initials: 'MR', title: 'Editor', ...studio },
    { id: 'ana', name: 'Ana Silva', short: 'Ana', initials: 'AS', title: 'Designer', ...studio },
    { id: 'sofia', name: 'Sofia Reyes', short: 'Sofia', initials: 'SR', title: 'Producer', ...studio },
    { id: 'laura', name: 'Laura Ortiz', short: 'Laura', initials: 'LO', title: 'Brand lead', ...gl },
    { id: 'maya', name: 'Maya Patel', short: 'Maya', initials: 'MP', title: 'Growth marketing', ...gl },
    { id: 'mark', name: 'Mark Lee', short: 'Mark', initials: 'ML', title: 'Legal review', ...gl },
    { id: 'sam', name: 'Sam Carter', short: 'Sam', initials: 'SC', title: 'Marketing lead', org: 'aspire', role: 'client', color: '#2B1A4A', ink: '#E7C46B' },
    { id: 'ben', name: 'Ben Okafor', short: 'Ben', initials: 'BO', title: 'Author', org: 'wows', role: 'client', color: '#0F2A1C', ink: '#5FD38D' },
    { id: 'nina', name: 'Nina Duarte', short: 'Nina', initials: 'ND', title: 'Brand manager', org: 'lumen', role: 'client', color: '#3A1020', ink: '#FF9CC0' },
    { id: 'claude', name: 'Claude', short: 'Claude', initials: '✳', title: 'Works through the AIVideo MCP', org: 'claude', role: 'studio', color: 'var(--claude-soft)', ink: 'var(--claude)' },
    { id: 'ava', name: 'AVA', short: 'AVA', initials: 'AVA', title: 'AIVideo’s copilot', org: 'ava', role: 'studio', color: 'var(--ava-soft)', ink: 'var(--ava)' },
  ];

  const projects: Project[] = [
    {
      id: 'prj_money_lesson', workspaceId: 'greenlight', title: 'Money lesson: Fixed costs', kind: 'explainer', aspect: '9:16',
      poster: media.poster('money_v3'),
      brief: 'A 90-second lesson for parents and teens on fixed costs: what they are, three everyday examples, and the rule of thumb. Isometric lesson style, narrator voice, ends on Family Hub.',
      createdAt: ago(9 * D), updatedAt: ago(18), members: ['eduardo', 'marco', 'sofia', 'laura', 'maya', 'mark', 'claude'],
      versionIds: ['ver_money_1', 'ver_money_2', 'ver_money_3'], reviewVersionId: 'ver_money_3', shareId: 'gl-money-lesson', hasCanvas: true,
      chats: [{ id: 'ch_thumbs', createdAt: ago(3 * D) }, { id: 'ch_captions', createdAt: ago(26 * H) }],
    },
    {
      id: 'prj_holiday', workspaceId: 'greenlight', title: 'Holiday campaign: key art', kind: 'concept', aspect: '4:5',
      poster: media.img('gl_7.jpg'),
      brief: 'Four directions for the holiday push (Family Hub and the Greenlight Card as gifts). Pick one by Friday so we can produce 12 statics and 3 videos.',
      createdAt: ago(4 * D), updatedAt: ago(1 * D), members: ['ana', 'eduardo', 'laura', 'maya'],
      versionIds: [], shareId: 'gl-holiday', hasCanvas: true,
    },
    {
      id: 'prj_hub_ugc', workspaceId: 'greenlight', title: 'Family Hub: creator UGC', kind: 'ugc', aspect: '9:16',
      poster: media.poster('creator'),
      brief: 'Jordan talks to camera about the family calendar living in one parent’s head. 15 seconds, captions in brand teal.',
      createdAt: ago(3 * D), updatedAt: ago(3 * H), members: ['marco', 'eduardo', 'laura', 'maya', 'claude'],
      versionIds: ['ver_hub_1', 'ver_hub_2'], reviewVersionId: 'ver_hub_2', shareId: 'gl-hub-ugc', hasCanvas: false,
    },
    {
      id: 'prj_spend', workspaceId: 'greenlight', title: 'Spend smarter: host explainer', kind: 'explainer', aspect: '9:16',
      poster: media.poster('host'),
      brief: 'Dana explains the 24-hour rule for impulse buys, with isometric b-roll between lines.',
      createdAt: ago(2 * D), updatedAt: ago(4), members: ['marco', 'sofia', 'claude'],
      versionIds: ['ver_spend_1'], hasCanvas: true,
      working: { by: 'claude', via: 'Marco’s Claude Code', what: 'Generating 6 b-roll shots for v2', since: ago(4) },
    },
    {
      id: 'prj_safekids', workspaceId: 'greenlight', title: 'Safe Kids: teen hook', kind: 'ad', aspect: '9:16',
      poster: media.poster('teen'),
      brief: 'Mia, 13, on why independence shouldn’t come with a screen attached. Paid social, 15 seconds.',
      createdAt: ago(8 * D), updatedAt: ago(1 * D), members: ['marco', 'eduardo', 'laura', 'maya', 'mark'],
      versionIds: ['ver_safe_1', 'ver_safe_2'], reviewVersionId: 'ver_safe_2', approvedVersionId: 'ver_safe_2', shareId: 'gl-safe-kids', hasCanvas: false,
    },
    {
      id: 'prj_effects', workspaceId: 'greenlight', title: 'Hook tests: six effects', kind: 'ad', aspect: '9:16',
      poster: media.fx('photo_collage.jpg'),
      brief: 'Internal. Six hooks on the same line, each with a different effect from Storage, to pick two for paid tests.',
      createdAt: ago(5 * D), updatedAt: ago(2 * D), members: ['eduardo', 'marco', 'claude'],
      versionIds: ['ver_fx_1'], hasCanvas: true,
    },
    {
      id: 'prj_hub_launch', workspaceId: 'greenlight', title: 'Family Hub launch teaser', kind: 'ad', aspect: '9:16',
      poster: media.img('hub_2.jpg'),
      brief: 'Laura sent the raw footage from the launch shoot. We need a 30-second teaser for paid social: one parent, one problem, Family Hub as the answer.',
      createdAt: ago(3 * H), updatedAt: ago(2 * H + 20), members: ['sofia', 'marco', 'eduardo'],
      versionIds: [], shareId: 'gl-hub-launch', hasCanvas: true,
    },
    // the spring campaign: three videos that are tasks on its board (a task is a project)
    {
      id: 'prj_spring_teaser', workspaceId: 'greenlight', title: 'Spring savings: 15-second teaser', kind: 'ad', aspect: '9:16',
      poster: media.img('invest_2.jpg'),
      brief: 'A 15-second teaser for the spring savings push: one goal, one number, the card. Vertical, for paid social.',
      createdAt: ago(2 * D), updatedAt: ago(5 * H), members: ['eduardo', 'marco'],
      versionIds: [], shareId: 'gl-spring-teaser', hasCanvas: true,
    },
    {
      id: 'prj_spring_parent', workspaceId: 'greenlight', title: 'Spring savings: a parent’s story', kind: 'ugc', aspect: '9:16',
      poster: media.img('parkers_1.jpg'),
      brief: 'One parent, to camera: how the family set a savings goal for the summer and what changed. 30 seconds.',
      createdAt: ago(2 * D), updatedAt: ago(1 * D), members: ['eduardo', 'sofia'],
      versionIds: [], shareId: 'gl-spring-parent', hasCanvas: true,
    },
    {
      id: 'prj_spring_goal', workspaceId: 'greenlight', title: 'Spring savings: the goal jar', kind: 'explainer', aspect: '9:16',
      poster: media.img('levelup_2.jpg'),
      brief: 'A 45-second explainer in the lesson style: how a savings goal works, from the first deposit to the day it is reached.',
      createdAt: ago(3 * D), updatedAt: ago(2 * D), members: ['eduardo', 'ana'],
      versionIds: [], shareId: 'gl-spring-goal', hasCanvas: true,
    },
    // other clients
    {
      id: 'prj_aspire_w2', workspaceId: 'aspire', title: 'Week 2: four ads', kind: 'ad', aspect: '9:16', poster: media.poster('clip_ui'),
      brief: 'Four 30-second ads from the Business IQ talk. Same structure as week 1.', createdAt: ago(2 * D), updatedAt: ago(54), members: ['eduardo', 'marco', 'sam', 'claude'],
      versionIds: ['ver_asp_1'], hasCanvas: true,
      working: { by: 'claude', via: 'Eduardo’s Claude Code', what: '22 of 23 clips ready; the tower shot for Ad 3 is still generating', since: ago(12) },
    },
    {
      id: 'prj_aspire_w1', workspaceId: 'aspire', title: 'Week 1: four ads', kind: 'ad', aspect: '9:16', poster: media.poster('clip_numbers'),
      brief: 'Four 30-second ads from the Business IQ talk.', createdAt: ago(9 * D), updatedAt: ago(6 * D), members: ['eduardo', 'marco', 'sam'],
      versionIds: ['ver_asp_w1'], reviewVersionId: 'ver_asp_w1', approvedVersionId: 'ver_asp_w1', hasCanvas: false,
    },
    {
      id: 'prj_wows_keyart', workspaceId: 'wows', title: 'Key art directions', kind: 'concept', aspect: '4:5', poster: media.img('prop_banknotes.webp'),
      brief: 'Visual directions for the book launch: cover-adjacent key art and motion for the trailer.', createdAt: ago(6 * D), updatedAt: ago(2 * D), members: ['ana', 'eduardo', 'ben'],
      versionIds: [], shareId: 'ww-keyart', hasCanvas: true,
    },
    {
      id: 'prj_lumen_serum', workspaceId: 'lumen', title: 'Serum UGC ad', kind: 'ugc', aspect: '9:16', poster: media.fx('before_after.jpg'),
      brief: 'Before-and-after UGC for the vitamin C serum.', createdAt: ago(3 * D), updatedAt: ago(2 * H), members: ['marco', 'nina', 'claude'],
      versionIds: ['ver_lumen_1'], reviewVersionId: 'ver_lumen_1', shareId: 'ls-serum', hasCanvas: false,
    },
  ];

  const rawVersions: Omit<Version, 'timelineId'>[] = [
    {
      id: 'ver_money_1', projectId: 'prj_money_lesson', n: 1, src: media.video('money_v1'), poster: media.poster('money_v1'), strip: media.poster('money_v1_strip'), duration: 91.9,
      createdAt: ago(6 * D), by: 'claude', via: 'Eduardo’s Claude Code',
      changes: [{ text: 'First cut from the Money lesson format: nine scenes, narrator voice, full-bleed illustrations.' }],
    },
    {
      id: 'ver_money_2', projectId: 'prj_money_lesson', n: 2, src: media.video('money_v2'), poster: media.poster('money_v2'), strip: media.poster('money_v2_strip'), duration: 91.9,
      createdAt: ago(3 * D), by: 'claude', via: 'Marco’s Claude Code',
      changes: [
        { text: 'Rebuilt in the isometric lesson style Laura picked.' },
        { text: 'Added the fixed-costs price card at 0:11 and the budget pie at 1:06.' },
        { text: 'Narrator re-recorded at 150 wpm.' },
      ],
    },
    {
      id: 'ver_money_3', projectId: 'prj_money_lesson', n: 3, src: media.video('money_v3'), poster: media.poster('money_v3'), strip: media.poster('money_v3_strip'), duration: 91.9,
      createdAt: ago(5 * H), by: 'claude', via: 'Eduardo’s Claude Code',
      changes: [
        { text: 'Intro cut from 6.0 s to 3.2 s; the title lands at 0:03.', noteId: 'nte_m0a' },
        { text: 'Price rows 20% larger with stronger contrast.', noteId: 'nte_m0b' },
        { text: 'Lesson-yellow background behind the price card.' },
      ],
    },
    { id: 'ver_hub_1', projectId: 'prj_hub_ugc', n: 1, src: media.video('creator'), poster: media.poster('creator'), duration: 15.04, createdAt: ago(3 * D), by: 'marco', changes: [{ text: 'First cut, white captions.' }] },
    { id: 'ver_hub_2', projectId: 'prj_hub_ugc', n: 2, src: media.video('creator'), poster: media.poster('creator'), duration: 15.04, createdAt: ago(3 * H), by: 'claude', via: 'Marco’s Claude Code', changes: [{ text: 'Captions restyled in GL Teal 400 on dark teal, per the brand rules skill.' }, { text: 'End card: Family Hub, From $79.' }] },
    { id: 'ver_spend_1', projectId: 'prj_spend', n: 1, src: media.video('host'), poster: media.poster('host'), duration: 15.04, createdAt: ago(1 * D), by: 'claude', via: 'Marco’s Claude Code', changes: [{ text: 'Host performance only; b-roll placeholders.' }] },
    { id: 'ver_safe_1', projectId: 'prj_safekids', n: 1, src: media.video('teen'), poster: media.poster('teen'), duration: 15.04, createdAt: ago(7 * D), by: 'marco', changes: [{ text: 'First cut.' }] },
    { id: 'ver_safe_2', projectId: 'prj_safekids', n: 2, src: media.video('teen'), poster: media.poster('teen'), duration: 15.04, createdAt: ago(2 * D), by: 'claude', via: 'Eduardo’s Claude Code', changes: [{ text: 'Hook tightened to 1.4 s.' }, { text: 'Price line “From $79” added with the 30-day guarantee.' }] },
    { id: 'ver_fx_1', projectId: 'prj_effects', n: 1, src: media.fx('photo_collage.mp4'), poster: media.fx('photo_collage.jpg'), duration: 6.43, createdAt: ago(2 * D), by: 'claude', via: 'Eduardo’s Claude Code', changes: [{ text: 'Photo Collage Story on the creator line.' }] },
    { id: 'ver_asp_1', projectId: 'prj_aspire_w2', n: 1, src: media.video('clip_ui'), poster: media.poster('clip_ui'), duration: 5.17, createdAt: ago(1 * D), by: 'claude', via: 'Eduardo’s Claude Code', changes: [{ text: 'Ad 1 rough cut.' }] },
    { id: 'ver_asp_w1', projectId: 'prj_aspire_w1', n: 1, src: media.video('clip_numbers'), poster: media.poster('clip_numbers'), duration: 5.17, createdAt: ago(7 * D), by: 'marco', changes: [{ text: 'Final.' }] },
    { id: 'ver_lumen_1', projectId: 'prj_lumen_serum', n: 1, src: media.fx('before_after.mp4'), poster: media.fx('before_after.jpg'), duration: 3.1, createdAt: ago(2 * H), by: 'claude', via: 'Marco’s Claude Code', changes: [{ text: 'Before-and-after split, 3 seconds.' }] },
  ];

  /* Timelines: every project with versions has a main one; some hold several videos. */
  const timelines: Timeline[] = [];
  const mainTl = (pid: string) => `tl_${pid.replace(/^prj_/, '')}`;
  // every project has a first timeline from the start, rendered or not: nobody should have to make one
  projects.forEach((p) => {
    timelines.push({ id: mainTl(p.id), projectId: p.id, name: p.id === 'prj_hub_ugc' ? 'Jordan' : p.id === 'prj_aspire_w2' ? 'Ad 1 · Four levers' : 'Main', aspect: p.aspect, order: 0, createdAt: p.createdAt, reviewVersionId: p.reviewVersionId, approvedVersionId: p.approvedVersionId });
  });
  const versions: Version[] = rawVersions.map((v) => ({ ...v, timelineId: mainTl(v.projectId) }));
  // Family Hub UGC: the same script, one video per speaker, all three out for review
  const extra = (pid: string, id: string, name: string, order: number, vs: Omit<Version, 'timelineId' | 'projectId'>[], review?: boolean) => {
    timelines.push({ id, projectId: pid, name, aspect: '9:16', order, createdAt: ago(2 * D), reviewVersionId: review ? vs[vs.length - 1].id : undefined });
    vs.forEach((v) => { versions.push({ ...v, projectId: pid, timelineId: id }); projects.find((p) => p.id === pid)!.versionIds.push(v.id); });
  };
  extra('prj_hub_ugc', 'tl_hub_dana', 'Dana', 1, [
    { id: 'ver_hub_dana_1', n: 1, src: media.video('host'), poster: media.poster('host'), duration: 15.04, createdAt: ago(3 * H), by: 'claude', via: 'Marco’s Claude Code', changes: [{ text: 'Dana reads Jordan’s script at a desk. Captions in GL Teal 400.' }] },
  ], true);
  extra('prj_hub_ugc', 'tl_hub_mia', 'Mia', 2, [
    { id: 'ver_hub_mia_1', n: 1, src: media.video('teen'), poster: media.poster('teen'), duration: 15.04, createdAt: ago(3 * H), by: 'claude', via: 'Marco’s Claude Code', changes: [{ text: 'Mia’s version: the kid’s side of the family calendar.' }] },
  ], true);
  // Aspire week 2: four ads, four timelines
  ([['tl_asp_2', 'Ad 2 · Fake degree', 'clip_numbers'], ['tl_asp_3', 'Ad 3 · Business IQ', 'clip_charts'], ['tl_asp_4', 'Ad 4 · Generations', 'clip_flow']] as const).forEach(([id, name, clip], i) =>
    extra('prj_aspire_w2', id, name, i + 1, [{ id: `ver_${id}_1`, n: 1, src: media.video(clip), poster: media.poster(clip), duration: 5.17, createdAt: ago(1 * D - i * 30), by: 'claude', via: 'Eduardo’s Claude Code', changes: [{ text: 'Rough cut.' }] }]));

  const circle = (cx: number, cy: number, rx: number, ry: number): [number, number][] =>
    Array.from({ length: 34 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2 + 0.3;
      return [cx + Math.cos(a) * rx * (1 + (i % 5) * 0.012), cy + Math.sin(a) * ry * (1 - (i % 3) * 0.01)];
    });

  const notes: Note[] = [
    // v2 notes, fixed in v3
    {
      id: 'nte_m0a', projectId: 'prj_money_lesson', versionId: 'ver_money_2', t: 1.0, authorId: 'laura', createdAt: ago(2 * D + 4 * H),
      body: 'The intro is too long. We lose people before the title shows up.', visibility: 'everyone', status: 'fixed', fixedInVersionId: 'ver_money_3',
      replies: [{ id: 'rep_1', authorId: 'claude', body: 'Cut the intro from 6.0 s to 3.2 s and brought the title in at 0:03.', createdAt: ago(5 * H) }],
    },
    {
      id: 'nte_m0b', projectId: 'prj_money_lesson', versionId: 'ver_money_2', t: 22.0, tEnd: 26.0, authorId: 'maya', createdAt: ago(2 * D + 3 * H),
      body: 'Prices are hard to read on a phone.', visibility: 'everyone', status: 'fixed', fixedInVersionId: 'ver_money_3',
      replies: [{ id: 'rep_2', authorId: 'claude', body: 'Price rows are 20% larger, with Outline ink on Slab cream for contrast.', createdAt: ago(5 * H) }],
    },
    // v3 notes
    {
      id: 'nte_m1', projectId: 'prj_money_lesson', versionId: 'ver_money_3', t: 2.5, authorId: 'laura', createdAt: ago(1 * H + 10),
      body: 'Better! The hook still takes a beat. Can “Spent last month: $???” be on screen from the very first frame?', visibility: 'everyone', status: 'open', replies: [],
    },
    {
      id: 'nte_m2', projectId: 'prj_money_lesson', versionId: 'ver_money_3', t: 22.0, tEnd: 27.5, authorId: 'maya', createdAt: ago(62),
      body: 'Love this card. Could the old prices strike through one at a time, with a tick for each new one?', visibility: 'everyone', status: 'open',
      drawing: [{ color: '#FBE18B', points: circle(0.62, 0.47, 0.2, 0.09) }],
      replies: [{ id: 'rep_3', authorId: 'laura', body: '+1, and a little sound on each tick.', createdAt: ago(55) }],
    },
    {
      id: 'nte_m3', projectId: 'prj_money_lesson', versionId: 'ver_money_3', t: 44.0, authorId: 'mark', createdAt: ago(42),
      body: '“$17.99/mo” needs “plus tax” under it, at the same size as the price.', visibility: 'everyone', status: 'open', replies: [],
    },
    {
      id: 'nte_m5', projectId: 'prj_money_lesson', versionId: 'ver_money_3', t: 58.0, tEnd: 63.0, authorId: 'sofia', createdAt: ago(35),
      body: 'VO sits about 2 dB under the music here. Duck the music before we send v4.', visibility: 'studio', status: 'open', replies: [],
    },
    {
      id: 'nte_m4', projectId: 'prj_money_lesson', versionId: 'ver_money_3', t: 66.0, authorId: 'laura', createdAt: ago(18),
      body: 'The pie should use our lesson palette (blue, yellow, lavender) instead of pink.', visibility: 'everyone', status: 'open',
      drawing: [{ color: '#FBE18B', points: circle(0.37, 0.5, 0.17, 0.1) }],
      replies: [],
    },
    {
      id: 'nte_m6', projectId: 'prj_money_lesson', versionId: 'ver_money_3', t: 77.0, authorId: 'maya', createdAt: ago(3 * H),
      body: 'Can we round the salary to $62k? Easier to read at a glance.', visibility: 'everyone', status: 'resolved',
      replies: [
        { id: 'rep_4', authorId: 'mark', body: 'Let’s keep the exact figure. It’s from the survey we cite on screen.', createdAt: ago(2 * H + 40) },
        { id: 'rep_5', authorId: 'maya', body: 'Fair. Resolving.', createdAt: ago(2 * H + 30) },
      ],
    },
    // Family Hub UGC: v1 note fixed in v2
    {
      id: 'nte_h1', projectId: 'prj_hub_ugc', versionId: 'ver_hub_1', t: 3.2, authorId: 'laura', createdAt: ago(2 * D),
      body: 'Captions should be in our teal, not white.', visibility: 'everyone', status: 'fixed', fixedInVersionId: 'ver_hub_2',
      replies: [{ id: 'rep_6', authorId: 'claude', body: 'Captions are GL Teal 400 on GL Teal 1000, per the brand rules skill.', createdAt: ago(3 * H) }],
    },
    {
      id: 'nte_h2', projectId: 'prj_hub_ugc', versionId: 'ver_hub_dana_1', t: 6.5, authorId: 'maya', createdAt: ago(70),
      body: 'Dana sounds great. Can the price card come in a second earlier?', visibility: 'everyone', status: 'open', replies: [],
    },
    // Safe Kids: approved
    {
      id: 'nte_s1', projectId: 'prj_safekids', versionId: 'ver_safe_1', t: 1.0, authorId: 'maya', createdAt: ago(5 * D),
      body: 'Hook is slow. Start on “Independence”.', visibility: 'everyone', status: 'fixed', fixedInVersionId: 'ver_safe_2',
      replies: [{ id: 'rep_7', authorId: 'claude', body: 'The cut now opens on “Independence” at 0:00.2.', createdAt: ago(2 * D) }],
    },
    // Spend smarter: studio notes
    {
      id: 'nte_p1', projectId: 'prj_spend', versionId: 'ver_spend_1', t: 6.0, tEnd: 9.0, authorId: 'marco', createdAt: ago(40),
      body: 'B-roll here: the hourglass prop, slow push-in.', visibility: 'studio', status: 'claude', replies: [{ id: 'rep_8', authorId: 'claude', body: 'Generating with the Isometric lesson style. 2 of 6 shots ready.', createdAt: ago(4) }],
    },
    // notes on lines of the Doc: the same note, anchored to a paragraph
    {
      id: 'nte_d1', projectId: 'prj_money_lesson', versionId: '', t: 0, blockId: 'blk_ml_hook', authorId: 'laura', createdAt: ago(3 * H + 20),
      body: 'Can the hook say “bills” instead of “fixed costs”? Parents search for bills.', visibility: 'everyone', status: 'open',
      replies: [{ id: 'rep_d1', authorId: 'sofia', body: 'Yes for the hook. The lesson itself keeps the real term.', createdAt: ago(3 * H) }],
    },
    {
      id: 'nte_d2', projectId: 'prj_hub_launch', versionId: '', t: 0, blockId: 'blk_hl_ask', authorId: 'eduardo', createdAt: ago(2 * H + 30),
      body: 'Lead with the kitchen scene. It is the only take where the Hub is on screen from the first second.', visibility: 'studio', status: 'open', replies: [],
    },
    {
      id: 'nte_l1', projectId: 'prj_lumen_serum', versionId: 'ver_lumen_1', t: 1.4, authorId: 'nina', createdAt: ago(80),
      body: 'Love the cut at 0:01. Can the “after” hold half a second longer?', visibility: 'everyone', status: 'open', replies: [],
    },
  ];

  const lib = (x: Partial<LibraryItem> & Pick<LibraryItem, 'id' | 'kind' | 'name' | 'description'>): LibraryItem => ({
    workspaceId: 'greenlight', images: [], tags: [], usedIn: [], createdAt: ago(20 * D), updatedAt: ago(3 * D), by: 'ana', ...x,
  });

  const library: LibraryItem[] = [
    lib({ id: 'lib_gl_logo', kind: 'brand', name: 'Logo', images: [media.img('p16.jpg')], tags: ['logo'], usedIn: ['prj_money_lesson', 'prj_hub_ugc', 'prj_safekids'],
      description: 'Greenlight wordmark. GL Teal 400 on GL Teal 1000, or GL Teal 1000 on white. Never directly on a photo: put it on the frame.', board: { x: 40, y: 80, w: 260 } }),
    lib({ id: 'lib_gl_colors', kind: 'brand', name: 'Colours', images: [media.img('p36.jpg')], tags: ['colour'], usedIn: ['prj_money_lesson', 'prj_hub_ugc'],
      description: 'Core: GL Teal 400 and GL Teal 1000. Lessons add Lesson blue and Lesson yellow. Pink is never used.',
      colors: [
        { name: 'GL Teal 400', hex: '#00D9B4' }, { name: 'GL Teal 1000', hex: '#003835' }, { name: 'Neutral 1000', hex: '#1B1B1B' }, { name: 'Neutral 200', hex: '#F2F0EB' },
        { name: 'Lesson blue', hex: '#ABCDD3' }, { name: 'Lesson yellow', hex: '#F6DC8B' }, { name: 'Lavender', hex: '#B5A1B8' }, { name: 'Outline ink', hex: '#262421' },
      ], board: { x: 320, y: 80, w: 260 } }),
    lib({ id: 'lib_gl_type', kind: 'brand', name: 'Type and corners', images: [media.img('p53.jpg')], tags: ['type'],
      description: 'Greenlight Sans for headlines (we don’t have the files; use Poppins 700). Poppins for captions. Corners: 24 px on frames, 12 px on cards.',
      fonts: [{ name: 'Greenlight Sans', role: 'Headlines' }, { name: 'Poppins', role: 'Captions, UI, fallback' }], board: { x: 600, y: 80, w: 260 } }),

    lib({ id: 'lib_ch_creator', kind: 'character', name: 'Jordan', images: [media.poster('creator')], video: media.video('creator'), tags: ['creator', 'UGC'], usedIn: ['prj_hub_ugc', 'prj_effects'],
      description: 'Late-20s parent and creator. Talks to camera in a bright living room. Use for UGC and testimonials. Casual, quick, a little dry.', board: { x: 40, y: 460, w: 180 } }),
    lib({ id: 'lib_ch_host', kind: 'character', name: 'Dana', images: [media.poster('host')], video: media.video('host'), tags: ['host', 'explainer'], usedIn: ['prj_spend'],
      description: 'Calm, credible explainer host at a desk. Use for lessons and product walkthroughs. Never sells; explains.', board: { x: 240, y: 460, w: 180 } }),
    lib({ id: 'lib_ch_teen', kind: 'character', name: 'Mia', images: [media.poster('teen')], video: media.video('teen'), tags: ['teen'], usedIn: ['prj_safekids'],
      description: '13-year-old Greenlight user. Use for kid-voice hooks about independence. Never gives financial advice.', board: { x: 440, y: 460, w: 180 } }),

    lib({ id: 'lib_pr_hub', kind: 'product', name: 'Family Hub', images: [media.img('hub_1.jpg'), media.img('hub_2.jpg'), media.img('hub_3.jpg')], tags: ['hardware'], usedIn: ['prj_hub_ugc', 'prj_money_lesson', 'prj_holiday'],
      description: 'Kitchen-counter screen with the family calendar, chores and allowance. From $79. 30-day money-back guarantee. Say “Family Hub”, never “the Hub”.', board: { x: 920, y: 80, w: 220 } }),
    lib({ id: 'lib_pr_safekids', kind: 'product', name: 'Safe Kids', images: [media.img('safekids_1.jpg'), media.img('safekids_2.jpg'), media.img('safekids_3.jpg')], tags: ['hardware'], usedIn: ['prj_safekids'],
      description: 'Location and safety for kids, without a phone. From $79. Lead with independence, not fear.', board: { x: 1160, y: 80, w: 220 } }),
    lib({ id: 'lib_pr_card', kind: 'product', name: 'Greenlight Card', images: [media.img('card_1.jpg'), media.img('card_2.jpg'), media.img('card_3.jpg')], tags: ['card'], usedIn: ['prj_holiday'],
      description: 'The debit card for kids and teens. Show the card in a hand or a wallet, never flat on a table.', board: { x: 920, y: 330, w: 220 } }),
    lib({ id: 'lib_pr_chores', kind: 'product', name: 'Chores', images: [media.img('chores_1.jpg'), media.img('chores_2.jpg'), media.img('chores_3.jpg')], tags: ['app'],
      description: 'Chores and allowance in the app. Pair with Family Hub when the kitchen is on screen.', board: { x: 1160, y: 330, w: 220 } }),
    lib({ id: 'lib_pr_invest', kind: 'product', name: 'Invest', images: [media.img('invest_1.jpg'), media.img('invest_2.jpg'), media.img('invest_3.jpg')], tags: ['app'],
      description: 'Investing for teens with parent approval. Needs the investing disclosure (see Price and legal lines).', board: { x: 920, y: 580, w: 220 } }),
    lib({ id: 'lib_pr_levelup', kind: 'product', name: 'Level Up', images: [media.img('levelup_1.jpg'), media.img('levelup_2.jpg'), media.img('levelup_3.jpg')], tags: ['app'],
      description: 'Money games and lessons inside the app. Use with the Money lesson format.', board: { x: 1160, y: 580, w: 220 } }),

    lib({ id: 'lib_st_glossy', kind: 'style', name: 'Glossy frame', images: [media.img('gl_2.jpg'), media.img('gl_3.jpg'), media.img('gl_7.jpg'), media.img('gl_8.jpg')], tags: ['statics'], usedIn: ['prj_holiday'],
      description: 'A real photo inside a soft, glossy teal frame, like the app’s screen. Headline in Poppins 700 under it, price badge bottom right.', board: { x: 40, y: 760, w: 240 } }),
    lib({ id: 'lib_st_collage', kind: 'style', name: 'Paper collage', images: [media.img('ai_collage1.jpg'), media.img('ai_collage2.jpg'), media.img('gl_10.jpg'), media.img('gl_11.jpg')], tags: ['statics'], usedIn: ['prj_holiday'],
      description: 'Cut-paper props (houses, calendars, trees) layered around real photos on GL Teal 1000.', board: { x: 300, y: 760, w: 240 } }),
    lib({ id: 'lib_st_lesson', kind: 'style', name: 'Isometric lesson', images: [media.poster('money_v2'), media.img('prop_calendar.webp'), media.img('prop_hourglass_1.webp'), media.img('prop_coins_1.webp')], tags: ['video', 'lessons'], usedIn: ['prj_money_lesson', 'prj_spend'],
      description: 'Pastel isometric props with an Outline ink stroke, on Lesson blue or Lesson yellow. Cards slide in on a slight diagonal.', board: { x: 560, y: 760, w: 240 } }),
    lib({ id: 'lib_st_real', kind: 'style', name: 'Real life', images: [media.img('ai_hub1.jpg'), media.img('ai_hub2.jpg'), media.img('hub_2.jpg')], tags: ['photo'], usedIn: [],
      description: 'Plain, warm family photography in real kitchens. No frames, no props. Natural light, slightly lifted blacks.', board: { x: 820, y: 830, w: 240 } }),

    lib({ id: 'lib_vo_narrator', kind: 'voice', name: 'Narrator', audio: media.audio('narrator'), tags: ['lessons'], usedIn: ['prj_money_lesson'],
      description: 'Warm, unhurried narrator for Money lessons. About 150 words a minute. Smiles on numbers.',
      voice: { accent: 'US, neutral', settings: { stability: 0.62, style: 0.3, speed: 1 }, takes: [
        { id: 'tk_1', text: 'Fixed costs are the bills that stay the same every month.', src: media.audio('narrator'), duration: 3.4, createdAt: ago(2 * D), by: 'marco' },
      ] }, board: { x: 40, y: 1120, w: 260 } }),
    lib({ id: 'lib_vo_creator', kind: 'voice', name: 'Jordan', audio: media.audio('voice_creator'), tags: ['UGC'], usedIn: ['prj_hub_ugc'],
      description: 'Jordan’s own voice, cloned with consent. Casual, quick.', voice: { accent: 'US', settings: { stability: 0.45, style: 0.55, speed: 1.05 }, takes: [] }, board: { x: 320, y: 1120, w: 260 } }),
    lib({ id: 'lib_vo_host', kind: 'voice', name: 'Dana', audio: media.audio('voice_host'), tags: ['explainer'], usedIn: ['prj_spend'],
      description: 'Dana’s voice. Even and clear; good for numbers.', voice: { accent: 'US', settings: { stability: 0.7, style: 0.2, speed: 0.98 }, takes: [] }, board: { x: 600, y: 1120, w: 260 } }),
    lib({ id: 'lib_vo_teen', kind: 'voice', name: 'Mia', audio: media.audio('voice_teen'), tags: ['teen'], usedIn: ['prj_safekids'],
      description: 'Mia’s voice. Bright, a little fast. Parent consent on file.', voice: { accent: 'US', settings: { stability: 0.5, style: 0.5, speed: 1.08 }, takes: [] }, board: { x: 880, y: 1120, w: 260 } }),

    lib({ id: 'lib_sk_brand', kind: 'skill', name: 'Greenlight brand rules', tags: ['always'], usedIn: ['prj_money_lesson', 'prj_hub_ugc', 'prj_safekids', 'prj_spend'], by: 'eduardo',
      description: 'Read before making anything for Greenlight.',
      skill: { trigger: 'Any Greenlight video, static or script.', body: `# Greenlight brand rules

- Colours: GL Teal 400 (#00D9B4) and GL Teal 1000 (#003835). Lessons add Lesson blue and Lesson yellow. **Never pink.**
- Type: Poppins 700 for headlines until we get Greenlight Sans; Poppins 500 for captions.
- Say "Family Hub", "Safe Kids", "Greenlight Card". Never "the Hub".
- Kids are never the ones giving financial advice. Parents and hosts explain; kids react.
- Every price shows the guarantee or the disclaimer from **Price and legal lines**.
- End cards: product name, "From $79" when it applies, the Greenlight logo on the frame.` }, board: { x: 1240, y: 830, w: 280 } }),
    lib({ id: 'lib_sk_lesson', kind: 'skill', name: 'Money lesson format', tags: ['format'], usedIn: ['prj_money_lesson', 'prj_spend'], by: 'eduardo',
      description: 'The structure every Money lesson follows.',
      skill: { trigger: 'A Money lesson, or any explainer about a money concept.', body: `# Money lesson format

1. **Hook, 0–3 s.** A question with a number on screen from frame one ("Spent last month: $???").
2. **The idea, 3–15 s.** One sentence, one title card.
3. **Three examples, 15–60 s.** Everyday, specific, priced.
4. **The rule of thumb, 60–80 s.** One chart, three colours from the lesson palette.
5. **Close, 80–92 s.** Where Greenlight helps. No hard sell.

Style: Isometric lesson. Voice: Narrator.` }, board: { x: 1240, y: 1120, w: 280 } }),
    lib({ id: 'lib_sk_legal', kind: 'skill', name: 'Price and legal lines', tags: ['legal'], usedIn: ['prj_money_lesson', 'prj_safekids'], by: 'mark',
      description: 'Disclaimers Mark signs off on. Use the exact wording.',
      skill: { trigger: 'Any price, plan, or investing claim on screen.', body: `# Price and legal lines

- Any monthly price: "plus tax" directly under it, same size.
- Hardware: "30-day money-back guarantee".
- Investing: "Investing involves risk, including loss of principal." on screen for at least 2 s.
- Survey numbers stay exact and carry the source.` }, board: { x: 1540, y: 830, w: 280 } }),
    lib({ id: 'lib_sk_fx', kind: 'skill', name: 'video-effects', tags: ['effects'], usedIn: ['prj_effects', 'prj_hub_ugc'], by: 'eduardo',
      description: '101 motion-design effects for talking-head videos (Orbit, Paper Cut, Clone Chorus…). Installed in Claude Code as a skill.',
      skill: { trigger: 'A talking-head video that needs a hook, a list, a callout or a transition.', body: `# video-effects

Installed at \`~/.claude/skills/video-effects\`. Prep the speaker once (cut-out, tracking, timed transcript), then apply effects by id:

- \`paper_cut\`, \`clone_chorus\`, \`comic_panel\`, \`kinetic_captions\`, \`photo_collage\`, \`before_after\` …

Render with the brand: accent GL Teal 400, ink GL Teal 1000, font Poppins.` }, board: { x: 1540, y: 1120, w: 280 } }),
    // Skills that make something: Home's console offers them as places to start (screens/home/skills.ts). The tag
    // names the view each one works in.
    // Each carries an example of what it makes (its picture and its video are a real result from this workspace).
    lib({ id: 'lib_sk_vsl', kind: 'skill', name: 'Create VSL video v1', tags: ['run', 'editor'], by: 'eduardo', updatedAt: ago(1 * D),
      images: [media.poster('host')], video: media.video('host'), usedIn: ['prj_spend', 'prj_hub_launch'],
      description: 'A sales video from a product page: script, voice and a first cut.',
      skill: { trigger: 'A product or an offer that needs a video sales letter.', body: `# Create VSL video

1. Read the product page and the brand rules.
2. Write the script: hook, problem, proof, offer.
3. Pick a voice and record the read.
4. Lay the first cut, with captions.` }, board: { x: 1240, y: 1410, w: 280 } }),
    lib({ id: 'lib_sk_lessonvid', kind: 'skill', name: 'Lesson video from a script v3', tags: ['run', 'editor'], by: 'eduardo', updatedAt: ago(1 * D + 5 * H),
      images: [media.poster('money_v2')], video: media.video('money_v3'), usedIn: ['prj_money_lesson', 'prj_spring_goal', 'prj_spend'],
      description: 'A narrated lesson from a script: frames, motion, voice and captions.',
      skill: { trigger: 'A lesson script that is approved.', body: `# Lesson video from a script

1. Split the script into scenes and draw each frame.
2. Animate the frames in order.
3. Record the narrator and time the captions.
4. Lay the cut with its title and end cards.` }, board: { x: 1840, y: 1410, w: 280 } }),
    lib({ id: 'lib_sk_ugc', kind: 'skill', name: 'UGC ad from a product page v2', tags: ['run', 'editor'], by: 'ana', updatedAt: ago(2 * D),
      images: [media.poster('creator')], video: media.video('creator'), usedIn: ['prj_hub_ugc', 'prj_spring_parent'],
      description: 'Three creator-style hooks and a 20-second vertical ad.',
      skill: { trigger: 'A product page and a creator from the Library.', body: `# UGC ad from a product page

1. Pull the claims and the price from the page.
2. Write three hooks a creator would say out loud.
3. Generate the takes with a character.
4. Cut the strongest hook, with captions.` }, board: { x: 1540, y: 1410, w: 280 } }),
    lib({ id: 'lib_sk_story', kind: 'skill', name: 'Storyboard from a script v1', tags: ['run', 'canvas'], by: 'eduardo', updatedAt: ago(4 * D),
      images: ['clip_ui', 'clip_charts', 'clip_misc', 'clip_numbers', 'clip_flow', 'clip_speed', 'clip_to3d', 'clip_canvas'].map((n) => media.poster(n)), usedIn: ['prj_money_lesson', 'prj_spring_goal'],
      description: 'One frame for every line of a script, laid out in order.',
      skill: { trigger: 'A script that is ready to be seen.', body: `# Storyboard from a script

1. Split the script into scenes, one per sentence.
2. Draw one frame per scene in the project's style.
3. Lay the frames on the Canvas, each over its line.` }, board: { x: 1240, y: 1700, w: 280 } }),
    lib({ id: 'lib_sk_teaser', kind: 'skill', name: 'Cut a teaser from an interview v1', tags: ['run', 'editor'], by: 'marco', updatedAt: ago(5 * D),
      images: [media.poster('teen')], video: media.video('teen'), usedIn: ['prj_safekids', 'prj_spring_teaser'],
      description: 'The three strongest moments of a long take, cut to 30 seconds.',
      skill: { trigger: 'Long footage of someone talking.', body: `# Cut a teaser from an interview

1. Transcribe the footage and mark the strongest lines.
2. Keep three moments that stand on their own.
3. Cut them together with captions and a title card.` }, board: { x: 1540, y: 1700, w: 280 } }),
    lib({ id: 'lib_sk_wide', kind: 'skill', name: 'Side-by-side ad for YouTube v1', tags: ['run', 'editor'], by: 'marco', updatedAt: ago(3 * D),
      images: [media.wide('duet.jpg')], video: media.wide('duet.mp4'), usedIn: ['prj_hub_launch'],
      description: 'Two people answer one question at once, cut for a wide screen.',
      skill: { trigger: 'A product that a parent and a kid see differently.', body: `# Side-by-side ad for YouTube

1. Write the one question both people answer.
2. Generate the two takes with characters.
3. Cut them side by side, so the answers land together.
4. Close on the end card.` }, board: { x: 1840, y: 1700, w: 280 } }),
    lib({ id: 'lib_sk_statics', kind: 'skill', name: 'Static ads in three styles v2', tags: ['run', 'canvas'], by: 'ana', updatedAt: ago(2 * D + 6 * H),
      images: ['ai_collage1.jpg', 'ai_glossy1.jpg', 'ai_hub1.jpg', 'ai_collage2.jpg', 'ai_glossy2.jpg', 'ai_hub2.jpg'].map((f) => media.img(f)), usedIn: ['prj_holiday'],
      description: 'One offer as six static ads in three visual directions, side by side.',
      skill: { trigger: 'An offer that needs static ads to test.', body: `# Static ads in three styles

1. Pull the claim, the price and the offer from the page.
2. Design the ad as a collage, glossy and a photograph.
3. Lay two of each on the Canvas to compare.` }, board: { x: 1540, y: 1990, w: 280 } }),
    // skills that make no picture: a check hands over what it found, a change to code what it bought
    lib({ id: 'lib_sk_brandcheck', kind: 'skill', name: 'Brand check v2', tags: ['run', 'editor'], by: 'ana', updatedAt: ago(1 * D + 2 * H), usedIn: ['prj_money_lesson', 'prj_hub_ugc'],
      description: 'Checks a cut against the brand rules and lists what breaks them, each at its moment.',
      skill: { trigger: 'A cut that is about to go to the client.', body: `# Brand check

1. Read the brand rules and the legal lines.
2. Look at every scene of the cut.
3. List what breaks a rule, at its moment.
4. Offer to fix it in the next version.` } }),
    lib({ id: 'lib_sk_rendercheck', kind: 'skill', name: 'Render error check v1', tags: ['run', 'editor'], by: 'marco', updatedAt: ago(3 * D + 4 * H), usedIn: ['prj_hub_ugc'],
      description: 'Finds what would fail or spoil a render before it is made.',
      skill: { trigger: 'Before a render.', body: `# Render error check

1. Open every clip and font the timeline uses.
2. Measure the audio and look for gaps.
3. List what would spoil the render, at its moment.
4. Offer the fix for each.` } }),
    lib({ id: 'lib_sk_codeopt', kind: 'skill', name: 'Optimize composition code v1', tags: ['run', 'editor'], by: 'eduardo', updatedAt: ago(4 * D + 3 * H), usedIn: ['prj_money_lesson'],
      description: 'Makes a motion graphic’s code render faster without changing a single frame.',
      skill: { trigger: 'A motion graphic that renders slowly.', body: `# Optimize composition code

1. Time the render, frame by frame.
2. Find what is worked out again on every frame.
3. Rewrite it and render both versions.
4. Keep the change only if no frame differs.` } }),
    lib({ id: 'lib_sk_recap', kind: 'skill', name: 'Weekly performance recap v1', tags: ['run', 'doc'], by: 'eduardo', updatedAt: ago(6 * D),
      description: 'One page on what was made, reviewed and shipped this week.',
      skill: { trigger: 'The end of a week.', body: `# Weekly performance recap

1. Count the renders, comments and what shipped.
2. Name what is waiting, and on whom.
3. Write one page a client reads in a minute.` }, board: { x: 1240, y: 1990, w: 280 } }),
  ];

  /* Libraries are canvases made of sections. Greenlight has its brand kit and a board of holiday references. */
  const SEC: Record<string, { x: number; y: number; w: number; h: number }> = {
    brand: { x: 0, y: 0, w: 1000, h: 380 }, character: { x: 1080, y: 0, w: 720, h: 560 },
    product: { x: 0, y: 460, w: 1000, h: 560 }, voice: { x: 1080, y: 640, w: 720, h: 380 },
    style: { x: 0, y: 1100, w: 1000, h: 520 }, skill: { x: 1080, y: 1100, w: 720, h: 520 },
  };
  const libraries: Library[] = [
    {
      id: 'lbr_gl_brand', workspaceId: 'greenlight', name: 'Greenlight brand kit', description: 'Everything that makes a Greenlight video look and sound like Greenlight.',
      createdAt: ago(30 * D), updatedAt: ago(3 * D), by: 'ana',
      sections: (['brand', 'character', 'product', 'voice', 'style', 'skill'] as const).map((k) => ({ id: `sec_gl_${k}`, kind: k, title: { brand: 'Brand', character: 'Characters', product: 'Products', voice: 'Voices', style: 'Styles', skill: 'Skills' }[k], ...SEC[k] })),
    },
    {
      id: 'lbr_gl_holiday', workspaceId: 'greenlight', name: 'Holiday references', description: 'What we’re pulling from for the holiday push.',
      createdAt: ago(4 * D), updatedAt: ago(1 * D), by: 'ana',
      sections: [
        { id: 'sec_hol_mood', kind: 'custom', title: 'Mood', x: 0, y: 0, w: 1000, h: 520 },
        { id: 'sec_hol_gifts', kind: 'product', title: 'Gifts', x: 1080, y: 0, w: 720, h: 520 },
      ],
    },
  ];
  library.forEach((i) => { if (i.workspaceId === 'greenlight') { i.libraryId = 'lbr_gl_brand'; i.sectionId = `sec_gl_${i.kind}`; } });
  // a library of one's own: only its owner sees it, until a thing is moved to a shared one
  libraries.push(
    { id: 'lbr_me_eduardo', workspaceId: 'greenlight', ownerId: 'eduardo', name: 'Sketchbook', description: 'Only you see this. Share a thing when the team should have it.', createdAt: ago(20 * D), updatedAt: ago(2 * D), by: 'eduardo', sections: [{ id: 'sec_me_ed', kind: 'custom', title: 'Keeps', x: 0, y: 0, w: 1000, h: 520 }] },
    { id: 'lbr_me_ana', workspaceId: 'greenlight', ownerId: 'ana', name: 'Sketchbook', description: 'Only you see this. Share a thing when the team should have it.', createdAt: ago(12 * D), updatedAt: ago(1 * D), by: 'ana', sections: [{ id: 'sec_me_ana', kind: 'custom', title: 'Keeps', x: 0, y: 0, w: 1000, h: 520 }] },
  );
  library.push(
    { ...lib({ id: 'lib_me_grain', kind: 'style', name: 'Soft grain, late light', images: [media.img('ai_hub2.jpg')], tags: ['look'], by: 'eduardo', description: 'A look I keep coming back to: low sun, soft grain, nothing glossy.' }), libraryId: 'lbr_me_eduardo', sectionId: 'sec_me_ed' },
    { ...lib({ id: 'lib_me_hands', kind: 'style', name: 'Hands and objects', images: [media.img('hub_2.jpg')], tags: ['framing'], by: 'eduardo', description: 'Close on hands doing the thing. No faces.' }), libraryId: 'lbr_me_eduardo', sectionId: 'sec_me_ed' },
    { ...lib({ id: 'lib_me_paper', kind: 'style', name: 'Paper snow test', images: [media.img('ai_collage1.jpg')], tags: ['test'], by: 'ana', description: 'Cut-paper snow over a photo. Not ready for the kit yet.' }), libraryId: 'lbr_me_ana', sectionId: 'sec_me_ana' },
  );
  library.push(
    { ...lib({ id: 'lib_hol_snow', kind: 'style', name: 'Snow at the window', images: [media.img('gl_10.jpg')], tags: ['mood'], description: 'Warm kitchen light against a cold blue window. Laura asked for snow outside.' }), libraryId: 'lbr_gl_holiday', sectionId: 'sec_hol_mood' },
    { ...lib({ id: 'lib_hol_collage', kind: 'style', name: 'Cut-paper trees', images: [media.img('ai_collage2.jpg')], tags: ['mood'], description: 'Paper trees and houses around a real photo.' }), libraryId: 'lbr_gl_holiday', sectionId: 'sec_hol_mood' },
    { ...lib({ id: 'lib_hol_glossy', kind: 'style', name: 'Glossy gift frame', images: [media.img('ai_glossy1.jpg')], tags: ['mood'], description: 'The teal frame with a ribbon.' }), libraryId: 'lbr_gl_holiday', sectionId: 'sec_hol_mood' },
    { ...lib({ id: 'lib_hol_line', kind: 'skill', name: 'Holiday copy lines', tags: ['copy'], description: 'Lines Laura approved for the season.', skill: { trigger: 'Holiday statics and videos.', body: '- “The gift that teaches them money.”\n- “Their first card. Your peace of mind.”\n- Never say “Black Friday”.' } }), libraryId: 'lbr_gl_holiday', sectionId: 'sec_hol_mood' },
    { ...lib({ id: 'lib_hol_card', kind: 'product', name: 'Greenlight Card, gift box', images: [media.img('card_2.jpg')], tags: ['gift'], description: 'The card in its holiday sleeve.' }), libraryId: 'lbr_gl_holiday', sectionId: 'sec_hol_gifts' },
    { ...lib({ id: 'lib_hol_hub', kind: 'product', name: 'Family Hub, wrapped', images: [media.img('hub_3.jpg')], tags: ['gift'], description: 'Family Hub on the kitchen counter, bow on top.' }), libraryId: 'lbr_gl_holiday', sectionId: 'sec_hol_gifts' },
  );

  /* The Library is folders. A folder (a Library record) holds anything: the six kinds of resources, and plain
     files (kind 'file': a clip, a picture, a sound). Inside it things sit in groups (its sections). These are the
     team's other folders, and Eduardo's own. Who made what is spread across the studio, so the team library shows
     the work of several people. */
  const maker: Record<string, string> = {
    lib_ch_creator: 'sofia', lib_ch_host: 'sofia', lib_ch_teen: 'marco',
    lib_st_lesson: 'eduardo', lib_st_real: 'marco', lib_vo_creator: 'marco', lib_vo_host: 'sofia', lib_vo_teen: 'sofia',
    lib_pr_chores: 'sofia', lib_pr_invest: 'marco', lib_hol_glossy: 'sofia', lib_hol_card: 'marco',
  };
  library.forEach((i) => { if (maker[i.id]) i.by = maker[i.id]; });
  const mine = libraries.find((l) => l.id === 'lbr_me_eduardo')!;
  mine.name = 'Sketchbook';
  mine.description = 'Looks and people I am still working on. Only I see this until I share a thing with the team.';
  mine.sections = [
    { id: 'sec_me_ed', kind: 'custom', title: 'Keeps', x: 0, y: 0, w: 1000, h: 420 },
    { id: 'sec_me_people', kind: 'custom', title: 'In progress', x: 1080, y: 0, w: 720, h: 420 },
  ];
  const grp = (id: string, title: string, x: number, y: number, w = 1000, h = 460): Library['sections'][number] => ({ id, kind: 'custom', title, x, y, w, h });
  libraries.push(
    { id: 'lbr_gl_props', workspaceId: 'greenlight', name: 'Lesson props', description: 'Every prop for the money lessons, cut out and ready to place.', createdAt: ago(16 * D), updatedAt: ago(5 * 60), by: 'sofia',
      sections: [grp('sec_pp_money', 'Money', 0, 0), grp('sec_pp_time', 'Time', 1080, 0, 720), grp('sec_pp_every', 'Everyday', 0, 540)] },
    { id: 'lbr_gl_footage', workspaceId: 'greenlight', name: 'Client footage', description: 'Raw takes from Greenlight’s shoots, and the scenes cut from them.', createdAt: ago(11 * D), updatedAt: ago(26 * 60), by: 'marco',
      sections: [grp('sec_ft_talk', 'Interviews', 0, 0, 720), grp('sec_ft_scene', 'Scenes', 800, 0, 1000, 620)] },
    { id: 'lbr_gl_sound', workspaceId: 'greenlight', name: 'Sound', description: 'Reads, beds and the paperwork that goes with them.', createdAt: ago(9 * D), updatedAt: ago(2 * D), by: 'marco',
      sections: [grp('sec_sd_vo', 'Voice-over', 0, 0), grp('sec_sd_music', 'Music', 1080, 0, 520)] },
    { id: 'lbr_gl_hooks', workspaceId: 'greenlight', name: 'Hooks and effects', description: 'Openers that stop the scroll. Try one on the first two seconds.', createdAt: ago(7 * D), updatedAt: ago(3 * D), by: 'ana',
      sections: [grp('sec_hk_open', 'Openers', 0, 0, 1000, 620), grp('sec_hk_look', 'Looks', 1080, 0, 1000, 620)] },
    { id: 'lbr_me_pitch', workspaceId: 'greenlight', ownerId: 'eduardo', name: 'Spring pitch', description: 'What I am collecting for the spring savings pitch. Not ready to show.', createdAt: ago(3 * D), updatedAt: ago(4 * 60), by: 'eduardo',
      sections: [grp('sec_pt_ref', 'References', 0, 0), grp('sec_pt_frames', 'Frames I like', 0, 540)] },
  );
  /* Finished videos: renders kept in the Library. Each is the project's own render (renderId), so its notes are the
     same notes wherever it is opened. The folder follows the money lesson: that project's new renders arrive here by
     themselves. A folder can sit inside another: the earlier cuts are one level down. */
  libraries.push(
    { id: 'lbr_gl_videos', workspaceId: 'greenlight', name: 'Finished videos', description: 'Renders from the projects, kept where the team looks for them.', createdAt: ago(8 * D), updatedAt: ago(5 * H), by: 'eduardo',
      sectionId: 'ssc_gl_work', syncProjectIds: ['prj_money_lesson'], sections: [grp('sec_vd_lessons', 'Lessons', 0, 0), grp('sec_vd_ugc', 'UGC', 1080, 0)] },
    { id: 'lbr_gl_cuts', workspaceId: 'greenlight', parentId: 'lbr_gl_videos', sectionId: 'sec_vd_lessons', name: 'Earlier cuts', createdAt: ago(8 * D), updatedAt: ago(3 * D), by: 'eduardo',
      sections: [grp('sec_ct_all', 'Money lesson', 0, 0)] },
  );
  const kept = (id: string, libraryId: string, sectionId: string, versionId: string, name: string, days: number): LibraryItem => {
    const v = rawVersions.find((x) => x.id === versionId)!;
    return {
      ...lib({ id, kind: 'file', name, description: '', images: [v.poster], by: 'eduardo', usedIn: [v.projectId] }), video: v.src, libraryId, sectionId,
      createdAt: ago(days * D), updatedAt: ago(days * D), file: { type: 'video', ext: 'mp4', duration: v.duration }, renderId: versionId,
    };
  };
  library.push(
    kept('lib_rd_money3', 'lbr_gl_videos', 'sec_vd_lessons', 'ver_money_3', 'Money lesson: Fixed costs · Main lesson v3', 0.2),
    kept('lib_rd_hub2', 'lbr_gl_videos', 'sec_vd_ugc', 'ver_hub_2', 'Family Hub: creator UGC · Jordan v2', 0.12),
    kept('lib_rd_spend1', 'lbr_gl_videos', 'sec_vd_ugc', 'ver_spend_1', 'Spend smarter: host explainer v1', 1),
    kept('lib_rd_money2', 'lbr_gl_cuts', 'sec_ct_all', 'ver_money_2', 'Money lesson: Fixed costs · Main lesson v2', 3),
    kept('lib_rd_money1', 'lbr_gl_cuts', 'sec_ct_all', 'ver_money_1', 'Money lesson: Fixed costs · Main lesson v1', 6),
  );
  // the top of the team's space, as someone might arrange it: two sections, and folders nobody has filed
  { const at: Record<string, string> = { lbr_gl_brand: 'ssc_gl_brand', lbr_gl_props: 'ssc_gl_brand', lbr_gl_holiday: 'ssc_gl_work' }; libraries.forEach((l) => { if (at[l.id]) l.sectionId = at[l.id]; }); }
  let fileN = 0;
  const fileIn = (libraryId: string, sectionId: string, by: string, days: number) =>
    (name: string, o: { img?: string; video?: string; audio?: string; ext: string; duration?: number; text?: string; description?: string; tags?: string[] }): LibraryItem => ({
      ...lib({ id: `lib_f_${++fileN}`, kind: 'file', name, description: o.description ?? '', images: o.img ? [o.img] : [], tags: o.tags ?? [], by }),
      video: o.video, audio: o.audio, libraryId, sectionId, createdAt: ago((days + fileN * 0.13) * D), updatedAt: ago((days + fileN * 0.13) * D),
      file: { type: o.audio ? 'audio' : o.video ? 'video' : o.img ? 'image' : 'other', ext: o.ext, duration: o.duration, text: o.text },
    });
  const prop = (f: string) => ({ img: media.img(`prop_${f}.webp`), ext: 'webp', tags: ['prop', 'isometric'] });
  const scene = (n: string) => ({ img: media.poster(n), video: media.video(n), ext: 'mp4', duration: n.startsWith('clip_') ? 5.17 : 15.04 });
  const effect = (n: string) => ({ img: media.fx(`${n}.jpg`), video: media.fx(`${n}.mp4`), ext: 'mp4', duration: 3.8, tags: ['hook'] });
  const sound = (n: string, duration: number) => ({ audio: media.audio(n), ext: n === 'music' ? 'wav' : 'mp3', duration });
  {
    const money = fileIn('lbr_gl_props', 'sec_pp_money', 'sofia', 6), time = fileIn('lbr_gl_props', 'sec_pp_time', 'ana', 5), every = fileIn('lbr_gl_props', 'sec_pp_every', 'ava', 3);
    const talk = fileIn('lbr_gl_footage', 'sec_ft_talk', 'marco', 10), cut = fileIn('lbr_gl_footage', 'sec_ft_scene', 'sofia', 4);
    const vo = fileIn('lbr_gl_sound', 'sec_sd_vo', 'marco', 8), music = fileIn('lbr_gl_sound', 'sec_sd_music', 'marco', 8);
    const opener = fileIn('lbr_gl_hooks', 'sec_hk_open', 'ana', 6), look = fileIn('lbr_gl_hooks', 'sec_hk_look', 'marco', 5);
    const ref = fileIn('lbr_me_pitch', 'sec_pt_ref', 'eduardo', 2), frame = fileIn('lbr_me_pitch', 'sec_pt_frames', 'eduardo', 1);
    library.push(
      money('Fan of banknotes', prop('banknotes')), money('Stack of gold coins', prop('coins_1')), money('Envelope with banknotes', prop('envelope')), money('Pile of receipts', prop('receipts')), money('Padlock on a ledger', prop('padlock_1')),
      time('Alarm clock', prop('alarm')), time('Wall calendar', prop('calendar')), time('Hourglass', prop('hourglass_1')), time('Stopwatch', prop('stopwatch')),
      every('Gift boxes', prop('giftboxes')), every('Goal flag', prop('goalflag')), every('Magnifier', prop('magnifier')), every('Phone with subscription apps', prop('phone_apps')), every('Suitcase', prop('suitcase')),
      talk('Jordan, kitchen interview', scene('creator')), talk('Dana, desk walkthrough', scene('host')), talk('Mia on the family calendar', scene('teen')),
      cut('Price card slides in', scene('clip_canvas')), cut('Bar chart grows', scene('clip_charts')), cut('Money flows to bills', scene('clip_flow')), cut('Props settle on the desk', scene('clip_misc')),
      cut('Numbers tick up', scene('clip_numbers')), cut('Calendar pages flip', scene('clip_speed')), cut('Card folds into 3D', scene('clip_to3d')), cut('App screen, subscriptions', scene('clip_ui')),
      vo('Narrator, first read', sound('narrator', 3.4)), vo('Jordan, pickup 2', sound('voice_creator', 6.2)), vo('Dana, slow read', sound('voice_host', 7.1)), vo('Mia, alt line', sound('voice_teen', 5.4)),
      music('Pizzicato bed, 92 bpm', sound('music', 30)),
      music('Music licence', { ext: 'pdf', text: 'Pizzicato bed, 92 bpm\nLicensed for paid social, worldwide, 12 months.\nRenew before 1 November.', description: 'The licence for the pizzicato bed.' }),
      opener('Paper cut reveal', effect('paper_cut')), opener('Checklist hook', effect('checklist')), opener('Headline match', effect('headline_match_ugc')), opener('Before and after split', effect('before_after')),
      opener('Phone mock-up', effect('phone_mockup')), opener('Kinetic captions', effect('kinetic_captions')),
      look('Photo collage', effect('photo_collage')), look('Comic panel', effect('comic_panel')), look('Light painting', effect('light_painting')), look('Living painting', effect('living_painting')),
      look('Orbit', effect('orbit')), look('Clone chorus', effect('clone_chorus')),
      ref('Key art, glossy frame', { img: media.img('gl_3.jpg'), ext: 'jpg' }), ref('Key art, price badge', { img: media.img('gl_7.jpg'), ext: 'jpg' }), ref('Glossy frame, snow outside', { img: media.img('ai_glossy2.jpg'), ext: 'jpg' }),
      ref('Level Up, game board', { img: media.img('levelup_1.jpg'), ext: 'jpg' }), ref('Calendar pages flip', scene('clip_speed')),
      frame('Cut-paper calendar', { img: media.img('gl_11.jpg'), ext: 'jpg' }), frame('Family at the Hub', { img: media.img('ai_hub1.jpg'), ext: 'jpg' }), frame('Chores, done state', { img: media.img('chores_3.jpg'), ext: 'jpg' }),
    );
  }
  /* Spring shoot: seventeen files as they came off the cards, all in one pile. It is what "organize everything I just
     uploaded to this folder" is asked about: AVA sorts it into sections and folders, and one word puts it back. */
  libraries.push({
    id: 'lbr_gl_spring', workspaceId: 'greenlight', name: 'Spring shoot', description: 'Everything from the spring savings shoot, as it came off the cards.',
    createdAt: ago(40), updatedAt: ago(12), by: 'eduardo', sectionId: 'ssc_gl_work', sections: [grp('sec_sp_up', 'Uploads', 0, 0)],
  });
  {
    const up = (name: string, o: Parameters<ReturnType<typeof fileIn>>[1], i: number): LibraryItem => ({ ...fileIn('lbr_gl_spring', 'sec_sp_up', 'eduardo', 0)(name, o), createdAt: ago(38 - i), updatedAt: ago(38 - i) });
    const still = (f: string) => ({ img: media.img(f), ext: 'jpg' });
    library.push(...[
      up('IMG_4021', still('invest_1.jpg'), 0), up('Interview take 1', scene('creator'), 1), up('B-roll kitchen 01', scene('clip_misc'), 2), up('VO scratch read', sound('voice_host', 7.1), 3),
      up('IMG_4022', still('invest_3.jpg'), 4), up('Interview take 2', scene('host'), 5), up('Spring brief v3', { ext: 'pdf', text: 'Spring savings push\nThree videos for parents: a teaser, a parent’s story, the goal jar.\nOne goal, one number, the card.' }, 6),
      up('B-roll kitchen 02', scene('clip_canvas'), 7), up('IMG_4023', still('levelup_1.jpg'), 8), up('Interview take 3', scene('teen'), 9), up('Music bed, option A', sound('music', 30), 10),
      up('IMG_4024', still('levelup_3.jpg'), 11), up('B-roll kitchen 03', scene('clip_flow'), 12), up('Interview take 4', scene('creator'), 13), up('Shot list', { ext: 'pdf', text: 'Day 1\nKitchen interview, four takes.\nB-roll: the counter, the jar, the phone.\nStills for the statics.' }, 14),
      up('IMG_4025', still('chores_2.jpg'), 15), up('IMG_4026', still('safekids_2.jpg'), 16),
    ]);
  }
  // more of the team's resources, by several people, and what Eduardo keeps to himself
  library.push(
    { ...lib({ id: 'lib_ch_family', kind: 'character', name: 'The Parkers', images: [media.img('parkers_1.jpg'), media.img('parkers_2.jpg')], tags: ['family'], by: 'sofia', usedIn: ['prj_holiday'], description: 'A family of four for everyday scenes: the car, the kitchen, the weekend. Use them when nobody speaks to camera.' }), libraryId: 'lbr_gl_brand', sectionId: 'sec_gl_character', createdAt: ago(6 * D), updatedAt: ago(9 * 60) },
    { ...lib({ id: 'lib_st_calendar', kind: 'style', name: 'Cut-paper calendar', images: [media.img('gl_11.jpg'), media.img('ai_collage1.jpg'), media.img('ai_collage2.jpg')], tags: ['paper'], by: 'marco', description: 'Flat paper shapes with a soft drop shadow, for dates and countdowns.' }), libraryId: 'lbr_gl_brand', sectionId: 'sec_gl_style', createdAt: ago(5 * D), updatedAt: ago(30 * 60) },
    { ...lib({ id: 'lib_me_dana', kind: 'character', name: 'Dana, weekend look', images: [media.poster('host')], video: media.video('host'), tags: ['test'], by: 'eduardo', description: 'Dana out of the studio: hoodie, kitchen light. Trying her for the spring pitch.' }), libraryId: 'lbr_me_eduardo', sectionId: 'sec_me_people', createdAt: ago(2 * D), updatedAt: ago(3 * 60) },
    { ...lib({ id: 'lib_me_vo', kind: 'voice', name: 'Scratch read', audio: media.audio('voice_host'), tags: ['scratch'], by: 'eduardo', description: 'My own read of the spring script, to time the cut.', voice: { accent: 'US, neutral', settings: { stability: 0.6, style: 0.3, speed: 1 }, takes: [] } }), libraryId: 'lbr_me_eduardo', sectionId: 'sec_me_people', createdAt: ago(2 * D), updatedAt: ago(2 * D) },
    { ...lib({ id: 'lib_me_card', kind: 'product', name: 'Card, matte black', images: [media.img('card_3.jpg')], tags: ['idea'], by: 'eduardo', description: 'A darker card for the teen line. An idea, not a product yet.' }), libraryId: 'lbr_me_eduardo', sectionId: 'sec_me_people', createdAt: ago(4 * D), updatedAt: ago(4 * D) },
  );

  /* Formats: projects saved so the team can make them again */
  const formats: Format[] = [
    { id: 'fmt_money', workspaceId: 'greenlight', name: 'Money lesson', category: 'Lessons', summary: 'Explainer, 9 scenes, 92 s', description: 'Hook with a number, one idea, three priced examples, a rule of thumb, a soft close.', sourceProjectId: 'prj_money_lesson', poster: media.poster('money_v2'), video: media.video('money_v2'), aspect: '9:16', scenes: 9, duration: 92, by: 'eduardo', createdAt: ago(2 * D), uses: 4 },
    { id: 'fmt_creator', workspaceId: 'greenlight', name: 'Creator testimonial', category: 'UGC', summary: 'UGC review, 4 scenes, 15 s', description: 'A parent talks to camera about one everyday problem, then the product, then the price.', sourceProjectId: 'prj_hub_ugc', poster: media.poster('creator'), video: media.video('creator'), aspect: '9:16', scenes: 4, duration: 15, by: 'marco', createdAt: ago(3 * D), uses: 7 },
    { id: 'fmt_teen', workspaceId: 'greenlight', name: 'Kid-voice hook', category: 'Hooks', summary: 'Hook, 3 scenes, 15 s', description: 'A kid opens on independence; a parent closes on safety.', sourceProjectId: 'prj_safekids', poster: media.poster('teen'), video: media.video('teen'), aspect: '9:16', scenes: 3, duration: 15, by: 'eduardo', createdAt: ago(5 * D), uses: 3 },
    { id: 'fmt_papercut', workspaceId: 'greenlight', name: 'Paper cut reveal', category: 'Hooks', summary: 'Effect hook, 2 scenes, 4 s', description: 'The speaker tears through a paper wall on the first word.', poster: media.fx('paper_cut.jpg'), video: media.fx('paper_cut.mp4'), aspect: '9:16', scenes: 2, duration: 4, by: 'ana', createdAt: ago(6 * D), uses: 5 },
    { id: 'fmt_collage', workspaceId: 'greenlight', name: 'Photo collage story', category: 'Product launch', summary: 'Product story, 5 scenes, 6 s', description: 'Family photos stack into the product on the last beat.', poster: media.fx('photo_collage.jpg'), video: media.fx('photo_collage.mp4'), aspect: '9:16', scenes: 5, duration: 6, by: 'marco', createdAt: ago(8 * D), uses: 2 },
    { id: 'fmt_before', workspaceId: 'greenlight', name: 'Before and after', category: 'UGC', summary: 'Split screen, 2 scenes, 3 s', description: 'Life before Greenlight on the left, after on the right.', poster: media.fx('before_after.jpg'), video: media.fx('before_after.mp4'), aspect: '9:16', scenes: 2, duration: 3, by: 'ana', createdAt: ago(9 * D), uses: 6 },
    // widescreen ones, so Home's row holds both shapes side by side
    { id: 'fmt_duet', workspaceId: 'greenlight', name: 'Parent and kid, side by side', category: 'UGC', summary: 'Split screen, 2 speakers, 15 s', description: 'Two people answer the same question at once: the parent on the left, the kid on the right. Made for YouTube and connected TV.', poster: media.wide('duet.jpg'), video: media.wide('duet.mp4'), aspect: '16:9', scenes: 2, duration: 15, by: 'marco', createdAt: ago(2.5 * D), uses: 3 },
    { id: 'fmt_three', workspaceId: 'greenlight', name: 'Three beats', category: 'Lessons', summary: 'Explainer, 3 panels, 5 s', description: 'One idea told in three drawn panels that move together: the number, the proof, the payoff.', poster: media.wide('triptych.jpg'), video: media.wide('triptych.mp4'), aspect: '16:9', scenes: 3, duration: 5, by: 'ana', createdAt: ago(5.5 * D), uses: 4 },
    { id: 'fmt_before_wide', workspaceId: 'greenlight', name: 'Before and after, widescreen', category: 'UGC', summary: 'Split screen, 2 scenes, 3 s', description: 'The same face, before on the left and after on the right, cut for a wide screen.', poster: media.wide('before_after_wide.jpg'), video: media.wide('before_after_wide.mp4'), aspect: '16:9', scenes: 2, duration: 3, by: 'ana', createdAt: ago(8.5 * D), uses: 2 },
    { id: 'fmt_glossy', workspaceId: 'greenlight', name: 'Glossy frame static', category: 'Statics', summary: 'Static, 1 frame, 4:5', description: 'A real photo in the teal frame, headline below, price badge.', poster: media.img('gl_7.jpg'), aspect: '4:5', scenes: 1, by: 'ana', createdAt: ago(10 * D), uses: 11 },
    { id: 'fmt_asp', workspaceId: 'aspire', name: 'Stage talk cut-down', category: 'Shorts', summary: 'Talk clip, 4 scenes, 30 s', description: 'A line from the stage, a graphic, the payoff.', poster: media.poster('clip_ui'), video: media.video('clip_ui'), aspect: '9:16', scenes: 4, duration: 30, by: 'eduardo', createdAt: ago(9 * D), uses: 8 },
  ];

  const directions: Direction[] = [
    { id: 'dir_h1', projectId: 'prj_holiday', code: 'V1', title: 'Glossy frame',
      rationale: 'Our real photography inside the soft teal frame of the app. It reads as Greenlight from across the room, and the frame gives the price a home.',
      images: [media.img('gl_7.jpg'), media.img('gl_2.jpg'), media.img('gl_3.jpg'), media.img('gl_8.jpg')], status: 'proposed', likes: ['laura'],
      comments: [{ id: 'dc_1', authorId: 'laura', body: 'This feels most like us. Could we see one with snow outside the window?', createdAt: ago(1 * D) }],
      frame: { x: 0, y: 0, w: 784, h: 620 } },
    { id: 'dir_h2', projectId: 'prj_holiday', code: 'V2', title: 'Paper collage',
      rationale: 'Cut-paper houses, trees and calendars around real families. Handmade and seasonal without a single snowflake cliché. Stands out in a feed full of glossy.',
      images: [media.img('ai_collage1.jpg'), media.img('ai_collage2.jpg'), media.img('gl_10.jpg'), media.img('gl_11.jpg')], status: 'proposed', likes: ['maya'],
      comments: [], frame: { x: 816, y: 0, w: 784, h: 620 } },
    { id: 'dir_h3', projectId: 'prj_holiday', code: 'V3', title: 'Isometric lesson',
      rationale: 'The world of the Money lessons: pastel isometric gifts, envelopes and coins. Ties holiday spending to the lessons parents already watch.',
      images: [media.img('prop_giftboxes.webp'), media.img('prop_envelope.webp'), media.img('prop_coins_1.webp'), media.img('prop_calendar.webp')], status: 'proposed', likes: [],
      comments: [], frame: { x: 0, y: 652, w: 784, h: 620 } },
    { id: 'dir_h4', projectId: 'prj_holiday', code: 'V4', title: 'Real life, no frame',
      rationale: 'Honest photography of families using Family Hub in their own kitchens. The cheapest to produce and the one people trust most in tests.',
      images: [media.img('ai_hub1.jpg'), media.img('hub_1.jpg'), media.img('ai_hub2.jpg'), media.img('hub_3.jpg')], status: 'proposed', likes: [],
      comments: [], frame: { x: 816, y: 652, w: 784, h: 620 } },
    // Wealth Outside Wall Street
    { id: 'dir_w1', projectId: 'prj_wows_keyart', code: 'V1', title: 'Money as material', rationale: 'Banknotes folded into the things you build a life with.', images: [media.img('prop_banknotes.webp'), media.img('prop_suitcase.webp'), media.img('prop_padlock_1.webp')], status: 'chosen', chosenBy: 'ben', chosenAt: ago(2 * D), likes: ['ben'], comments: [], frame: { x: 0, y: 0, w: 784, h: 620 } },
    { id: 'dir_w2', projectId: 'prj_wows_keyart', code: 'V2', title: 'Time is the asset', rationale: 'Hourglasses and stopwatches: the cost of waiting.', images: [media.img('prop_hourglass_1.webp'), media.img('prop_stopwatch.webp'), media.img('prop_alarm.webp')], status: 'passed', likes: [], comments: [], frame: { x: 816, y: 0, w: 784, h: 620 } },
  ];

  const activity: Activity[] = [
    { id: 'act_1', workspaceId: 'greenlight', projectId: 'prj_money_lesson', actorId: 'laura', verb: 'commented', text: 'Money lesson: Fixed costs', quote: 'The pie should use our lesson palette (blue, yellow, lavender) instead of pink.', t: 66, noteId: 'nte_m4', versionId: 'ver_money_3', createdAt: ago(18), thumb: media.poster('money_v3') },
    { id: 'act_2', workspaceId: 'greenlight', projectId: 'prj_money_lesson', actorId: 'mark', verb: 'commented', text: 'Money lesson: Fixed costs', quote: '“$17.99/mo” needs “plus tax” under it, at the same size as the price.', t: 44, noteId: 'nte_m3', versionId: 'ver_money_3', createdAt: ago(42), thumb: media.poster('money_v3') },
    { id: 'act_3', workspaceId: 'greenlight', projectId: 'prj_money_lesson', actorId: 'maya', verb: 'commented', text: 'Money lesson: Fixed costs', quote: 'Love this card. Could the old prices strike through one at a time?', t: 22, noteId: 'nte_m2', versionId: 'ver_money_3', createdAt: ago(62), thumb: media.poster('money_v3') },
    { id: 'act_4', workspaceId: 'greenlight', projectId: 'prj_hub_ugc', actorId: 'eduardo', verb: 'shared', text: 'Family Hub: creator UGC v2 for review', versionId: 'ver_hub_2', createdAt: ago(3 * H), thumb: media.poster('creator') },
    { id: 'act_5', workspaceId: 'greenlight', projectId: 'prj_money_lesson', actorId: 'claude', verb: 'delivered', text: 'v3 of Money lesson: Fixed costs', quote: 'Intro cut from 6.0 s to 3.2 s. Price rows 20% larger.', versionId: 'ver_money_3', createdAt: ago(5 * H), thumb: media.poster('money_v3') },
    { id: 'act_6', workspaceId: 'greenlight', projectId: 'prj_holiday', actorId: 'laura', verb: 'liked', text: 'V1 Glossy frame in Holiday campaign', quote: 'This feels most like us.', createdAt: ago(1 * D), thumb: media.img('gl_7.jpg') },
    { id: 'act_7', workspaceId: 'greenlight', projectId: 'prj_safekids', actorId: 'maya', verb: 'approved', text: 'v2 of Safe Kids: teen hook', versionId: 'ver_safe_2', createdAt: ago(1 * D + 2 * H), thumb: media.poster('teen') },
    { id: 'act_8', workspaceId: 'greenlight', projectId: 'prj_holiday', actorId: 'ana', verb: 'added', text: 'four directions to Holiday campaign', createdAt: ago(2 * D), thumb: media.img('ai_collage1.jpg') },
    { id: 'act_9', workspaceId: 'aspire', projectId: 'prj_aspire_w2', actorId: 'claude', verb: 'delivered', text: '22 clips for Week 2', createdAt: ago(54), thumb: media.poster('clip_ui') },
    // for one person: a task on a board given to them, a folder they were invited to (their notifications)
    { id: 'act_11', workspaceId: 'greenlight', projectId: 'prj_money_lesson', actorId: 'sofia', verb: 'assigned', text: 'Money lesson: Fixed costs', toId: 'eduardo', createdAt: ago(26) },
    { id: 'act_12', workspaceId: 'greenlight', actorId: 'sofia', verb: 'invited', text: 'Paid social', toId: 'eduardo', href: '/projects?folder=fld_gl_ads', createdAt: ago(21) },
    { id: 'act_13', workspaceId: 'greenlight', projectId: 'prj_spring_teaser', actorId: 'eduardo', verb: 'assigned', text: 'Spring savings: 15-second teaser', toId: 'marco', createdAt: ago(3 * H) },
    { id: 'act_10', workspaceId: 'lumen', projectId: 'prj_lumen_serum', actorId: 'nina', verb: 'commented', text: 'Serum UGC ad', quote: 'Love the cut at 0:01.', t: 1.4, noteId: 'nte_l1', createdAt: ago(80), thumb: media.fx('before_after.jpg') },
  ];


  let g = 0;
  const gen = (x: Omit<Generation, 'id' | 'status' | 'createdAt' | 'aspect'> & Partial<Pick<Generation, 'aspect' | 'status'>> & { ago?: number }): Generation => {
    const { ago: a = 60 * 24, ...rest } = x;
    return { id: `gen_${++g}`, status: 'ready', aspect: '9:16', createdAt: ago(a), ...rest };
  };
  const PROPS: [string, string][] = [
    ['prop_calendar.webp', 'Isometric wall calendar with a red ring on the 1st'], ['prop_hourglass_1.webp', 'Isometric hourglass, sand half run'], ['prop_coins_1.webp', 'Stack of gold coins, isometric'],
    ['prop_envelope.webp', 'Envelope with banknotes peeking out'], ['prop_receipts.webp', 'Pile of curled receipts'], ['prop_phone_apps.webp', 'Phone with subscription app icons'],
    ['prop_padlock_1.webp', 'Padlock on a ledger'], ['prop_stopwatch.webp', 'Stopwatch, pastel'], ['prop_banknotes.webp', 'Fan of banknotes'],
  ];
  const SCENES: [string, string][] = [
    ['canvas', 'Price card slides in on a diagonal'], ['charts', 'Bar chart grows, Lesson blue'], ['numbers', 'Numbers tick up to $61,850'], ['flow', 'Money flows from salary to bills'],
    ['speed', 'Calendar pages flip fast'], ['to3d', 'Flat card folds into 3D'], ['ui', 'App screen with subscriptions'], ['misc', 'Props settle on the desk'],
  ];
  /* Folders hold folders (a folder is its path, see media/folders.ts): the props are sorted by what they stand for,
     and the scenes that did not make the cut are kept apart, one level down. */
  const PROP_FOLDER: Record<string, string> = {
    'prop_coins_1.webp': 'Props/Money', 'prop_envelope.webp': 'Props/Money', 'prop_receipts.webp': 'Props/Money', 'prop_banknotes.webp': 'Props/Money',
    'prop_calendar.webp': 'Props/Time', 'prop_hourglass_1.webp': 'Props/Time', 'prop_stopwatch.webp': 'Props/Time',
  };
  const ALTERNATES = ['speed', 'to3d', 'misc'];
  const generations: Generation[] = [
    ...PROPS.map(([f, p], i) => gen({ projectId: 'prj_money_lesson', kind: 'image', prompt: `${p}. Pastel, Outline ink stroke, on Lesson blue.`, model: 'Nano Banana Pro', src: media.img(f), poster: media.img(f), aspect: '1:1', by: i % 3 ? 'claude' : 'ava', folder: PROP_FOLDER[f] ?? 'Props', ago: 6 * 60 + i * 3 })),
    ...SCENES.map(([c, p], i) => gen({ projectId: 'prj_money_lesson', kind: 'video', prompt: `${p}. Isometric lesson style, 5 s.`, model: i % 2 ? 'Kling 4.0' : 'H3 Max', src: media.video('clip_' + c), poster: media.poster('clip_' + c), duration: 5.17, by: 'claude', folder: ALTERNATES.includes(c) ? 'Scenes/Alternates' : 'Scenes', ago: 5 * 60 + 40 - i * 2 })),
    gen({ projectId: 'prj_money_lesson', kind: 'audio', prompt: 'Fixed costs are the bills that stay the same every month.', model: 'AIVideo Voice · Narrator', src: media.audio('narrator'), duration: 3.4, by: 'marco', folder: 'Voice', ago: 5 * 60 }),
    // the last two frames of the storyboard in the Doc are still stills: Animate turns each into its clip
    ...([['charts', 'The rule of thumb: one chart, three colours.'], ['ui', 'Where Family Hub helps. No hard sell.']] as const).map(([c, p], i) => gen({ projectId: 'prj_money_lesson', kind: 'image', prompt: p, model: 'Nano Banana Pro', src: media.poster('clip_' + c), poster: media.poster('clip_' + c), aspect: '9:16', by: 'sofia', folder: 'Storyboard', ago: 45 - i })),
    gen({ projectId: 'prj_money_lesson', kind: 'audio', prompt: 'Light pizzicato bed, 92 bpm, warm and curious.', model: 'Music v2', src: media.audio('music'), duration: 30, by: 'ava', folder: 'Voice', ago: 5 * 60 + 10 }),
    ...(['paper_cut', 'clone_chorus', 'kinetic_captions', 'phone_mockup', 'photo_collage', 'headline_match_ugc'] as const).map((f, i) => gen({ projectId: 'prj_hub_ugc', kind: 'video', prompt: `Hook test: ${f.replace(/_/g, ' ')} on Jordan’s first line.`, model: 'video-effects', src: media.fx(f + '.mp4'), poster: media.fx(f + '.jpg'), duration: 3.8, aspect: '9:16', by: 'claude', folder: 'Hooks', ago: 3 * 60 + i })),
    ...(['comic_panel', 'light_painting', 'living_painting', 'orbit', 'checklist', 'before_after'] as const).map((f, i) => gen({ projectId: 'prj_effects', kind: 'video', prompt: `${f.replace(/_/g, ' ')} on the creator line.`, model: 'video-effects', src: media.fx(f + '.mp4'), poster: media.fx(f + '.jpg'), duration: 3.8, by: 'claude', folder: 'Effects', ago: 2 * 24 * 60 + i })),
    gen({ projectId: 'prj_spend', kind: 'video', prompt: 'Hourglass prop, slow push-in, Lesson yellow.', model: 'H3 Max', src: media.video('clip_speed'), poster: media.poster('clip_speed'), duration: 5.17, by: 'claude', folder: 'B-roll', ago: 6 }),
    gen({ projectId: 'prj_spend', kind: 'video', prompt: 'Receipts pile up, isometric.', model: 'H3 Max', src: media.video('clip_misc'), poster: media.poster('clip_misc'), duration: 5.17, by: 'claude', folder: 'B-roll', ago: 5 }),
    ...[0, 1, 2, 3].map((i) => gen({ projectId: 'prj_spend', kind: 'video', prompt: ['Shopping bag tips over, coins spill', 'Calendar with a 24 h ring', 'Phone shows “Add to cart”', 'Wallet closes slowly'][i], model: 'H3 Max', src: '', status: 'generating', by: 'claude', folder: 'B-roll', ago: 1 })),
    ...([['creator', 'Kitchen interview, take 3', 15.04], ['host', 'Desk walkthrough', 15.04], ['teen', 'Mia on the family calendar', 15.04]] as const).map(([c, name, d], i) => gen({ projectId: 'prj_hub_launch', kind: 'video', prompt: name, model: 'Upload', src: media.video(c), poster: media.poster(c), duration: d, by: 'sofia', folder: 'Client footage', upload: true, ago: 3 * 60 - i })),
    ...([['hub_1.jpg', 'Family Hub on the counter'], ['hub_3.jpg', 'Family Hub, close'], ['ai_hub1.jpg', 'Family at the Hub']] as const).map(([f, name], i) => gen({ projectId: 'prj_hub_launch', kind: 'image', prompt: name, model: 'Upload', src: media.img(f), poster: media.img(f), aspect: '1:1', by: 'sofia', folder: 'Client footage', upload: true, ago: 3 * 60 - 4 - i })),
    ...(['ui', 'numbers', 'charts', 'flow'] as const).map((c, i) => gen({ projectId: 'prj_aspire_w2', kind: 'video', prompt: ['Business IQ 100 card over the tower', 'Financial IQ 20 counter', 'Gold bars stack', 'Money moves to the right column'][i], model: 'Kling 4.0', src: media.video('clip_' + c), poster: media.poster('clip_' + c), duration: 5.17, by: 'claude', folder: 'Ad 1', ago: 60 + i })),
  ];

  /* The Money lesson's conversation shows what a conversation about video holds: the work as a reel, what was made
     as a sheet of frames, the render as a slate, and the open comments as moments, each with its frame. */
  const mlTl = mainTl('prj_money_lesson');
  const mlProps = PROPS.slice(0, 8).map(([f]) => generations.find((x) => x.projectId === 'prj_money_lesson' && x.kind === 'image' && x.src === media.img(f))?.id).filter((x): x is string => !!x);
  const mlAt = (t: number, tEnd?: number) => ({ projectId: 'prj_money_lesson', tl: mlTl, versionId: 'ver_money_3', t, ...(tEnd ? { tEnd } : null) });
  const avaMoney: AvaMessage[] = [
    { id: 'am_1', role: 'user', authorId: 'eduardo', text: 'Make v3 from Laura’s and Maya’s comments on v2. Keep the isometric style.', createdAt: ago(5 * 60 + 50) },
    { id: 'am_2', role: 'ava', text: 'On it. I’ll follow the Greenlight brand rules and the Money lesson format.', createdAt: ago(5 * 60 + 49), steps: [
      { id: 's1', kind: 'read', label: 'Read 2 comments on v2', detail: 'Laura at 0:01 · Maya at 0:22', status: 'done' },
      { id: 's2', kind: 'library', label: 'Read skill: Greenlight brand rules', status: 'done' },
      { id: 's3', kind: 'generate', label: 'Generated 8 props', detail: 'Nano Banana Pro · Isometric lesson', status: 'done' },
      { id: 's4', kind: 'edit', label: 'Trimmed the intro from 6.0 s to 3.2 s', status: 'done' },
      { id: 's5', kind: 'edit', label: 'Enlarged the price rows by 20%', status: 'done' },
      { id: 's6', kind: 'render', label: 'Rendered v3', detail: '1:32 · 9:16 · 1080p', status: 'done' },
    ], parts: [{ k: 'frames', gens: mlProps }] },
    { id: 'am_3', role: 'ava', text: 'v3 is ready. The title lands at 0:03 and the prices read on a phone. I replied to both comments so Laura and Maya can resolve them.', parts: [{ k: 'slate', versionId: 'ver_money_3' }], createdAt: ago(5 * 60) },
    { id: 'am_4', role: 'user', authorId: 'sofia', text: 'What’s still open on v3?', createdAt: ago(30) },
    { id: 'am_5a', role: 'ava', text: '', createdAt: ago(29), steps: [{ id: 's7', kind: 'read', label: 'Read 5 open comments on v3', detail: 'Laura 0:02 · Maya 0:22 · Mark 0:44 · +2', status: 'done' }] },
    { id: 'am_5', role: 'ava', text: 'Five open comments on v3: four from reviewers, one from the studio. Mark’s is a legal line, so it has to be in v4.', createdAt: ago(29), parts: [{ k: 'moments', items: [
      { at: mlAt(2.5), by: 'laura', noteId: 'nte_m1', text: '“Spent last month: $???” on screen from the first frame.' },
      { at: mlAt(22, 27.5), by: 'maya', noteId: 'nte_m2', mark: 'Drawing', text: 'Old prices striking through one at a time, with a tick for each. Laura added: “+1, and a little sound on each tick.”' },
      { at: mlAt(44), by: 'mark', noteId: 'nte_m3', text: '“plus tax” under $17.99/mo, at the same size.' },
      { at: mlAt(66), by: 'laura', noteId: 'nte_m4', mark: 'Drawing', text: 'The pie in the lesson palette instead of pink.' },
      { at: mlAt(58, 63), by: 'sofia', noteId: 'nte_m5', mark: 'Studio only', text: 'The narrator brought forward.' },
    ] }], suggestions: ['Make the next version from the comments', 'What changed since v2?', 'Trim the hook by half a second'] },
  ];
  /* A project holds more than one conversation: each is about one thing, and is named by its first line. */
  const avaMoneyMore: Record<string, AvaMessage[]> = {
    'prj_money_lesson/ch_captions': [
      { id: 'am_c1', role: 'user', authorId: 'eduardo', text: 'Captions for the two cut-downs', createdAt: ago(26 * 60) },
      { id: 'am_c2', role: 'ava', text: 'Two lines each, in the lesson voice. Three fixed costs: “Three bills that never change. Know them, and the month is half planned.” Subscriptions: “$17.99 a month is $216 a year. Count the ones you forgot.”', createdAt: ago(26 * 60 - 1) },
      { id: 'am_c3', role: 'user', authorId: 'eduardo', text: 'Shorter for Subscriptions', createdAt: ago(26 * 60 - 3) },
      { id: 'am_c4', role: 'ava', text: '“$17.99 a month. $216 a year.”', createdAt: ago(26 * 60 - 4) },
    ],
    'prj_money_lesson/ch_thumbs': [
      { id: 'am_t1', role: 'user', authorId: 'sofia', text: 'Thumbnail ideas for the hooks', createdAt: ago(3 * 24 * 60) },
      { id: 'am_t2', role: 'ava', text: 'Three, from the props already in the project. The checklist with its last tick missing, the price tag alone on Lesson blue, and the pie with one slice pulled out.', createdAt: ago(3 * 24 * 60 - 1), parts: [{ k: 'frames', gens: mlProps.slice(0, 3) }] },
    ],
  };


  /* The Doc: one page per project. Tasks are lines of it, with a name and a date. */
  const day = (n: number) => { const d = new Date(now + n * D * 60_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const b = (id: string, type: DocBlock['type'], html: string, x: Partial<DocBlock> = {}): DocBlock => ({ id, type, html, ...x });
  const docOf = (projectId: string, by: string, min: number, blocks: DocBlock[], history: Doc['history'] = []): Doc => ({ projectId, blocks, updatedAt: ago(min), updatedBy: by, history });
  const moneyV1: DocBlock[] = [
    b('blk_ml_ask', 'p', 'A 90-second lesson for parents and teens on fixed costs: what they are and three everyday examples.'),
    b('blk_ml_h1', 'h', 'Script'),
    b('blk_ml_hook', 'li', '<b>Hook.</b> A question with a number on screen from the first frame.'),
    b('blk_ml_ex', 'li', '<b>Three examples.</b> Rent, phone plan, streaming. Everyday, specific, priced.'),
  ];
  /* the Money lesson page shows what a page can hold: the look as pictures made in place, the script with its
     storyboard (three frames already clips, two still stills), the narrator's read, the cut, and what is left to do */
  const mlGen = (src: string, kind: Generation['kind']) => generations.find((x) => x.projectId === 'prj_money_lesson' && x.kind === kind && x.src === src)?.id;
  const mlPic = (n: number, src: string, kind: Generation['kind'], text?: string): DocMedia => ({ id: `dm_ml_${n}`, gen: mlGen(src, kind), ...(text ? { text } : {}) });
  const docs: Doc[] = [
    docOf('prj_money_lesson', 'sofia', 30, [
      b('blk_ml_ask', 'p', 'A 90-second lesson for parents and teens on fixed costs: what they are, three everyday examples, and the rule of thumb. Isometric lesson style, narrator voice, ends on Family Hub.'),
      b('blk_ml_look', 'gallery', 'Pastel isometric props with an ink outline, on Lesson blue', { items: ['prop_calendar.webp', 'prop_coins_1.webp', 'prop_envelope.webp', 'prop_phone_apps.webp'].map((f, i) => mlPic(i + 1, media.img(f), 'image')) }),
      b('blk_ml_h1', 'h', 'Script'),
      b('blk_ml_hook', 'li', '<b>Hook, 0 to 3 s.</b> A question with a number on screen from the first frame: “Spent last month: $???”'),
      b('blk_ml_idea', 'li', '<b>The idea, 3 to 15 s.</b> Fixed costs are the bills that stay the same every month.'),
      b('blk_ml_ex', 'li', '<b>Three examples, 15 to 60 s.</b> Rent, phone plan, streaming. Everyday, specific, priced.'),
      b('blk_ml_rule', 'li', '<b>The rule of thumb, 60 to 80 s.</b> One chart, three colours from the lesson palette.'),
      b('blk_ml_close', 'li', '<b>Close.</b> Where Family Hub helps. No hard sell.'),
      b('blk_ml_board', 'gallery', '', { board: true, items: [
        mlPic(11, media.video('clip_numbers'), 'video', 'Hook. A question with a number from the first frame.'),
        mlPic(12, media.video('clip_flow'), 'video', 'Fixed costs are the bills that stay the same every month.'),
        mlPic(13, media.video('clip_canvas'), 'video', 'Rent, phone plan, streaming: everyday and priced.'),
        mlPic(14, media.poster('clip_charts'), 'image', 'The rule of thumb: one chart, three colours.'),
        mlPic(15, media.poster('clip_ui'), 'image', 'Where Family Hub helps. No hard sell.'),
      ] }),
      b('blk_ml_voice', 'gallery', 'The narrator, first read of the idea', { items: [mlPic(21, media.audio('narrator'), 'audio')] }),
      b('blk_ml_cut', 'cut', ''),
      b('blk_ml_h2', 'h', 'To do'),
      b('blk_ml_t1', 'task', 'Make v4 from the comments on v3', { assigneeId: 'eduardo', due: day(1), by: 'sofia', target: { view: 'editor' } }),
      b('blk_ml_t2', 'task', 'Duck the music under the narrator at 0:58', { assigneeId: 'marco', due: day(1), by: 'sofia', target: { view: 'editor' } }),
      b('blk_ml_t3', 'task', 'Rebuild in the isometric lesson style Laura picked', { assigneeId: 'ana', done: true, by: 'eduardo' }),
    ], [
      { id: 'snap_ml_1', at: ago(9 * D), by: 'eduardo', title: 'Money lesson: Fixed costs', blocks: moneyV1 },
    ]),
    docOf('prj_holiday', 'eduardo', 1 * D, [
      b('blk_ho_ask', 'p', 'Four directions for the holiday push: Family Hub and the Greenlight Card as gifts. We pick one by Friday so we can produce 12 statics and 3 videos.'),
      b('blk_ho_f1', 'frame', '', { directionId: 'dir_h1' }),
      b('blk_ho_p2', 'p', 'Laura leans towards the glossy frame and asked to see one with snow outside the window.'),
      b('blk_ho_t1', 'task', 'Explore a fifth direction: snow at the window', { assigneeId: 'ana', due: day(1), by: 'eduardo', target: { view: 'canvas' } }),
      b('blk_ho_t2', 'task', 'Pick a direction with Laura', { assigneeId: 'eduardo', due: day(3), by: 'sofia', target: { view: 'canvas' } }),
    ]),
    docOf('prj_hub_launch', 'sofia', 2 * H + 20, [
      b('blk_hl_ask', 'p', 'Laura sent the raw footage from the launch shoot. We need a 30-second teaser for paid social: one parent, one problem, Family Hub as the answer.'),
      b('blk_hl_media', 'media', '', { folder: 'Client footage' }),
      b('blk_hl_p2', 'p', 'Open on the kitchen interview. End on the price card: Family Hub, from $79, with the 30-day guarantee.'),
      b('blk_hl_t1', 'task', 'Cut the 30-second teaser from this footage', { assigneeId: 'marco', due: day(2), by: 'sofia', target: { view: 'editor' } }),
    ]),
    docOf('prj_hub_ugc', 'marco', 3 * H, [
      b('blk_hu_ask', 'p', 'Jordan talks to camera about the family calendar living in one parent’s head. 15 seconds, captions in brand teal. Dana and Mia read the same script.'),
      b('blk_hu_t1', 'task', 'Watch Dana’s and Mia’s versions before they go to Laura', { assigneeId: 'sofia', due: day(0), by: 'marco', target: { view: 'editor', tl: 'tl_hub_dana' } }),
    ]),
  ];
  docs.push(
    docOf('prj_spring_teaser', 'eduardo', 5 * H, [
      b('blk_st_ask', 'p', 'A 15-second teaser for the spring savings push: one goal, one number, the card. Vertical, for paid social.'),
      b('blk_st_h1', 'h', 'What it needs'),
      b('blk_st_l1', 'li', 'Open on the goal: a bike, with its price on screen.'),
      b('blk_st_l2', 'li', 'The card and the app in the last five seconds.'),
      b('blk_st_l3', 'li', 'Captions in brand teal. Music from the Sound folder.'),
      b('blk_st_h2', 'h', 'To do'),
      b('blk_st_t1', 'task', 'Write the three lines of the script', { assigneeId: 'eduardo', done: true, by: 'eduardo' }),
      b('blk_st_t2', 'task', 'Find the look on the Canvas', { assigneeId: 'marco', due: day(1), by: 'eduardo', target: { view: 'canvas' } }),
      b('blk_st_t3', 'task', 'First cut in the Editor', { assigneeId: 'marco', due: day(3), by: 'eduardo', target: { view: 'editor' } }),
    ]),
    docOf('prj_spring_parent', 'eduardo', 1 * D, [
      b('blk_sp_ask', 'p', 'One parent, to camera: how the family set a savings goal for the summer and what changed. 30 seconds.'),
      b('blk_sp_h2', 'h', 'To do'),
      b('blk_sp_t1', 'task', 'Choose the parent with Laura', { assigneeId: 'sofia', due: day(2), by: 'eduardo' }),
      b('blk_sp_t2', 'task', 'Write the questions for the interview', { assigneeId: 'sofia', due: day(4), by: 'eduardo' }),
    ]),
    docOf('prj_spring_goal', 'ana', 2 * D, [
      b('blk_sg_ask', 'p', 'A 45-second explainer in the lesson style: how a savings goal works, from the first deposit to the day it is reached.'),
      b('blk_sg_h2', 'h', 'To do'),
      b('blk_sg_t1', 'task', 'Storyboard: five frames', { assigneeId: 'ana', due: day(5), by: 'eduardo', target: { view: 'canvas' } }),
    ]),
  );
  // every other project has its page too: the brief it started from
  projects.forEach((p) => { if (!docs.some((d) => d.projectId === p.id)) docs.push(docOf(p.id, p.members[0] ?? 'eduardo', 60, [b(`blk_${p.id.slice(4)}_ask`, 'p', p.brief)])); });

  const sessions: ClaudeSession[] = [
    { id: 'ses_1', personId: 'eduardo', app: 'Claude Code', device: 'MacBook Pro', lastActive: ago(0), projectId: 'prj_money_lesson', status: 'active' },
    { id: 'ses_2', personId: 'marco', app: 'Claude Code', device: 'Studio iMac', lastActive: ago(4), projectId: 'prj_spend', status: 'active' },
    { id: 'ses_3', personId: 'laura', app: 'Claude', device: 'Laura’s MacBook Air', lastActive: ago(2 * D), status: 'idle' },
  ];

  const folderSeed = seedFolders(now);

  /* Tasks. A board is columns of cards, and a card is a project: the board says where the work stands, the project
     is where it is done. Two boards: the studio's pipeline, and one campaign's own. */
  const boards: Board[] = [
    { id: 'brd_gl_prod', workspaceId: 'greenlight', name: 'Video production', by: 'sofia', createdAt: ago(20 * D),
      columns: [{ id: 'col_brief', name: 'Brief' }, { id: 'col_prod', name: 'In production' }, { id: 'col_review', name: 'In review' }, { id: 'col_done', name: 'Done', done: true }] },
    { id: 'brd_gl_spring', workspaceId: 'greenlight', name: 'Spring campaign', by: 'eduardo', createdAt: ago(3 * D),
      columns: [{ id: 'col_todo', name: 'To do' }, { id: 'col_doing', name: 'Doing' }, { id: 'col_sdone', name: 'Done', done: true }] },
  ];
  const TASK: Record<string, TaskPlace> = {
    // where each card sits follows where its project really is: no cut yet, changes asked for, waiting, approved
    prj_hub_launch: { boardId: 'brd_gl_prod', col: 'col_brief', order: 0, assigneeId: 'marco', due: day(2) },
    prj_holiday: { boardId: 'brd_gl_prod', col: 'col_brief', order: 1, assigneeId: 'ana', due: day(4) },
    prj_money_lesson: { boardId: 'brd_gl_prod', col: 'col_prod', order: 0, assigneeId: 'eduardo', due: day(1) },
    prj_hub_ugc: { boardId: 'brd_gl_prod', col: 'col_prod', order: 1, assigneeId: 'marco', due: day(-1) },
    prj_spend: { boardId: 'brd_gl_prod', col: 'col_review', order: 0, assigneeId: 'sofia', due: day(0) },
    prj_safekids: { boardId: 'brd_gl_prod', col: 'col_done', order: 0, assigneeId: 'ana' },
    prj_spring_teaser: { boardId: 'brd_gl_spring', col: 'col_doing', order: 0, assigneeId: 'marco', due: day(3) },
    prj_spring_parent: { boardId: 'brd_gl_spring', col: 'col_todo', order: 0, assigneeId: 'sofia', due: day(6) },
    prj_spring_goal: { boardId: 'brd_gl_spring', col: 'col_todo', order: 1, assigneeId: 'ana', due: day(8) },
  };

  /* Conversations with AVA that are not projects: Eduardo's last three, so the list in the navigation has something
     to return to. The third already has a brief AVA drafted: one click makes it a project. */
  const talks: Talk[] = [
    { id: 'c_money_cmp', workspaceId: 'greenlight', by: 'eduardo', title: 'Money lesson, v2 against v3', createdAt: ago(48), updatedAt: ago(47) },
    { id: 'c_ads_week', workspaceId: 'greenlight', by: 'eduardo', title: 'Ad account, this week', createdAt: ago(3 * H + 6), updatedAt: ago(3 * H) },
    { id: 'c_spring_ideas', workspaceId: 'greenlight', by: 'eduardo', title: 'Ideas for the spring savings push', createdAt: ago(1 * D + 2 * H), updatedAt: ago(1 * D + 2 * H - 9),
      draft: { title: 'Spring savings: before and after', kind: 'ad', aspect: '9:16', brief: '15-second ad for the spring savings push, vertical. The same week twice: once without a goal, once with one. One cut down the middle, the number on screen for two seconds. Follow Greenlight brand rules.' } },
    { id: 'c_team_nov', workspaceId: 'greenlight', by: 'eduardo', title: 'How the team did in November', createdAt: ago(6 * D), updatedAt: ago(6 * D - 4) },
  ];
  const said = (id: string, min: number, text: string, x: Partial<AvaMessage> = {}): AvaMessage => ({ id, role: 'user', authorId: 'eduardo', text, createdAt: ago(min), ...x });
  const heard = (id: string, min: number, text: string, x: Partial<AvaMessage> = {}): AvaMessage => ({ id, role: 'ava', text, createdAt: ago(min), ...x });
  /** the work AVA did before it spoke: one line of its reel */
  const did = (id: string, min: number, kind: AvaStepKind, label: string, detail?: string): AvaMessage => heard(id, min, '', { steps: [{ id: `${id}_s`, kind, label, detail, status: 'done' }] });
  const avaTalks: Record<string, AvaMessage[]> = {
    // two renders of one video, laid over each other: the changes are places to look at
    c_money_cmp: [
      said('am_k1', 48, 'Compare v2 and v3', { refs: [{ k: 'video', projectId: 'prj_money_lesson' }] }),
      did('am_k2', 48, 'read', 'Compared v2 with v3'),
      heard('am_k3', 47, 'Three things changed from v2 to v3.', {
        parts: [{ k: 'compare', projectId: 'prj_money_lesson', a: 'ver_money_2', b: 'ver_money_3', changes: [
          { t: 3.4, text: 'Intro cut from 6.0 s to 3.2 s; the title lands at 0:03. For Laura.' },
          { t: 22, text: 'Price rows 20% larger with stronger contrast. For Maya.' },
          { text: 'Lesson-yellow background behind the price card.' },
        ] }],
        link: { label: 'Open both with their comments', to: '/p/prj_money_lesson?v=3&compare=2' },
        suggestions: ['Summarise the open comments'],
      }),
    ],
    c_ads_week: [
      said('am_c1', 3 * H + 6, 'How is the ad account doing this week?'),
      heard('am_c2', 3 * H + 5, 'I cannot see the ad account yet: **Meta Ads** is not connected. Connect it once for the organization and I can read the spend, the results and which videos carry them.', {
        link: { label: 'Connect Meta Ads', to: '/context?tab=integrations&at=meta' },
        suggestions: ['How is the team doing this week?', 'What needs me today?'],
      }),
    ],
    c_spring_ideas: [
      said('am_c3', 1 * D + 2 * H, 'Give me ideas for the spring savings push'),
      heard('am_c4', 1 * D + 2 * H - 1, 'Three ways in for the spring savings push:\n\n- **Before and after.** The same week twice: once without a goal, once with one. One cut down the middle.\n- **One question, one answer.** A teen asks, a parent answers, fifteen seconds. Dana could carry it.\n- **The number on screen.** One price, one saving, held for two seconds so nobody has to pause.\n\nSay which one and I will draft the brief. This stays a conversation until you want a workspace for it.'),
      said('am_c5', 1 * D + 2 * H - 9, 'Draft a brief for the first one, 15 seconds'),
      heard('am_c6', 1 * D + 2 * H - 9, 'A first brief for **Spring savings: before and after**:\n\n> 15-second ad for the spring savings push, vertical. The same week twice: once without a goal, once with one. One cut down the middle, the number on screen for two seconds. Follow Greenlight brand rules.\n\nThis is ready for a workspace. Make it a project and this conversation comes along, with the brief on its page.', { link: { label: 'Make it a project', to: '/c/c_spring_ideas?make=project' } }),
    ],
    c_team_nov: [
      said('am_c7', 6 * D, 'How did the team do in November?'),
      did('am_c8a', 6 * D - 1, 'search', 'Counted 30 days of work by four people'),
      heard('am_c8', 6 * D - 1, 'The team in November.', { parts: [
        { k: 'figures', items: [
          { label: 'Videos delivered', value: '96', note: '11 more than in October' },
          { label: 'To answer a comment', value: '5 h', note: 'on average' },
        ] },
        { k: 'people', unit: 'Videos delivered', items: [{ personId: 'sofia', value: 29 }, { personId: 'marco', value: 27 }, { personId: 'ana', value: 22 }, { personId: 'eduardo', value: 18 }] },
      ] }),
      heard('am_c8b', 6 * D - 1, 'Sample numbers: deliveries are not counted for real in this prototype.', { suggestions: ['Add videos delivered per day to my Home', 'What needs me today?'] }),
    ],
  };
  { const long = longTalk(ago); talks.unshift(long.talk); avaTalks[long.talk.id] = long.msgs; } // the conversation that ran for weeks (seedTalk.ts)

  /* Home, each person's own: the widgets they chose. Everyone starts with what the studio delivered next to what
     came back as comments, and the production board. */
  const homeOf = (extra: Widget[] = []): HomeSetup => ({
    widgets: [
      { id: 'wdg_delivered', kind: 'metric', size: 'm', metric: 'delivered', compare: 'comments', days: 7 },
      { id: 'wdg_board', kind: 'board', size: 'm', boardId: 'brd_gl_prod' },
      ...extra,
    ],
    order: [], hidden: [], learned: [],
  });

  return {
    v: STATE_VERSION,
    viewer: { personId: 'eduardo', role: 'studio' },
    workspaceId: 'greenlight',
    theme: 'dark',
    sidebarCollapsed: false,
    timelineOpen: false,
    people, workspaces, versions, notes, library, directions, activity, sessions,
    // whose each project is: the person who started it
    projects: projects.map((p) => ({ ...p, ...(OWNER[p.id] ? { by: OWNER[p.id] } : null), ...(folderSeed.assign[p.id] ? { folderId: folderSeed.assign[p.id] } : null), ...(PROJECT_SECTION[p.id] ? { sectionId: PROJECT_SECTION[p.id] } : null), ...(TASK[p.id] ? { task: TASK[p.id] } : null) })),
    folders: folderSeed.folders,
    // every person has their own pins, also inside a folder the team shares
    pins: { eduardo: ['prj_money_lesson', 'c_money_cmp', 'prj_hub_ugc'], sofia: ['prj_spend', 'prj_safekids'], marco: ['prj_spend'], ana: ['prj_holiday'] },
    favorites: ['prj_money_lesson'],
    recent: ['prj_money_lesson', 'prj_holiday', 'prj_hub_launch', 'prj_hub_ugc', 'prj_spend', 'prj_safekids'],
    tray: [],
    claudeTarget: 'code',
    permissions: { generate: 'ask', generateLimit: 50, resolveNotes: false, shareWithClient: false, deliverVersions: true },
    generations,
    timelines,
    formats,
    libraries,
    docs,
    comps: {},
    // notifications: everyone had read theirs up to three quarters of an hour ago
    seen: Object.fromEntries(people.map((x) => [x.id, { at: ago(45), ids: [] }])),
    // sections: Storage's and, under a key of their own, the Projects page's
    spaceSections: {
      'greenlight:team': [{ id: 'ssc_gl_brand', title: 'Brand' }, { id: 'ssc_gl_work', title: 'Productions' }],
      'greenlight:projects': [{ id: 'psc_gl_spring', title: 'Spring savings' }],
    },
    context: {
      /* the organization: what holds for everything made here. Its documents are read once and kept as lines. */
      'org:greenlight': {
        instructions: 'We make short videos that teach or sell in under a minute. Captions are always on. The first two seconds carry the idea. Never show cash, a card with real numbers, or a child alone with a phone.',
        fromNotes: true, ads: false,
        entries: [
          { id: 'ctx_o1', source: 'file', text: 'Headlines are set in the brand typeface, sentence case, never all capitals.', at: ago(20 * D), by: 'eduardo', fileId: 'cxf_brand' },
          { id: 'ctx_o2', source: 'file', text: 'The logo keeps a clear space of twice its height on every side.', at: ago(20 * D), by: 'eduardo', fileId: 'cxf_brand' },
          { id: 'ctx_o5', source: 'file', text: 'A saving is said as an amount in dollars, never as a percentage alone.', at: ago(15 * D), by: 'sofia', fileId: 'cxf_claims' },
          { id: 'ctx_o3', source: 'you', text: 'A render goes out for review only after someone on the team has watched it to the end.', at: ago(12 * D), by: 'sofia' },
          { id: 'ctx_o4', source: 'chat', text: 'Renders are 1080 by 1920 unless a brief says otherwise.', at: ago(8 * D), by: 'eduardo', chatKey: 'c_team_nov' },
          ...memoryLines(ago(20 * D), ago(5 * D)),
        ],
        files: [
          { id: 'cxf_brand', name: 'Brand book 2026.pdf', ext: 'pdf', pages: 48, size: '18 MB', at: ago(20 * D), by: 'eduardo', about: 'Logo, colour, type and tone of voice', learned: [] },
          { id: 'cxf_claims', name: 'Claims we can make.docx', ext: 'docx', pages: 6, size: '84 KB', at: ago(15 * D), by: 'sofia', about: 'What legal approved, word for word', learned: [] },
        ],
      },
      /* a folder keeps the context for every project in it: said once for the series */
      fld_gl_lessons: {
        files: [{ id: 'cxf_series', name: 'Lesson format.pdf', ext: 'pdf', pages: 9, size: '2.1 MB', at: ago(11 * D), by: 'eduardo', about: 'How a lesson runs, beat by beat', learned: [] }],
        refs: [{ kind: 'thing', id: 'lib_vo_narrator' }],
        instructions: 'A series of money lessons for teens, 60 to 90 seconds each. One idea per lesson. Every number stays on screen for at least two seconds. Lesson palette only: blue, yellow, lavender.',
        fromNotes: true, ads: false,
        entries: [
          { id: 'ctx_f1', source: 'notes', text: 'Charts use the lesson palette (blue, yellow, lavender), never pink.', at: ago(18), by: 'laura', versionId: 'ver_money_3', noteId: 'nte_m4', projectId: 'prj_money_lesson' },
          { id: 'ctx_f2', source: 'you', text: 'The narrator voice at normal speed is the approved one for this series.', at: ago(6 * D), by: 'eduardo' },
          { id: 'ctx_f4', source: 'file', text: 'A lesson opens on a question, answers it by second 40, and ends on one thing to try.', at: ago(11 * D), by: 'eduardo', fileId: 'cxf_series' },
        ],
      },
      fld_gl_ads: {
        instructions: 'Paid social for Greenlight. The hook lands in the first two seconds, captions are always on, and every video ends on the app.',
        fromNotes: true, ads: false,
        entries: [
          { id: 'ctx_f3', source: 'you', text: 'Parents are the buyers: speak to them, show the kids.', at: ago(9 * D), by: 'sofia' },
        ],
      },
      prj_money_lesson: {
        instructions: 'This lesson: fixed costs against variable ones, with one month of a teen’s budget as the example.',
        fromNotes: true, ads: false,
        refs: [{ kind: 'project', id: 'prj_spend' }, { kind: 'thing', id: 'lib_gl_colors' }],
        entries: [
          { id: 'ctx_m4', source: 'chat', text: 'The lesson should land at 70 seconds; v3 runs 74.', at: ago(3 * H), by: 'eduardo', chatKey: 'prj_money_lesson' },
          { id: 'ctx_m1', source: 'notes', text: 'Laura wants the question on screen in the first second. The 6 second intro was cut to 3.2 in v3.', at: ago(5 * H), by: 'laura', versionId: 'ver_money_2', noteId: 'nte_m0a' },
          { id: 'ctx_m3', source: 'notes', text: 'A price always carries “plus tax” under it, at the same size.', at: ago(42), by: 'mark', versionId: 'ver_money_3', noteId: 'nte_m3' },
        ],
      },
      prj_hub_ugc: {
        instructions: 'Creator-led, handheld, one idea per video. The product appears by second 8.',
        fromNotes: true, ads: false,
        entries: [
          { id: 'ctx_h1', source: 'you', text: 'Jordan’s kitchen take is the reference for tone.', at: ago(3 * D), by: 'eduardo' },
        ],
      },
    },
    avaOpen: false,
    ava: { prj_money_lesson: avaMoney, ...avaMoneyMore, ...avaTalks },
    talks,
    boards,
    home: { eduardo: homeOf(), sofia: homeOf(), marco: homeOf(), ana: homeOf() },
    // Slack and Meta Ads are connected; Discord is not, so connecting one can be tried
    skillRuns: {
      // the ones run last come first, and the first few are of different shapes: vertical, pictures, wide, a board, a page
      lib_sk_vsl: { n: 9, at: ago(2 * H), by: 'eduardo' }, lib_sk_statics: { n: 17, at: ago(7 * H), by: 'ana' }, lib_sk_wide: { n: 5, at: ago(20 * H), by: 'marco' },
      lib_sk_story: { n: 22, at: ago(26 * H), by: 'eduardo' }, lib_sk_recap: { n: 6, at: ago(2 * D), by: 'eduardo' }, lib_sk_lessonvid: { n: 31, at: ago(3 * D), by: 'eduardo' },
      lib_sk_ugc: { n: 14, at: ago(4 * D), by: 'ana' }, lib_sk_teaser: { n: 4, at: ago(6 * D), by: 'marco' },
    },
    connections: [{ id: 'slack', at: ago(26 * D), by: 'eduardo', account: 'Studio workspace' }, { id: 'meta', at: ago(19 * D), by: 'sofia', account: 'Greenlight on Meta' }],
    memV: MEM_V,
  };
}

/* The two lines the organization's Memory opens on beside its own instructions: how the brand sounds (from the brand
   book) and what the ad account has shown (from Meta). A saved demo gets them once (store.ts `withMemory`). */
export const MEM_V = 1;
export const memoryLines = (book: string, ads: string): ContextEntry[] => [
  // a minute after the book's other lines, so it is the first of them
  { id: 'ctx_o6', source: 'file', text: 'The voice is warm and plain: it never sounds like an ad.', at: new Date(Date.parse(book) + 60_000).toISOString(), by: 'eduardo', fileId: 'cxf_brand', topic: 'Brand and voice' },
  { id: 'ctx_o7', source: 'ads', text: 'Videos with captions on are watched to the end about 20% more often.', at: ads, topic: 'Performance' },
];
