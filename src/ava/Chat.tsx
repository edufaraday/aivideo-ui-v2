/* The project's chat: one conversation for the people on the project and AVA. It reads like the Notes beside it
   (a face, a name, when, then the words; no bubbles), a little warmer: everyone on the project is in it, @ speaks
   to one of them, and anything else is for AVA, who answers in the same thread with what it did.
   On a computer it is a face of the project's side panel (shell/SidePanel.tsx); on a phone, a sheet (AvaPanel.tsx).
   One thread per project, one for everything else. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type WheelEvent } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { Person, State } from '@/data/types';
import { navigate, useLocation } from '@/app/router';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { avaSend, avaStop, readModel, settleOrphans, starters, threadKeyFor, useRunning, type AvaModel } from './engine';
import { Thread } from './Thread';
import { Composer } from './Composer';
import { ArrowDownGlyph } from './glyphs';
import './ava.css';

const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/** The people a message can be for: everyone on the project but you (Claude works through its own door). */
export function chatPeople(s: State, projectId?: string): Person[] {
  const p = projectId ? sel.project(s, projectId) : undefined;
  if (!p) return [];
  const studio = s.viewer.role === 'studio';
  return p.members
    .filter((id) => id !== s.viewer.personId && id !== 'claude' && id !== 'ava')
    .map((id) => sel.person(s, id))
    // a client's thread is their own team's; the studio's holds the studio
    .filter((x) => (studio ? x.org === 'studio' : x.org === sel.me(s).org));
}

/** who a message names with @ (AVA counts: "@AVA" asks it by name) */
function namedIn(text: string, people: Person[]): { people: Person[]; ava: boolean } {
  const has = (name: string) => {
    const safe = name.replace(/[^\p{L}\p{N} ]/gu, '');
    return new RegExp('(^|\\s)@' + safe + '(?![\\w-])', 'i').test(text);
  };
  return { people: people.filter((x) => has(x.short)), ava: has('AVA') };
}

export function Chat({ projectId, autoFocus = false, go = navigate }: {
  projectId?: string;
  autoFocus?: boolean;
  /** how the chat leaves for another place (a phone closes its sheet first) */
  go?: (to: string) => void;
}) {
  const s = useAppState();
  const { query } = useLocation();
  const project = projectId ? sel.project(s, projectId) : undefined;
  const thread = threadKeyFor(s, projectId);
  const msgs = sel.avaThread(s, thread);
  const busy = useRunning(thread);
  const studio = s.viewer.role === 'studio';
  const people = chatPeople(s, projectId);

  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const busyRef = useRef(busy);
  /** follow new content while the person is at the bottom; stop following once they scroll up */
  const stick = useRef(true);
  /** a finger is on the thread: never move it under them */
  const touching = useRef(false);
  const [fresh, setFreshState] = useState(false);
  const freshRef = useRef(false);
  const setFresh = useCallback((v: boolean) => {
    if (freshRef.current === v) return;
    freshRef.current = v;
    setFreshState(v);
  }, []);

  useEffect(() => { busyRef.current = busy; }, [busy]);
  // a reply cut off by a reload has no run behind it any more
  useEffect(() => { settleOrphans(); }, []);

  /* ---------- scrolling: stay at the bottom unless the person scrolled up ---------- */
  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
  }, []);
  useLayoutEffect(() => { stick.current = true; setFresh(false); toBottom(); }, [thread, toBottom, setFresh]);

  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!el || !inner || typeof ResizeObserver === 'undefined') return;
    let lastH = -1;
    const ro = new ResizeObserver((entries) => {
      let grew = false;
      for (const e of entries) {
        if (e.target !== inner) continue;
        const h = e.contentRect.height;
        grew = lastH >= 0 && h > lastH + 1;
        lastH = h;
      }
      if (stick.current && !touching.current) el.scrollTop = el.scrollHeight;
      else if (!stick.current && grew && busyRef.current) setFresh(true);
    });
    ro.observe(inner);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setFresh]);

  const last = msgs[msgs.length - 1];
  const sig = `${thread}|${msgs.length}|${last?.id ?? ''}|${last?.text.length ?? 0}|${last?.steps?.length ?? 0}|${last?.link ? 1 : 0}`;
  useEffect(() => { if (!stick.current) setFresh(true); }, [sig, setFresh]);

  /** only a move up (the person reading back) stops the follow */
  const lastTop = useRef(0);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const top = el.scrollTop;
    const atBottom = el.scrollHeight - top - el.clientHeight < 48;
    if (atBottom) { stick.current = true; setFresh(false); }
    else if (top < lastTop.current - 1) stick.current = false;
    lastTop.current = top;
  };
  const onWheel = (e: WheelEvent) => {
    const el = scroller.current;
    if (e.deltaY < 0 && el && el.scrollHeight > el.clientHeight + 1) stick.current = false;
  };
  const onTouchStart = () => { touching.current = true; };
  const onTouchEnd = () => { touching.current = false; onScroll(); };
  const jump = () => { stick.current = true; setFresh(false); toBottom(!busy); };

  /* ---------- saying something ---------- */
  const tq = Number(query.get('t'));
  const t = Number.isFinite(tq) && tq > 0 ? tq : undefined;
  const send = useCallback((text: string, model: AvaModel = readModel()) => {
    stick.current = true;
    setFresh(false);
    const st = getState();
    const named = namedIn(text, chatPeople(st, projectId));
    // a message for a teammate is theirs to answer: AVA stays out of it unless it is named too
    if (named.people.length && !named.ava) {
      actions.avaPush(thread, { role: 'user', authorId: st.viewer.personId, text: text.trim() });
      return;
    }
    avaSend(thread, text, { model, t });
  }, [thread, t, projectId, setFresh]);

  return (
    <div className="chat">
      <div className="av-body">
        <div ref={scroller} className="av-scroll" onScroll={onScroll} onWheel={onWheel} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
          <div ref={content} className="av-content">
            {msgs.length ? (
              <Thread msgs={msgs} projectId={project?.id} busy={busy} studio={studio} names={[...people.map((x) => x.short), sel.me(s).short]} onSend={send} go={go} />
            ) : (
              <Empty thread={thread} people={people} where={project?.title} onSend={send} />
            )}
          </div>
        </div>
        {fresh ? (
          <button type="button" className="av-new" onClick={jump} aria-label="Jump to the newest message">
            <ArrowDownGlyph />New
          </button>
        ) : null}
      </div>
      <footer className="av-foot">
        <Composer
          key={thread}
          thread={thread}
          projectId={project?.id}
          people={people}
          busy={busy}
          autoFocus={autoFocus}
          onSend={send}
          onStop={() => avaStop(thread)}
          go={go}
        />
      </footer>
    </div>
  );
}

/* ---------- nothing said yet: who is here, and three things to say ---------- */
function Empty({ thread, people, where, onSend }: { thread: string; people: Person[]; where?: string; onSend: (text: string) => void }) {
  const s = useAppState();
  const sugs = starters(s, thread).slice(0, 3);
  const names = people.slice(0, 2).map((x) => x.short);
  const who = !people.length ? 'AVA is here' : people.length === 1 ? `${names[0]} and AVA are here` : people.length === 2 ? `${names[0]}, ${names[1]} and AVA are here` : `${names[0]}, ${names[1]}, ${people.length - 2} more and AVA are here`;
  return (
    <div className="chat-empty">
      <div className="chat-faces" aria-hidden="true">
        {people.slice(0, 3).map((x) => <Avatar key={x.id} person={x} size="md" />)}
        <span className="chat-face-ava"><AvaGlyph size={16} /></span>
      </div>
      <p className="chat-empty-t">{where ? <>This is where <b>{where}</b> gets talked about.</> : 'Ask anything about your projects.'}</p>
      <p className="chat-empty-p">{who}. Write @ to speak to someone; anything else, AVA picks up.</p>
      {sugs.length ? (
        <div className="chat-sugs">
          {sugs.map((x) => <button key={x} type="button" className="av-sug" onClick={() => onSend(x)}>{x}</button>)}
        </div>
      ) : null}
    </div>
  );
}
