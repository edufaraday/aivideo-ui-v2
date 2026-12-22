/* The console's own marks, drawn for it on a 20 grid with a 1.5 line (the product's icons are 24 / 1.7: these are
   a touch finer because they sit beside words in a quiet row).

   - the hand of frames: what you bring. The front one asks for more; the ones behind open when the pointer comes
     and spread wide while a file is carried over the page.
   - the slash and the at: the two keys that reach things and people, shown as the keys they are.
   - four places a sentence can open: a conversation, the page, the board, the cut. */
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const HandGlyph = () => (
  <svg className="hm-hand" viewBox="0 0 28 24" aria-hidden="true">
    <defs>
      <mask id="hm-hand-m" maskUnits="userSpaceOnUse" x="-10" y="-10" width="48" height="44">
        <rect x="-10" y="-10" width="48" height="44" fill="#fff" />
        <rect x="7.6" y="3.1" width="12.8" height="18.3" rx="4" fill="#000" />
      </mask>
    </defs>
    <g mask="url(#hm-hand-m)">
      <rect className="hm-hand-b b1" x="9" y="4.5" width="10" height="15.5" rx="2.7" {...S} />
      <rect className="hm-hand-b b2" x="9" y="4.5" width="10" height="15.5" rx="2.7" {...S} />
      <rect className="hm-hand-b b3" x="9" y="4.5" width="10" height="15.5" rx="2.7" {...S} />
    </g>
    <rect x="9" y="4.5" width="10" height="15.5" rx="2.7" {...S} />
    <path className="hm-hand-p" d="M14 9.6v5.3M11.35 12.25h5.3" {...S} />
  </svg>
);

/** a key, with what is printed on it */
export const KeyGlyph = ({ k }: { k: '/' | '@' }) => (
  <svg className="hm-key" viewBox="0 0 20 20" aria-hidden="true">
    <rect x="2.75" y="2.75" width="14.5" height="14.5" rx="4.4" {...S} strokeWidth={1.3} opacity=".55" />
    {k === '/' ? <path d="M11.9 6.2 8.1 13.8" {...S} /> : (
      <>
        <circle cx="10" cy="10" r="2.1" {...S} strokeWidth={1.35} />
        <path d="M12.1 8.2v2.5c0 1.5 2.3 1.4 2.3-.7 0-2.6-1.9-4.4-4.4-4.4a4.4 4.4 0 1 0 2.4 8.1" {...S} strokeWidth={1.35} />
      </>
    )}
  </svg>
);

export type Dest = 'chat' | 'doc' | 'canvas' | 'editor';
export const DEST: { id: Dest; label: string; into: string }[] = [
  { id: 'chat', label: 'Chat', into: 'a conversation' },
  { id: 'doc', label: 'Doc', into: 'the Doc' },
  { id: 'canvas', label: 'Canvas', into: 'the Canvas' },
  { id: 'editor', label: 'Editor', into: 'the Editor' },
];

export function DestGlyph({ id }: { id: Dest }) {
  return (
    <svg className="hm-dg" viewBox="0 0 20 20" aria-hidden="true">
      {id === 'chat' ? (
        <path d="M4 5.6A2.6 2.6 0 0 1 6.6 3h6.8A2.6 2.6 0 0 1 16 5.6v4.8a2.6 2.6 0 0 1-2.6 2.6H9.2l-3.4 2.9c-.3.3-.8 0-.8-.4V13A2.6 2.6 0 0 1 4 10.4Z" {...S} />
      ) : id === 'doc' ? (
        <>
          <path d="M6.4 2.9h5.3L15.4 6.6v8.8a1.7 1.7 0 0 1-1.7 1.7H6.4a1.7 1.7 0 0 1-1.7-1.7V4.6a1.7 1.7 0 0 1 1.7-1.7Z" {...S} />
          <path d="M7.6 9.4h4.8M7.6 12.5h3" {...S} strokeWidth={1.3} />
        </>
      ) : id === 'canvas' ? (
        <>
          <rect x="2.9" y="3.4" width="6.2" height="7.6" rx="1.6" {...S} />
          <rect x="11.6" y="5" width="5.5" height="4.4" rx="1.4" {...S} />
          <rect x="10.2" y="12.2" width="6.4" height="4.6" rx="1.5" {...S} />
          <circle cx="5.2" cy="14.9" r="1.15" fill="currentColor" />
        </>
      ) : (
        <>
          <rect x="2.9" y="3.3" width="14.2" height="9" rx="2.3" {...S} />
          <path d="M8.7 6.3v3l2.7-1.5Z" fill="currentColor" stroke="currentColor" strokeWidth={1} strokeLinejoin="round" />
          <path d="M3.4 15.9h13.2" {...S} opacity=".5" />
          <path d="M8.4 14.3v3.2" {...S} />
        </>
      )}
    </svg>
  );
}
