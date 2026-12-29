/* The scrubber: pink progress and playhead, yellow marks where people talked. Drag, tap or use the keys.
   Progress and playhead move with transforms only, so a playing video never makes the page re-lay itself out. */
import { useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { fmtTime, sel, useAppState } from '@/data/store';
import type { Note } from '@/data/types';
import { clamp, isOpen } from './model';

export function Scrubber({ time, duration, notes, selectedId, onSeek, onSelectNote }: {
  time: number;
  duration: number;
  notes: Note[];
  selectedId: string | null;
  onSeek: (t: number) => void;
  onSelectNote: (id: string) => void;
}) {
  const s = useAppState();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const dragging = useRef(false);
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  const d = duration > 0 ? duration : 1;
  const frac = (t: number) => clamp(t / d, 0, 1);
  const pct = (t: number) => `${(frac(t) * 100).toFixed(3)}%`;

  const tAt = (clientX: number) => {
    const r = rectRef.current ?? trackRef.current?.getBoundingClientRect();
    if (!r || !r.width) return 0;
    return clamp((clientX - r.left) / r.width, 0, 1) * d;
  };

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragging.current = true;
    rectRef.current = trackRef.current?.getBoundingClientRect() ?? null;
    e.currentTarget.setPointerCapture(e.pointerId);
    const t = tAt(e.clientX);
    setHover(t);
    onSeek(t);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    // touch has no hover: only show the time while a finger is dragging
    if (e.pointerType !== 'mouse' && !dragging.current) return;
    const t = tAt(e.clientX);
    setHover(t);
    if (dragging.current) onSeek(t);
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    rectRef.current = null;
    if (e.pointerType !== 'mouse') setHover(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 5 : 1;
    let t: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = time - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = time + step;
    else if (e.key === 'PageDown') t = time - 10;
    else if (e.key === 'PageUp') t = time + 10;
    else if (e.key === 'Home') t = 0;
    else if (e.key === 'End') t = d;
    if (t === null) return;
    e.preventDefault();
    onSeek(clamp(t, 0, d));
  };

  const tipNote = tip ? notes.find((n) => n.id === tip) : undefined;
  const tipText = tipNote ? `${fmtTime(tipNote.t)} · ${sel.person(s, tipNote.authorId).short}: ${tipNote.body.length > 30 ? tipNote.body.slice(0, 28).trimEnd() + '…' : tipNote.body}` : '';
  const p = frac(time);

  return (
    <div className="vv-scrub">
      <div
        className="vv-scrub-hit"
        role="slider"
        tabIndex={0}
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={Math.round(d)}
        // whole seconds: the playhead re-renders every frame, the accessibility tree needn't
        aria-valuenow={Math.floor(time)}
        aria-valuetext={`${fmtTime(time)} of ${fmtTime(d)}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null); }}
        onKeyDown={key}
      >
        <div className="vv-scrub-track" ref={trackRef}>
          {notes.filter((n) => n.tEnd !== undefined).map((n) => (
            <span key={n.id} className="vv-scrub-range" style={{ left: pct(n.t), width: `${(clamp(((n.tEnd ?? n.t) - n.t) / d, 0, 1) * 100).toFixed(3)}%` }} />
          ))}
          <span className="vv-scrub-fill" style={{ transform: `scaleX(${p.toFixed(5)})` }} />
        </div>
        <span className="vv-scrub-kw" style={{ transform: `translateX(${(p * 100).toFixed(3)}%)` }} aria-hidden="true">
          <span className="vv-scrub-knob" />
        </span>
      </div>
      <div className="vv-mks">
        {notes.map((n) => (
          <button
            key={n.id}
            type="button"
            tabIndex={-1}
            data-id={n.id}
            className={`vv-mk ${isOpen(n) ? 'open' : 'done'}${n.id === selectedId ? ' sel' : ''}`}
            style={{ left: pct(n.t) }}
            aria-label={`Comment at ${fmtTime(n.t)} by ${sel.person(s, n.authorId).name}`}
            // the selected note's card is already open above it: no tooltip on top of it
            onPointerEnter={(e) => { if (e.pointerType === 'mouse' && n.id !== selectedId) setTip(n.id); }}
            onPointerLeave={() => setTip((x) => (x === n.id ? null : x))}
            onClick={() => { setTip(null); onSelectNote(n.id); }}
          />
        ))}
      </div>
      {tipNote ? (
        <span className="vv-scrub-tip" style={{ left: `clamp(80px, ${pct(tipNote.t)}, calc(100% - 80px))` }} role="tooltip">{tipText}</span>
      ) : hover !== null ? (
        <span className="vv-scrub-tip time mono" style={{ left: `clamp(20px, ${pct(hover)}, calc(100% - 20px))` }} aria-hidden="true">{fmtTime(hover, true)}</span>
      ) : null}
    </div>
  );
}
