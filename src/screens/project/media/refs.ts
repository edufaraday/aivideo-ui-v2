/* The reference frames every effect and transition preview is drawn on (public/media/ref): two pictures in the
   product's own colours, so the effect is the one thing that changes between tiles. A is the speaker in a warm world,
   B is the place in a cool one; a transition goes from A to B. */
const at = (f: string) => `/media/ref/${f}.svg`;
export const REF = {
  /** frame A, with its letter: where a transition starts */
  a: at('a'),
  /** frame B, with its letter: where a transition ends */
  b: at('b'),
  /** frame A without the letter: what an effect is shown on */
  speaker: at('a-plain'),
  /** frame A without the speaker */
  stage: at('a-bg'),
  /** the speaker alone, on nothing */
  figure: at('a-fig'),
  /** frame B without the letter */
  place: at('b-plain'),
};
