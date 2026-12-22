/* Reading the prompt (simulated). Deterministic keyword scoring, no network: which of the project's three views
   (Doc, Canvas, Editor) suits what the person asked for, which of their words decided it, and a short name for the
   project. Words open the Doc, pictures the Canvas, footage the Editor. */
import { titleFrom } from '@/screens/home/intents';

export type FlowView = 'doc' | 'canvas' | 'editor';

export interface Analysis {
  view: FlowView;
  /** a short project name drawn from the prompt */
  title: string;
  /** character ranges [start, end) in the prompt that drove the decision, in reading order */
  matches: Array<[number, number]>;
  /** why this view, as the end of a sentence: "I opened the Editor because …" */
  reason: string;
  scores: Record<FlowView, number>;
}

type Rule = { re: RegExp; w: number; why: string };

const SOURCE = '(?:from|using|with|out of)\\s+(?:my|this|these|the|our|that|those)';

const RULES: Record<FlowView, Rule[]> = {
  editor: [
    { re: /\b(?:using|with|from|out of)\s+(?:this|these|my|the|our|that|those)\s+(?:raw\s+)?(?:footage|clips?|videos?|recordings?|takes?|files?)\b/gi, w: 4, why: 'you already have footage to work from' },
    { re: /\bfootage\b/gi, w: 3, why: 'you already have footage to work from' },
    { re: /\bclips?\b/gi, w: 3, why: 'you have clips to put together' },
    { re: /\btimeline\b/gi, w: 3, why: 'this is work for a timeline' },
    { re: /\b(?:rough |first |final )?cut(?:s|ting)?\b/gi, w: 2, why: 'you asked for a cut' },
    { re: /\bedit(?:s|ing|ed)?\b/gi, w: 2, why: 'you asked for an edit' },
    { re: /\btrim(?:s|ming|med)?\b/gi, w: 2, why: 'you asked for a trim' },
    { re: /\b(?:captions?|subtitles?)\b/gi, w: 2, why: 'captions go on a timeline' },
    { re: /\bvoice-?\s?overs?\b/gi, w: 2, why: 'a voiceover is laid on a timeline' },
    { re: new RegExp(`\\b(commercial|ad|advert|spot|video|reel|trailer|promo)\\b(?=[^.!?]*\\b${SOURCE}\\b)`, 'gi'), w: 2, why: 'you want a finished video from material you have' },
  ],
  canvas: [
    { re: /\bstoryboards?\b/gi, w: 4, why: 'a storyboard is laid out as frames on a board' },
    { re: /\bwhat should it be about\b/gi, w: 3, why: 'the idea comes first' },
    { re: /\bit should be about\b/gi, w: 3, why: 'the idea comes first' },
    { re: /\bbrainstorm(?:s|ing)?\b/gi, w: 3, why: 'you want to think it through first' },
    { re: /\bmood\s?boards?\b/gi, w: 3, why: 'a moodboard lives on a board' },
    { re: /\bideas?\b/gi, w: 2, why: 'you are still shaping the idea' },
    { re: /\bconcepts?\b/gi, w: 2, why: 'you are still shaping the concept' },
    { re: /\bdirections?\b/gi, w: 2, why: 'you want directions to choose from' },
    { re: /\boutlines?\b/gi, w: 2, why: 'you asked for an outline' },
    { re: /\b(?:script )?beats\b/gi, w: 2, why: 'beats are easier to move around on a board' },
    { re: /\bplan(?:s|ning)?\b/gi, w: 1.5, why: 'you are planning it' },
  ],
  doc: [
    { re: /\bbriefs?\b/gi, w: 4, why: 'a brief is written before anything is made' },
    { re: /\bscripts?\b/gi, w: 3, why: 'a script is written first' },
    { re: /\b(?:treatment|proposal|spec|specs|one-?pager)\b/gi, w: 3, why: 'this is something to write down' },
    { re: /\b(?:write|draft)(?:s|ing)?\b/gi, w: 2, why: 'you asked for something written' },
    { re: /\b(?:notes|agenda|recap|summary|to-?do|tasks?)\b/gi, w: 2, why: 'this belongs on a page' },
    { re: /\b(?:assign|hand off|handoff)\b/gi, w: 2, why: 'someone else is going to pick this up' },
  ],
};
// what the Playground used to take: pictures are made and picked on the board now
RULES.canvas.push(
  { re: /\bstyle frames?\b/gi, w: 3, why: 'style frames are made and picked on the board' },
  { re: /\bgenerat(?:e|es|ing|ed)\b/gi, w: 2.5, why: 'what gets generated lands on the board' },
  { re: /\bshow me\b/gi, w: 2, why: 'you want to see options side by side' },
  { re: /\b(?:images?|pictures?|photos?|stills?)\b/gi, w: 2, why: 'pictures are laid out on the board' },
  { re: /\b(?:shots?|b-?roll|variations?|looks)\b/gi, w: 2, why: 'options are compared on the board' },
  { re: /\b(?:key art|visuals?|references?)\b/gi, w: 2, why: 'visual ideas start on the board' },
);

const ORDER: FlowView[] = ['editor', 'canvas', 'doc'];

/** overlapping or touching ranges become one, in reading order */
function merge(ranges: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  [...ranges].sort((a, b) => a[0] - b[0]).forEach(([a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  });
  return out;
}

const LEAD = /^(?:create|make|build|produce|do|draft|put together|generate|design|write|start|give me|show me|i need|we need)\b[\s,:]*/i;
const ARTICLE = /^(?:a|an|the|some|me|us|my)\b\s+/i;
const CUT = new Set(['on', 'in', 'at', 'using', 'with', 'from', 'by', 'over', 'under', 'that', 'which', 'so', 'because']);

/** "I want to create a commercial for my product using this footage" → "Commercial for my product" */
export function flowTitle(prompt: string, fallback: string): string {
  let t = (prompt.trim().split(/\n|(?<=[.!?…])\s/)[0] ?? '').replace(/\s+/g, ' ').trim();
  // titleFrom drops the openers ("I want to", "let's"); what is left may still start with the verb
  const FILLER = /^(?:please|hey|hi|ok(?:ay)?|so|can you|could you|would you|i want to|i'd like to|i’d like to|i would like to|we want to|we need to|let'?s|let’s|let us|help me)\b[\s,:]*/i;
  for (let i = 0; i < 3; i++) t = t.replace(FILLER, '');
  t = t.replace(LEAD, '');
  if (/^(?:a|an|some|me|us)\b/i.test(t)) t = t.replace(ARTICLE, '');
  // what follows a comma is the "how" as well ("…for the spring sale, upbeat, vertical"): the name ends before it
  const clause = t.split(/,\s+/)[0];
  if (clause !== t && clause.split(' ').filter(Boolean).length >= 3) t = clause;
  const words = t.split(' ').filter(Boolean);
  // a name, not the whole sentence: stop where the "how" begins
  const cut = words.findIndex((w, i) => i >= 3 && CUT.has(w.toLowerCase().replace(/[^\p{L}]/gu, '')));
  const named = cut > 0 ? words.slice(0, cut) : words;
  // a short name is kept whole, so it never stops one word early ("20 second teaser for the spring sale")
  const whole = named.length <= 8 && named.join(' ').length <= 44;
  const kept = (whole ? named : named.slice(0, 6)).join(' ');
  return titleFrom(kept, fallback);
}

export function analyze(prompt: string, o: { hasFootage?: boolean; heroIntent?: { id?: string; canvas?: boolean; label?: string } | null } = {}): Analysis {
  const scores: Record<FlowView, number> = { editor: 0, canvas: 0, doc: 0 };
  const hits: Record<FlowView, { range: [number, number]; w: number; why: string }[]> = { editor: [], canvas: [], doc: [] };

  ORDER.forEach((view) => {
    RULES[view].forEach((rule) => {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      let counted = false;
      while ((m = rule.re.exec(prompt))) {
        if (!m[0]) { rule.re.lastIndex++; continue; }
        hits[view].push({ range: [m.index, m.index + m[0].length], w: rule.w, why: rule.why });
        // a word said three times is still one signal
        if (!counted) { scores[view] += rule.w; counted = true; }
      }
    });
  });
  // an attached video is footage, whatever the words say
  if (o.hasFootage) scores.editor += 5;

  const best = Math.max(scores.editor, scores.canvas, scores.doc);
  const leaders = ORDER.filter((v) => scores[v] === best);
  // ties and no signal: the Editor. A new project starts there unless the words (or the person) say otherwise.
  const heroView: FlowView = 'editor';
  const view: FlowView = best > 0 && leaders.length === 1 ? leaders[0] : leaders.includes(heroView) && best > 0 ? heroView : best > 0 ? leaders[0] : heroView;

  const mine = hits[view];
  const top = [...mine].sort((a, b) => b.w - a.w)[0];
  const reason = top?.why
    ?? (view === 'editor' && o.hasFootage ? 'you attached footage'
      : view === 'canvas' ? 'an idea is easiest to shape on a board'
      : view === 'doc' ? 'this starts with writing it down'
      : 'this reads like a video to cut');

  return {
    view,
    title: flowTitle(prompt, o.heroIntent?.label ?? 'Untitled project'),
    matches: merge(mine.map((h) => h.range)),
    reason: view === 'editor' && o.hasFootage && !top ? 'you attached footage' : reason,
    scores,
  };
}
