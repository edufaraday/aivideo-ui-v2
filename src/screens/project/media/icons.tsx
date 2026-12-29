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

/* ---- the console's slots: one family on a 24 grid, 1.5 line, round joins, drawn to read at 18 px ---- */
function SlotGlyph({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg className="ic md-si" viewBox="0 0 24 24" width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const FRAME_R = 'M10.75 5.5h6.75a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6.75a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z';
const FRAME_L = 'M6.5 5.5h6.75a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z';
/** the frame a shot starts on: the frame, with the line it starts from before it */
export const FirstFrameIcon = ({ size }: { size?: number }) => <SlotGlyph size={size} d={`M4.75 5.5v13${FRAME_R}`} />;
/** the frame a shot ends on: the frame, with the line it ends at after it */
export const LastFrameIcon = ({ size }: { size?: number }) => <SlotGlyph size={size} d={`M19.25 5.5v13${FRAME_L}`} />;
/** pictures to follow */
export const ImageRefIcon = ({ size }: { size?: number }) => <SlotGlyph size={size} d="M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM10.25 9.75a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0zM4.5 16l3.45-3.45a1.5 1.5 0 0 1 2.1 0L14 16.5M13 15.5l2-2a1.5 1.5 0 0 1 2.1 0l2.65 2.65" />;
/** clips to follow */
export const VideoRefIcon = ({ size }: { size?: number }) => <SlotGlyph size={size} d="M6 7h7a2.5 2.5 0 0 1 2.5 2.5v5A2.5 2.5 0 0 1 13 17H6a2.5 2.5 0 0 1-2.5-2.5v-5A2.5 2.5 0 0 1 6 7zM15.5 10.75l3.7-2.2a.85.85 0 0 1 1.3.73v5.44a.85.85 0 0 1-1.3.73l-3.7-2.2" />;
/** sound to follow */
export const AudioRefIcon = ({ size }: { size?: number }) => <SlotGlyph size={size} d="M9.5 17.25V7.4a1 1 0 0 1 .78-.98l7-1.6a1 1 0 0 1 1.22.98v9.45M9.5 17.25a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0zM18.5 15.25a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0z" />;
/** a clip, carried on */
export const ExtendIcon = ({ size }: { size?: number }) => <SlotGlyph size={size} d="M6 7h4.5A2.5 2.5 0 0 1 13 9.5v5a2.5 2.5 0 0 1-2.5 2.5H6a2.5 2.5 0 0 1-2.5-2.5v-5A2.5 2.5 0 0 1 6 7zM16 12h4.75M18.5 9.5 21 12l-2.5 2.5" />;
