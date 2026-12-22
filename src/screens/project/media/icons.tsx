/* The media panel's six tools, redrawn in the product's line: 24px grid, 1.7px stroke, rounded, no fills. */
export type TabKey = 'media' | 'text' | 'captions' | 'transitions' | 'effects' | 'audio';

export const TABS: { key: TabKey; label: string; hint: string }[] = [
  { key: 'media', label: 'Media', hint: 'Your project’s media, and the prompt' },
  { key: 'text', label: 'Text', hint: 'Headings and text templates' },
  { key: 'captions', label: 'Captions', hint: 'Transcribe, edit and style captions' },
  { key: 'transitions', label: 'Transitions', hint: 'Moves between two shots' },
  { key: 'effects', label: 'Effects', hint: 'Motion-design effects' },
  { key: 'audio', label: 'Audio', hint: 'Voices and sound effects' },
];

/** the tools that make sense on a Canvas (no timeline there): Media with its prompt, Text and Audio */
export const CANVAS_TABS: TabKey[] = ['media', 'text', 'audio'];

const P: Record<TabKey, string> = {
  media: 'M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4.5 15.5l4.2-4.2a1 1 0 0 1 1.4 0l4.4 4.4M13.5 14.5l1.8-1.8a1 1 0 0 1 1.4 0l3.3 3.3M15 9.25h.01',
  text: 'M5.5 7V5.5h13V7M12 5.5v13M9.5 18.5h5',
  captions: 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5zM7 11h4M13 11h4M7 14.5h6.5M15.5 14.5H17',
  transitions: 'M3.5 6.5v11l6-5.5zM20.5 6.5v11l-6-5.5zM12 4.5v1.5M12 9v1.5M12 13.5V15M12 18v1.5',
  effects: 'M5 19 14.5 9.5M13 8l3 3M17 3.5v3M15.5 5h3M19.5 10v2M18.5 11h2M8.5 4v2M7.5 5h2',
  audio: 'M4 12h1.5M7.5 9v6M11 5.5v13M14.5 8v8M18 10.5v3M20.5 12h.01',
};

export function TabIcon({ name, size = 18 }: { name: TabKey; size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d={P[name]} />
    </svg>
  );
}

/** a folder with a plus, for "New folder" */
export function NewFolderIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M4 7a1.5 1.5 0 0 1 1.5-1.5H10l2 2.5h6.5A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 11v5M9.5 13.5h5" />
    </svg>
  );
}

/** an image with a plus: a reference slot */
export function AddRefIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M13 5H6a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 6 19h11a1.5 1.5 0 0 0 1.5-1.5V11M4.5 16l4-4 4 4 2-2 4 4M18 3v6M15 6h6" />
    </svg>
  );
}

/** two stacked coins: credits */
export function CreditsIcon({ size = 14 }: { size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M9 4.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM14.2 9.6a5 5 0 1 1-4.6 7" />
    </svg>
  );
}

/** sliders: settings */
export function SlidersIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M4.5 7h9M17.5 7h2M4.5 17h3M11.5 17h8M15.5 5v4M9.5 15v4M4.5 12h5M13.5 12h6M11.5 10v4" />
    </svg>
  );
}

/** a frame standing on the line a shot starts from */
export function FirstFrameIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M4.5 4.5v15M8 7.5h9.5A1.5 1.5 0 0 1 19 9v6a1.5 1.5 0 0 1-1.5 1.5H8zM11.5 10.5v3l2.6-1.5z" />
    </svg>
  );
}
/** a frame standing on the line a shot ends at */
export function LastFrameIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M19.5 4.5v15M16 7.5H6.5A1.5 1.5 0 0 0 5 9v6a1.5 1.5 0 0 0 1.5 1.5H16zM9.5 10.5h3v3h-3z" />
    </svg>
  );
}
