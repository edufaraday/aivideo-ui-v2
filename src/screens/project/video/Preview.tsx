/* How the picture is watched (prefix pv-): inside a platform's interface, and at what quality.

   One quiet control beside the sound, in the Editor's bar and in the review player. It opens two short lists:
   - Overlay: the picture as it will be met in a feed. The platform's interface is drawn over it in thin white
     lines (its top bar, the column of actions, the account and the caption, the bar at the foot), and a dashed
     line marks what stays clear of all of it. No logos: these are the shapes, not the brands.
   - Quality: what the player shows while working. Auto follows the size of the frame.
   The control says what is on without being opened. Both are kept for the project while the window is open. */
import { useSyncExternalStore } from 'react';
import { Menu } from '@/ui/parts';
import './preview.css';

export type OverlayId = 'none' | 'tiktok' | 'reels' | 'shorts' | 'safe' | 'feed' | 'youtube';
export type Quality = 'auto' | '1080' | '720' | '480';
type Pref = { overlay: OverlayId; quality: Quality };

/** the shapes a picture comes in, as far as a platform is concerned: a full-screen feed, a post, a wide player */
type Shape = 'tall' | 'post' | 'wide' | 'other';
const shapeOf = (aspect: number): Shape => (aspect < 0.62 ? 'tall' : aspect <= 1.05 ? 'post' : aspect > 1.6 && aspect < 1.9 ? 'wide' : 'other');
const OVERLAYS: { id: OverlayId; label: string; short: string; shape: Shape }[] = [
  { id: 'tiktok', label: 'TikTok', short: 'TikTok', shape: 'tall' },
  { id: 'reels', label: 'Instagram Reels', short: 'Reels', shape: 'tall' },
  { id: 'shorts', label: 'YouTube Shorts', short: 'Shorts', shape: 'tall' },
  { id: 'safe', label: 'Safe zone, all three', short: 'Safe zone', shape: 'tall' },
  { id: 'feed', label: 'Instagram feed', short: 'Feed', shape: 'post' },
  { id: 'youtube', label: 'YouTube', short: 'YouTube', shape: 'wide' },
];
const QUALITIES: { id: Quality; label: string }[] = [
  { id: 'auto', label: 'Auto' }, { id: '1080', label: '1080p HD' }, { id: '720', label: '720p' }, { id: '480', label: '480p' },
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
/** an overlay drawn for a tall picture is not shown on a wide one, and the other way round */
const fits = (id: OverlayId, aspect: number) => OVERLAYS.find((x) => x.id === id)?.shape === shapeOf(aspect);
/** what Auto plays: as much as the frame can show */
export const autoQuality = (frameH?: number): Exclude<Quality, 'auto'> => (frameH && frameH < 400 ? '720' : '1080');
export const playing = (q: Quality, frameH?: number) => (q === 'auto' ? autoQuality(frameH) : q);

/* ---------- the control ---------- */
export function PreviewMenu({ projectId, aspect, frameH, look = 'tk', compact }: {
  projectId: string;
  /** the picture's width over its height */
  aspect: number;
  frameH?: number;
  /** which bar it sits in: the timeline's (16 grid) or the review player's (24 grid) */
  look?: 'tk' | 'ic';
  compact?: boolean;
}) {
  const pref = usePreview(projectId);
  const overlay = fits(pref.overlay, aspect) ? pref.overlay : 'none';
  const on = OVERLAYS.find((o) => o.id === overlay);
  const now = playing(pref.quality, frameH);
  const offered = OVERLAYS.filter((o) => o.shape === shapeOf(aspect));
  const said = [on?.short, pref.quality !== 'auto' ? (pref.quality === '1080' ? 'HD' : `${pref.quality}p`) : null].filter(Boolean).join(' · ');
  const label = `Preview${on ? `, ${on.label} overlay` : ''}, ${pref.quality === 'auto' ? `quality Auto (${now}p)` : `quality ${now}p`}`;
  return (
    <Menu
      placement="top" align="end" width={216} search={false}
      items={[
        // the platforms this shape is published to: a shape none of them takes has no list
        ...(offered.length ? [
          { header: 'Overlay' },
          { label: 'None', checked: overlay === 'none', onSelect: () => setPreview(projectId, { overlay: 'none' }) },
          ...offered.map((o) => ({ label: o.label, checked: overlay === o.id, onSelect: () => setPreview(projectId, { overlay: o.id }) })),
          'sep' as const,
        ] : []),
        { header: 'Quality' },
        ...QUALITIES.map((q) => ({ label: q.label, hint: q.id === 'auto' ? `${autoQuality(frameH)}p` : undefined, checked: pref.quality === q.id, onSelect: () => setPreview(projectId, { quality: q.id }) })),
      ]}
      trigger={(m) => (
        <button type="button" className={`pv-btn pv-${look}${said ? ' is-set' : ''}${compact ? ' is-compact' : ''}`} data-keep {...m} aria-label={label} data-tip={m['aria-expanded'] ? undefined : said ? `Overlay and quality: ${said}` : 'Overlay and quality'}>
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

/* ---------- the overlay, over the picture ---------- */
export function PlatformOverlay({ projectId, aspect, frameH }: { projectId: string; aspect: number; frameH?: number }) {
  const pref = usePreview(projectId);
  const id = fits(pref.overlay, aspect) ? pref.overlay : 'none';
  const soft = playing(pref.quality, frameH);
  return (
    <>
      {/* a lower quality is softer: the picture under this takes it */}
      {soft !== '1080' ? <i className="pv-soft" data-q={soft} aria-hidden="true" /> : null}
      {id === 'none' ? null : id === 'youtube' ? <Wide /> : id === 'feed' ? <Post aspect={aspect} /> : <Tall id={id} />}
    </>
  );
}

const L = { fill: 'none', stroke: '#fff', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const F = { fill: 'rgb(255 255 255 / .9)' } as const;
const dot = (x: number, y: number, r = 9.5) => <circle cx={x} cy={y} r={r} {...L} />;
const count = (x: number, y: number) => <rect x={x - 7} y={y} width="14" height="3.2" rx="1.6" {...F} opacity=".75" />;
/** the foot of an app: five places */
const foot = (y: number) => (
  <g>
    <rect x="0" y={y} width="270" height={480 - y} fill="rgb(0 0 0 / .55)" />
    {[27, 81, 135, 189, 243].map((x, i) => (i === 2
      ? <rect key={x} x={x - 13} y={y + 9} width="26" height="17" rx="5.5" {...L} />
      : <g key={x}><circle cx={x} cy={y + 14} r="5.5" {...L} /><rect x={x - 8} y={y + 24} width="16" height="2.6" rx="1.3" {...F} opacity=".6" /></g>))}
  </g>
);

/** a tall feed, 270 by 480: every platform's parts sit where that platform puts them */
function Tall({ id }: { id: Exclude<OverlayId, 'none' | 'youtube' | 'feed'> }) {
  // what each one leaves clear: [left, top, right, bottom] as shares of the frame
  const clear = id === 'tiktok' ? [0.045, 0.135, 0.8, 0.705] : id === 'reels' ? [0.045, 0.12, 0.83, 0.69] : id === 'shorts' ? [0.045, 0.1, 0.82, 0.7] : [0.045, 0.135, 0.8, 0.69];
  const [l, t, r, b] = clear;
  return (
    <svg className="pv-over" data-overlay={id} viewBox="0 0 270 480" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="pv-top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".42" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
        <linearGradient id="pv-bot" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#000" stopOpacity=".55" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
      </defs>
      {id !== 'safe' ? <><rect x="0" y="0" width="270" height="76" fill="url(#pv-top)" /><rect x="0" y="300" width="270" height="180" fill="url(#pv-bot)" /></> : null}
      {id === 'tiktok' ? (
        <g>
          {/* following, for you, search */}
          <rect x="84" y="30" width="42" height="5" rx="2.5" {...F} opacity=".6" /><rect x="140" y="30" width="46" height="5" rx="2.5" {...F} /><rect x="154" y="40" width="18" height="2.4" rx="1.2" {...F} />
          <circle cx="244" cy="32" r="6.5" {...L} /><path d="M249 37l4 4" {...L} />
          {/* the account, the heart, the comments, the bookmark, the share, the sound */}
          {dot(243, 232, 13)}<circle cx="243" cy="246" r="5" fill="#fff" />
          <path d="M243 281c-9-6-12-10-12-14.5a6 6 0 0 1 12-2.5 6 6 0 0 1 12 2.5c0 4.5-3 8.5-12 14.5z" {...L} />{count(243, 287)}
          <path d="M232 309a11 9.5 0 1 1 6 8.5l-6 2.5 1.5-5.5a9 9 0 0 1-1.5-5.5z" {...L} />{count(243, 325)}
          <path d="M236 340h14v19l-7-5-7 5z" {...L} />{count(243, 364)}
          <path d="M233 392l12-10v6c6 0 9 3 10 9-3-3-6-4-10-4v6z" {...L} />{count(243, 402)}
          <circle cx="243" cy="428" r="11" {...L} /><circle cx="243" cy="428" r="3.5" {...F} />
          {/* the name, the words, the sound */}
          <rect x="14" y="364" width="78" height="6" rx="3" {...F} /><rect x="14" y="378" width="170" height="4.5" rx="2.25" {...F} opacity=".8" /><rect x="14" y="388" width="128" height="4.5" rx="2.25" {...F} opacity=".8" />
          <circle cx="18" cy="406" r="3.5" {...L} strokeWidth="1.2" /><rect x="27" y="404" width="96" height="4" rx="2" {...F} opacity=".6" />
          {foot(440)}
          <rect x="0" y="438.5" width="270" height="1.5" fill="rgb(255 255 255 / .35)" /><rect x="0" y="438.5" width="92" height="1.5" fill="#fff" />
        </g>
      ) : id === 'reels' ? (
        <g>
          <rect x="14" y="27" width="50" height="8" rx="4" {...F} /><rect x="232" y="23" width="24" height="17" rx="5" {...L} /><circle cx="244" cy="31.5" r="4" {...L} />
          <path d="M244 285c-9-6-12-10-12-14.5a6 6 0 0 1 12-2.5 6 6 0 0 1 12 2.5c0 4.5-3 8.5-12 14.5z" {...L} />{count(244, 291)}
          <path d="M233 315a11 9.5 0 1 1 6 8.5l-6 2.5 1.5-5.5a9 9 0 0 1-1.5-5.5z" {...L} />{count(244, 331)}
          <path d="M233 348l22-3-9 20-3-9z" {...L} />{count(244, 370)}
          <path d="M236 390h.01M244 390h.01M252 390h.01" {...L} strokeWidth="2.6" />
          <rect x="233" y="406" width="22" height="22" rx="6" {...L} />
          {dot(25, 386, 11)}<rect x="44" y="382.5" width="70" height="6" rx="3" {...F} /><rect x="122" y="377" width="44" height="17" rx="6" {...L} />
          <rect x="14" y="405" width="176" height="4.5" rx="2.25" {...F} opacity=".8" />
          <rect x="14" y="418" width="104" height="14" rx="7" fill="rgb(255 255 255 / .16)" stroke="none" /><rect x="22" y="423" width="72" height="4" rx="2" {...F} opacity=".7" />
          {foot(444)}
        </g>
      ) : id === 'shorts' ? (
        <g>
          <circle cx="216" cy="31" r="6.5" {...L} /><path d="M221 36l4 4" {...L} /><path d="M248 24h.01M248 31h.01M248 38h.01" {...L} strokeWidth="2.6" />
          <path d="M235 260v-13l6-10c3 0 4 2 3.5 5l-1 5h8c2 0 3 1.5 2.5 3.5l-2 9c-.5 1.5-1.5 2.5-3 2.5h-14z" {...L} />{count(244, 268)}
          <path d="M253 290v13l-6 10c-3 0-4-2-3.5-5l1-5h-8c-2 0-3-1.5-2.5-3.5l2-9c.5-1.5 1.5-2.5 3-2.5h14z" {...L} />{count(244, 319)}
          <rect x="233" y="336" width="22" height="17" rx="4" {...L} /><path d="M238 342h12M238 347h7" {...L} strokeWidth="1.2" />{count(244, 359)}
          <path d="M234 386l12-10v6c6 0 9 3 10 9-3-3-6-4-10-4v6z" {...L} />{count(244, 396)}
          <rect x="233" y="410" width="22" height="22" rx="6" {...L} />
          {dot(25, 392, 11)}<rect x="44" y="388.5" width="76" height="6" rx="3" {...F} /><rect x="128" y="382" width="58" height="19" rx="9.5" fill="#fff" stroke="none" />
          <rect x="14" y="412" width="186" height="4.5" rx="2.25" {...F} opacity=".8" /><rect x="14" y="422" width="120" height="4.5" rx="2.25" {...F} opacity=".8" />
          {foot(444)}
        </g>
      ) : null}
      {/* what stays clear: with a platform, a dashed line; by itself, everything else steps back */}
      {id === 'safe' ? <path fillRule="evenodd" fill="rgb(0 0 0 / .42)" d={`M0 0h270v480H0z${round(270 * l, 480 * t, 270 * (r - l), 480 * (b - t), 7)}`} /> : null}
      <rect className="pv-clear" x={270 * l} y={480 * t} width={270 * (r - l)} height={480 * (b - t)} rx="7" />
    </svg>
  );
}
/** a rectangle with round corners, as path data */
const round = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** a post in a feed. The interface sits around the picture, and only three small things sit on it: the count of
    pictures, the people in it, the sound. The dashed lines are what a profile's grid keeps of it (3 by 4). */
function Post({ aspect }: { aspect: number }) {
  const keep = Math.min(1, 0.75 / aspect);
  const side = `${((1 - keep) / 2) * 100}%`;
  return (
    <div className="pv-over pv-post" data-overlay="feed" aria-hidden="true">
      <i className="pv-p-n" /><i className="pv-p-tag" /><i className="pv-p-snd" />
      {keep < 0.999 ? <i className="pv-p-grid" style={{ left: side, right: side }} /> : null}
    </div>
  );
}

/** a wide player, 480 by 270 */
function Wide() {
  return (
    <svg className="pv-over" data-overlay="youtube" viewBox="0 0 480 270" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="pv-wt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".5" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
        <linearGradient id="pv-wb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#000" stopOpacity=".6" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x="0" y="0" width="480" height="52" fill="url(#pv-wt)" /><rect x="0" y="196" width="480" height="74" fill="url(#pv-wb)" />
      <circle cx="24" cy="22" r="9" {...L} /><rect x="42" y="16" width="150" height="5" rx="2.5" {...F} /><rect x="42" y="26" width="84" height="4" rx="2" {...F} opacity=".6" />
      <rect x="12" y="236" width="456" height="2.5" rx="1.25" fill="rgb(255 255 255 / .35)" /><rect x="12" y="236" width="150" height="2.5" rx="1.25" fill="#fff" /><circle cx="162" cy="237.25" r="4.5" fill="#fff" />
      <path d="M20 248v10l8-5z" fill="#fff" /><path d="M40 248v10l7-5zM48.5 248v10" {...L} /><path d="M62 251h3l4-3v10l-4-3h-3z" {...L} /><rect x="80" y="251" width="46" height="4" rx="2" {...F} opacity=".8" />
      <rect x="398" y="248" width="14" height="10" rx="2.5" {...L} /><circle cx="428" cy="253" r="5" {...L} /><path d="M446 249v-1.5h5M461 257v1.5h-5M461 249v-1.5h-5M446 257v1.5h5" {...L} />
      <rect className="pv-clear" x="22" y="48" width="436" height="170" rx="7" />
    </svg>
  );
}
