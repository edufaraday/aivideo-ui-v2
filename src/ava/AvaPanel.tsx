/* AVA, the in-app copilot. A dock on the right of every screen (⌘J, the sidebar, the project top bar, the AVA tab
   on phones); on phones it is a full-screen sheet that slides up and drags down to close.
   The dock talks to AVA about where you are: one thread per project, one for everything else. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { navigate, useLocation } from '@/app/router';
import { Icon, type IconName } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { toast } from '@/ui/toast';
import { avaNewChat, avaRestore, avaSend, avaStop, projectIdFromPath, readModel, settleOrphans, starters, threadKeyFor, useRunning, type AvaModel } from './engine';
import { Thread } from './Thread';
import { Composer } from './Composer';
import { ArrowDownGlyph, ComposeGlyph } from './glyphs';
import './ava.css';

const PHONE = '(max-width: 760px)';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => { try { return window.matchMedia(PHONE).matches; } catch { return false; } });
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

export function AvaPanel() {
  const s = useAppState();
  const { path, query } = useLocation();
  const phone = usePhone();
  const open = s.avaOpen;

  const pid = projectIdFromPath(path);
  const project = pid ? sel.project(s, pid) : undefined;
  const thread = threadKeyFor(s, pid);
  const msgs = sel.avaThread(s, thread);
  const busy = useRunning(thread);
  const studio = s.viewer.role === 'studio';
  const where = project?.title ?? 'All projects';
  const trayOn = s.tray.length > 0 && s.viewer.role !== 'guest';

  const dock = useRef<HTMLElement>(null);
  const head = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const phoneRef = useRef(phone);
  const busyRef = useRef(busy);
  /** follow new content while the person is at the bottom; stop following once they scroll up */
  const stick = useRef(true);
  /** a finger is on the thread: never move it under them */
  const touching = useRef(false);
  const [fresh, setFreshState] = useState(false);
  const freshRef = useRef(false);
  /** the "New" pill; scroll events call this often, so it only re-renders when the answer changes */
  const setFresh = useCallback((v: boolean) => {
    if (freshRef.current === v) return;
    freshRef.current = v;
    setFreshState(v);
  }, []);
  /** the composer takes focus when the dock opens (not on phones, where that would pop the keyboard) */
  const [firstFocus, setFirstFocus] = useState(true);

  useEffect(() => { phoneRef.current = phone; }, [phone]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { setFirstFocus(false); }, []);
  // a reply cut off by a reload has no run behind it any more
  useEffect(() => { settleOrphans(); }, []);

  /* ---------- closing (slides down on phones) ---------- */
  const leaveTimer = useRef(0);
  const closeDock = useCallback((then?: () => void) => {
    const el = dock.current;
    const done = () => { actions.avaToggle(false); then?.(); };
    if (!phoneRef.current || !el || reduced()) { done(); return; }
    if (leaveTimer.current) return;
    el.style.transition = 'transform 220ms cubic-bezier(.25, .1, .25, 1)';
    el.style.transform = 'translateY(100%)';
    leaveTimer.current = window.setTimeout(() => { leaveTimer.current = 0; done(); }, 220);
  }, []);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  // give focus back to whatever opened the dock (the AVA button, usually)
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = dock.current;
    return () => {
      if (el && el.contains(document.activeElement) && before && before !== document.body && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);

  /* ---------- scrolling: stay at the bottom unless the person scrolled up ---------- */
  const toBottom = useCallback((smooth = false) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
  }, []);

  // another project, or a new chat: start at the bottom
  useLayoutEffect(() => { stick.current = true; setFresh(false); toBottom(); }, [thread, open, toBottom, setFresh]);

  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!open || !el || !inner || typeof ResizeObserver === 'undefined') return;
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
  }, [open, setFresh]);

  // something new landed while the person was reading further up
  const last = msgs[msgs.length - 1];
  const sig = `${thread}|${msgs.length}|${last?.id ?? ''}|${last?.text.length ?? 0}|${last?.steps?.length ?? 0}|${last?.link ? 1 : 0}`;
  useEffect(() => { if (!stick.current) setFresh(true); }, [sig, setFresh]);

  /** where the thread last was: only a move up (the person reading back) stops the follow. A scroll event that
      lands after new content grew the thread, but before the follow caught up, must not count as "scrolled up". */
  const lastTop = useRef(0);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const top = el.scrollTop;
    const atBottom = el.scrollHeight - top - el.clientHeight < 48;
    if (atBottom) { stick.current = true; setFresh(false); }
    else if (top < lastTop.current - 1) stick.current = false;
    lastTop.current = top;
    head.current?.toggleAttribute('data-scrolled', top > 4);
  };

  // reading back while AVA is still writing: stop following at once, before the first scroll event
  const onWheel = (e: WheelEvent) => {
    const el = scroller.current;
    if (e.deltaY < 0 && el && el.scrollHeight > el.clientHeight + 1) stick.current = false;
  };
  const onTouchStart = () => { touching.current = true; };
  const onTouchEnd = () => { touching.current = false; onScroll(); };

  // a smooth jump would race text that is still arriving, so it only glides when AVA is done
  const jump = () => { stick.current = true; setFresh(false); toBottom(!busy); };

  /* ---------- phones: match the visible viewport so the composer stays above the keyboard ---------- */
  useEffect(() => {
    const el = dock.current;
    const vv = window.visualViewport;
    if (!phone || !open || !el || !vv) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      el.style.setProperty('--av-h', `${Math.round(vv.height)}px`);
      el.style.setProperty('--av-top', `${Math.round(vv.offsetTop)}px`);
      el.toggleAttribute('data-kb', window.innerHeight - vv.height > 120);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(apply); };
    apply();
    vv.addEventListener('resize', on);
    vv.addEventListener('scroll', on);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', on);
      vv.removeEventListener('scroll', on);
      el.style.removeProperty('--av-h');
      el.style.removeProperty('--av-top');
      el.style.transform = '';
      el.style.transition = '';
      el.removeAttribute('data-kb');
    };
  }, [phone, open]);

  /* ---------- phones: the sheet is a dialog, so focus moves into it (the sheet itself, so no keyboard pops up) ---------- */
  useEffect(() => {
    const el = dock.current;
    if (!phone || !open || !el || el.contains(document.activeElement)) return;
    el.focus({ preventScroll: true });
  }, [phone, open]);

  /* ---------- phones: drag the header down to close ---------- */
  const drag = useRef<{ id: number; y0: number; t0: number; dy: number } | null>(null);
  const dragRaf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(dragRaf.current), []);

  const onDragStart = (e: PointerEvent<HTMLElement>) => {
    if (!phoneRef.current || (e.target as HTMLElement).closest('button, a, input, textarea')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { id: e.pointerId, y0: e.clientY, t0: performance.now(), dy: 0 };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer already ended */ }
    if (dock.current) dock.current.style.transition = 'none';
  };
  const onDragMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    if (dragRaf.current) return;
    dragRaf.current = requestAnimationFrame(() => {
      dragRaf.current = 0;
      if (dock.current && drag.current) dock.current.style.transform = `translateY(${drag.current.dy}px)`;
    });
  };
  const onDragEnd = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    cancelAnimationFrame(dragRaf.current);
    dragRaf.current = 0;
    const el = dock.current;
    if (!el) return;
    const speed = d.dy / Math.max(1, performance.now() - d.t0);
    if (d.dy > 120 || (d.dy > 36 && speed > 0.5)) { closeDock(); return; }
    el.style.transition = 'transform 200ms cubic-bezier(.25, .1, .25, 1)';
    el.style.transform = '';
  };

  /* ---------- keys: Esc closes; on phones the sheet keeps Tab inside ---------- */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closeDock(); return; }
    if (e.key !== 'Tab' || !phoneRef.current || !dock.current) return;
    const items = [...dock.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const lastItem = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastItem.focus(); }
    else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); first.focus(); }
  };

  /* ---------- talking to AVA ---------- */
  const tq = Number(query.get('t'));
  const t = Number.isFinite(tq) && tq > 0 ? tq : undefined;
  const send = useCallback((text: string, model: AvaModel = readModel()) => {
    stick.current = true;
    setFresh(false);
    avaSend(thread, text, { model, t });
  }, [thread, t, setFresh]);

  // on phones the sheet covers the page, so it gets out of the way before AVA takes you somewhere
  const go = useCallback((to: string) => {
    if (phoneRef.current) closeDock(() => navigate(to));
    else navigate(to);
  }, [closeDock]);

  const newChat = () => {
    if (!msgs.length) return;
    const old = avaNewChat(thread);
    toast('Started a new chat', { action: { label: 'Undo', run: () => { avaRestore(thread, old); } } });
  };

  if (!open) return null;

  return (
    <aside
      ref={dock}
      className={`ava-dock av-dock${trayOn ? ' av-tray' : ''}`}
      aria-label="AVA, your copilot"
      role={phone ? 'dialog' : undefined}
      aria-modal={phone ? true : undefined}
      tabIndex={phone ? -1 : undefined}
      onKeyDown={onKeyDown}
    >
      <div className="av-in">
        <header
          ref={head}
          className="av-head"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          onLostPointerCapture={onDragEnd}
        >
          <span className="av-grab" aria-hidden="true" />
          <div className="av-brand">
            <AvaGlyph size={18} />
            <h2 className="av-word">AVA</h2>
          </div>
          <p className="av-ctx" title={`AVA is working in ${where}`}>
            <span className="vh">Working in </span>
            {project ? <ProjectThumb project={project} /> : <span className="av-ctx-th av-ctx-ph" aria-hidden="true"><Icon name="layers" size={11} /></span>}
            <span className="ellipsis">{where}</span>
          </p>
          <span className="spacer" />
          <button type="button" className="ib sm" onClick={newChat} disabled={!msgs.length} aria-label="New chat" title="New chat">
            <ComposeGlyph />
          </button>
          <button type="button" className="ib sm" onClick={() => closeDock()} aria-label="Close AVA" title="Close  Esc">
            <Icon name="close" />
          </button>
        </header>

        <div className="av-body">
          <div ref={scroller} className="av-scroll" onScroll={onScroll} onWheel={onWheel} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
            <div ref={content} className="av-content">
              {msgs.length ? (
                <Thread msgs={msgs} projectId={project?.id} busy={busy} studio={studio} onSend={send} go={go} />
              ) : (
                <Empty thread={thread} client={!studio} where={project?.title} onSend={send} />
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
            busy={busy}
            autoFocus={firstFocus && !phone}
            onSend={send}
            onStop={() => avaStop(thread)}
            go={go}
          />
        </footer>
      </div>
    </aside>
  );
}

function ProjectThumb({ project }: { project: Project }) {
  return project.poster ? (
    <img className="av-ctx-th" src={project.poster} alt="" aria-hidden="true" loading="lazy" decoding="async" />
  ) : (
    <span className="av-ctx-th av-ctx-ph" aria-hidden="true"><Icon name="film" size={11} /></span>
  );
}

/* ---------- the empty dock: a calm hello, one line on what AVA does here, and four things to ask it ---------- */
type StarterCard = { icon: IconName; line: string; notes?: boolean };

// what each starter will do, in one quiet line; the card's title is the exact message it sends
const STARTER_CARDS: [RegExp, (m: RegExpMatchArray) => StarterCard][] = [
  [/^What needs me today/, () => ({ icon: 'inbox', line: 'Reviews, notes and choices waiting on you.' })],
  [/^Summarise the open notes/, () => ({ icon: 'note', line: 'Every open note, grouped and in a few lines.', notes: true })],
  [/^Summarise the notes on (.+)$/, (m) => ({ icon: 'note', line: `Every note on ${m[1]}, in a few lines.`, notes: true })],
  [/^Summarise the directions/, () => ({ icon: 'layers', line: 'Each direction in a sentence, side by side.' })],
  [/^What changed since v\d+/, () => ({ icon: 'compare', line: 'A short list of what is different in the new cut.' })],
  [/^What changed in (.+)\?$/, (m) => ({ icon: 'compare', line: `The latest cut of ${m[1]} against the one before.` })],
  [/^What happens when I approve/, () => ({ icon: 'checkCircle', line: 'What the studio does next, and what stays open.' })],
  [/^What happens when I choose/, () => ({ icon: 'checkCircle', line: 'How picking a direction moves the project on.' })],
  [/^Which directions are waiting/, () => ({ icon: 'flag', line: 'Directions the studio shared that still need a pick.' })],
  [/^Which direction do people like/, () => ({ icon: 'heart', line: 'The reactions on each direction, tallied.' })],
  [/^Which projects are waiting for review/, () => ({ icon: 'clock', line: 'Everything sent for review without an answer yet.' })],
  [/^Draft a note for the studio/, () => ({ icon: 'reply', line: 'AVA writes it; you read it before it goes.', notes: true })],
  [/^Draft a reply to (.+)$/, (m) => ({ icon: 'reply', line: `A reply to ${m[1]}'s note, ready for you to edit.`, notes: true })],
  [/^Generate 4 images/, () => ({ icon: 'image', line: 'Four stills in the Playground, from this concept.' })],
  [/^Generate 4 b-roll/, () => ({ icon: 'film', line: 'Four short clips in the Playground, ready to drop in.' })],
  [/^Find a voice/, () => ({ icon: 'voice', line: 'A few voices to listen to.' })],
  [/^Make the next version/, () => ({ icon: 'wand', line: 'AVA works through the open notes and cuts a new version.' })],
  [/^Send (?:.+ )?v(\d+) for review$/, (m) => ({ icon: 'send', line: `Sends v${m[1]} out for review.` })],
  [/^Start a .*ad for (.+)$/, (m) => ({ icon: 'sparkle', line: `A new project with a script and first shots for ${m[1]}.` })],
  [/^Start a /, () => ({ icon: 'sparkle', line: 'A new project with a script and first shots.' })],
];

function starterCard(text: string): StarterCard {
  for (const [re, make] of STARTER_CARDS) {
    const m = text.match(re);
    if (m) return make(m);
  }
  return { icon: 'sparkle', line: '' };
}

function Empty({ thread, client, where, onSend }: { thread: string; client: boolean; where?: string; onSend: (text: string) => void }) {
  const s = useAppState();
  const me = sel.me(s);
  const sugs = starters(s, thread).slice(0, 4);
  const named = !!me.short && s.viewer.role !== 'guest';
  const line = where
    ? client
      ? `Ask about ${where}: the notes, what changed and what happens next.`
      : `Ask about ${where}, or have AVA generate shots, find a voice and cut the next version.`
    : client
      ? 'Ask what needs you, what changed, or have AVA draft a note for the studio.'
      : 'Ask about any project, or have AVA start one and generate in the Playground.';
  return (
    <div className="av-empty">
      <div className="av-stage" aria-hidden="true">
        <span className="av-orb"><AvaGlyph size={26} /></span>
      </div>

      <div className="av-hello">
        <h3 className="av-empty-t">
          {named ? 'Hi,' : 'Hi'} <span className="av-name">{named ? me.short : 'there'}</span>
        </h3>
        <p className="av-empty-p">{line}</p>
      </div>

      {sugs.length ? (
        <div className="av-cards" role="group" aria-labelledby="av-e-try">
          <p className="av-cards-h" id="av-e-try">Try asking</p>
          <div className="av-list">
          {sugs.map((x, i) => {
            const c = starterCard(x);
            return (
              <button
                key={x}
                type="button"
                className={`av-card${c.notes ? ' notes' : ''}`}
                style={{ animationDelay: `${300 + i * 60}ms` }}
                onClick={() => onSend(x)}
              >
                <span className="av-card-ic" aria-hidden="true"><Icon name={c.icon} /></span>
                <span className="av-card-tx">
                  <span className="av-card-t">{x}</span>
                  {c.line ? <span className="av-card-l">{c.line}</span> : null}
                </span>
                <span className="av-card-go" aria-hidden="true"><Icon name="arrowUp" /></span>
              </button>
            );
          })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
