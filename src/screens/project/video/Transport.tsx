/* Transport under the player: play, time, scrubber, sound, full screen. As wide as the work, up to 720px.
   For the people who cut, one more control sits before the sound: Timeline. While the timeline is open the strip
   is the scrubber, so the scrubber's place is given to what the timeline offers for the thing picked on it.
   On a phone it is one thumb-sized row: play, time, scrubber, length, full screen (sound is on the frame when off).
   While drawing, the same row becomes the drawing bar, so the tools never cover the frame. */
import { memo, type ReactNode } from 'react';
import { fmtTime } from '@/data/store';
import type { Note } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { Scrubber } from './Scrubber';

export const RATES = [0.5, 1, 1.5, 2];

export function Transport({ width, compact, playing, time, duration, notes, selectedId, rate, muted, fullscreen, onToggle, onSeek, onSelectNote, onRate, onMute, onFullscreen, extra, mid, preview }: {
  width: number;
  compact: boolean;
  playing: boolean;
  time: number;
  duration: number;
  notes: Note[];
  selectedId: string | null;
  rate: number;
  muted: boolean;
  fullscreen: boolean;
  onToggle: () => void;
  onSeek: (t: number) => void;
  onSelectNote: (id: string) => void;
  onRate: (r: number) => void;
  onMute: () => void;
  onFullscreen: () => void;
  /** desktop: what sits right after the scrubber (the Timeline button) */
  extra?: ReactNode;
  /** desktop: stands in for the scrubber (the timeline is open and is the scrubber) */
  mid?: ReactNode;
  /** how it is watched: a platform's overlay, the quality (Preview.tsx) */
  preview?: ReactNode;
}) {
  const playBtn = (
    <button type="button" className="ib vv-play" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'} title={compact ? undefined : playing ? 'Pause  Space' : 'Play  Space'}>
      <Icon name={playing ? 'pause' : 'play'} />
    </button>
  );
  // data-keep: these change how you watch, not where; an open note card stays open through them
  const fsBtn = (
    <button type="button" className="ib" data-keep onClick={onFullscreen} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'} title={compact ? undefined : fullscreen ? 'Exit full screen  F' : 'Full screen  F'}>
      <Icon name="fullscreen" />
    </button>
  );
  const scrubber = <Scrubber time={time} duration={duration} notes={notes} selectedId={selectedId} onSeek={onSeek} onSelectNote={onSelectNote} />;

  if (compact) {
    return (
      <div className="vv-transport m" role="group" aria-label="Playback">
        {playBtn}
        <span className="vv-time-m mono" aria-hidden="true">{fmtTime(time)}</span>
        {scrubber}
        <span className="vv-time-m end mono" aria-hidden="true">{fmtTime(duration)}</span>
        {preview}
        {fsBtn}
      </div>
    );
  }

  return (
    <div className="vv-transport" style={{ width: `min(100%, ${Math.round(width)}px)` }} role="group" aria-label="Playback">
      {playBtn}
      <span className="vv-time mono" aria-hidden="true">
        <span className="vv-time-now">{fmtTime(time)}</span>
        <span className="vv-time-dur">
          <span className="vv-time-sep">/</span>
          <span>{fmtTime(duration)}</span>
        </span>
      </span>
      {mid ?? scrubber}
      {extra}
      <button type="button" className="ib" data-keep onClick={onMute} aria-label={muted ? 'Turn sound on' : 'Mute'} title={muted ? 'Sound on  M' : 'Mute  M'}>
        <Icon name={muted ? 'mute' : 'volume'} />
      </button>
      {preview}
      {fsBtn}
    </div>
  );
}

/** Replaces the transport while drawing: where the drawing goes, Undo, Clear and Done. */
export const DrawBar = memo(function DrawBar({ width, compact, t, strokes, onUndo, onClear, onDone }: {
  width: number;
  compact: boolean;
  t: number;
  strokes: number;
  onUndo: () => void;
  onClear: () => void;
  onDone: () => void;
}) {
  return (
    <div className={`vv-drawbar${compact ? ' m' : ''}`} style={compact ? undefined : { width: `min(100%, ${Math.round(width)}px)` }} role="toolbar" aria-label="Drawing">
      <span className="vv-drawbar-l">
        <span className="vv-drawbar-ic" aria-hidden="true"><Icon name="draw" size={15} /></span>
        <span className="ellipsis">{compact ? 'Drawing at' : 'Drawing on the frame at'}</span>
        <span className="tc">{fmtTime(t)}</span>
      </span>
      <span className="spacer" />
      <button type="button" className="btn ghost sm" onClick={onUndo} disabled={!strokes} title={compact ? undefined : 'Undo the last stroke  ⌫'}>
        <Icon name="undo" />Undo
      </button>
      {!compact ? (
        <button type="button" className="btn ghost sm" onClick={onClear} disabled={!strokes}>Clear</button>
      ) : null}
      <button type="button" className="btn ink sm vv-drawbar-done" onClick={onDone} title={compact ? undefined : 'Done drawing  Esc'}>Done</button>
    </div>
  );
});
