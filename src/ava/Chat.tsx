/* The chat: one conversation, and nothing around it. No frame, no outlines, one quiet field at the foot.
   In a project it is the conversation of the people on the project and AVA: everyone on the project is in it,
   @ speaks to one of them, and anything else is for AVA, who answers in the same thread with what it did.
   Outside a project it is a conversation with AVA that needs no project (a Talk): it is made when the first words
   are sent, it is kept, and it can become a project later (screens/talk).
   On a computer it is a face of the side panel (shell/SidePanel.tsx) or a page of its own; on a phone, a sheet. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref as RRef, type WheelEvent } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { AvaRef, GenKind, Person, Place, Project, State } from '@/data/types';
import { navigate, useLocation } from '@/app/router';
import { titleFrom } from '@/screens/home/intents';
import { AVA_CONSOLE, takeConsole, writeToAva, type ToConsole } from '@/shell/events';
import { PromptBox } from '@/screens/project/media/PromptBox';
import type { PromptApi } from '@/screens/project/media/shared';
import '@/screens/project/media/media.css';
import { avaSend, avaStop, NEW_TALK, readModel, settleOrphans, starters, threadKeyFor, useRunning, type AvaModel } from './engine';
import { Thread } from './Thread';
import { Composer } from './Composer';
import { ArrowDownGlyph, ModeSwitch } from './glyphs';
import { uploadAsset, useProjectAssets } from '@/screens/project/media/assets';
import { useLocal } from '@/screens/project/media/local';
import './ava.css';

const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
/** where the field stood on a start (from the top of the window), and when that start was left (0 while it shows) */
let stood: { top: number; left: number } | null = null;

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

/** a conversation that starts by pointing at something is named after that thing */
function nameOfRefs(s: State, refs?: AvaRef[]): string {
  const r = refs?.[0];
  if (!r) return '';
  if (r.k === 'media') return r.name;
  return sel.project(s, r.projectId)?.title ?? '';
}

/** who a message names with @ (AVA counts: "@AVA" asks it by name) */
function namedIn(text: string, people: Person[]): { people: Person[]; ava: boolean } {
  const has = (name: string) => {
    const safe = name.replace(/[^\p{L}\p{N} ]/gu, '');
    return new RegExp('(^|\\s)@' + safe + '(?![\\w-])', 'i').test(text);
  };
  return { people: people.filter((x) => has(x.short)), ava: has('AVA') };
}

/** a conversation that a console take has just opened: its field stays the console it was made from */
let stays: string | null = null;
const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const HOW_MANY = /\b(\d|one|two|three|four|five|six|seven|eight)\s+(?:\w+\s+){0,2}?(?:images?|pictures?|photos?|stills?|frames?|videos?|clips?|shots?|animations?|takes?|versions?|options?|variations?)\b/i;

export function Chat({ projectId, talkId, place, onTalk, autoFocus = false, go = navigate, start, placeholder }: {
  projectId?: string;
  /** a conversation without a project: its id, or null while nobody has said anything in it yet */
  talkId?: string | null;
  /** where a new conversation is started from (a Library folder, a board): AVA acts there */
  place?: Place;
  /** a new conversation got its first words: this is its id */
  onTalk?: (id: string) => void;
  autoFocus?: boolean;
  /** how the chat leaves for another place (a phone closes its sheet first) */
  go?: (to: string) => void;
  /** what stands where the conversation will be while nothing has been said: it is given the way to say a line,
      and the way to write one into the field to be finished. Without it, three lines in grey. */
  start?: (say: (text: string) => void, write: (text: string) => void) => ReactNode;
  /** what the empty field says, where the page it stands on asks for something of its own */
  placeholder?: string;
}) {
  const s = useAppState();
  const { query } = useLocation();
  const free = talkId !== undefined;
  const project = !free && projectId ? sel.project(s, projectId) : undefined;
  const thread = free ? talkId ?? NEW_TALK : threadKeyFor(s, projectId);
  const msgs = sel.avaThread(s, thread);
  const busy = useRunning(thread);
  const studio = s.viewer.role === 'studio';
  const people = free ? [] : chatPeople(s, projectId);

  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLElement>(null);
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
  /* a page that stands where the conversation will be is read from its top: nothing follows its foot */
  const startRef = useRef(false);
  startRef.current = !!start && !msgs.length;
  useLayoutEffect(() => { stick.current = true; setFresh(false); if (!startRef.current) toBottom(); }, [thread, toBottom, setFresh]);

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
      if (startRef.current) return;
      if (stick.current && !touching.current) el.scrollTop = el.scrollHeight;
      else if (!stick.current && grew && busyRef.current) setFresh(true);
    });
    ro.observe(inner);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setFresh]);

  /* Nothing said yet, on a page with a start of its own: the field closes that start, in the middle of the page.
     With the first line the conversation takes the page and the field goes to the foot. It is carried there, not
     cut: where it stood is kept while the start shows, and it travels from there to where it stands next. The
     conversation's page is a new one (it has its own address), so where the field stood is kept outside it. */
  const starting = !!start && !msgs.length;

  /* One field, two modes. Chat: say it and AVA works out the rest. Console: the same field opens into the generation
     controls (what to make, the model, references, length and takes) for when the person wants to set them by hand.
     What the console makes is said in the conversation like anything else: the line, then the takes. */
  const [mode, setMode] = useState<'chat' | 'console'>(() => (stays && stays === talkId ? 'console' : 'chat'));
  useEffect(() => { if (stays && stays === talkId) stays = null; }, [talkId]);
  const con = useRef<PromptApi | null>(null);
  const hand = useCallback((x: ToConsole | null) => {
    if (!x) return;
    setMode('console');
    window.setTimeout(() => { if (x.prefill) con.current?.prefill(x.prefill); if (x.refs?.length) con.current?.addRefs(x.refs); if (!x.prefill) con.current?.focus(); }, 60);
  }, []);
  useEffect(() => {
    hand(takeConsole());
    const on = () => hand(takeConsole());
    window.addEventListener(AVA_CONSOLE, on);
    return () => window.removeEventListener(AVA_CONSOLE, on);
  }, [hand]);
  /* the words go with the field: what was typed becomes the prompt, and the prompt comes back as what was typed */
  const toConsoleMode = useCallback((text: string) => {
    setMode('console');
    // the words also say what is to be made, and how many: "four images of…" sets Image and 4 takes
    const kind = /\b(?:images?|pictures?|photos?|stills?|frames?)\b/i.test(text) ? 'image' as const : /\b(?:voice ?overs?|narration|voice)\b/i.test(text) ? 'voice' as const : /\b(?:videos?|clips?|shots?|animations?)\b/i.test(text) ? 'video' as const : undefined;
    const n = HOW_MANY.exec(text)?.[1].toLowerCase();
    const count = n ? (/^\d$/.test(n) ? Number(n) : NUMBER_WORDS.indexOf(n) + 1) || undefined : undefined;
    window.setTimeout(() => { if (text.trim()) con.current?.prefill({ prompt: text, kind, count }); con.current?.focus(); }, 60);
  }, []);
  const toChat = useCallback(() => {
    const text = con.current?.text() ?? '';
    setMode('chat');
    window.setTimeout(() => writeToAva(text, thread), 40);
  }, [thread]);
  const scope = useRef<Project | null>(null);
  const st0 = getState();
  scope.current = project ?? ({ ...(st0.projects[0] ?? {}), id: thread, title: 'Chat', aspect: '9:16', workspaceId: st0.workspaceId } as Project);
  const made = useCallback((ids: string[], gk: GenKind) => {
    const st = getState();
    const g = st.generations.find((x) => x.id === ids[0]);
    let id = thread;
    if (free && !talkId) { id = actions.createTalk({ title: titleFrom(g?.prompt ?? '', 'New chat'), place }); stays = id; onTalk?.(id); }
    stick.current = true;
    actions.avaPush(id, { role: 'user', authorId: st.viewer.personId, text: g?.prompt ?? '' });
    actions.avaPush(id, { role: 'ava', text: '', parts: [{ k: 'console', kind: gk, model: g?.model ?? '', settings: [gk === 'image' ? 'Image' : gk === 'video' ? 'Video' : 'Voice', gk === 'image' || gk === 'video' ? g?.aspect ?? '' : '', ids.length > 1 ? `${ids.length} takes` : ''].filter(Boolean) }, { k: 'frames', gens: ids }] });
  }, [thread, free, talkId, place, onTalk]);

  useLayoutEffect(() => {
    const el = foot.current;
    if (!el || !start) return;
    const top = el.getBoundingClientRect().top;
    if (starting) { stood = { top, left: 0 }; return; }
    const from = stood;
    stood = null;
    if (!from || (from.left && performance.now() - from.left > 600) || Math.abs(from.top - top) < 12 || reduced()) return;
    el.animate([{ transform: `translateY(${from.top - top}px)` }, { transform: 'translateY(0)' }], { duration: 460, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  });
  // the start was left: only a conversation that follows at once carries the field from it
  useLayoutEffect(() => () => { if (stood && !stood.left) stood.left = performance.now(); }, []);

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
  const send = useCallback((text: string, model: AvaModel = readModel(), refs?: AvaRef[]) => {
    stick.current = true;
    setFresh(false);
    const st = getState();
    if (free) {
      // the first words make the conversation: it is named after them and kept from here on
      let id = talkId ?? null;
      if (!id) { id = actions.createTalk({ title: titleFrom(text || nameOfRefs(st, refs), 'New chat'), place }); onTalk?.(id); }
      avaSend(id, text, { model, refs });
      return;
    }
    // a project nobody has named yet is named by the first thing said in it, as a conversation is
    const mine = projectId ? sel.project(st, projectId) : undefined;
    if (mine && mine.title === 'Untitled' && text.trim() && !sel.avaThread(st, mine.id).length) actions.renameProject(mine.id, titleFrom(text, 'Untitled'));
    const named = namedIn(text, chatPeople(st, projectId));
    // a message for a teammate is theirs to answer: AVA stays out of it unless it is named too
    if (named.people.length && !named.ava) {
      actions.avaPush(thread, { role: 'user', authorId: st.viewer.personId, text: text.trim(), refs });
      return;
    }
    avaSend(thread, text, { model, t, refs });
  }, [thread, t, projectId, setFresh, free, talkId, place, onTalk]);

  return (
    <div className="chat" data-start={starting || undefined}>
      <div className="av-body">
        <div ref={scroller} className="av-scroll" onScroll={onScroll} onWheel={onWheel} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
          <div ref={content} className="av-content">
            {msgs.length ? (
              <Thread msgs={msgs} thread={thread} projectId={project?.id} busy={busy} studio={studio} names={[...people.map((x) => x.short), sel.me(s).short]} onSend={send} go={go} />
            ) : start ? start((text) => send(text), (text) => writeToAva(text, thread)) : (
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
      <footer className="av-foot" ref={foot}>
        {mode === 'console' && studio ? (
          <div className="av-con" data-kind="console">
            <Console project={scope.current} real={!!project} apiRef={con} onSubmitted={made} />
            <ModeSwitch mode="console" onChange={toChat} />
          </div>
        ) : (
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
          placeholder={placeholder}
          onConsole={studio && place?.kind !== 'memory' ? toConsoleMode : undefined}
        />
        )}
      </footer>
    </div>
  );
}

/* ---------- nothing said yet: who is here, in one grey line, and three things to say ---------- */
function Empty({ thread, people, onSend }: { thread: string; people: Person[]; where?: string; onSend: (text: string) => void }) {
  const s = useAppState();
  const sugs = starters(s, thread).slice(0, 3);
  const names = people.slice(0, 2).map((x) => x.short);
  // alone, there is nobody to name: the three things to say are the whole of it
  const who = !people.length ? '' : people.length === 1 ? `${names[0]} and AVA are here.` : people.length === 2 ? `${names[0]}, ${names[1]} and AVA are here.` : `${names[0]}, ${names[1]}, ${people.length - 2} more and AVA are here.`;
  return (
    <div className="chat-empty">
      {who ? <p className="chat-empty-p">{who}</p> : null}
      {sugs.map((x) => <button key={x} type="button" className="av-sug" onClick={() => onSend(x)}>{x}</button>)}
    </div>
  );
}

/** the console inside AVA: in a project it reaches the project's own media for its references */
function Console({ project, real, apiRef, onSubmitted }: { project: Project; real: boolean; apiRef: RRef<PromptApi>; onSubmitted: (ids: string[], gk: GenKind) => void }) {
  const stored = useProjectAssets(project);
  const local = useLocal(project.id);
  const assets = useMemo(() => (real ? [...local.uploads.map(uploadAsset), ...stored] : []), [real, local.uploads, stored]);
  return <PromptBox project={project} folder="From AVA" apiRef={apiRef} onSubmitted={onSubmitted} assets={assets} folders={[]} folderOf={() => undefined} />;
}
