/* The few marks the dock needs that the shared icon set doesn't have. Same grid and stroke as Icon. */

const svg = (d: string, title?: string) => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
    {title ? <title>{title}</title> : null}
    <path d={d} />
  </svg>
);

/** New chat, drawn for AVA: a frame of talk left open at one corner, with AVA's spark arriving where it opens.
    One line for the frame (it starts and ends at the gap), the spark filled in AVA's colour. It turns once on hover
    (ui.css, .nc). */
export const NewChatGlyph = () => (
  <svg className="ic nc" viewBox="0 0 24 24" aria-hidden="true">
    <path className="nc-b" d="M10.5 6.5h-3A4.5 4.5 0 0 0 3 11v3.25a4.5 4.5 0 0 0 4.5 4.5v2.5l3.3-2.5h3.7a4.5 4.5 0 0 0 4.5-4.5V12.9" />
    <path className="nc-s" d="M17.6 1.2c.33 2.85 1.8 4.32 4.65 4.65-2.85.33-4.32 1.8-4.65 4.65-.33-2.85-1.8-4.32-4.65-4.65 2.85-.33 4.32-1.8 4.65-4.65z" />
  </svg>
);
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

/** One field, two modes: words (Chat) or the generation controls (Console). The same small switch sits in both, so
    the way back is where the way in was. `hint`: what is being typed reads like something to generate. */
export function ModeSwitch({ mode, hint, onChange }: { mode: 'chat' | 'console'; hint?: boolean; onChange: (to: 'chat' | 'console') => void }) {
  return (
    <div className={`av-modes${hint ? ' is-hint' : ''}`} role="group" aria-label="Mode" data-mode={mode}>
      <button type="button" aria-pressed={mode === 'chat'} aria-label="Chat mode" data-tip="Chat" onClick={() => { if (mode !== 'chat') onChange('chat'); }}>
        <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.2 4.6h11.6v7.2H8.4l-3 2.6v-2.6H3.2z" /></svg>
      </button>
      <button type="button" aria-pressed={mode === 'console'} aria-label="Console mode" data-tip="Console" onClick={() => { if (mode !== 'console') onChange('console'); }}>
        <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M3 5.2h6.2M12.6 5.2H15M3 9h2.4M8.8 9H15M3 12.8h7.4M13.8 12.8H15" /><circle cx="10.9" cy="5.2" r="1.7" /><circle cx="7.1" cy="9" r="1.7" /><circle cx="12.1" cy="12.8" r="1.7" /></svg>
      </button>
    </div>
  );
}
