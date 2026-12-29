/* The five things Home asks. Each one configures the composer: placeholder, what kind of project it starts,
   where the project opens (Canvas for ideas, Video for cuts) and which Library shelf it suggests.
   The scene behind each question is built in scenes.ts from the workspace's own work. */
import { sel } from '@/data/store';
import { isConnected, placesOf } from '@/data/integrations';
import type { Aspect, LibraryKind, ProjectKind, State } from '@/data/types';

export type IntentId = 'story' | 'ad' | 'handoff' | 'pitch' | 'remix' | 'localize' | 'feedback' | 'insight';

export interface Intent {
  id: IntentId;
  /** what the hand-lettered headline says (CSS uppercases it) */
  line: string;
  /** sentence-case name: dot labels and the fallback project title */
  label: string;
  kind: ProjectKind;
  canvas: boolean;
  aspect: Aspect;
  shelf: LibraryKind;
  placeholder: (s: State) => string;
}

const firstProduct = (s: State) => sel.library(s, 'product')[0]?.name;
const approvedTitle = (s: State) => sel.projects(s).find((p) => sel.status(s, p) === 'approved')?.title;
/** a cut worth localizing: one that was sent for review or approved, else anything with a version */
const cutTitle = (s: State) => {
  const ps = sel.projects(s);
  return (ps.find((p) => p.reviewVersionId || p.approvedVersionId) ?? ps.find((p) => p.versionIds.length > 0))?.title;
};

/** a teammate to name in the example: an editor first, else anyone on the team but you */
const editorName = (s: State) => {
  const team = s.people.filter((x) => x.org === 'studio' && x.id !== s.viewer.personId);
  return (team.find((x) => /editor/i.test(x.title)) ?? team[0])?.short;
};

export const INTENTS: Intent[] = [
  {
    id: 'story', line: 'brainstorm a story?', label: 'Brainstorm a story',
    kind: 'concept', canvas: true, aspect: '16:9', shelf: 'style',
    placeholder: () => 'Ask AVA anything, or describe a video…',
  },
  {
    id: 'ad', line: 'launch an ad?', label: 'Launch an ad',
    kind: 'ad', canvas: false, aspect: '9:16', shelf: 'product',
    placeholder: (s) => `Build an ad for ${firstProduct(s) ?? 'your product'}…`,
  },
  {
    // the field also takes work for someone else: the footage, what it needs, a name and a day
    id: 'handoff', line: 'hand off a cut?', label: 'Hand off a cut',
    kind: 'ad', canvas: false, aspect: '9:16', shelf: 'product',
    placeholder: (s) => `Drop the footage, say what it needs, @${editorName(s) ?? 'someone'} by Friday…`,
  },
  {
    id: 'pitch', line: 'pitch a concept?', label: 'Pitch a concept',
    kind: 'concept', canvas: true, aspect: '4:5', shelf: 'brand',
    placeholder: () => 'Three directions for the holiday push…',
  },
  {
    id: 'remix', line: 'remix a winner?', label: 'Remix a winner',
    kind: 'ad', canvas: false, aspect: '9:16', shelf: 'character',
    placeholder: (s) => `Take what worked in ${approvedTitle(s) ?? 'our best ad this month'} and…`,
  },
  {
    // what the organization connected can be named in the sentence: a channel, an ad account
    id: 'feedback', line: 'apply the client’s notes?', label: 'Apply client feedback',
    kind: 'ad', canvas: false, aspect: '9:16', shelf: 'product',
    placeholder: (s) => {
      const from = isConnected(s, 'slack') ? `${placesOf(s, 'slack')[0] ?? 'our Slack channel'} in Slack` : isConnected(s, 'discord') ? `${placesOf(s, 'discord')[0] ?? 'our Discord'} in Discord` : 'our Slack channel';
      return `Apply the latest feedback from ${from} to ${cutTitle(s) ?? 'the latest cut'}…`;
    },
  },
  {
    id: 'insight', line: 'learn from your best ads?', label: 'Learn from the best ads',
    kind: 'concept', canvas: true, aspect: '9:16', shelf: 'product',
    placeholder: () => 'Analyze our best-performing Meta ads and develop three new concepts…',
  },
  {
    id: 'localize', line: 'localize a video?', label: 'Localize a video',
    kind: 'explainer', canvas: false, aspect: '9:16', shelf: 'voice',
    placeholder: (s) => `Dub ${cutTitle(s) ?? 'the latest cut'} into Spanish and Portuguese…`,
  },
];

/* ---------- a project title from what someone typed ---------- */

const FILLER = /^(?:please|hey|hi|ok(?:ay)?|so|um|can you|could you|would you|will you|i want to|i'd like to|i would like to|i’d like to|we want to|we need to|we need|i need|let'?s|let’s|let us|help me|make me|i want)\b[\s,:]*/i;
const TRAILING = new Set(['and', 'or', 'for', 'the', 'a', 'an', 'to', 'of', 'with', 'in', 'into', 'on', 'that', 'which', 'about', 'from', 'by', 'at', 'so', 'but', '&', '-', '–', '—']);

/** A short line whole, the opening clause of a long one, else its first ~6 meaningful words; sentence case, no
    trailing "and".
    Falls back to the intent's label. */
export function titleFrom(text: string, fallback: string): string {
  let t = (text.trim().split(/\n|(?<=[.!?])\s/)[0] ?? '').replace(/[@*#`"“”]/g, '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) t = t.replace(FILLER, '');
  const count = (x: string) => x.split(' ').filter(Boolean).length;
  // a short line is a title as it stands ("Money lesson: Fixed costs"); in a longer one, an opening clause that
  // already names the work is the title ("Brief for the spring campaign: three videos for parents about…")
  const fits = count(t) <= 9 && t.length <= 48;
  const clause = t.split(/\s*[:;]\s+|\s+[–—-]\s+/)[0];
  const named = !fits && clause !== t && count(clause) >= 2 && count(clause) <= 8;
  if (named) t = clause;
  const words = t.split(' ').filter(Boolean).slice(0, fits || named ? 9 : 6);
  while (words.length > 2 && TRAILING.has(words[words.length - 1].toLowerCase().replace(/[^\p{L}&–—-]/gu, ''))) words.pop();
  let out = words.join(' ').replace(/[\s,;:.!?…–—-]+$/u, '').trim();
  if (out.length > 3 && /\p{L}/u.test(out) && out === out.toUpperCase()) out = out.toLowerCase();
  if (out.length > 60) out = out.slice(0, 60).replace(/\s+\S*$/, '');
  if (out.replace(/[^\p{L}\p{N}]/gu, '').length < 3) return fallback;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/* ---------- a conversation, or a project? ----------
   The field takes both, and the person does not have to say which. A question, or something for AVA to look into or
   do somewhere in the product, starts a conversation: it needs no project. A sentence that clearly asks for
   something to be made starts the project, and so does one that comes with files or hands work to someone.
   When it is not clear, it is a conversation: that is the lighter thing, and it can become a project in one press. */
const ASK = /^(?:how|what|why|which|who|whose|when|where|is|are|am|do|does|did|can|could|should|would|will|have|has|tell me|show me|give me|list|analy[sz]e|compare|check|look at|look into|organi[sz]e|tidy|sort|clean up|summari[sz]e|explain|find|remind|add|put|move)\b/i;
const MAKE = /\b(?:make|build|create|produce|cut|edit|generate|render|shoot|draft|write|storyboard|brainstorm|pitch|launch|remix|animate|design|record|film|turn|start|kick off)\b/i;
const THING = /\b(?:videos?|ads?|spots?|reels?|shorts?|explainers?|ugc|trailers?|teasers?|stor(?:y|ies)|concepts?|cuts?|scripts?|storyboards?|campaigns?|directions?|lessons?|tutorials?|clips?|films?|commercials?|statics?|key ?art|hooks?|voice-?overs?|b-?roll|footage|project)\b/i;
export function wantsProject(text: string, has: { files?: boolean; assignee?: boolean } = {}): boolean {
  if (has.files || has.assignee) return true;
  const t = text.trim();
  if (/\?\s*$/.test(t) || ASK.test(t)) return false;
  // a widget for Home is built in a conversation, whatever it counts ("Build a widget that tracks every project")
  if (/\bwidgets?\b/i.test(t)) return false;
  // ads that are made to be run are a conversation: AVA makes them, plans the test and launches it there
  if (/\b(?:meta|facebook|instagram)\b/i.test(t) && /\b(?:ads?|campaigns?|creatives?)\b/i.test(t)) return false;
  if (/\b(?:dub|locali[sz]e|translate|subtitle)\b/i.test(t) || /^take what worked\b/i.test(t)) return true;
  if (MAKE.test(t) && THING.test(t)) return true;
  // "Three directions for the holiday push", "A 15-second ad for Family Hub"
  if (/^(?:an?|the|one|two|three|four|five|six|\d+)\b/i.test(t) && THING.test(t)) return true;
  return /\b\d+\s*-?\s*(?:s|sec|secs|seconds?)\b/i.test(t) && THING.test(t);
}
