/* Navigation icons: drawn for this product, one family. 20px grid, 1.6px stroke, rounded.
   Each has a quiet outline state and an "active" state that fills its body, so the place you are in reads at a glance
   without any extra colour. */
import type { CSSProperties } from 'react';

export type NavIconName = 'home' | 'projects' | 'library' | 'search' | 'new' | 'ava' | 'inbox' | 'tasks' | 'chat' | 'bell';

export function NavIcon({ name, active, size = 20, style }: { name: NavIconName; active?: boolean; size?: number; style?: CSSProperties }) {
  const fill = active ? 'currentColor' : 'none';
  const soft = active ? 0.18 : 0;
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} style={{ flex: 'none', ...style }} aria-hidden="true" className="navic">
      {name === 'home' ? (
        <>
          <path d="M4 10.4 12 4l8 6.4v8.1A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z" {...common} fill="currentColor" fillOpacity={soft} />
          <path d="M9.6 20v-4.6a2.4 2.4 0 0 1 4.8 0V20" {...common} fill={fill} />
        </>
      ) : name === 'projects' ? (
        <>
          {/* a cut: one frame behind another, the front one playing */}
          <path d="M7.5 4.5h10a2 2 0 0 1 2 2v8" {...common} opacity={0.55} />
          <rect x="4.5" y="7.5" width="12.5" height="12" rx="2.4" {...common} fill="currentColor" fillOpacity={soft} />
          <path d="M9.4 11.2v4.6l3.9-2.3z" {...common} fill={fill === 'none' ? 'none' : 'currentColor'} />
        </>
      ) : name === 'library' ? (
        <>
          {/* every kind of thing in one place: a circle, a square, a triangle */}
          <circle cx="8" cy="8" r="3.4" {...common} fill="currentColor" fillOpacity={soft} />
          <rect x="13.4" y="4.6" width="6.4" height="6.4" rx="1.6" {...common} fill="currentColor" fillOpacity={active ? 1 : 0} />
          <path d="M12 13.6 16.2 20H7.8z" {...common} fill="currentColor" fillOpacity={soft} />
        </>
      ) : name === 'search' ? (
        <>
          <circle cx="10.8" cy="10.8" r="6.2" {...common} fill="currentColor" fillOpacity={soft} />
          <path d="m15.5 15.5 4.5 4.5" {...common} />
        </>
      ) : name === 'tasks' ? (
        <>
          {/* a board: three columns, each as far along as its work */}
          <rect x="4" y="4.5" width="4.6" height="15" rx="1.6" {...common} fill="currentColor" fillOpacity={soft} />
          <rect x="9.7" y="4.5" width="4.6" height="9" rx="1.6" {...common} fill="currentColor" fillOpacity={active ? 1 : 0} />
          <rect x="15.4" y="4.5" width="4.6" height="12" rx="1.6" {...common} fill="currentColor" fillOpacity={soft} />
        </>
      ) : name === 'bell' ? (
        <>
          {/* a bell: what is for you */}
          <path d="M12 4.4a5.6 5.6 0 0 0-5.6 5.6v3.5l-1.6 2.7a.7.7 0 0 0 .6 1h13.2a.7.7 0 0 0 .6-1l-1.6-2.7V10A5.6 5.6 0 0 0 12 4.4z" {...common} fill="currentColor" fillOpacity={soft} />
          <path d="M10 19.7a2.1 2.1 0 0 0 4 0" {...common} />
        </>
      ) : name === 'chat' ? (
        <path d="M5 6.6A1.6 1.6 0 0 1 6.6 5h10.8A1.6 1.6 0 0 1 19 6.6v7.3a1.6 1.6 0 0 1-1.6 1.6h-5.3L8.4 18.7v-3.2H6.6A1.6 1.6 0 0 1 5 13.9z" {...common} fill="currentColor" fillOpacity={soft} />
      ) : name === 'new' ? (
        <path d="M12 6v12M6 12h12" {...common} strokeWidth={2} />
      ) : name === 'inbox' ? (
        <>
          <path d="M4 13.5 6.4 5.6A1.5 1.5 0 0 1 7.8 4.5h8.4a1.5 1.5 0 0 1 1.4 1.1L20 13.5v5A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z" {...common} fill="currentColor" fillOpacity={soft} />
          <path d="M4 13.5h4.2l1.3 2.2h5l1.3-2.2H20" {...common} />
        </>
      ) : (
        <AvaPaths active={active} />
      )}
    </svg>
  );
}

function AvaPaths({ active }: { active?: boolean }) {
  return (
    <>
      <path d="M11 3.5c.5 4.3 2.7 6.5 7 7-4.3.5-6.5 2.7-7 7-.5-4.3-2.7-6.5-7-7 4.3-.5 6.5-2.7 7-7z" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M18.6 14.2c.2 1.6 1 2.4 2.6 2.6-1.6.2-2.4 1-2.6 2.6-.2-1.6-1-2.4-2.6-2.6 1.6-.2 2.4-1 2.6-2.6z" fill="currentColor" />
    </>
  );
}

/** AVA's mark, in AVA's colour. */
export function AvaGlyph({ size = 18, filled = true }: { size?: number; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" style={{ flex: 'none', color: 'var(--ava)' }}>
      <AvaPaths active={filled} />
    </svg>
  );
}
