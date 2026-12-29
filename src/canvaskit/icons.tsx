/* The canvas kit's own line icons: the island's tools (drawn to match the product's canvas), shapes, stamps and the
   few panel glyphs the shared set doesn't have. Same grid and weight as src/ui/Icon.tsx (24px, 1.7px stroke). */
import type { CSSProperties } from 'react';
import { Icon } from '@/ui/Icon';
import type { StampKind } from './board';

/** kit names that the app's own Icon set already draws: those always use the app's glyph, so the canvas chrome
    reads as the same product (the kit keeps its own paths only for shapes, stamps and the few glyphs Icon lacks) */
const APP: Record<string, string> = {
  select: 'cursor', hand: 'hand', plus: 'plus', frame: 'frame', text: 'text', comment: 'note', layers: 'layers',
  upload: 'upload', image: 'image', eye: 'eye', lock: 'lock', duplicate: 'copy', trash: 'trash', close: 'close',
  check: 'check', checkCircle: 'checkCircle', send: 'send', more: 'more', fit: 'fit', minus: 'minus',
  settings: 'settings',
};

const P: Record<string, string> = {
  select: 'M5.5 4.5 19 10.3l-6.1 2.2-2.3 6.3z',
  hand: 'M6.5 14.5V7.2a1.75 1.75 0 0 1 3.5 0v4.3M10 11.5V5.5a1.75 1.75 0 0 1 3.5 0v6M13.5 11.5V6.5a1.75 1.75 0 0 1 3.5 0v5M17 11.5V9a1.75 1.75 0 0 1 3.5 0v4.5a7 7 0 0 1-7 7h-1.6a6.3 6.3 0 0 1-4.5-1.9l-3.2-3.2a1.6 1.6 0 0 1 2.3-2.3l1.5 1.5',
  plus: 'M12 5v14M5 12h14',
  shapes: 'M12 3.8l3.1 5.4H8.9zM4.8 13.2h5.8V19H4.8zM16.6 13.1a2.95 2.95 0 1 0 0 5.9 2.95 2.95 0 0 0 0-5.9z',
  frame: 'M3.5 7A2.5 2.5 0 0 1 6 4.5h12A2.5 2.5 0 0 1 20.5 7v10a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17zM3.5 10.5H10V4.5',
  text: 'M5.5 7V4.5h13V7M12 4.5v15M9 19.5h6',
  comment: 'M12 4a8 8 0 0 0-6.9 12.05L4 20l4-1.1A8 8 0 1 0 12 4zM8.6 12h.01M12 12h.01M15.4 12h.01',
  stamp: 'M12 3.8a2.6 2.6 0 0 0-2.6 2.6c0 1.6 1.1 2.6 1.1 4.6v1.5H6.4A1.4 1.4 0 0 0 5 13.9v2.1h14v-2.1a1.4 1.4 0 0 0-1.4-1.4h-4.1V11c0-2 1.1-3 1.1-4.6A2.6 2.6 0 0 0 12 3.8zM5.5 19.5h13',
  layers: 'M12 4 3.5 8.5 12 13l8.5-4.5zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5',
  rect: 'M6 5.5h12A1.5 1.5 0 0 1 19.5 7v10a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 17V7A1.5 1.5 0 0 1 6 5.5z',
  ellipse: 'M12 5.5c4.4 0 8 2.9 8 6.5s-3.6 6.5-8 6.5-8-2.9-8-6.5 3.6-6.5 8-6.5z',
  triangle: 'M12 4.8l8 14H4z',
  arrow: 'M5 19 19 5M10.5 5H19v8.5',
  line: 'M5 19 19 5',
  sticky: 'M5.5 4.5h13v9l-5 5h-8zM13.5 18.5v-5h5',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14',
  image: 'M4.5 5h15v14h-15zM4.5 15.5l4-4 4 4 2.5-2.5 4.5 4.5M15 9.5h.01',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M4 4l16 16M10.6 6a9.7 9.7 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a16.3 16.3 0 0 1-2.7 3.4M6.6 7.6C4 9.4 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  forward: 'M12 19.5V8.5M7.5 13 12 8.5l4.5 4.5M5 4.5h14',
  backward: 'M12 4.5v11M7.5 11 12 15.5l4.5-4.5M5 19.5h14',
  duplicate: 'M9 9h10v10H9zM5 15V5h10',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  check: 'M5 12.5 10 17l9-10',
  checkCircle: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.2 12.3l2.6 2.5 5-5.4',
  send: 'M5 12l14-7-5 14-2.5-5.5z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  minus: 'M5 12h14',
  // stamps
  like: 'M7.5 10.5v9H4.5v-9zM7.5 10.5l3.4-6.2a1.9 1.9 0 0 1 3.5 1.3l-.8 3.4h5a2 2 0 0 1 2 2.4l-1.3 6a2 2 0 0 1-2 1.6H7.5',
  love: 'M12 19.5s-7.5-4.4-7.5-9.7A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.2c0 5.3-7.5 9.7-7.5 9.7z',
  approved: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.2 12.3l2.6 2.5 5-5.4',
  question: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM9.7 9.6a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .8-1 1.5v.3M12 16.6h.01',
  star: 'M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
  plusone: 'M3.8 12h6.4M7 8.8v6.4M14 8.4l3-2.4v12',
};

export type CkIconName = keyof typeof P;

export function CkIcon({ name, size, className, style }: { name: CkIconName | string; size?: number; className?: string; style?: CSSProperties }) {
  const app = APP[name];
  if (app) return <Icon name={app} size={size} className={className} style={style} />;
  return (
    <svg
      className={`ic${className ? ' ' + className : ''}`}
      viewBox="0 0 24 24"
      style={size ? { width: size, height: size, ...style } : style}
      aria-hidden="true"
      focusable="false"
    >
      <path d={P[name] ?? P.rect} />
    </svg>
  );
}

export const stampIcon = (k: StampKind): CkIconName => k;
