/* How the picture is watched (prefix pv-): its dimensions, inside which platform, and at what quality.

   Two quiet controls beside the sound:
   - Dimensions: the timeline's format, said on the control ("9:16"). Choosing another reshapes the frame at once.
   - Overlay and quality: the picture as it is met once published. A platform is shown as the screen it plays on:
     a phone 393 by 852 points for Reels, Shorts and TikTok, with the app's tabs under the picture and the picture
     filling what is left above them (so a 9:16 picture loses a sliver of each side, as it does on a tall phone);
     YouTube's player 1280 wide. Each interface is drawn at its own size in points and anchored where the app
     anchors it, so what it covers here is what it covers there. A picture of another shape sits in that screen the
     way the platform plays it: a wide video is a band in the middle of a feed, a tall one stands in a wide player.
     Safe zones is the area every platform leaves clear, from the margins each of them publishes.
   Where the frame cannot become a screen (the review player), the same interface is laid over the frame at the
   same places, and the slivers a phone cuts are dimmed.
   Overlay and quality are kept for the project while the window is open; the dimensions belong to the timeline. */
import { type CSSProperties, type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import { fmtTime, sel, useAppState } from '@/data/store';
import type { Aspect } from '@/data/types';
import { Menu } from '@/ui/parts';
import { aspectRatio } from './model';
import './preview.css';

export type OverlayId = 'none' | 'reels' | 'shorts' | 'tiktok' | 'youtube' | 'safe';
/** where the picture is in its time, so a platform's own progress line runs with it: the Editor's clock, which
    says when it moves, or the time as the review player knows it */
export type Playhead = { t: number; len: number; subscribe?: (f: () => void) => () => void };
export type Quality = 'auto' | '1080' | '720' | '480';
type Pref = { overlay: OverlayId; quality: Quality };
type Platform = 'reels' | 'shorts' | 'tiktok' | 'youtube';

const TALL = 9 / 16;
const WIDE = 16 / 9;
/** a phone's screen in points (an iPhone 15), and what an app leaves of it above its tabs */
const PHONE = { w: 393, h: 852, tabs: 83 };
/** made: the shape of picture a platform is made for */
const OVERLAYS: { id: Exclude<OverlayId, 'none'>; label: string; short: string; made?: number }[] = [
  { id: 'reels', label: 'Instagram Reels', short: 'Reels', made: TALL },
  { id: 'shorts', label: 'YouTube Shorts', short: 'Shorts', made: TALL },
  { id: 'tiktok', label: 'TikTok', short: 'TikTok', made: TALL },
  { id: 'youtube', label: 'YouTube', short: 'YouTube', made: WIDE },
  { id: 'safe', label: 'Safe zones', short: 'Safe zones' },
];
const QUALITIES: { id: Quality; label: string }[] = [
  { id: 'auto', label: 'Auto' }, { id: '1080', label: '1080p HD' }, { id: '720', label: '720p' }, { id: '480', label: '480p' },
];
/** the formats a timeline can have, in the order they are reached for */
export const FORMATS: { id: Aspect; name: string; px: string }[] = [
  { id: '9:16', name: 'Vertical', px: '1080 × 1920' },
  { id: '16:9', name: 'Widescreen', px: '1920 × 1080' },
  { id: '1:1', name: 'Square', px: '1080 × 1080' },
  { id: '4:5', name: 'Portrait', px: '1080 × 1350' },
  { id: '3:4', name: 'Portrait', px: '1080 × 1440' },
  { id: '4:3', name: 'Classic', px: '1440 × 1080' },
  { id: '21:9', name: 'Cinema', px: '2520 × 1080' },
];

/* ---------- what was chosen, per project, for as long as the window is open ---------- */
const KEY = 'aivideo.preview';
const NONE: Pref = { overlay: 'none', quality: 'auto' };
let prefs: Record<string, Pref> = (() => { try { return JSON.parse(window.sessionStorage.getItem(KEY) ?? '{}') as Record<string, Pref>; } catch { return {}; } })();
const subs = new Set<() => void>();
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setPreview(projectId: string, patch: Partial<Pref>) {
  prefs = { ...prefs, [projectId]: { ...(prefs[projectId] ?? NONE), ...patch } };
  try { window.sessionStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}
export function usePreview(projectId: string): Pref {
  return useSyncExternalStore(sub, () => prefs[projectId] ?? NONE);
}
const same = (a: number, b: number) => Math.abs(a - b) < 0.02;
/** The overlay, off and back on (the O key): back on is the one that was on before, or the platform this shape is made for. */
const wasOn: Record<string, OverlayId> = {};
export function toggleOverlay(projectId: string, aspect: number) {
  const now = known(prefs[projectId]?.overlay);
  if (now !== 'none') { wasOn[projectId] = now; setPreview(projectId, { overlay: 'none' }); }
  else setPreview(projectId, { overlay: wasOn[projectId] ?? (aspect > 1.2 ? 'youtube' : 'reels') });
}
/** an overlay kept by an earlier build may no longer exist */
const known = (id: unknown): OverlayId => (OVERLAYS.some((o) => o.id === id) ? (id as OverlayId) : 'none');
const isPlatform = (id: OverlayId): id is Platform => id !== 'none' && id !== 'safe';
/** the shape a platform is made for, when this picture has another */
const otherShape = (id: OverlayId, aspect: number): number | null => {
  const made = OVERLAYS.find((o) => o.id === id)?.made;
  return made && !same(made, aspect) ? made : null;
};
/** a 9:16 picture on a phone: how much wider than the screen it is once it fills the height above the tabs */
const COVER = (PHONE.h - PHONE.tabs) * TALL / PHONE.w;
/** what Auto plays: as much as the frame can show */
export const autoQuality = (frameH?: number): Exclude<Quality, 'auto'> => (frameH && frameH < 400 ? '720' : '1080');
export const playing = (q: Quality, frameH?: number) => (q === 'auto' ? autoQuality(frameH) : q);

/* ---------- the controls ---------- */
/** a format, drawn as its own shape */
function ShapeGlyph({ ratio }: { ratio: string }) {
  const r = aspectRatio(ratio);
  const w = r >= 1 ? 12 : Math.max(5.5, 12 * r);
  const h = r >= 1 ? Math.max(5.5, 12 / r) : 12;
  return (
    <svg className="tki pv-shape" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x={8 - w / 2} y={8 - h / 2} width={w} height={h} rx="1.8" />
    </svg>
  );
}

/** Dimensions: the timeline's format, and whether its pictures fill it */
export function FormatMenu({ value, fill, onChange, onFill }: { value: Aspect; fill: boolean; onChange: (a: Aspect) => void; onFill: (on: boolean) => void }) {
  return (
    <Menu
      placement="top" align="end" width={284} search={false}
      items={[
        { header: 'Dimensions' },
        ...FORMATS.map((f) => ({ label: `${f.name} ${f.id}`, hint: f.px, glyph: <ShapeGlyph ratio={f.id} />, checked: value === f.id, onSelect: () => onChange(f.id) })),
        'sep' as const,
        { label: 'Fill the frame', glyph: <FillGlyph on={fill} />, checked: fill, onSelect: () => onFill(!fill) },
      ]}
      trigger={(m) => (
        <button type="button" className="pv-btn pv-tk pv-fmt" data-keep {...m} aria-label={`Dimensions, ${value}`} data-tip={m['aria-expanded'] ? undefined : 'Dimensions'}>
          <ShapeGlyph ratio={value} /><span>{value}</span>
        </button>
      )}
    />
  );
}
const FillGlyph = ({ on }: { on: boolean }) => (
  <svg className="tki" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3.5" width="12" height="9" rx="1.8" />{on ? <rect x="2" y="3.5" width="12" height="9" rx="1.8" fill="currentColor" opacity=".28" stroke="none" /> : <rect x="5.5" y="3.5" width="5" height="9" fill="currentColor" opacity=".28" stroke="none" />}
  </svg>
);

const MARK: Record<OverlayId, ReactNode> = {
  none: <><circle cx="12" cy="12" r="8.5" /><path d="M6 18 18 6" /></>,
  reels: <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><path d="M3.5 9h17M8.4 3.5 10.8 9M13.2 3.5 15.6 9" /><path d="M10.3 12v5.2l4.5-2.6z" fill="currentColor" stroke="none" /></>,
  shorts: <><rect x="6.2" y="2.8" width="11.6" height="18.4" rx="3.4" /><path d="M10.4 9.3v5.4l4.5-2.7z" fill="currentColor" stroke="none" /></>,
  tiktok: <><path d="M9.5 17.3V5.8l9-1.8v11.3" /><ellipse cx="7.2" cy="17.3" rx="2.4" ry="2.1" fill="currentColor" stroke="none" /><ellipse cx="16.2" cy="15.3" rx="2.4" ry="2.1" fill="currentColor" stroke="none" /></>,
  youtube: <><rect x="2.5" y="5.5" width="19" height="13" rx="3.6" /><path d="M10.3 9.3v5.4l4.6-2.7z" fill="currentColor" stroke="none" /></>,
  safe: <><rect x="3" y="3" width="18" height="18" rx="3.5" strokeDasharray="2.6 2.6" /><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" /></>,
};
const Mark = ({ id }: { id: OverlayId }) => (
  <svg className="tki" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{MARK[id]}</svg>
);

export function PreviewMenu({ projectId, aspect, frameH, look = 'tk', compact, screens }: {
  projectId: string;
  /** the picture's width over its height */
  aspect: number;
  frameH?: number;
  /** which bar it sits in: the timeline's (16 grid) or the review player's (24 grid) */
  look?: 'tk' | 'ic';
  compact?: boolean;
  /** PreviewScreen stands around the frame, so a platform shows as its own screen and every overlay can be chosen
      whatever the picture's shape. Without it, a platform made for another shape says which shape that is. */
  screens?: boolean;
}) {
  const pref = usePreview(projectId);
  const kept = known(pref.overlay);
  const overlay = !screens && otherShape(kept, aspect) ? 'none' : kept;
  const on = OVERLAYS.find((o) => o.id === overlay);
  const now = playing(pref.quality, frameH);
  const said = [on?.short, pref.quality !== 'auto' ? (pref.quality === '1080' ? 'HD' : `${pref.quality}p`) : null].filter(Boolean).join(' · ');
  const label = `Preview${on ? `, ${on.label} overlay` : ''}, ${pref.quality === 'auto' ? `quality Auto (${now}p)` : `quality ${now}p`}`;
  return (
    <Menu
      placement="top" align="end" width={224} search={false}
      items={[
        { header: 'Overlay' },
        { label: 'None', glyph: <Mark id="none" />, checked: overlay === 'none', onSelect: () => setPreview(projectId, { overlay: 'none' }) },
        ...OVERLAYS.map((o) => {
          const other = !screens && otherShape(o.id, aspect) ? o.made : undefined;
          return { label: o.label, glyph: <Mark id={o.id} />, hint: other ? (other < 1 ? '9:16' : '16:9') : undefined, disabled: !!other, checked: overlay === o.id, onSelect: () => setPreview(projectId, { overlay: o.id }) };
        }),
        'sep' as const,
        { header: 'Quality' },
        ...QUALITIES.map((q) => ({ label: q.label, hint: q.id === 'auto' ? `${autoQuality(frameH)}p` : undefined, checked: pref.quality === q.id, onSelect: () => setPreview(projectId, { quality: q.id }) })),
      ]}
      trigger={(m) => (
        <button type="button" className={`pv-btn pv-${look}${said ? ' is-set' : ''}${compact ? ' is-compact' : ''}`} data-keep {...m} aria-label={label} aria-keyshortcuts={screens ? 'O' : undefined} data-tip={m['aria-expanded'] ? undefined : `${said ? `Overlay and quality: ${said}` : 'Overlay and quality'}${screens ? '  O' : ''}`}>
          {look === 'tk' ? (
            <svg className="tki" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4.25" y="1.75" width="7.5" height="12.5" rx="2" /><path d="M9.5 6.75h.01M9.5 9h.01" /><path d="M6.25 11.5h2" strokeWidth="1.3" />
            </svg>
          ) : (
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6.5" y="2.75" width="11" height="18.5" rx="3" /><path d="M14.25 10h.01M14.25 13.25h.01" /><path d="M9.25 17.25h3" />
            </svg>
          )}
          {said && !compact ? <span>{said}</span> : null}
        </button>
      )}
    />
  );
}

/* ---------- over the picture ---------- */
/** inside the frame: a softer picture at a lower quality, the safe zones, and a platform's interface where the
    frame cannot become its screen (screens: PreviewScreen stands around this frame and draws the platform) */
export function PlatformOverlay({ projectId, aspect, frameH, screens, at }: { projectId: string; aspect: number; frameH?: number; screens?: boolean; at?: Playhead }) {
  const pref = usePreview(projectId);
  const id = known(pref.overlay);
  const soft = playing(pref.quality, frameH);
  return (
    <>
      {soft !== '1080' ? <i className="pv-soft" data-q={soft} aria-hidden="true" /> : null}
      {id === 'safe' ? <SafeZones aspect={aspect} /> : isPlatform(id) && !screens && !otherShape(id, aspect) ? <Interface id={id} projectId={projectId} inFrame at={at} /> : null}
    </>
  );
}

/** around the frame: the screen a platform plays on, with the picture in it the way the platform shows it. The two
    elements are always there (without a box of their own until a platform is on), so the frame is never made again. */
export function PreviewScreen({ projectId, aspect, at, children }: { projectId: string; aspect: number; at?: Playhead; children: ReactNode }) {
  const pref = usePreview(projectId);
  const id = known(pref.overlay);
  if (!isPlatform(id)) return <div className="pv-nodev"><div className="pv-nodev">{children}</div></div>;
  const phone = id !== 'youtube';
  // a phone's app fills what is above its tabs with a picture made for it, and shows any other whole, in the middle
  const cover = phone && aspect < TALL + 0.02;
  return (
    <div className={`pv-dev ${phone ? 'is-phone' : 'is-player'}`} data-overlay={id} style={{ '--dar': (phone ? PHONE.w / PHONE.h : WIDE).toFixed(4) } as CSSProperties}>
      <div className={`pv-va${cover ? ' is-cover' : ''}`}>{children}</div>
      <Interface id={id} projectId={projectId} at={at} />
    </div>
  );
}

/* ---------- the drawings: plain shapes on a 24 grid, none of them a platform's mark ---------- */
type Draw = { fill?: boolean; size?: number; w?: number; className?: string };
const icon = (body: ReactNode, { fill, size, w = 1.9, className }: Draw = {}) => (
  <svg className={`pv-i${className ? ` ${className}` : ''}`} style={size ? ({ '--i': size } as CSSProperties) : undefined} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{body}</svg>
);
const dark = { fill: 'none', stroke: 'rgb(0 0 0 / .62)', strokeWidth: 1.7, strokeLinecap: 'round' } as const;
const D = {
  heart: <path d="M12 20.3C6.4 16.3 3 13.1 3 9.3a4.6 4.6 0 0 1 9-1.6 4.6 4.6 0 0 1 9 1.6c0 3.8-3.4 7-9 11z" />,
  bubble: <path d="M20.6 12.3a8.6 8.3 0 1 0-3.5 6.6l3.9 1.5-1.2-4a8.2 8.2 0 0 0 .8-4.1z" />,
  bubbleDots: <><path d="M12 3.2c-5.3 0-9.6 3.7-9.6 8.3 0 2.7 1.5 5.1 3.8 6.6-.2 1.1-.7 2.1-1.5 3 2-.1 3.7-.8 4.9-1.8.8.2 1.6.3 2.4.3 5.3 0 9.6-3.6 9.6-8.1 0-4.6-4.3-8.3-9.6-8.3z" /><g fill="rgb(0 0 0 / .58)"><circle cx="7.9" cy="11.6" r="1.25" /><circle cx="12" cy="11.6" r="1.25" /><circle cx="16.1" cy="11.6" r="1.25" /></g></>,
  bubbleLines: <><path d="M4.2 3.8h15.6c.9 0 1.7.8 1.7 1.7v10c0 .9-.8 1.7-1.7 1.7H10l-4.3 3.6v-3.6H4.2c-.9 0-1.7-.8-1.7-1.7v-10c0-.9.8-1.7 1.7-1.7z" /><path d="M6.5 8.6h11M6.5 12.2h7" {...dark} /></>,
  plane: <path d="M21.4 2.8 2.9 10l6.9 3.2L13 20.9 21.4 2.8zM9.8 13.2 21.4 2.8" />,
  repost: <path d="M16.5 2.8 20 6.3l-3.5 3.5M20 6.3H8.2A4.2 4.2 0 0 0 4 10.5v1.3M7.5 21.2 4 17.7l3.5-3.5M4 17.7h11.8a4.2 4.2 0 0 0 4.2-4.2v-1.3" />,
  dots: <><circle cx="5" cy="12" r="1.75" /><circle cx="12" cy="12" r="1.75" /><circle cx="19" cy="12" r="1.75" /></>,
  dotsUp: <><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></>,
  bookmark: <path d="M6.2 3h11.6c.7 0 1.2.5 1.2 1.2v16.6l-7-4.9-7 4.9V4.2C5 3.5 5.5 3 6.2 3z" />,
  arrow: <path d="M13.6 4.2 22.2 12l-8.6 7.8v-4.7c-5.2-.2-8.9 1.3-11.4 4.9.6-6.4 4.4-10.6 11.4-11.2V4.2z" />,
  note: <><path d="M9.5 17.3V5.8l9-1.8v11.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><ellipse cx="7.2" cy="17.3" rx="2.5" ry="2.2" /><ellipse cx="16.2" cy="15.3" rx="2.5" ry="2.2" /></>,
  thumb: <path d="M3 10.3h3.6v10.2H3zM8.3 20.5v-9.9l4-7.1c1.7 0 2.7 1.4 2.4 3l-.7 3.5h5.5c1.3 0 2.3 1.2 2 2.5L20 18.9c-.2 1-1 1.6-2 1.6H8.3z" />,
  remix: <><path d="M4.2 9.5A8.2 8.2 0 0 1 19 7.2M19.6 3.6v4.1h-4.1M19.8 14.5A8.2 8.2 0 0 1 5 16.8M4.4 20.4v-4.1h4.1" /><path d="M12.9 7.2 8.9 12.9h2.7l-.9 3.9 4.1-5.7h-2.7z" fill="currentColor" stroke="none" /></>,
  search: <><circle cx="10.6" cy="10.6" r="6.6" /><path d="m15.6 15.6 5.2 5.2" /></>,
  camera: <><path d="M3 8.3C3 7 4 6 5.3 6h2.1l1.4-2.3h6.4L16.6 6h2.1C20 6 21 7 21 8.3v9.4c0 1.3-1 2.3-2.3 2.3H5.3C4 20 3 19 3 17.7z" /><circle cx="12" cy="12.8" r="3.9" /></>,
  home: <path d="M3.5 10.4 12 3.3l8.5 7.1v9.3c0 .6-.4 1-1 1h-4.8v-6.2H9.3v6.2H4.5c-.6 0-1-.4-1-1z" />,
  clapper: <><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M3 8.8h18M8 3l2.7 5.8M13.4 3l2.7 5.8" /><path d="M10.2 12v5.6l4.8-2.8z" fill="currentColor" stroke="none" /></>,
  person: <><circle cx="12" cy="8" r="3.7" /><path d="M4.6 20.6a7.4 7.4 0 0 1 14.8 0" /></>,
  friends: <><circle cx="8.6" cy="8.2" r="3.1" /><path d="M2.6 19.4a6 6 0 0 1 12 0" /><circle cx="17" cy="9" r="2.5" /><path d="M16.3 13.3a5.3 5.3 0 0 1 5.3 5.8" /></>,
  inbox: <path d="M4.2 4.3h15.6c.9 0 1.7.8 1.7 1.7v9.9c0 .9-.8 1.7-1.7 1.7h-4.6L12 20.8l-3.2-3.2H4.2c-.9 0-1.7-.8-1.7-1.7V6c0-.9.8-1.7 1.7-1.7zM7.6 10.9h8.8" />,
  live: <><rect x="2.5" y="6.3" width="19" height="13.2" rx="3.2" /><path d="M8.5 3.2 12 6.2l3.5-3" /><text x="12" y="15.3" textAnchor="middle" fontSize="5.6" fontWeight="800" fill="currentColor" stroke="none" style={{ letterSpacing: '.02em' }}>LIVE</text></>,
  short: <><rect x="6.2" y="2.8" width="11.6" height="18.4" rx="3.4" /><path d="M10.4 9.3v5.4l4.5-2.7z" fill="currentColor" stroke="none" /></>,
  add: <><circle cx="12" cy="12" r="9.2" /><path d="M12 7.8v8.4M7.8 12h8.4" /></>,
  subs: <><path d="M5.2 6.2h13.6M7.4 3.2h9.2" /><rect x="3" y="9.2" width="18" height="11.6" rx="2.4" /><path d="M10.3 12.3v5.4l4.6-2.7z" fill="currentColor" stroke="none" /></>,
  play: <path d="M7 4.5v15l12.5-7.5z" />,
  skip: <><path d="M5 5v14l10.5-7z" /><path d="M18.2 5.2v13.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></>,
  volume: <><path d="M3.5 9.5h3.3l4.7-4v13l-4.7-4H3.5z" /><path d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.3a8 8 0 0 1 0 11.4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /></>,
  captions: <><rect x="2.8" y="5.3" width="18.4" height="13.4" rx="2.8" /><text x="12" y="14.8" textAnchor="middle" fontSize="7" fontWeight="800" fill="currentColor" stroke="none">CC</text></>,
  cog: <><path d={Array.from({ length: 16 }, (_, k) => { const a = (k * Math.PI) / 8; const r = k % 2 ? 7.2 : 9.3; return `${k ? 'L' : 'M'}${(12 + r * Math.sin(a)).toFixed(2)} ${(12 - r * Math.cos(a)).toFixed(2)}`; }).join('') + 'z'} /><circle cx="12" cy="12" r="2.9" /></>,
  wide: <rect x="2.8" y="6.3" width="18.4" height="11.4" rx="2" />,
  full: <path d="M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5" />,
};

/** the top of a phone: the time, the signal, the battery */
const StatusBar = () => (
  <div className="pv-sb">
    <b>9:41</b>
    <i className="pv-island" />
    <svg viewBox="0 0 68 14" fill="currentColor" aria-hidden="true">
      <rect x="0" y="9" width="3" height="4.5" rx=".8" /><rect x="4.5" y="6.5" width="3" height="7" rx=".8" /><rect x="9" y="3.7" width="3" height="9.8" rx=".8" /><rect x="13.5" y=".8" width="3" height="12.7" rx=".8" />
      <path d="M22.3 5.4a11.2 11.2 0 0 1 15.9 0M25 8.1a7.4 7.4 0 0 1 10.5 0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /><circle cx="30.25" cy="11.3" r="1.6" />
      <rect x="43.5" y="1.2" width="21" height="11.6" rx="3.3" fill="none" stroke="currentColor" strokeOpacity=".45" /><rect x="45.3" y="3" width="17.4" height="8" rx="1.9" /><rect x="65.8" y="4.9" width="1.7" height="4.2" rx=".8" opacity=".45" />
    </svg>
  </div>
);
const act = (drawing: ReactNode, says: string, o?: Draw) => <span className="pv-act">{icon(drawing, o)}<em>{says}</em></span>;

/** a platform's interface, with this project's own account and words in it. inFrame: laid over a frame of the
    platform's own shape instead of over its screen; a phone's screen is then placed around that frame as the app
    places it (narrower than the picture, and longer below it, where its tabs are). */
function Interface({ id, projectId, inFrame, at }: { id: Platform; projectId: string; inFrame?: boolean; at?: Playhead }) {
  const root = useRef<HTMLDivElement>(null);
  const t = at?.t, len = at?.len;
  // the platform's progress line and time follow the picture, without drawing the interface again for every frame
  useEffect(() => {
    const el = root.current; if (!el || !at) return;
    const paint = () => {
      el.style.setProperty('--pv-at', at.len > 0 ? Math.min(1, at.t / at.len).toFixed(4) : '0');
      const says = el.querySelector('[data-time]'); if (says) says.textContent = `${fmtTime(at.t)} / ${fmtTime(at.len)}`;
    };
    paint();
    return at.subscribe?.(paint);
  }, [at, t, len, id]);
  const s = useAppState();
  const p = sel.project(s, projectId);
  const ws = sel.workspace(s, p?.workspaceId);
  const handle = ws.name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourbrand';
  const words = p?.title ?? 'Your caption';
  const brand = {
    '--pv-brand': ws.bg, '--pv-brand-ink': ws.ink,
    ...(inFrame && id !== 'youtube' ? { '--pv-cut': `${((1 - 1 / COVER) * 50).toFixed(3)}%`, '--pv-w': (1 / COVER).toFixed(5), '--pv-h': `${((PHONE.h / (PHONE.h - PHONE.tabs)) * 100).toFixed(3)}%` } : null),
  } as CSSProperties;
  const face = <i className="pv-face">{ws.initials}</i>;

  if (id === 'youtube') {
    return (
      <div ref={root} className="pv-ui" data-overlay="youtube" style={brand} aria-hidden="true">
        <div className="pv-s pv-yt">
          <i className="pv-shade-t" /><i className="pv-shade-b" />
          <div className="pv-yt-top">{face}<span><b>{words}</b><em>{ws.name}</em></span></div>
          <div className="pv-yt-bar">
            <i className="pv-yt-track"><i className="buf" /><i className="now" /></i>
            <div className="pv-yt-row">
              <span className="pv-yt-pill is-round">{icon(D.play, { fill: true, size: 24 })}</span>
              <span className="pv-yt-pill">{icon(D.skip, { fill: true, size: 22 })}{icon(D.volume, { fill: true, size: 24 })}<em data-time>0:07 / 0:15</em></span>
              <i className="pv-grow" />
              <span className="pv-yt-pill">{icon(D.captions, { size: 24, w: 1.7 })}{icon(D.cog, { size: 23, w: 1.8 })}{icon(D.wide, { size: 24, w: 1.8 })}{icon(D.full, { size: 23, w: 2 })}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={root} className={`pv-ui${inFrame ? ' is-inframe' : ''}`} data-overlay={id} style={brand} aria-hidden="true">
      {id === 'tiktok' ? (
        <div className="pv-s pv-tt">
          <i className="pv-shade-t" /><i className="pv-shade-b" />
          <StatusBar />
          <div className="pv-top">
            {icon(D.live, { size: 27, w: 1.7 })}
            <span className="pv-tt-tabs"><i>Explore</i><i>Following</i><b>For You</b></span>
            {icon(D.search, { size: 25, w: 2.1 })}
          </div>
          <div className="pv-rail">
            <span className="pv-tt-av">{face}</span>
            {act(D.heart, '24.5K', { fill: true, size: 35 })}
            {act(D.bubbleDots, '312', { fill: true, size: 34 })}
            {act(D.bookmark, '1,840', { fill: true, size: 31 })}
            {act(D.arrow, '956', { fill: true, size: 33 })}
            <i className="pv-tt-disc" />
          </div>
          <div className="pv-info">
            <b className="pv-tt-name">{handle}</b>
            <p>{words}</p>
            <span className="pv-sound">{icon(D.note, { fill: true, size: 14 })}<em>original sound · {handle}</em></span>
          </div>
          <i className="pv-prog" />
          <div className="pv-nav">
            <span className="on">{icon(D.home, { fill: true })}<em>Home</em></span>
            <span>{icon(D.friends, { w: 1.8 })}<em>Friends</em></span>
            <i className="pv-tt-plus" />
            <span>{icon(D.inbox, { w: 1.8 })}<em>Inbox</em></span>
            <span>{icon(D.person, { w: 1.8 })}<em>Profile</em></span>
          </div>
          <i className="pv-homebar" />
        </div>
      ) : id === 'reels' ? (
        <div className="pv-s pv-ig">
          <i className="pv-shade-t" /><i className="pv-shade-b" />
          <StatusBar />
          <div className="pv-top">
            <span className="pv-ig-tabs"><b>Reels</b><i>Friends</i></span>
            {icon(D.camera, { size: 27, w: 1.8 })}
          </div>
          <div className="pv-rail">
            {act(D.heart, '24.5K', { size: 28, w: 2 })}
            {act(D.bubble, '312', { size: 28, w: 2 })}
            {act(D.repost, '1,204', { size: 27, w: 2 })}
            {act(D.plane, '956', { size: 27, w: 2 })}
            {icon(D.dots, { fill: true, size: 24 })}
            <i className="pv-ig-audio">{face}</i>
          </div>
          <div className="pv-info">
            <span className="pv-who">{face}<b>{handle}</b><i className="pv-ig-follow">Follow</i></span>
            <p>{words}</p>
            <span className="pv-sound">{icon(D.note, { fill: true, size: 12 })}<em>{handle} · Original audio</em></span>
          </div>
          <div className="pv-nav">
            <span>{icon(D.home, { w: 1.9 })}</span>
            <span className="on">{icon(D.clapper, { w: 2.1 })}</span>
            <span>{icon(D.plane, { w: 1.9 })}</span>
            <span>{icon(D.search, { w: 2 })}</span>
            <span>{face}</span>
          </div>
          <i className="pv-homebar" />
        </div>
      ) : (
        <div className="pv-s pv-ys">
          <i className="pv-shade-t" /><i className="pv-shade-b" />
          <StatusBar />
          <div className="pv-top">{icon(D.search, { size: 25, w: 2.1 })}{icon(D.dotsUp, { fill: true, size: 24 })}</div>
          <div className="pv-rail">
            {act(D.thumb, '12K', { fill: true, size: 25 })}
            {act(D.thumb, 'Dislike', { fill: true, size: 25, className: 'pv-flip' })}
            {act(D.bubbleLines, '312', { fill: true, size: 25 })}
            {act(D.arrow, 'Share', { fill: true, size: 25 })}
            {act(D.remix, 'Remix', { size: 25, w: 2 })}
            <i className="pv-ys-sound">{face}</i>
          </div>
          <div className="pv-info">
            <span className="pv-who">{face}<b>@{handle}</b><i className="pv-ys-sub">Subscribe</i></span>
            <p>{words}</p>
          </div>
          <i className="pv-prog" />
          <div className="pv-nav">
            <span>{icon(D.home, { w: 1.8 })}<em>Home</em></span>
            <span className="on">{icon(D.short, { w: 2 })}<em>Shorts</em></span>
            <span className="pv-ys-add">{icon(D.add, { size: 36, w: 1.4 })}</span>
            <span>{icon(D.subs, { w: 1.8 })}<em>Subscriptions</em></span>
            <span>{face}<em>You</em></span>
          </div>
          <i className="pv-homebar" />
        </div>
      )}
    </div>
  );
}

/** What every platform leaves clear, as shares of the frame [left, top, right, bottom].
    Tall: the margins each platform publishes for 1080 by 1920. Meta for Reels: 14% top, 35% bottom, 6% each side.
    Google for Shorts: 288 px top, 672 bottom, 48 left, 192 right. TikTok's template: 240 top, 660 bottom, 120 each
    side. The largest of each is kept: 120 left, 288 top, 192 right, 672 bottom, which is the 4 by 5 middle.
    Wide: clear of a player's title and controls. A post: what a profile's grid keeps of it (3 by 4), less its corners. */
function zone(aspect: number): [number, number, number, number] {
  if (same(aspect, TALL)) return [120 / 1080, 288 / 1920, 192 / 1080, 672 / 1920];
  if (aspect > 1.6 && aspect < 1.9) return [0.05, 0.12, 0.05, 0.14];
  if (aspect < 1.05) { const cut = (1 - Math.min(1, 0.75 / aspect)) / 2; return [cut + 0.04, 0.04, cut + 0.04, 0.04]; }
  return [0.05, 0.05, 0.05, 0.05];
}
function SafeZones({ aspect }: { aspect: number }) {
  const [l, t, r, b] = zone(aspect);
  const pc = (n: number) => `${(n * 100).toFixed(3)}%`;
  return <div className="pv-ui pv-safe" data-overlay="safe" aria-hidden="true"><i style={{ left: pc(l), top: pc(t), right: pc(r), bottom: pc(b) }} /></div>;
}
