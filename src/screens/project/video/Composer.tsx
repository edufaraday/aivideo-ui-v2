/* The one composer. It follows the playhead until you start typing, then pauses and holds that moment
   (Frame.io behaviour). Draw on the frame, choose who sees it, Add note.
   On a phone it is one line ("Note at 0:42…", draw, send) that opens when you tap it; a client with nothing open
   on this version also gets Approve right above it, where the thumb already is. */
import { memo, useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type MutableRefObject } from 'react';
import { flushSync } from 'react-dom';
import { actions, fmtTime } from '@/data/store';
import type { Person, Stroke } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';

export type Visibility = 'everyone' | 'studio';

/** Buttons inside the composer keep the keyboard up (and the layout still) when tapped. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export const Composer = memo(function Composer({
  me, time, frozenT, onFreeze, onUnfreeze, onSeek, drawMode, onToggleDraw, strokes, onClearStrokes, full,
  needsName, onPost, focusRef, onHasText, compact, onComposing, approve, nameOpen, onNameOpen,
}: {
  me: Person;
  /** the playhead, in whole seconds (the composer only shows seconds) */
  time: number;
  frozenT: number | null;
  onFreeze: () => void;
  onUnfreeze: () => void;
  onSeek: (t: number) => void;
  drawMode: boolean;
  onToggleDraw: () => void;
  strokes: Stroke[];
  onClearStrokes: () => void;
  /** studio in the app: can choose who sees the note */
  full: boolean;
  needsName: boolean;
  onPost: (body: string, visibility: Visibility) => void;
  focusRef: MutableRefObject<HTMLElement | null>;
  /** tells the view whether there's text, so stopping a drawing doesn't drop the held moment */
  onHasText: (has: boolean) => void;
  /** phone layout */
  compact: boolean;
  /** phones: the composer is focused or holds a draft, so the view makes room for it under the player */
  onComposing: (on: boolean) => void;
  /** phones, clients with no open notes on the version under review */
  approve: { n: number; run: () => void } | null;
  /** phones, guests: the name card is open (otherwise a one-line invitation) */
  nameOpen: boolean;
  onNameOpen: (open: boolean) => void;
}) {
  const [body, setBody] = useState('');
  const [vis, setVis] = useState<Visibility>('everyone');
  // phones: opened by focusing the field; stays open while focus is in the composer or one of its menus, or
  // while there's a draft, so the row under the field never vanishes under a finger
  const [expanded, setExpanded] = useState(false);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const blurTimer = useRef(0);
  const bodyRef = useRef(body);
  bodyRef.current = body;
  const setTa = useCallback((el: HTMLTextAreaElement | null) => { taRef.current = el; focusRef.current = el; }, [focusRef]);
  const shownT = frozenT ?? time;
  const canPost = body.trim().length > 0;
  const composing = expanded || canPost;

  useLayoutEffect(() => () => window.clearTimeout(blurTimer.current), []);
  const onFocus = () => { window.clearTimeout(blurTimer.current); setExpanded(true); };
  const onBlur = () => {
    window.clearTimeout(blurTimer.current);
    blurTimer.current = window.setTimeout(() => {
      const a = document.activeElement;
      if (a && (formRef.current?.contains(a) || a.closest('.menu'))) return;
      if (!bodyRef.current.trim()) setExpanded(false);
    }, 0);
  };

  // grow with the text, up to a point
  useLayoutEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, compact ? 132 : 168)}px`;
  }, [body, compact, needsName]);

  // phones make room for the composer while it's in use
  const lastComposing = useRef(false);
  useLayoutEffect(() => {
    const on = compact && composing && !needsName;
    if (on === lastComposing.current) return;
    lastComposing.current = on;
    onComposing(on);
  }, [compact, composing, needsName, onComposing]);
  useLayoutEffect(() => () => { if (lastComposing.current) { lastComposing.current = false; onComposing(false); } }, [onComposing]);

  if (needsName) return <GuestName focusRef={focusRef} compact={compact} open={nameOpen} onOpen={onNameOpen} />;

  const change = (val: string) => {
    if (frozenT === null && val.trim()) onFreeze();
    else if (frozenT !== null && !val.trim() && !strokes.length && !drawMode) onUnfreeze();
    onHasText(!!val.trim());
    setBody(val);
  };

  const submit = () => {
    if (!canPost) return;
    onPost(body.trim(), full ? vis : 'everyone');
    onHasText(false);
    setBody('');
    if (compact) { setExpanded(false); taRef.current?.blur(); } // the note is in; put the keyboard away and show it in the list
  };

  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // on a computer the note is one line that sends like a message: Enter adds it, Shift Enter breaks the line
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey || (!compact && !e.shiftKey))) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      if (drawMode) onToggleDraw(); // stop drawing, keep typing
      else e.currentTarget.blur();
    }
  };

  const label = vis === 'studio' ? 'Studio only' : 'Anyone';
  // choosing who sees it goes back to the words (the menu took focus; without this a phone's composer would stay
  // opened with nothing focused until the field was tapped and left again)
  const pickVis = (x: Visibility) => { setVis(x); taRef.current?.focus({ preventScroll: true }); };
  const visMenu = full ? (
    <Menu
      placement="top"
      width={220}
      items={[
        { header: 'Who sees this comment' },
        { label: 'Anyone can see it', icon: 'globe', checked: vis === 'everyone', onSelect: () => pickVis('everyone') },
        { label: 'Studio only', icon: 'lock', checked: vis === 'studio', onSelect: () => pickVis('studio') },
      ]}
      trigger={(t) => (
        <button type="button" className={`btn ghost xs vv-vis${vis === 'studio' ? ' studio' : ''}`} {...t} onMouseDown={compact ? keepFocus : undefined} aria-label={`Who sees this comment: ${label}`}>
          <Icon name={vis === 'studio' ? 'lock' : 'globe'} />
          <span className="vv-vis-l">{label}</span>
          <Icon name="chevronDown" size={12} />
        </button>
      )}
    />
  ) : null;

  const timeChip = (
    <span className={`vv-comp-tc${frozenT !== null ? ' held' : ''}`}>
      <button type="button" className="tc" onMouseDown={compact ? keepFocus : undefined} onClick={() => onSeek(shownT)} title={compact ? undefined : frozenT !== null ? 'Held at this moment. Click to go there' : 'Follows the playhead'} aria-label={frozenT !== null ? `Held at ${fmtTime(shownT)}. Go there` : `Comment time ${fmtTime(shownT)}, follows the playhead`}>
        {fmtTime(shownT)}
      </button>
      {frozenT !== null ? (
        <button type="button" className="vv-x" onMouseDown={compact ? keepFocus : undefined} onClick={onUnfreeze} aria-label="Follow the playhead again" title={compact ? undefined : 'Follow the playhead again'}>
          <Icon name="close" size={12} />
        </button>
      ) : null}
    </span>
  );

  const strokeChip = strokes.length ? (
    <span className="vv-comp-strokes">
      <Icon name="draw" size={13} />
      <span className="mono" aria-label={`${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'}`}>{strokes.length}</span>
      <button type="button" className="vv-x" onMouseDown={compact ? keepFocus : undefined} onClick={onClearStrokes} aria-label="Clear the drawing" title={compact ? undefined : 'Clear the drawing'}><Icon name="close" size={12} /></button>
    </span>
  ) : null;

  /* ---------- phone ---------- */
  if (compact) {
    const open = composing || strokes.length > 0 || drawMode;
    return (
      <form ref={formRef} className={`vv-comp m${open ? ' open' : ''}`} aria-label="Add a comment" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {approve && !open ? (
          <button type="button" className="btn pri lg vv-approve" onClick={approve.run}>
            <Icon name="check" />Approve v{approve.n}
          </button>
        ) : null}
        <div className="vv-comp-line">
          <textarea
            ref={setTa}
            className="textarea vv-comp-ta"
            rows={1}
            value={body}
            onChange={(e) => change(e.target.value)}
            onKeyDown={key}
            onFocus={onFocus}
            onBlur={onBlur}
            placeholder={`Comment at ${fmtTime(shownT)}…`}
            aria-label={`Comment at ${fmtTime(shownT)}`}
          />
          <button
            type="button"
            className="ib vv-comp-pen"
            aria-pressed={drawMode}
            onMouseDown={keepFocus}
            onClick={() => { taRef.current?.blur(); onToggleDraw(); }}
            aria-label={drawMode ? 'Stop drawing' : 'Draw on the frame'}
          >
            <Icon name="draw" />
          </button>
          <button type="submit" className="ib vv-send" disabled={!canPost} onMouseDown={keepFocus} aria-label="Add comment">
            <Icon name="arrowUp" />
          </button>
        </div>
        {open ? (
          <div className="vv-comp-row">
            {timeChip}
            {strokeChip}
            {visMenu}
            {!canPost && strokes.length ? <span className="vv-comp-hint">Add a few words to post it</span> : null}
          </div>
        ) : null}
      </form>
    );
  }

  /* ---------- desktop ---------- */
  return (
    <form className="vv-comp" aria-label="Add a comment" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="vv-comp-in">
        <Avatar person={me} size="sm" />
        <textarea
          ref={setTa}
          className="textarea vv-comp-ta"
          rows={1}
          value={body}
          onChange={(e) => change(e.target.value)}
          onKeyDown={key}
          placeholder={`Comment at ${fmtTime(shownT)}…`}
          aria-label="Comment for this moment. Enter adds it"
        />
      </div>
      <div className="vv-comp-row">
        {timeChip}
        <span className="vv-comp-draw">
          <button
            type="button"
            className="ib sm"
            aria-pressed={drawMode}
            onClick={onToggleDraw}
            aria-label={drawMode ? 'Stop drawing' : 'Draw on the frame'}
            title={drawMode ? 'Stop drawing  Esc' : 'Draw on the frame  D'}
          >
            <Icon name="draw" />
          </button>
          {strokeChip}
        </span>
        {visMenu}
        <span className="spacer" />
        <button type="submit" className="btn pri sm vv-comp-add" disabled={!canPost} title="Add comment  Enter" aria-label="Add comment"><span>Add comment</span><Icon name="arrowUp" /></button>
      </div>
    </form>
  );
});

/** Guests name themselves once, so the studio knows who's talking. On a phone it's a friendly card at the bottom
    that can wait: "Not now" folds it into one line, and replying or drawing opens it again. */
function GuestName({ focusRef, compact, open, onOpen }: { focusRef: MutableRefObject<HTMLElement | null>; compact: boolean; open: boolean; onOpen: (open: boolean) => void }) {
  const [name, setName] = useState('');
  const save = () => {
    const n = name.trim();
    if (!n) return;
    // the note field takes this one's place before the key is released, with the caret in it: the next thing
    // typed is the note, never a shortcut of the player
    flushSync(() => actions.setGuestName(n));
    if (!compact) focusRef.current?.focus({ preventScroll: true });
    toast(`Thanks, ${n.split(/\s+/)[0]}. Your comments will carry your name.`);
  };

  if (compact && !open) {
    return (
      <div className="vv-comp m">
        <button type="button" className="vv-guest-pill" onClick={() => onOpen(true)}>
          <Icon name="note" />
          <span className="ellipsis">Add your name to leave comments</span>
          <Icon name="chevronUp" size={16} />
        </button>
      </div>
    );
  }

  if (compact) {
    return (
      <form className="vv-comp vv-guest m" aria-label="Your name" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="vv-guest-h">
          <label className="vv-guest-t" htmlFor="vv-guest-name">What’s your name?</label>
          <button type="button" className="btn ghost sm vv-guest-later" onClick={() => onOpen(false)}>Not now</button>
        </div>
        <p className="vv-guest-sub" id="vv-guest-sub">It goes next to your comments, so the studio knows who said what.</p>
        <div className="vv-guest-row">
          <input
            id="vv-guest-name"
            ref={(el) => { focusRef.current = el; }}
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onOpen(false); } }}
            placeholder="First and last name"
            autoComplete="name"
            enterKeyHint="done"
            maxLength={60}
            aria-describedby="vv-guest-sub"
          />
          <button type="submit" className="btn ink" disabled={!name.trim()}>Continue</button>
        </div>
      </form>
    );
  }

  return (
    <form className="vv-comp vv-guest" aria-label="Your name" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="vv-guest-l" htmlFor="vv-guest-name">Your name, so the studio knows who’s talking</label>
      <div className="vv-guest-row">
        <input
          id="vv-guest-name"
          ref={(el) => { focusRef.current = el; }}
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="First and last name"
          autoComplete="name"
          maxLength={60}
        />
        <button type="submit" className="btn ink sm" disabled={!name.trim()}>Continue</button>
      </div>
    </form>
  );
}
