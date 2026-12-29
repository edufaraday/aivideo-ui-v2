/* Home's stage (prefix hm-). A greeting and the one field, in the middle of a quiet room. Nothing else is up here:
   the room's light, your name, and the Line. The five ideas Home used to ask out loud are now the field's own
   placeholder, turning over while it is empty and at rest. */
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { sel, useAppState } from '@/data/store';
import { Composer } from './Composer';
import { INTENTS } from './intents';

const TURN = 6000;

function greeting(d = new Date()): string {
  const h = d.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function Stage({ composerRef }: { composerRef: RefObject<HTMLTextAreaElement | null> }) {
  const s = useAppState();
  const me = sel.me(s);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const intent = INTENTS[index];

  // an idea every few seconds, unless a menu of the field is open
  useEffect(() => {
    if (busy) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % INTENTS.length), TURN);
    return () => window.clearInterval(id);
  }, [busy]);
  const step = useCallback((dir: 1 | -1) => setIndex((i) => (i + dir + INTENTS.length) % INTENTS.length), []);

  return (
    <header className="hm-stage">
      <div className="hm-center">
        <h1 className="hm-ask">
          <span className="hm-lead">{greeting()},</span>{' '}
          <span className="hm-say">{s.viewer.role === 'guest' || !me.short ? 'welcome' : me.short}.</span>
        </h1>
        <Composer intent={intent} inputRef={composerRef} onBusy={setBusy} onStep={step} />
      </div>
    </header>
  );
}
