/* One long conversation, so that a conversation's memory can be judged at the size it reaches: five weeks of work on
   a spring campaign, with what was found, written, drawn, cut and decided along the way. Everything shown in it is
   real media from /media. Times are minutes ago, as in seed.ts. */
import type { AvaMessage, AvaStepKind, Talk } from './types';

export const LONG_TALK = 'c_spring_push';

const M = '/media';
const D = 24 * 60, H = 60;

export function longTalk(ago: (min: number) => string): { talk: Talk; msgs: AvaMessage[] } {
  const said = (id: string, min: number, text: string, x: Partial<AvaMessage> = {}): AvaMessage => ({ id, role: 'user', authorId: 'eduardo', text, createdAt: ago(min), ...x });
  const heard = (id: string, min: number, text: string, x: Partial<AvaMessage> = {}): AvaMessage => ({ id, role: 'ava', text, createdAt: ago(min), ...x });
  const did = (id: string, min: number, kind: AvaStepKind, label: string, detail?: string): AvaMessage => heard(id, min, '', { steps: [{ id: `${id}_s`, kind, label, detail, status: 'done' }] });

  const msgs: AvaMessage[] = [
    /* ---------- five weeks ago: finding the idea ---------- */
    said('lt_01', 34 * D, 'We need a spring push for savings goals. What worked last spring?'),
    did('lt_02', 34 * D - 1, 'search', 'Read fourteen months of ad results', 'Meta Ads, 212 ads'),
    heard('lt_03', 34 * D - 2, 'Last spring in three numbers. The short vertical ads carried it, and the ones that opened on a question held longest.', {
      parts: [{ k: 'figures', items: [{ label: 'Hook rate, best ads', value: '38%', note: 'the account’s average is 24%' }, { label: 'Cost per result', value: '$4.10' }, { label: 'Best length', value: '15 s' }] }],
    }),
    said('lt_04', 34 * D - 9, 'Give me three ways in'),
    heard('lt_05', 34 * D - 10, 'Three ways in for the spring savings push:\n\n- **Before and after.** The same week twice: once without a goal, once with one. One cut down the middle.\n- **One question, one answer.** A teen asks, a parent answers, fifteen seconds. Dana could carry it.\n- **The number on screen.** One price, one goal, counted up in real time. No voice at all.'),
    said('lt_06', 34 * D - 16, 'Show me what the first one could look like'),
    did('lt_07', 34 * D - 17, 'generate', 'Made six pictures for the mood'),
    heard('lt_08', 34 * D - 19, 'Six pictures for **Before and after**. The left three are the week without a goal, the right three with one.', {
      parts: [{ k: 'frames', gens: [], srcs: ['levelup_1.jpg', 'invest_1.jpg', 'chores_1.jpg', 'hub_1.jpg', 'card_3.jpg', 'safety_1.jpg'].map((f) => `${M}/img/${f}`),
        names: ['Mood: the goal jar', 'Mood: a goal that glows', 'Mood: chores, done', 'Mood: the kitchen wall', 'Mood: cards on a grid', 'Mood: faces'] }],
    }),

    /* ---------- four weeks ago: the script ---------- */
    said('lt_09', 30 * D, 'Here is Laura’s brief and the media plan. Write the 15-second script.'),
    did('lt_10', 30 * D - 1, 'read', 'Read Spring brief.pdf and Media plan.xlsx', '6 pages, 3 sheets'),
    heard('lt_11', 30 * D - 3, '**Spring savings, first draft**\n\n> OPEN on a phone. A week of small spends scrolls past: snacks, a game, more snacks.\n> VOICE: “Where did it go?”\n> CUT. The same week, with a goal on screen: a bike, $180.\n> The spends are fewer. The bar fills.\n> VOICE: “Same week. One goal.”\n> END CARD: Set a goal in Greenlight.'),
    said('lt_12', 30 * D - 12, 'Shorter. One number on screen and no question at the start.'),
    heard('lt_13', 30 * D - 13, '**Spring savings, 15 seconds**\n\n> A week of small spends, fast. Total on screen: $41.\n> CUT. The same week with a goal: a bike. $41 lands in the bar.\n> VOICE: “Same week. One goal.”\n> END CARD: Set a goal in Greenlight.'),

    /* ---------- three and a half weeks ago: the storyboard ---------- */
    said('lt_14', 26 * D, 'Board it in the lesson style', { refs: [{ k: 'media', name: 'Lesson style, reference.jpg', kind: 'image', src: `${M}/poster/money_v2.jpg` }] }),
    did('lt_15', 26 * D - 1, 'generate', 'Drew eight frames', 'one for each line'),
    heard('lt_16', 26 * D - 4, 'Eight frames, one for each line of the script, in the lesson style.', {
      parts: [{ k: 'frames', gens: [], srcs: ['clip_ui', 'clip_charts', 'clip_misc', 'clip_numbers', 'clip_flow', 'clip_speed', 'clip_to3d', 'clip_canvas'].map((n) => `${M}/poster/${n}.jpg`),
        names: ['Frame 1: a week of spends', 'Frame 2: the total', 'Frame 3: where it went', 'Frame 4: $41', 'Frame 5: the goal', 'Frame 6: the same week, faster', 'Frame 7: the bar fills', 'Frame 8: the end card'] }],
    }),
    said('lt_17', 26 * D - 20, 'Animate the three strongest'),
    did('lt_18', 26 * D - 21, 'generate', 'Animated three frames', '5 seconds each'),
    heard('lt_19', 26 * D - 26, 'Frames 1, 6 and 7, moving. Frame 6 reads fastest with the sound off.', {
      parts: [{ k: 'frames', gens: [], srcs: ['clip_ui', 'clip_speed', 'clip_to3d'].map((n) => `${M}/video/${n}.mp4`), names: ['Frame 1, moving', 'Frame 6, moving', 'Frame 7, moving'] }],
    }),

    /* ---------- two and a half weeks ago: hook tests ---------- */
    said('lt_20', 19 * D, 'Try four hooks for the first second. Use the launch shoot and the narrator’s read.', { refs: [{ k: 'media', name: 'Launch shoot, take 3.mp4', kind: 'video', src: `${M}/video/host.mp4`, poster: `${M}/poster/host.jpg`, aspect: '9:16', duration: 15 }] }),
    did('lt_21', 19 * D - 1, 'generate', 'Made four openings', 'about 4 seconds each'),
    heard('lt_22', 19 * D - 6, 'Four openings on the same first second.', {
      parts: [{ k: 'frames', gens: [], srcs: ['kinetic_captions', 'before_after', 'checklist', 'phone_mockup'].map((n) => `${M}/fx/${n}.mp4`).map((x) => x), names: ['Hook A: captions first', 'Hook B: before and after', 'Hook C: the checklist', 'Hook D: in the app'] }],
    }),
    said('lt_23', 17 * D, 'They ran for two days. Which one holds?'),
    did('lt_24', 17 * D - 1, 'search', 'Read two days of results for four ads'),
    heard('lt_25', 17 * D - 2, 'Hook B holds best: nearly half the people who see it stay past the first three seconds.', {
      parts: [{ k: 'figures', items: [{ label: 'Hook B: before and after', value: '47%' }, { label: 'Hook A: captions first', value: '39%' }, { label: 'Hook D: in the app', value: '31%' }, { label: 'Hook C: the checklist', value: '28%' }] }],
    }),

    /* ---------- twelve days ago: first cuts ---------- */
    said('lt_26', 12 * D, 'Cut the teaser with hook B. I also need a teen version and one for YouTube.'),
    did('lt_27', 12 * D - 1, 'render', 'Rendered three cuts'),
    heard('lt_28', 12 * D - 8, 'Three cuts from the same script. The YouTube one is 16:9 with the two weeks side by side.', {
      parts: [{ k: 'frames', gens: [], srcs: [`${M}/video/creator.mp4`, `${M}/video/teen.mp4`, `${M}/wide/duet.mp4`], names: ['Teaser, first cut', 'Teaser, teen version', 'Teaser, 16:9 for YouTube'] }],
    }),
    said('lt_29', 11 * D, 'Maya wants this end card. Give me four that keep the price readable.', { refs: [{ k: 'media', name: 'End card from Maya.jpg', kind: 'image', src: `${M}/img/gl_3.jpg` }] }),
    did('lt_30', 11 * D - 1, 'generate', 'Made four end cards'),
    heard('lt_31', 11 * D - 4, 'Four end cards. The price is at least a tenth of the frame in each, and none of them uses pink.', {
      parts: [{ k: 'frames', gens: [], srcs: ['gl_7.jpg', 'gl_8.jpg', 'gl_11.jpg', 'ai_hub1.jpg'].map((f) => `${M}/img/${f}`), names: ['End card: the dinner table', 'End card: dark, large price', 'End card: light, large price', 'End card: thirty days'] }],
    }),

    /* ---------- this week: the client round ---------- */
    said('lt_32', 3 * D, 'What did the client say this week?'),
    did('lt_33', 3 * D - 1, 'read', 'Read #client-feedback in Slack', '4 messages'),
    heard('lt_34', 3 * D - 2, 'Four things since the first cut, from Laura, Mark and Maya: hold the title card half a second longer, say “each month” instead of “monthly fee”, put the App Store badge on the end card, and let the last slice of the pie land a beat later.'),
    said('lt_35', 2 * D, 'Apply them, and cut the parent’s story as a second version'),
    did('lt_36', 2 * D - 1, 'render', 'Rendered two cuts'),
    heard('lt_37', 2 * D - 9, 'Both cuts carry the four corrections. The second opens on the paper-cut title.', {
      parts: [{ k: 'frames', gens: [], srcs: [`${M}/video/host.mp4`, `${M}/fx/paper_cut.mp4`], names: ['A parent’s story, cut 2', 'Paper-cut opener'] }],
    }),
    said('lt_38', 5 * H, 'Draft the brief for the paid social versions'),
    heard('lt_39', 5 * H - 1, '**Spring savings: paid social**\n\n> Three vertical ads from one script: the teaser with hook B, the teen version, and a parent’s story. Fifteen seconds each, captions on, the price on the end card with the App Store badge. Run them for two weeks against last spring’s best ad.\n\nThis is ready for a workspace of its own whenever you are.', {
      suggestions: ['Make it a project', 'Which cut should lead?', 'Show me everything for the end card'],
    }),
  ];

  const talk: Talk = {
    id: LONG_TALK, workspaceId: 'greenlight', by: 'eduardo', title: 'Spring savings push', createdAt: ago(34 * D), updatedAt: ago(5 * H - 1),
    context: [{ kind: 'project', id: 'prj_spring_goal' }, { kind: 'folder', id: 'fld_gl_ads' }, { kind: 'source', id: 'slack:#client-feedback' }],
    files: [
      { id: 'ltf_brief', name: 'Spring brief.pdf', kind: 'doc', note: '6 pages', at: 'lt_09' },
      { id: 'ltf_plan', name: 'Media plan.xlsx', kind: 'sheet', note: '3 sheets', at: 'lt_09' },
      { id: 'ltf_read', name: 'Narrator read.mp3', kind: 'audio', note: '0:14', src: `${M}/audio/narrator.mp3`, at: 'lt_20' },
    ],
    chapters: [
      { at: 'lt_01', title: 'Finding the idea' }, { at: 'lt_09', title: 'The script' }, { at: 'lt_14', title: 'Storyboard' },
      { at: 'lt_20', title: 'Hook tests' }, { at: 'lt_26', title: 'First cuts' }, { at: 'lt_32', title: 'The client round' },
    ],
    texts: {
      lt_05: { title: 'Three ways in', kind: 'concept' },
      lt_11: { title: 'Script, first draft', kind: 'script' },
      lt_13: { title: 'Script, 15 seconds', kind: 'script' },
      lt_39: { title: 'Brief: paid social', kind: 'brief' },
    },
    used: {
      lt_34: ['source:slack:#client-feedback'],
      lt_37: ['source:slack:#client-feedback', 'shared'],
      lt_39: ['org', 'project:prj_spring_goal', 'folder:fld_gl_ads', 'summary'],
    },
    summary: { upTo: 'lt_13', was: 61_000, now: 7_400 },
  };
  return { talk, msgs };
}
