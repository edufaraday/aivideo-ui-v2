/* One frame for every preview: a square tile with the media contained whole inside it. A 9:16 clip, a 16:9 cut, a
   square picture and a 4:5 static all sit in identical squares, so grids line up whatever the shapes.
   The fitted box takes the media's own shape (its corners are the picture's corners), starting from the shape we
   expect and correcting itself once the file says what it really is. Used by the media panel, the Playground and
   the review link's card page; each styles the frame with its own prefix. */
import { useCallback, useMemo, useState, type CSSProperties, type SyntheticEvent } from 'react';
import type { Aspect, Version } from '@/data/types';
import { waveBars, type ConKind } from '../playground/model';

/** width ÷ height of a shape (9:16 when unknown, the shape most of the work has) */
export const arOf = (a?: Aspect): number => { const [w, h] = (a ?? '9:16').split(':').map(Number); return w > 0 && h > 0 ? w / h : 9 / 16; };

/** what a still or a clip is expected to be: pictures come back square, clips keep the shape they were asked for */
export const guessAr = (kind: 'video' | 'image' | 'audio', aspect?: Aspect): number => (kind === 'image' ? 1 : arOf(aspect));

/**
 * The real shape of what a frame shows. `key` names the thing (it resets when that changes); `measure` goes on the
 * <img>'s load or the <video>'s loadedmetadata.
 */
export function useTrueShape(key: string | undefined, guess: number) {
  const [m, setM] = useState<{ key: string; ar: number } | null>(null);
  const ar = m && m.key === key ? m.ar : guess;
  const measure = useCallback((e: SyntheticEvent<HTMLImageElement | HTMLVideoElement>) => {
    const el = e.currentTarget;
    const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
    const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
    if (!key || !w || !h) return;
    const r = w / h;
    setM((p) => (p && p.key === key && Math.abs(p.ar - r) < 0.01 ? p : { key, ar: r }));
  }, [key]);
  return { ar, measure };
}

/**
 * Whether a picture is shown whole inside its frame. A render's frame has the render's dimensions: footage of another
 * shape sits whole inside it, on black, as the Editor showed it, unless the render filled its frame (then it is cut
 * to it, as it was). `key` and `measure` as above.
 */
export function useWhole(key: string | undefined, frame: number, fill?: boolean) {
  const { ar, measure } = useTrueShape(key, frame);
  return { whole: !fill && Math.abs(ar / frame - 1) > 0.04, measure };
}

/** The picture of a render, for a frame that has the render's dimensions. */
export function RenderPic({ v, aspect }: { v: Pick<Version, 'poster' | 'fill'>; aspect: Aspect }) {
  const f = useWhole(v.poster, arOf(aspect), v.fill);
  return <img className={f.whole ? 'is-whole' : undefined} src={v.poster} alt="" loading="lazy" draggable={false} onLoad={f.measure} />;
}

/** the nearest familiar name for a shape (a 420×560 still reads as 3:4), for the viewer's details */
const NAMED: [number, string][] = [[1, '1:1'], [4 / 5, '4:5'], [3 / 4, '3:4'], [2 / 3, '2:3'], [9 / 16, '9:16'], [5 / 4, '5:4'], [4 / 3, '4:3'], [3 / 2, '3:2'], [16 / 9, '16:9'], [21 / 9, '21:9']];
export const shapeName = (ar: number): string =>
  NAMED.reduce((best, x) => (Math.abs(Math.log(x[0] / ar)) < Math.abs(Math.log(best[0] / ar)) ? x : best))[1];
/** the closest of the app's own shapes, for icons that only know those */
export const shapeIcon = (ar: number): Aspect => (ar < 0.9 ? '9:16' : ar > 1.12 ? '16:9' : '1:1');

/** the custom property the fitted box reads */
export const arStyle = (ar: number): CSSProperties => ({ '--ar': String(Math.round(ar * 10000) / 10000) }) as CSSProperties;

/** columns for a media panel tile grid, read by .md-grid */
export const colsStyle = (cols: number, extra?: Record<string, string>): CSSProperties => ({ '--md-cols': String(cols), ...extra }) as CSSProperties;

/** A drawn waveform across a square tile's lower third (drawn, not decoded: it only has to look like the sound). */
export function SoundWave({ seed, kind }: { seed: string; kind: ConKind | 'sound' }) {
  const bars = useMemo(() => waveBars(seed, 26, kind), [seed, kind]);
  return (
    <svg className="md-wv" viewBox="0 0 78 20" preserveAspectRatio="none" aria-hidden="true">
      {bars.map((v, i) => <rect key={i} x={i * 3 + 0.6} width={1.8} y={10 - v * 9.5} height={v * 19} rx={0.9} />)}
    </svg>
  );
}
