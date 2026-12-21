/* The chat on a phone: a full-screen sheet that slides up from the tab bar and drags down to close.
   On a computer the same chat is a face of the project's side panel (shell/SidePanel.tsx); this file is not used there.
   A project's conversations are the same ones as on a computer: the head names the one on screen and leads to the others. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { actions, fmtAgo, sel, useAppState } from '@/data/store';
import { navigate, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { side, useSide } from '@/shell/side';
import { placeNow, projectIdFromPath } from './engine';
import { projectChats } from './chats';
import { Chat } from './Chat';
import { ComposeGlyph } from './glyphs';
import './ava.css';

const PHONE = '(max-width: 760px)';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export function usePhone(): boolean {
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
  const { path } = useLocation();
  const phone = usePhone();
  const open = s.avaOpen;

  const pid = projectIdFromPath(path);
  const project = pid ? sel.project(s, pid) : undefined;
  // outside a project the sheet holds a conversation that needs none (the same one the navigation lists)
  const st = useSide();
  const found = project ? undefined : sel.talk(s, st.talk);
  const talk = found && !found.projectId ? found : undefined;
  const chats = project ? projectChats(s, project.id) : [];
  const cur = chats.find((c) => c.on);

  const dock = useRef<HTMLElement>(null);

  /* ---------- closing: the sheet slides down ---------- */
  const leaveTimer = useRef(0);
  const closeDock = useCallback((then?: () => void) => {
    const el = dock.current;
    const done = () => { actions.avaToggle(false); then?.(); };
    if (!el || reduced()) { done(); return; }
    if (leaveTimer.current) return;
    el.style.transition = 'transform 220ms cubic-bezier(.25, .1, .25, 1)';
    el.style.transform = 'translateY(100%)';
    leaveTimer.current = window.setTimeout(() => { leaveTimer.current = 0; done(); }, 220);
  }, []);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  // give focus back to whatever opened the sheet (the tab, usually)
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = dock.current;
    return () => {
      if (el && el.contains(document.activeElement) && before && before !== document.body && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);

  /* ---------- match the visible viewport so the composer stays above the keyboard ---------- */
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

  /* ---------- the sheet is a dialog, so focus moves into it (the sheet itself, so no keyboard pops up) ---------- */
  useEffect(() => {
    const el = dock.current;
    if (!phone || !open || !el || el.contains(document.activeElement)) return;
    el.focus({ preventScroll: true });
  }, [phone, open]);

  /* ---------- drag the header down to close ---------- */
  const drag = useRef<{ id: number; y0: number; t0: number; dy: number } | null>(null);
  const dragRaf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(dragRaf.current), []);

  const onDragStart = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input, textarea')) return;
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

  /* ---------- keys: Esc closes; the sheet keeps Tab inside ---------- */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closeDock(); return; }
    if (e.key !== 'Tab' || !dock.current) return;
    const items = [...dock.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const lastItem = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastItem.focus(); }
    else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); first.focus(); }
  };

  // the sheet covers the page, so it gets out of the way before the chat takes you somewhere
  const go = useCallback((to: string) => { closeDock(() => navigate(to)); }, [closeDock]);

  const newChat = () => { if (project) actions.newChat(project.id); else side.setTalk(null); };
  const fresh = project ? !cur || cur.empty : !talk;

  if (!open || !phone) return null;

  return (
    <aside ref={dock} className="ava-dock av-dock" aria-label="Chat" role="dialog" aria-modal tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="av-in">
        <header
          className="av-head"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          onLostPointerCapture={onDragEnd}
        >
          <span className="av-grab" aria-hidden="true" />
          {project && chats.length > 1 ? (
            <Menu
              width={280}
              items={chats.map((c) => ({ label: c.title, hint: c.on ? undefined : fmtAgo(c.at), checked: c.on, onSelect: () => actions.openChat(project.id, c.id) }))}
              trigger={(t) => (
                <button type="button" className="side-word is-on side-pick" {...t} aria-label={`${cur?.title ?? 'Chat'}. Choose another chat`}>
                  <span className="ellipsis">{cur?.title}</span><Icon name="chevronDown" size={13} />
                </button>
              )}
            />
          ) : <h2 className="side-word is-on ellipsis">{project ? cur?.title ?? 'New chat' : talk?.title ?? 'New chat'}</h2>}
          <span className="spacer" />
          <button type="button" className="ib sm" onClick={newChat} disabled={fresh} aria-label="New chat" title="New chat">
            <ComposeGlyph />
          </button>
          <button type="button" className="ib sm" onClick={() => closeDock()} aria-label="Close the chat" title="Close">
            <Icon name="close" />
          </button>
        </header>
        {project ? <Chat projectId={project.id} go={go} /> : <Chat talkId={talk?.id ?? null} place={placeNow(s)} onTalk={side.setTalk} go={go} />}
      </div>
    </aside>
  );
}
