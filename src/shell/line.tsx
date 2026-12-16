/* The Line has one field and, while a video is on screen, two people it can speak to: the team (a note at the
   playhead) or AVA. This is the little state they share, and the switch both fields carry at their left end.
   Everywhere else the Line only speaks to AVA and there is no switch. */
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';

export type LineVoice = 'note' | 'ava';

let state: { voice: LineVoice; noteHost: boolean } = { voice: 'ava', noteHost: false };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const line = {
  get: () => state,
  /** who the Line speaks to while a video is on screen */
  setVoice(voice: LineVoice) { if (state.voice !== voice) { state = { ...state, voice }; emit(); } },
  /** the watch view is on screen (it owns the note field) */
  setNoteHost(noteHost: boolean) { if (state.noteHost !== noteHost) { state = { ...state, noteHost }; emit(); } },
};

export function useLine() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, line.get);
}

/** Two small marks at the left end of the Line: a note for the team, or AVA. */
export function LineSwitch({ onPick }: { onPick?: (v: LineVoice) => void }) {
  const { voice } = useLine();
  // the caret follows the choice, so the next key is a word and never a shortcut of the player
  const pick = (v: LineVoice) => {
    // the other field is put on screen before this click returns, so the caret is in it at once
    flushSync(() => { line.setVoice(v); onPick?.(v); });
    const field = () => document.querySelector<HTMLTextAreaElement>(v === 'note' ? '.vv-line textarea.vv-comp-ta' : '.av-dock.ln textarea.av-ta');
    field()?.focus({ preventScroll: true });
    requestAnimationFrame(() => { if (document.activeElement !== field()) field()?.focus({ preventScroll: true }); });
  };
  return (
    <div className="ln-switch" role="radiogroup" aria-label="Who this is for">
      <button type="button" role="radio" aria-checked={voice === 'note'} onClick={() => pick('note')} title="A note for the team, at this moment" aria-label="A note for the team">
        <Icon name="note" size={16} />
      </button>
      <button type="button" role="radio" aria-checked={voice === 'ava'} className="ln-switch-ava" onClick={() => pick('ava')} title="Ask AVA" aria-label="Ask AVA">
        <AvaGlyph size={16} />
      </button>
    </div>
  );
}
