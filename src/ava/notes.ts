/* How AVA talks about a note: a short gist for summaries, what it is doing / did for an edit step, and the
   sentence it proposes when drafting a reply. Same wording everywhere so a note reads the same in every place. */
import { fmtTime } from '@/data/store';
import type { Note } from '@/data/types';

export interface NotePlan {
  /** "the pie in the lesson palette instead of pink" (lower case, no full stop) */
  gist: string;
  /** step label while running */
  doing: string;
  /** step label when done */
  did: string;
  /** "we’ll …" in a reply */
  reply: string;
}

const quoted = (body: string): string | undefined => /“([^”]{2,40})”/.exec(body)?.[1];

type Rule = { test: RegExp; plan: (n: Note) => NotePlan };

const RULES: Rule[] = [
  {
    test: /first frame|\bhook\b/i,
    plan: (n) => {
      const q = quoted(n.body);
      const what = q ? `“${q}”` : 'the hook number';
      return { gist: `${what} on screen from the first frame`, doing: `Moving ${what} to the first frame`, did: `Put ${what} on screen from the first frame`, reply: `have ${what} on screen from the very first frame` };
    },
  },
  {
    test: /strike/i,
    plan: (n) => {
      const sound = n.replies.some((r) => /sound|click/i.test(r.body));
      return {
        gist: 'old prices striking through one at a time, with a tick for each',
        doing: 'Animating the strike-throughs, one price at a time',
        did: `Struck the old prices one at a time, with a tick${sound ? ' and a soft click' : ''} on each`,
        reply: `strike the old prices one at a time, with a tick${sound ? ' and a soft click' : ''} on each`,
      };
    },
  },
  {
    test: /plus tax/i,
    plan: (n) => {
      const price = /\$[\d.,]+(?:\/mo)?/.exec(n.body)?.[0] ?? 'the price';
      return { gist: `“plus tax” under ${price}, at the same size`, doing: `Adding “plus tax” under ${price}`, did: `Added “plus tax” under ${price}, same size`, reply: `add “plus tax” directly under ${price}, at the same size` };
    },
  },
  {
    test: /palette|\bpie\b/i,
    plan: () => ({ gist: 'the pie in the lesson palette instead of pink', doing: 'Recolouring the pie in the lesson palette', did: 'Recoloured the pie in Lesson blue, Lesson yellow and Lavender', reply: 'recolour the pie in Lesson blue, Lesson yellow and Lavender' }),
  },
  {
    test: /\bvo\b|narrat|voice/i,
    plan: () => ({ gist: 'the narrator brought forward', doing: 'Lifting the narrator and clearing the room tone', did: 'Lifted the narrator 2 dB and cleared the room tone', reply: 'lift the narrator 2 dB and clear the room tone' }),
  },
  {
    test: /\bhold\b|longer/i,
    plan: (n) => {
      const q = quoted(n.body);
      const what = q ? `the “${q}” shot` : 'the shot';
      return { gist: `${what} held half a second longer`, doing: `Extending ${what}`, did: `Held ${what} 0.5 s longer`, reply: `hold ${what} half a second longer` };
    },
  },
  {
    test: /caption/i,
    plan: () => ({ gist: 'captions restyled in the brand colours', doing: 'Restyling the captions', did: 'Restyled the captions in the brand colours', reply: 'restyle the captions in the brand colours' }),
  },
  {
    test: /b-?roll/i,
    plan: () => ({ gist: 'b-roll at this moment', doing: 'Placing the b-roll', did: 'Placed the b-roll', reply: 'cut the b-roll in here' }),
  },
  {
    test: /intro|too long|faster|slow/i,
    plan: () => ({ gist: 'a tighter opening', doing: 'Tightening the opening', did: 'Tightened the opening', reply: 'tighten the opening' }),
  },
  {
    test: /hard to read|bigger|larger|small/i,
    plan: () => ({ gist: 'text that reads on a phone', doing: 'Enlarging the text', did: 'Enlarged the text 20% with stronger contrast', reply: 'make the text larger, with stronger contrast' }),
  },
];

const trim = (x: string, n: number) => (x.length > n ? x.slice(0, n - 1).trimEnd() + '…' : x);

export function notePlan(n: Note, who: string): NotePlan {
  const rule = RULES.find((r) => r.test.test(n.body));
  if (rule) return rule.plan(n);
  const at = fmtTime(n.t);
  return { gist: `“${trim(n.body, 80)}”`, doing: `Working on ${who}’s comment at ${at}`, did: `Addressed ${who}’s comment at ${at}`, reply: 'take care of this in the next version' };
}
