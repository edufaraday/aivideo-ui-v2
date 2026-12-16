/* A format as a tall card: the work, who made it, its name, its shape (one bar per scene).
   - Mouse hover plays the format's video, muted; the scene bars fill as it plays (one style write per frame).
   - Hover or keyboard focus shows "Use template" and "Preview". On touch there is no hover: a tap anywhere on the
     card opens the preview, which has "Use template" too.
   FormatFace is the same picture without the actions; the save dialog uses it to show what the card will look like. */
import { forwardRef, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { sel, useAppState } from '@/data/store';
import type { Format, Person } from '@/data/types';
import { Avatar } from '@/ui/parts';
import { Icon } from '@/ui/Icon';
import { prefersReducedMotion, sceneWeights } from './model';
import './formats.css';

/* ---------- scene bars ---------- */

export const SceneBars = forwardRef<HTMLDivElement, { id: string; scenes: number }>(function SceneBars({ id, scenes }, ref) {
  const w = sceneWeights(id, Math.min(scenes, 12));
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  return (
    <div className="fm-bars" ref={ref} aria-hidden="true">
      {w.map((g, i) => {
        const a = acc / total;
        acc += g;
        const style = { '--g': g, '--a': a.toFixed(4), '--l': (g / total).toFixed(4) } as CSSProperties;
        return <span key={i} className="fm-bar" style={style}><i /></span>;
      })}
    </div>
  );
});

/* ---------- the picture ---------- */

export function FormatFace({ id, poster, name, summary, scenes, by, className }: {
  id: string;
  poster: string;
  name: string;
  summary: string;
  scenes: number;
  by: Person;
  className?: string;
}) {
  return (
    <div className={`fm-card fm-face${className ? ' ' + className : ''}`} aria-hidden="true">
      <div className="fm-card-media">{poster ? <img src={poster} alt="" decoding="async" /> : <span className="fm-card-none"><Icon name="film" size={28} /></span>}</div>
      <span className="fm-by"><Avatar person={by} size="xs" />{by.short}</span>
      <div className="fm-card-f">
        <span className="fm-card-t">{name}</span>
        <span className="fm-card-m">{summary}</span>
        <SceneBars id={id} scenes={scenes} />
      </div>
    </div>
  );
}

/* ---------- the card ---------- */

export function FormatCard({ format: f, onPreview, onUse, lit }: {
  format: Format;
  onPreview: (f: Format) => void;
  onUse: (f: Format) => void;
  /** briefly outlined, e.g. right after it was saved */
  lit?: boolean;
}) {
  const s = useAppState();
  const by = sel.person(s, f.by);
  const [play, setPlay] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const barsRef = useRef<HTMLDivElement>(null);
  const titleId = `fm-t-${f.id}`;

  // the bars follow the video while it plays; nothing re-renders
  useEffect(() => {
    const bars = barsRef.current;
    if (!play) { bars?.style.setProperty('--p', '0'); return; }
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && v.duration > 0) bars?.style.setProperty('--p', (v.currentTime / v.duration).toFixed(4));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); bars?.style.setProperty('--p', '0'); };
  }, [play]);

  const onEnter = (e: PointerEvent) => {
    if (f.video && e.pointerType === 'mouse' && !prefersReducedMotion()) setPlay(true);
  };
  // anywhere on the card that isn't a button opens the preview (that's the tap on a phone)
  const onClick = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    onPreview(f);
  };

  return (
    <article
      className="fm-card"
      data-id={f.id}
      data-lit={lit ? '' : undefined}
      aria-labelledby={titleId}
      onPointerEnter={onEnter}
      onPointerLeave={() => setPlay(false)}
      onClick={onClick}
    >
      <div className="fm-card-media">
        {f.poster ? <img src={f.poster} alt="" loading="lazy" decoding="async" /> : <span className="fm-card-none"><Icon name="film" size={28} /></span>}
        {play && f.video ? (
          <video
            ref={videoRef}
            src={f.video}
            poster={f.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            onPlaying={(e) => e.currentTarget.setAttribute('data-on', '')}
          />
        ) : null}
      </div>
      <span className="fm-by"><Avatar person={by} size="xs" title={`Saved by ${by.name}`} />{by.short}</span>
      <div className="fm-card-f">
        <h3 className="fm-card-t" id={titleId}>{f.name}</h3>
        <p className="fm-card-m">{f.summary}</p>
        <SceneBars ref={barsRef} id={f.id} scenes={f.scenes} />
      </div>
      <div className="fm-acts">
        <button type="button" className="btn pri" onClick={() => onUse(f)} aria-label={`Use template: ${f.name}`}>Use template</button>
        <button type="button" className="btn fm-pv-btn" onClick={() => onPreview(f)} aria-haspopup="dialog" aria-label={`Preview: ${f.name}`}>Preview</button>
      </div>
    </article>
  );
}

/** The dashed card at the end of the row. */
export function AddFormatCard({ onClick, alone }: { onClick: () => void; alone?: boolean }) {
  return (
    <button type="button" className="fm-card fm-add" onClick={onClick} aria-haspopup="dialog">
      <span className="fm-add-i"><Icon name="plus" /></span>
      <span className="fm-add-t">Save a project as a template</span>
      <span className="fm-add-s">{alone ? 'Keep what worked, then make it again in one click.' : 'Its scenes, length and Library items, ready to make again.'}</span>
    </button>
  );
}
