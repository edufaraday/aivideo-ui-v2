/* Skills, as places to start.

   A skill in the Library that makes something (its tag names the view it works in: doc, canvas or editor) is
   offered by Home's console the moment it is entered. Each one says what it is called, what it makes and where it
   works; a press takes it, and it runs on the one thing it needs (or at once, when it needs nothing). The skills
   that are only rules to follow (a brand's, a format's) are not listed here: they are read, not run. */
import { sel } from '@/data/store';
import type { LibraryItem, State } from '@/data/types';
import type { ProjectView } from '@/app/open';

export type SkillMark = 'vsl' | 'ugc' | 'story' | 'teaser' | 'recap' | 'skill';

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
}

const VIEWS: ProjectView[] = ['doc', 'canvas', 'editor'];
const short = (t: string, n = 44) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}…` : t);
const about = (given: string) => (given ? ` for “${short(given, 60)}”` : '');

/** what the seeded skills need and how they begin; a skill someone wrote themselves begins with its own first step */
const KNOWN: Record<string, Pick<RunSkill, 'mark' | 'needs' | 'opening'>> = {
  lib_sk_vsl: {
    mark: 'vsl', needs: 'Paste the product page, or say what you sell',
    opening: (g) => ({
      reply: `Running **Create VSL video**${about(g)}.\nStep 1 of 4, the script: a hook, the problem, the proof, the offer. It’s going onto the page now. Next I’ll pick a voice from the Library and lay the first cut here.`,
      suggestions: ['Show me the script', 'Keep it under 60 seconds', 'Use Dana as the voice'],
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

function toRun(it: LibraryItem): RunSkill | null {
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
  };
}

/** the skills that can be run, the ones worked on last first */
export function runSkills(s: State): RunSkill[] {
  return sel.library(s)
    .filter((it) => it.kind === 'skill')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(toRun)
    .filter((x): x is RunSkill => !!x);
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
