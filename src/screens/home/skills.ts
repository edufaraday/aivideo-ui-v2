/* Skills, as places to start.

   A skill in the Library that makes something (its tag names the view it works in: doc, canvas or editor) is
   offered by Home's console the moment it is entered. Each one says what it is called and shows what it makes: a
   vertical video, a wide one, a set of pictures, a storyboard, a page. Whatever the shape, it is described the
   same way (SkillShow), so one layout holds them all.

   A skill is a starting point, not a script to obey. Once taken, its format, its length and its parts can be
   changed (SkillTune), and whatever is typed goes with it as instructions. The skills that are only rules to
   follow (a brand's, a format's) are not listed here: they are read, not run. */
import { sel } from '@/data/store';
import type { AvaPart, LibraryItem, State } from '@/data/types';
import type { ProjectView } from '@/app/open';
import { media } from '@/data/seed';

export type SkillMark = 'vsl' | 'ugc' | 'story' | 'teaser' | 'recap' | 'skill';

/** What a skill makes, as something to look at: the example is a real result, not a drawing of one. */
export interface SkillShow {
  /** a video that plays, a set of pictures, a board of frames, a page, what a check found, or a change to code */
  kind: 'video' | 'images' | 'board' | 'page' | 'report' | 'code';
  /** the shape of what it makes ("9:16", "16:9", "3:4"): the preview holds any of them */
  ratio?: string;
  src?: string;
  poster?: string;
  /** how long the example runs, in seconds */
  seconds?: number;
  /** a set of pictures */
  images?: string[];
  /** a board's frames, each with the line it was drawn for; a clip of it, where one exists */
  frames?: { image: string; video?: string; line: string }[];
  /** a page's figures and what is waiting */
  page?: { over: string; title: string; figures: { n: string; of: string }[]; days: number[]; waiting: string[] };
  /** what a check found: what it looked at, then each thing to fix (at its moment, when it has one) and what passed */
  report?: { on: string; rows: { ok: boolean; text: string; at?: number }[] };
  /** a change to code: the file, what it bought, and the lines that changed */
  code?: { file: string; figures: { of: string; was?: string; now: string }[]; lines: { sign: '+' | '-' | ' '; text: string }[] };
  /** what comes out, part by part: a video's parts say where each begins in the example (seconds) */
  parts: { at?: number; label: string }[];
  /** the formats and the lengths (seconds) it can be asked for; the first of each is its own */
  ratios?: string[];
  lengths?: number[];
  /** the project the example is from */
  projectId?: string;
  /** how long a run takes, in minutes */
  minutes: number;
}

/** How this run differs from the skill as written: nothing set means "as written". */
export interface SkillTune { ratio?: string; seconds?: number; off: string[] }
export const NO_TUNE: SkillTune = { off: [] };
export const RATIO_NAME: Record<string, string> = { '9:16': 'Vertical', '16:9': 'Widescreen', '1:1': 'Square', '4:5': 'Portrait', '3:4': 'Portrait', '4:3': 'Classic' };
export const ratioValue = (r?: string) => { const m = /^(\d+):(\d+)$/.exec(r ?? ''); return m ? Number(m[1]) / Number(m[2]) : 9 / 16; };

export interface RunSkill {
  id: string;
  /** its name without the version, and the version set apart ("v1") */
  name: string;
  version?: string;
  full: string;
  /** what it makes, in one short line */
  makes: string;
  view: ProjectView;
  mark: SkillMark;
  /** the one thing it needs, as the field asks for it; none: it runs on the press */
  needs?: string;
  /** it works on a project that exists (a check, a change to its code): it does not start one */
  on?: 'project';
  /** what it found or did there, as AVA says it in that project's chat */
  result?: (s: State, projectId: string) => { reply: string; parts?: AvaPart[]; suggestions: string[] };
  /** what AVA says as it starts (the first step, already under way) */
  opening: (given: string) => { reply: string; suggestions: string[] };
  title: (given: string) => string;
  show: SkillShow;
  /** what it does, step by step, as it is written in the skill */
  steps: string[];
  /** who wrote it, how many times it was run, and when last */
  by: string;
  runs: number;
  usedAt?: string;
}

const VIEWS: ProjectView[] = ['doc', 'canvas', 'editor'];
const short = (t: string, n = 44) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}…` : t);
const about = (given: string) => (given ? ` for “${short(given, 60)}”` : '');

/** what the seeded skills need and how they begin; a skill someone wrote themselves begins with its own first step */
const clip = (n: string, line: string) => ({ image: media.poster(n), video: media.video(n), line });

/** what each seeded skill makes: the example, its parts, and something to try it on */
const SHOWS: Record<string, SkillShow> = {
  lib_sk_vsl: {
    kind: 'video', ratio: '9:16', src: media.video('host'), poster: media.poster('host'), seconds: 15, projectId: 'prj_spend', minutes: 4,
    parts: [{ at: 0, label: 'Hook' }, { at: 3, label: 'Problem' }, { at: 6.5, label: 'Proof' }, { at: 10, label: 'Offer' }, { at: 13, label: 'Call to action' }],
    ratios: ['9:16', '16:9', '1:1', '4:5'], lengths: [15, 30, 60],
  },
  lib_sk_lessonvid: {
    kind: 'video', ratio: '9:16', src: media.video('money_v3'), poster: media.poster('money_v2'), seconds: 92, projectId: 'prj_money_lesson', minutes: 9,
    parts: [{ at: 0, label: 'Title card' }, { at: 3, label: 'The idea' }, { at: 22, label: 'Three examples' }, { at: 44, label: 'The total' }, { at: 58, label: 'The comparison' }, { at: 77, label: 'Recap and end card' }],
    ratios: ['9:16', '16:9', '1:1'], lengths: [92, 60, 45],
  },
  lib_sk_ugc: {
    kind: 'video', ratio: '9:16', src: media.video('creator'), poster: media.poster('creator'), seconds: 15, projectId: 'prj_hub_ugc', minutes: 3,
    parts: [{ at: 0, label: 'Hook' }, { at: 3, label: 'The product in hand' }, { at: 8, label: 'What it changed' }, { at: 12, label: 'Price and call to action' }],
    ratios: ['9:16', '4:5', '1:1'], lengths: [15, 20, 30],
  },
  lib_sk_story: {
    kind: 'board', ratio: '9:16', projectId: 'prj_money_lesson', minutes: 2,
    frames: [
      clip('clip_ui', 'Some bills come every month, like clockwork.'),
      clip('clip_charts', 'They cost the same each time. That is a fixed cost.'),
      clip('clip_misc', 'Rent, your phone plan, a streaming service.'),
      clip('clip_numbers', 'Three bills, one total you can count on.'),
      clip('clip_flow', 'Knowing it means knowing what is left.'),
      clip('clip_speed', 'Flexible costs move: gas, food, fun.'),
      clip('clip_to3d', 'Fixed costs stay put until you change the plan.'),
      clip('clip_canvas', 'Add yours up once, then spend the rest with a plan.'),
    ],
    parts: [], ratios: ['9:16', '16:9', '1:1'],
  },
  lib_sk_teaser: {
    kind: 'video', ratio: '9:16', src: media.video('teen'), poster: media.poster('teen'), seconds: 15, projectId: 'prj_safekids', minutes: 3,
    parts: [{ at: 0, label: 'The strongest line' }, { at: 5, label: 'Second moment' }, { at: 9.5, label: 'Third moment' }, { at: 13, label: 'End card' }],
    ratios: ['9:16', '16:9', '1:1'], lengths: [15, 30],
  },
  lib_sk_recap: {
    kind: 'page', minutes: 1,
    page: {
      over: 'Greenlight · this week', title: 'What we made, and what is waiting',
      figures: [{ n: '25', of: 'renders' }, { n: '41', of: 'comments answered' }, { n: '4', of: 'shipped' }],
      days: [3, 5, 2, 6, 4, 4, 1],
      waiting: ['Laura: approve Money lesson v3', 'Mark: the price line in Safe Kids', 'Maya: pick a hook for Family Hub'],
    },
    parts: [],
  },
  /* wide, and pictures: a skill is not a vertical video by nature */
  lib_sk_wide: {
    kind: 'video', ratio: '16:9', src: media.wide('duet.mp4'), poster: media.wide('duet.jpg'), seconds: 15, projectId: 'prj_hub_launch', minutes: 5,
    parts: [{ at: 0, label: 'The question' }, { at: 2.5, label: 'Two answers at once' }, { at: 9, label: 'What they agree on' }, { at: 13, label: 'End card' }],
    ratios: ['16:9', '1:1', '9:16'], lengths: [15, 30, 60],
  },
  lib_sk_statics: {
    kind: 'images', ratio: '3:4', projectId: 'prj_holiday', minutes: 2,
    images: ['ai_collage1.jpg', 'ai_glossy1.jpg', 'ai_hub1.jpg', 'ai_collage2.jpg', 'ai_glossy2.jpg', 'ai_hub2.jpg'].map((f) => media.img(f)),
    parts: [{ label: 'Paper collage' }, { label: 'Glossy' }, { label: 'Photograph' }],
    ratios: ['3:4', '1:1', '9:16', '16:9'],
  },
  /* not everything a skill makes is a picture: a check hands over what it found, a change to code what it bought */
  lib_sk_brandcheck: {
    kind: 'report', projectId: 'prj_money_lesson', minutes: 1, parts: [], ratio: '9:16', src: media.video('money_v3'), poster: media.poster('money_v2'),
    report: { on: 'Money lesson: Fixed costs · v3', rows: [
      { ok: false, at: 66, text: 'The pie is pink. The lesson palette is blue, yellow and lavender.' },
      { ok: false, at: 44, text: '“$17.99/mo” needs “plus tax” under it, at the same size.' },
      { ok: true, text: 'Logo and its clear space' },
      { ok: true, text: 'Type sizes and weights' },
      { ok: true, text: 'Caption contrast' },
      { ok: true, text: 'Safe zones' },
      { ok: true, text: 'End card' },
    ] },
  },
  lib_sk_rendercheck: {
    kind: 'report', projectId: 'prj_hub_ugc', minutes: 1, parts: [], ratio: '9:16', src: media.video('creator'), poster: media.poster('creator'),
    report: { on: 'Family Hub: creator UGC · v2', rows: [
      { ok: false, at: 6, text: '“kitchen_broll.mov” is offline. The shot would render black.' },
      { ok: false, at: 14, text: 'The music peaks at +1.2 dB. It would clip.' },
      { ok: false, text: 'The caption font is not on the render machines.' },
      { ok: true, text: 'No gaps on the timeline' },
      { ok: true, text: 'Every clip ends inside its footage' },
      { ok: true, text: 'Frame rate matches the footage' },
    ] },
  },
  lib_sk_codeopt: {
    kind: 'code', projectId: 'prj_money_lesson', minutes: 2, parts: [],
    code: {
      file: 'PriceRows.tsx',
      figures: [{ of: 'Render', was: '48 s', now: '31 s' }, { of: 'Frames that changed', now: '0' }],
      lines: [
        { sign: ' ', text: 'const frame = useCurrentFrame();' },
        { sign: '-', text: 'const sorted = [...rows].sort(byPrice);' },
        { sign: '-', text: 'const widths = sorted.map(measure);' },
        { sign: '+', text: 'const sorted = useMemo(' },
        { sign: '+', text: '  () => [...rows].sort(byPrice), [rows]);' },
        { sign: '+', text: 'const widths = useMemo(' },
        { sign: '+', text: '  () => sorted.map(measure), [sorted]);' },
        { sign: ' ', text: 'const rise = spring({ frame, fps });' },
      ],
    },
  },
};

/** the render a check is about: the project's newest one */
const newest = (s: State, projectId: string) => { const ids = sel.project(s, projectId)?.versionIds ?? []; return ids[ids.length - 1]; };
/** what a check found, as the moments it found it at */
const found = (s: State, projectId: string, rows: { at?: number; text: string }[]): AvaPart[] => {
  const versionId = newest(s, projectId);
  const items = rows.filter((r) => r.at !== undefined).map((r) => ({ at: { projectId, versionId, t: r.at as number }, text: r.text }));
  return items.length ? [{ k: 'moments', items }] : [];
};

const KNOWN: Record<string, Pick<RunSkill, 'mark' | 'needs' | 'opening' | 'on' | 'result'>> = {
  lib_sk_vsl: {
    mark: 'vsl', needs: 'A product page, or what you sell',
    opening: (g) => ({
      reply: `Running **Create VSL video**${about(g)}.\nStep 1 of 4, the script: a hook, the problem, the proof, the offer. It’s going onto the page now. Next I’ll pick a voice from the Library and lay the first cut here.`,
      suggestions: ['Show me the script', 'Keep it under 60 seconds', 'Use Dana as the voice'],
    }),
  },
  lib_sk_lessonvid: {
    mark: 'vsl', needs: 'The script, or its project with /',
    opening: (g) => ({
      reply: `Running **Lesson video from a script**${about(g)}.\nStep 1 of 4: I’m splitting the script into scenes and drawing each frame in the lesson style. Motion and the narrator’s read come next, then the cut lands here with captions.`,
      suggestions: ['Show me the frames first', 'Use the Narrator voice', 'Keep it under 90 seconds'],
    }),
  },
  lib_sk_ugc: {
    mark: 'ugc', needs: 'A product page',
    opening: (g) => ({
      reply: `Running **UGC ad from a product page**${about(g)}.\nStep 1 of 4: I’m pulling the claims and the price from the page. Then three hooks a creator would say out loud, and the strongest one cut to 20 seconds, 9:16.`,
      suggestions: ['Use Jordan as the creator', 'Show me the three hooks', 'Make it 15 seconds'],
    }),
  },
  lib_sk_story: {
    mark: 'story', needs: 'The script, or its project with /',
    opening: (g) => ({
      reply: `Running **Storyboard from a script**${about(g)}.\nStep 1 of 3: I’m splitting the script into scenes, one per sentence. The frames arrive on the board in order, each with its line under it.`,
      suggestions: ['Draw them in our lesson style', 'One frame per paragraph instead', 'Add camera notes'],
    }),
  },
  lib_sk_teaser: {
    mark: 'teaser', needs: 'The interview, dropped here or brought with /',
    opening: (g) => ({
      reply: `Running **Cut a teaser from an interview**${about(g)}.\nStep 1 of 3: I’m transcribing the footage and marking the strongest lines. You’ll get three moments, cut to 30 seconds with captions.`,
      suggestions: ['Make it 15 seconds', 'Open on the strongest line', 'No captions'],
    }),
  },
  lib_sk_wide: {
    mark: 'ugc', needs: 'A product page, or the question to ask',
    opening: (g) => ({
      reply: `Running **Side-by-side ad for YouTube**${about(g)}.\nStep 1 of 4: I’m writing the one question both people answer. Then two takes, a parent and a kid, cut side by side for a wide screen with the end card.`,
      suggestions: ['Show me the question', 'Use Dana and Mia', 'Make it 30 seconds'],
    }),
  },
  lib_sk_statics: {
    mark: 'story', needs: 'A product page, or what you sell',
    opening: (g) => ({
      reply: `Running **Static ads in three styles**${about(g)}.\nStep 1 of 3: I’m pulling the claim, the price and the offer. Then the same ad in three directions (paper collage, glossy, photograph), two of each, laid out on the board to compare.`,
      suggestions: ['Only the collage direction', 'Try a second headline', 'Make square versions too'],
    }),
  },
  lib_sk_brandcheck: {
    mark: 'skill', needs: 'A project, brought with /', on: 'project',
    opening: () => ({ reply: '', suggestions: [] }),
    result: (s, id) => {
      const p = sel.project(s, id);
      const mine = id === 'prj_money_lesson';
      const rows = mine ? SHOWS.lib_sk_brandcheck.report!.rows.filter((r) => !r.ok) : [];
      return {
        reply: mine
          ? `**Brand check** on ${p?.title ?? 'this project'}: two things break the brand rules. Logo, type, caption contrast, safe zones and the end card pass.`
          : `**Brand check** on ${p?.title ?? 'this project'}: nothing breaks the brand rules. Colours, logo, type, caption contrast, safe zones and the end card pass.`,
        parts: found(s, id, rows),
        suggestions: mine ? ['Fix both in the next version', 'What are the brand rules?'] : ['What are the brand rules?', 'Send the cut for review'],
      };
    },
  },
  lib_sk_rendercheck: {
    mark: 'skill', needs: 'A project, brought with /', on: 'project',
    opening: () => ({ reply: '', suggestions: [] }),
    result: (s, id) => {
      const p = sel.project(s, id);
      const hub = id === 'prj_hub_ugc';
      const rows = hub ? SHOWS.lib_sk_rendercheck.report!.rows.filter((r) => !r.ok) : [];
      return {
        reply: hub
          ? `**Render error check** on ${p?.title ?? 'this project'}: three things would spoil the render. The third has no moment: the caption font is not on the render machines. The timeline has no gaps, every clip ends inside its footage and the frame rate matches.`
          : `**Render error check** on ${p?.title ?? 'this project'}: it is ready to render. No media is offline, the fonts are there, nothing clips, and the timeline has no gaps.`,
        parts: found(s, id, rows),
        suggestions: hub ? [] : ['Send the cut for review'],
      };
    },
  },
  lib_sk_codeopt: {
    mark: 'skill', needs: 'A project with a motion graphic, brought with /', on: 'project',
    opening: () => ({ reply: '', suggestions: [] }),
    result: (s, id) => ({
      reply: `**Optimize composition code** on ${sel.project(s, id)?.title ?? 'this project'}: the price rows were sorted and measured again on every frame. They are now worked out once. Both versions were rendered and compared frame by frame.`,
      parts: [{ k: 'figures', items: [{ label: 'Render', value: '31 s', note: 'was 48 s' }, { label: 'Frames that changed', value: '0' }, { label: 'File', value: 'PriceRows.tsx' }] }],
      suggestions: [],
    }),
  },
  lib_sk_recap: {
    mark: 'recap',
    opening: () => ({
      reply: 'Running **Weekly performance recap**.\nStep 1 of 3: I’m counting this week’s renders, the comments that were answered and what moved to Done. The page fills in as I go.',
      suggestions: ['Only the Money lessons', 'Add what is waiting on the client', 'Make it shorter'],
    }),
  },
};

const stepsOf = (it: LibraryItem) => [...(it.skill?.body ?? '').matchAll(/^\s*\d+\.\s*(.+)$/gm)].map((m) => m[1].replace(/\.$/, ''));

/** a skill someone wrote shows what it carries: its video, its pictures as a board, or its steps as a page */
function showOf(it: LibraryItem): SkillShow {
  const known = SHOWS[it.id];
  if (known) return known;
  if (it.video) return { kind: 'video', ratio: '9:16', src: it.video, poster: it.images[0], parts: [], minutes: 3 };
  if (it.images.length) return { kind: 'images', ratio: '3:4', images: it.images, parts: [], minutes: 3 };
  return { kind: 'page', page: { over: 'Skill', title: it.name, figures: [], days: [], waiting: stepsOf(it).slice(0, 4) }, parts: [], minutes: 3 };
}

function toRun(it: LibraryItem, runs?: State['skillRuns']): RunSkill | null {
  const view = VIEWS.find((v) => it.tags.includes(v));
  if (!view) return null;
  const m = /^(.*?)\s+(v\d+(?:\.\d+)*)$/i.exec(it.name);
  const name = m ? m[1] : it.name;
  const known = KNOWN[it.id];
  const first = /^\s*1\.\s*(.+)$/m.exec(it.skill?.body ?? '')?.[1];
  return {
    id: it.id, name, version: m?.[2], full: it.name, makes: it.description.replace(/\.$/, ''), view,
    mark: known?.mark ?? 'skill', needs: known?.needs, on: known?.on, result: known?.result,
    opening: known?.opening ?? ((g) => ({ reply: `Running **${name}**${about(g)}.${first ? `\nStep 1: ${first.replace(/\.$/, '')}.` : ''}`, suggestions: [] })),
    title: (g) => (g ? short(g.replace(/^https?:\/\/(www\.)?/i, '').replace(/[.?!]+$/, ''), 48) : name.replace(/^Create\s+/i, '').replace(/^./, (c) => c.toUpperCase())),
    show: showOf(it), steps: stepsOf(it), by: it.by, runs: runs?.[it.id]?.n ?? 0, usedAt: runs?.[it.id]?.at,
  };
}

/** the skills that can be run: the ones run last come first, then the ones written last */
export function runSkills(s: State): RunSkill[] {
  const when = (it: LibraryItem) => s.skillRuns?.[it.id]?.at ?? '';
  return sel.library(s)
    .filter((it) => it.kind === 'skill')
    .sort((a, b) => when(b).localeCompare(when(a)) || b.updatedAt.localeCompare(a.updatedAt))
    .map((it) => toRun(it, s.skillRuns))
    .filter((x): x is RunSkill => !!x);
}

/** one skill by its id, if it can be run (the Library shows its example the same way) */
export function skillById(s: State, id: string): RunSkill | null {
  const it = sel.libraryItem(s, id);
  return it && it.kind === 'skill' ? toRun(it, s.skillRuns) : null;
}

/** the same, from the item alone: the Library draws its tile and its page from it */
export const skillOf = (it: LibraryItem): RunSkill | null => (it.kind === 'skill' ? toRun(it) : null);

export const skillLength = (sec?: number) => (!sec ? '' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

/** the picture that stands for a skill where there is only room for one */
export const skillThumb = (show: SkillShow): string | undefined => (show.kind === 'report' || show.kind === 'code' ? undefined : show.poster ?? show.images?.[0] ?? show.frames?.[0]?.image);

/* ---------- a run that differs from the skill as written ---------- */

/** What the words in the field ask to change: a format ("16:9", "square"), a length ("30 seconds", "1 minute"),
    a part to leave out ("no offer", "without the proof"). Read as typed, so the plan beside the field answers. */
export function tuneFromWords(show: SkillShow, words: string): Partial<SkillTune> {
  const w = ` ${words.toLowerCase().replace(/https?:\/\/\S+/g, ' ')} `;
  const out: Partial<SkillTune> = {};
  const said = /\b(9:16|16:9|1:1|4:5|3:4)\b/.exec(w)?.[1] ?? (/\b(widescreen|horizontal|landscape|wide)\b/.test(w) ? '16:9' : /\bsquare\b/.test(w) ? '1:1' : /\b(vertical|portrait)\b/.test(w) ? '9:16' : undefined);
  if (said && show.kind !== 'page') out.ratio = said;
  if (show.seconds) {
    const sec = /\b(\d{1,3})\s*(?:s|sec|secs|seconds?)\b/.exec(w);
    const min = /\b(\d(?:\.\d)?)\s*(?:min|mins|minutes?)\b/.exec(w);
    const n = sec ? Number(sec[1]) : min ? Math.round(Number(min[1]) * 60) : 0;
    if (n >= 5 && n <= 600) out.seconds = n;
  }
  const off = show.parts.filter((p) => new RegExp(`\\b(?:no|without|skip|drop|remove|leave out)\\s+(?:the\\s+|a\\s+)?${p.label.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(w)).map((p) => p.label);
  if (off.length) out.off = off;
  return out;
}

/** What the words are about once the instructions are set aside ("our Family Hub, 30 seconds, no offer" is about
    "our Family Hub"): a project is named after its subject, not after how it was asked for. */
export function subjectOf(show: SkillShow, words: string): string {
  const kept = words.split(/\s*[,;]\s*|\s+(?:and|but)\s+(?=(?:no|without|skip|drop|remove|leave out|in|make it)\b)/i)
    .filter((c) => c.trim() && !Object.keys(tuneFromWords(show, c)).length);
  return kept.join(', ').trim();
}

/** the run as it stands: what was chosen by hand wins over what the words say, and both over the skill as written */
export function tuned(show: SkillShow, tune: SkillTune, words = ''): { ratio?: string; seconds?: number; off: string[]; changed: string[] } {
  const said = tuneFromWords(show, words);
  const ratio = tune.ratio ?? said.ratio ?? show.ratio;
  const seconds = tune.seconds ?? said.seconds ?? show.seconds;
  const off = [...new Set([...tune.off, ...(said.off ?? [])])].filter((l) => show.parts.some((p) => p.label === l));
  const changed = [
    ratio && ratio !== show.ratio ? ratio : '',
    seconds && seconds !== show.seconds ? skillLength(seconds) : '',
    ...off.map((l) => `without ${l[0].toLowerCase()}${l.slice(1)}`),
  ].filter(Boolean);
  return { ratio, seconds, off, changed };
}

/** where each part that is kept begins once the length changed or a part was left out: the plan re-times itself */
export function partTimes(show: SkillShow, seconds: number | undefined, off: string[]): (number | undefined)[] {
  const total = show.seconds;
  if (!total || !seconds || show.parts.some((p) => p.at === undefined)) return show.parts.map((p) => p.at);
  const lens = show.parts.map((p, i) => (show.parts[i + 1]?.at ?? total) - (p.at ?? 0));
  const kept = lens.reduce((n, l, i) => n + (off.includes(show.parts[i].label) ? 0 : l), 0) || 1;
  let t = 0;
  return show.parts.map((p, i) => { if (off.includes(p.label)) return undefined; const at = t; t += (lens[i] / kept) * seconds; return at; });
}

/** a few typed words narrow the list: each has to begin a word of the skill's name or of what it makes */
export function matchSkills(all: RunSkill[], typed: string): RunSkill[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  if (words.length > 4) return [];
  return all.filter((sk) => {
    const hay = `${sk.full} ${sk.makes}`.toLowerCase().split(/[^a-z0-9]+/);
    return words.every((w) => hay.some((h) => h.startsWith(w)));
  });
}
