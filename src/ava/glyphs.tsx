/* The few marks the dock needs that the shared icon set doesn't have. Same grid and stroke as Icon. */

const svg = (d: string, title?: string) => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
    {title ? <title>{title}</title> : null}
    <path d={d} />
  </svg>
);

/** a page with a pencil: start a new conversation */
export const ComposeGlyph = () => svg('M11.5 4.5H6.5A1.5 1.5 0 0 0 5 6v11.5A1.5 1.5 0 0 0 6.5 19H18a1.5 1.5 0 0 0 1.5-1.5v-5M17.6 3.9l2.5 2.5-7.3 7.3-3.2.7.7-3.2z');
/** the slash that opens skills */
export const SlashGlyph = () => svg('M15.5 4 8.5 20');
export const ArrowDownGlyph = () => svg('M12 5v14M6.5 13.5 12 19l5.5-5.5');

/** a filled square: stop */
export function StopGlyph() {
  return (
    <svg className="ic fill" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="7" width="10" height="10" rx="2.2" />
    </svg>
  );
}
