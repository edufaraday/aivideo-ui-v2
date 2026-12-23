/* Skills, as places to start.

   A skill in the Library that makes something (its tag names the view it works in: doc, canvas or editor) is
   offered by Home's console the moment it is entered. Each one says what it is called, what it makes and where it
   works; a press takes it, and it runs on the one thing it needs (or at once, when it needs nothing). The skills
   that are only rules to follow (a brand's, a format's) are not listed here: they are read, not run. */
import { sel } from '@/data/store';
import type { LibraryItem, Ref, State } from '@/data/types';
import type { ProjectView } from '@/app/open';
import { media } from '@/data/seed';

export type SkillMark = 'vsl' | 'ugc' | 'story' | 'teaser' | 'recap' | 'skill';

/** What a skill makes, as something to look at: the example is a real result, not a drawing of one. */
export interface SkillShow {
  /** a video that plays, a board of frames, or a page */
  kind: 'video' | 'board' | 'page';
  src?: string;
  poster?: string;
  /** how long the example runs, in seconds */
  seconds?: number;
  /** a board's frames, each with the line it was drawn for; a clip of it, where one exists */
  frames?: { image: string; video?: string; line: string }[];
  /** a page's figures and what is waiting */
  page?: { over: string; title: string; figures: { n: string; of: string }[]; days: number[]; waiting: string[] };
  /** what comes out, part by part: where each begins in the example (seconds) */
  parts: { at: number; label: string }[];
  /** what it is made of, in a few words each */
  facts: string[];
  /** the project the example is from */
  projectId?: string;
  /** something to run it on now, for a person who has nothing to paste */
  tries: { label: string; ref?: Ref; text?: string }[];
  /** how long a run takes, in minutes */
  minutes: number;
}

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
const thing = (id: string, label: string) => ({ label, ref: { kind: 'thing', id } as Ref });
const project = (id: string, label: string) => ({ label, ref: { kind: 'project', id } as Ref });
const clip = (n: string, line: string) => ({ image: media.poster(n), video: media.video(n), line });

/** what each seeded skill makes: the example, its parts, and something to try it on */
const SHOWS: Record<string, SkillShow> = {
  lib_sk_vsl: {
    kind: 'video', src: media.video('host'), poster: media.poster('host'), seconds: 15, projectId: 'prj_spend', minutes: 4,
    parts: [{ at: 0, label: 'Hook' }, { at: 3, label: 'Problem' }, { at: 6.5, label: 'Proof' }, { at: 10, label: 'Offer' }, { at: 13, label: 'Call to action' }],
    facts: ['Script', 'Voice', 'First cut', '9:16'],
    tries: [thing('lib_pr_hub', 'Family Hub'), thing('lib_pr_card', 'Greenlight Card'), thing('lib_pr_chores', 'Chores')],
  },
  lib_sk_lessonvid: {
    kind: 'video', src: media.video('money_v3'), poster: media.poster('money_v2'), seconds: 92, projectId: 'prj_money_lesson', minutes: 9,
    parts: [{ at: 0, label: 'Title card' }, { at: 3, label: 'What a fixed cost is' }, { at: 22, label: 'Three examples' }, { at: 44, label: 'The monthly total' }, { at: 58, label: 'Fixed against flexible' }, { at: 77, label: 'Recap and end card' }],
    facts: ['Frames', 'Motion', 'Narration', 'Captions', '9:16'],
    tries: [project('prj_spring_goal', 'The goal jar'), project('prj_money_lesson', 'Fixed costs')],
  },
  lib_sk_ugc: {
    kind: 'video', src: media.video('creator'), poster: media.poster('creator'), seconds: 15, projectId: 'prj_hub_ugc', minutes: 3,
    parts: [{ at: 0, label: 'Hook' }, { at: 3, label: 'The product in hand' }, { at: 8, label: 'What it changed' }, { at: 12, label: 'Price and call to action' }],
    facts: ['Three hooks', 'A creator', 'Captions', '9:16'],
    tries: [thing('lib_pr_hub', 'Family Hub'), thing('lib_pr_safekids', 'Safe Kids'), thing('lib_pr_levelup', 'Level Up')],
  },
  lib_sk_story: {
    kind: 'board', projectId: 'prj_money_lesson', minutes: 2,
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
    parts: [], facts: ['One frame per line', 'In your style', 'On the Canvas'],
    tries: [project('prj_money_lesson', 'Fixed costs'), project('prj_spring_goal', 'The goal jar')],
  },
  lib_sk_teaser: {
    kind: 'video', src: media.video('teen'), poster: media.poster('teen'), seconds: 15, projectId: 'prj_safekids', minutes: 3,
    parts: [{ at: 0, label: 'The strongest line' }, { at: 5, label: 'Second moment' }, { at: 9.5, label: 'Third moment' }, { at: 13, label: 'End card' }],
    facts: ['Three moments', 'Captions', '0:30 or less', '9:16'],
    tries: [thing('lib_ch_teen', 'Mia’s interview'), thing('lib_ch_host', 'Dana’s interview')],
  },
  lib_sk_recap: {
    kind: 'page', minutes: 1,
    page: {
      over: 'Greenlight · this week', title: 'What we made, and what is waiting',
      figures: [{ n: '25', of: 'renders' }, { n: '41', of: 'comments answered' }, { n: '4', of: 'shipped' }],
      days: [3, 5, 2, 6, 4, 4, 1],
      waiting: ['Laura: approve Money lesson v3', 'Mark: the price line in Safe Kids', 'Maya: pick a hook for Family Hub'],
    },
    parts: [], facts: ['One page', 'For the client', 'In the Doc'], tries: [],
  },
};

const KNOWN: Record<string, Pick<RunSkill, 'mark' | 'needs' | 'opening'>> = {
  lib_sk_vsl: {
    mark: 'vsl', needs: 'Paste the product page, or say what you sell',
    opening: (g) => ({
      reply: `Running **Create VSL video**${about(g)}.\nStep 1 of 4, the script: a hook, the problem, the proof, the offer. It’s going onto the page now. Next I’ll pick a voice from the Library and lay the first cut here.`,
      suggestions: ['Show me the script', 'Keep it under 60 seconds', 'Use Dana as the voice'],
    }),
  },
  lib_sk_lessonvid: {
    mark: 'vsl', needs: 'Paste the script, or bring its project with /',
    opening: (g) => ({
      reply: `Running **Lesson video from a script**${about(g)}.\nStep 1 of 4: I’m splitting the script into scenes and drawing each frame in the lesson style. Motion and the narrator’s read come next, then the cut lands here with captions.`,
      suggestions: ['Show me the frames first', 'Use the Narrator voice', 'Keep it under 90 seconds'],
    }),
  },
  lib_sk_ugc: {
    mark: 'ugc', needs: 'Paste the product page',
    opening: (g) => ({
      reply: `Running **UGC ad from a product page**${about(g)}.\nStep 1 of 4: I’m pulling the claims and the price from the page. Then three hooks a creator would say out loud, and the strongest one cut to 20 seconds, 9:16.`,
      suggestions: ['Use Jordan as the creator', 'Show me the three hooks', 'Make it 15 seconds'],
    }),
  },
  lib_sk_story: {
    mark: 'story', needs: 'Paste the script, or bring its project with /',
    opening: (g) => ({
      reply: `Running **Storyboard from a script**${about(g)}.\nStep 1 of 3: I’m splitting the script into scenes, one per sentence. The frames arrive on the board in order, each with its line under it.`,
      suggestions: ['Draw them in our lesson style', 'One frame per paragraph instead', 'Add camera notes'],
    }),
  },
  lib_sk_teaser: {
    mark: 'teaser', needs: 'Drop the interview, or bring it with /',
    opening: (g) => ({
      reply: `Running **Cut a teaser from an interview**${about(g)}.\nStep 1 of 3: I’m transcribing the footage and marking the strongest lines. You’ll get three moments, cut to 30 seconds with captions.`,
      suggestions: ['Make it 15 seconds', 'Open on the strongest line', 'No captions'],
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
  if (it.video) return { kind: 'video', src: it.video, poster: it.images[0], parts: [], facts: [], tries: [], minutes: 3 };
  if (it.images.length) return { kind: 'board', frames: it.images.map((image) => ({ image, line: '' })), parts: [], facts: [], tries: [], minutes: 3 };
  return { kind: 'page', page: { over: 'Skill', title: it.name, figures: [], days: [], waiting: stepsOf(it).slice(0, 4) }, parts: [], facts: [], tries: [], minutes: 3 };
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
    mark: known?.mark ?? 'skill', needs: known?.needs,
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
