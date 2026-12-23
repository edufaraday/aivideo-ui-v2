/* One small player for every place a video is shown as a preview: what a reference points at, the source of a line
   of context, the example of a Skill. It plays without sound once it is on screen, a press pauses it, the line
   seeks, and the speaker gives it its sound. */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import './miniplayer.css';

export const clock = (t: number) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');
export const PlayMark = ({ on, size = 18 }: { on: boolean; size?: number }) => (
  <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
    {on ? <path d="M6.6 4.6v10.8M13.4 4.6v10.8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /> : <path d="M7 4.3v11.4l9-5.7Z" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />}
  </svg>
);

/** where in it the pointer is, as a share of its length */
export function useScrub(length: number, to: (t: number) => void) {
  const at = (e: RPointerEvent<HTMLDivElement>) => {
    if (!length) return;
    const r = e.currentTarget.getBoundingClientRect();
    to(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length);
  };
  return {
    onPointerDown: (e: RPointerEvent<HTMLDivElement>) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); at(e); },
    onPointerMove: (e: RPointerEvent<HTMLDivElement>) => { if (e.buttons & 1) at(e); },
  };
}

export function MiniPlayer({ src, poster, start = 0, auto = true, loop = true, sound = true, className = '' }: {
  src: string; poster?: string;
  /** the moment it opens on, in seconds */
  start?: number;
  /** play by itself once shown (always without sound) */
  auto?: boolean;
  loop?: boolean;
  /** offer its sound */
  sound?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [t, setT] = useState(start);
  const [d, setD] = useState(0);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    setMuted(true);
    if (!auto) return;
    const id = window.setTimeout(() => { void ref.current?.play().catch(() => undefined); }, 240);
    return () => window.clearTimeout(id);
  }, [src, auto]);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined); else v.pause();
  };
  const scrub = useScrub(d, (x) => { if (ref.current) { ref.current.currentTime = x; setT(x); } });
  return (
    <div className={`mp ${className}`} data-on={on || undefined}>
      {poster ? <img className="mp-bg" src={poster} alt="" /> : null}
      <video
        ref={ref} className="mp-v" src={src} poster={poster} muted={muted} loop={loop} playsInline preload="metadata"
        onPlay={() => setOn(true)} onPause={() => setOn(false)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { setD(e.currentTarget.duration); if (start > 0 && start < e.currentTarget.duration) e.currentTarget.currentTime = start; }}
      />
      <button type="button" className="mp-play" tabIndex={-1} aria-label={on ? 'Pause' : 'Play'} onPointerDown={(e) => e.preventDefault()} onClick={toggle}>
        <span><PlayMark on={on} /></span>
      </button>
      <div className="mp-ctl">
        <span className="mp-time">{clock(t)}<i> / {clock(d)}</i></span>
        <div className="mp-scrub" role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(t)} {...scrub}><i style={{ transform: `scaleX(${d ? Math.min(1, t / d) : 0})` }} /></div>
        {sound && (
          <button type="button" className="mp-snd" aria-label={muted ? 'Sound on' : 'Sound off'} data-tip={muted ? 'Sound on' : 'Sound off'} onClick={() => setMuted(!muted)}>
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3.500 7.800h2.700l3.800-3v10.400l-3.800-3H3.500z" />
              {muted ? <path d="M13 8l4 4M17 8l-4 4" /> : <path d="M13 7.500a3.600 3.600 0 0 1 0 5M15 5.500a6.400 6.400 0 0 1 0 9" />}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
