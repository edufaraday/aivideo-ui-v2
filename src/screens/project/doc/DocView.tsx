/* The Doc: the project's page. The brief, the script, the plan: whatever the project needs written down, and
   whatever it needs to be seen. It is part of the room, not a sheet of paper lying in it: the same ground, the same
   ink, the same colours as the rest of the app.

   Writing and media are one flow. A line can be shown: select it (or press ⌘↵ on it) and four pictures appear under
   it. An empty line can ask for a picture, a clip or a voice ("/"), take what is dropped or pasted on it, or take
   anything the project already has from the Media Panel (the pink +). A script becomes its storyboard, a frame per
   line, and a frame becomes its clip in the same place. What is made here is project media: the Canvas and the
   Editor have it too.

   A line becomes a task when it gets a name (@) and a day; a line takes a note the way a moment of a video does.
   Every tool shows up when it is called and leaves after. The caret is the page's one accent.

   How a line is set (its style, bold, alignment, lists, a divider) lives in one toolbar that floats near the bottom
   of the page (./Toolbar.tsx), with Undo and Redo for the whole page.

   "@" reaches people and the Library alike. A person's name leaves the sentence and becomes whose line it is; a
   Library thing stays in the sentence as its name, shows its face when pointed at, and from then on comes first
   wherever this project generates. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { actions, dayFromNow, docText, fmtAgoLong, fmtDue, getState, KIND_LABEL, libraryLink, parseDue, sel, useAppState } from '@/data/store';
import { isTextBlock, type DocBlock, type DocBlockType, type DocMedia, type GenKind, type LibraryItem, type Note, type Person, type Project, type State } from '@/data/types';
import { navigate, routes, setQuery, useLocation } from '@/app/router';
import { openChat } from '@/shell/side';
import { avaSend, threadKeyFor } from '@/ava/engine';
import { DOC_ADD, type DocAdd } from '@/shell/events';
import { IslandButton } from '@/canvaskit/Island';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar, Menu } from '@/ui/parts';
import { sameName } from '@/ui/AtMenu';
import { toast } from '@/ui/toast';
import { DocToolbar, NO_MARKS, type Align, type Marks } from './Toolbar';
import { libraryAt, VERB } from '@/screens/library/at';
import { AssetsDrawer, mediaPanelId } from '../AssetsDrawer';
import { ingest } from '../media/local';
import { CutBlock, FrameBlock, MediaBlock } from './blocks';
import { GalleryBlock } from './gallery';
import { carriesMedia, dm, DOC_FOLDER, esc, itemFromAsset, itemsFromTransfer, makeBoard, makeItems } from './make';
import { clean, caretAt, setCaret, splitAtCaret, caretRect, mentionQuery, dropMention, mentionTyped, dropTyped } from './text';
import './doc.css';

type Pick =
  | { kind: 'type'; type: DocBlockType; label: string; icon: string; keys: string; group: string }
  | { kind: 'make'; make: GenKind; label: string; icon: string; keys: string; group: string }
  | { kind: 'board'; label: string; icon: string; keys: string; group: string }
  | { kind: 'upload'; label: string; icon: string; keys: string; group: string }
  | { kind: 'ava'; label: string; icon: string; keys: string; group: string }
  | { kind: 'person'; person: Person; label: string; keys: string }
  | { kind: 'lib'; id: string; label: string; hint?: string; image?: string; icon?: string; keys: string };
type Picker = { via: 'slash' | 'at'; blockId: string; query: string; x: number; y: number; i: number };

/* what "/" offers, in three short groups: make something here, write, bring in what exists */
const MAKE = 'Make here';
const WRITE = 'Write';
const BRING = 'Bring in';
const KINDS: Pick[] = [
  { kind: 'make', make: 'image', label: 'Image', icon: 'image', keys: 'image picture photo generate make visual concept', group: MAKE },
  { kind: 'make', make: 'video', label: 'Video', icon: 'film', keys: 'video clip shot generate make footage', group: MAKE },
  { kind: 'make', make: 'audio', label: 'Voice', icon: 'voice', keys: 'voice voiceover narration read audio sound generate', group: MAKE },
  { kind: 'board', label: 'Storyboard of the lines above', icon: 'layers', keys: 'storyboard frames scenes script board', group: MAKE },
  { kind: 'type', type: 'p', label: 'Text', icon: 'text', keys: 'text paragraph plain', group: WRITE },
  { kind: 'type', type: 'h', label: 'Heading', icon: 'heading', keys: 'heading title section h1 h2', group: WRITE },
  { kind: 'type', type: 'task', label: 'Task', icon: 'checkCircle', keys: 'task todo to-do assign check', group: WRITE },
  { kind: 'type', type: 'li', label: 'Bullet', icon: 'listBullet', keys: 'bullet list point', group: WRITE },
  { kind: 'type', type: 'ol', label: 'Numbered list', icon: 'listNumber', keys: 'numbered list number ordered steps 1', group: WRITE },
  { kind: 'type', type: 'quote', label: 'Quote', icon: 'quote', keys: 'quote key line', group: WRITE },
  { kind: 'type', type: 'hr', label: 'Divider', icon: 'divider', keys: 'divider line rule separator hr', group: WRITE },
  { kind: 'upload', label: 'Upload', icon: 'upload', keys: 'upload file computer picture video sound', group: BRING },
  { kind: 'type', type: 'cut', label: 'The video', icon: 'play', keys: 'video cut version render latest player', group: BRING },
  { kind: 'type', type: 'frame', label: 'Frame from the Canvas', icon: 'frame', keys: 'frame canvas board direction picture', group: BRING },
  { kind: 'type', type: 'media', label: 'Folder of footage', icon: 'folder', keys: 'footage folder media files strip', group: BRING },
];
const PLACEHOLDER: Partial<Record<DocBlockType, string>> = { h: 'Heading', task: 'To do', li: 'List', ol: 'List', quote: 'Quote' };
/** a page, without the counters that only say "draw this line again" */
const sig = (b: DocBlock[]) => JSON.stringify(b, (k, v) => (k === 'rev' ? undefined : v));
const esc1 = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** the words selected become code, or stop being it */
function toggleCode() {
  const sl = window.getSelection();
  if (!sl || !sl.rangeCount) return;
  const at = sl.anchorNode;
  const inside = (at?.nodeType === 1 ? (at as Element) : at?.parentElement)?.closest('code');
  if (inside) {
    const t = document.createTextNode(inside.textContent ?? '');
    inside.replaceWith(t);
    const r = document.createRange(); r.selectNodeContents(t); sl.removeAllRanges(); sl.addRange(r);
    return;
  }
  const text = sl.toString();
  if (text) document.execCommand('insertHTML', false, `<code>${esc1(text)}</code>`);
}
const isLine = (b?: DocBlock): boolean => !!b && isTextBlock(b.type);
/** the lines a storyboard would show: the list right above, or failing that the paragraphs up to the last heading */
function linesAbove(blocks: DocBlock[], i: number): string[] {
  const take = (ok: (b: DocBlock) => boolean) => {
    const out: string[] = [];
    for (let j = i - 1; j >= 0 && out.length < 12; j--) {
      const b = blocks[j];
      if (isLine(b) && !docText(b.html)) continue;
      if (!ok(b)) break;
      out.unshift(docText(b.html));
    }
    return out;
  };
  const list = take((b) => b.type === 'li');
  return list.length ? list : take((b) => b.type === 'p');
}

/** who a task can be given to: the studio's people */
const team = (s: State): Person[] => s.people.filter((x) => x.org === 'studio');

/* ====================================================================================================
   one editable line. The DOM is the truth while someone types; the store hears about it a beat later.
   It only rewrites the DOM when the line changed from outside (b.rev).
   ==================================================================================================== */
function Line({ b, ro, placeholder, label, onKeyDown, onInput, onPaste, onBlur }: {
  b: DocBlock; ro: boolean; placeholder?: string; label: string;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  onInput: (el: HTMLDivElement) => void;
  onPaste: (e: ClipboardEvent<HTMLDivElement>) => void;
  onBlur: (el: HTMLDivElement) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (ref.current && ref.current.innerHTML !== b.html) ref.current.innerHTML = b.html; }, [b.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  // a page being read (a client, the history) follows the text
  useLayoutEffect(() => { if (ro && ref.current && ref.current.innerHTML !== b.html) ref.current.innerHTML = b.html; }, [ro, b.html]);
  return (
    <div
      ref={ref}
      className="dv-ed"
      data-edit={b.id}
      data-ph={placeholder}
      role="textbox"
      aria-label={label}
      aria-readonly={ro || undefined}
      contentEditable={!ro}
      suppressContentEditableWarning
      spellCheck
      onKeyDown={onKeyDown}
      onInput={(e) => onInput(e.currentTarget)}
      onPaste={onPaste}
      onBlur={(e) => onBlur(e.currentTarget)}
    />
  );
}

/* ====================================================================================================
   a task's name and day. Quiet until the line is under the pointer or holds the caret.
   ==================================================================================================== */
function TaskMeta({ p, b, ro }: { p: Project; b: DocBlock; ro: boolean }) {
  const s = useAppState();
  const who = b.assigneeId ? sel.person(s, b.assigneeId) : null;
  const due = fmtDue(b.due);
  const end = (() => { const d = new Date(); return (5 - d.getDay() + 7) % 7 || 7; })();
  const open = () => navigate(b.target?.view === 'canvas' ? routes.canvas(p.id) : routes.project(p.id, { tl: b.target?.tl }));
  return (
    <span className="dv-meta" contentEditable={false}>
      {b.target ? (
        <button type="button" className="dv-go" onClick={open} title={`Open the ${b.target.view === 'canvas' ? 'Canvas' : 'Editor'}`}>
          {b.target.view === 'canvas' ? 'Canvas' : 'Editor'}<Icon name="arrowRight" size={12} />
        </button>
      ) : null}
      {ro ? (who ? <span className="dv-who"><Avatar person={who} size="xs" />{who.short}</span> : null) : (
        <Menu
          align="end"
          width={220}
          items={[
            ...team(s).map((x) => ({ label: x.short, hint: x.title, checked: x.id === b.assigneeId, onSelect: () => actions.docPatch(p.id, b.id, { assigneeId: x.id }) })),
            ...(who ? ['sep' as const, { label: 'Nobody', onSelect: () => actions.docPatch(p.id, b.id, { assigneeId: undefined }) }] : []),
          ]}
          trigger={(t) => (
            <button type="button" className={`dv-who${who ? '' : ' none'}`} {...t} aria-label={who ? `For ${who.name}. Change` : 'Give it to someone'} title={who ? who.name : 'Give it to someone (or type @)'}>
              {who ? <><Avatar person={who} size="xs" />{who.short}</> : <Icon name="user" size={15} />}
            </button>
          )}
        />
      )}
      {ro ? (due ? <span className={`dv-due${due.soon ? ' soon' : ''}`}>{due.label}</span> : null) : (
        <Menu
          align="end"
          width={200}
          items={[
            { label: 'Today', onSelect: () => actions.docPatch(p.id, b.id, { due: dayFromNow(0) }) },
            { label: 'Tomorrow', onSelect: () => actions.docPatch(p.id, b.id, { due: dayFromNow(1) }) },
            ...(end > 1 ? [{ label: 'Friday', onSelect: () => actions.docPatch(p.id, b.id, { due: dayFromNow(end) }) }] : []),
            { label: 'Next week', onSelect: () => actions.docPatch(p.id, b.id, { due: dayFromNow(7) }) },
            ...(b.due ? ['sep' as const, { label: 'No day', onSelect: () => actions.docPatch(p.id, b.id, { due: undefined }) }] : []),
          ]}
          trigger={(t) => (
            <button type="button" className={`dv-due${due ? (due.soon ? ' soon' : '') : ' none'}`} {...t} aria-label={due ? `Due ${due.label}. Change` : 'Set a day'} title={due ? `Due ${due.label}` : 'Set a day'}>
              {due ? due.label : <Icon name="calendar" size={15} />}
            </button>
          )}
        />
      )}
    </span>
  );
}

/* ====================================================================================================
   notes on a line: the same note as on a video, anchored to a paragraph
   ==================================================================================================== */
function LineNotes({ p, blockId, notes, anchor, onClose }: { p: Project; blockId: string; notes: Note[]; anchor: DOMRect; onClose: () => void }) {
  const s = useAppState();
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [who, setWho] = useState('');
  const needsName = s.viewer.role === 'guest' && !s.guestName;
  const open = notes.filter((n) => n.status !== 'resolved');
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key, true); };
  }, [onClose]);
  const w = 340;
  const left = Math.max(12, Math.min(anchor.right + 14, window.innerWidth - w - 12));
  const top = Math.max(12, Math.min(anchor.top - 8, window.innerHeight - 320));
  const send = () => {
    const body = text.trim();
    if (!body) return;
    if (open.length) actions.reply(open[open.length - 1].id, body);
    else actions.docNote(p.id, blockId, body);
    setText('');
  };
  return createPortal(
    <div ref={ref} className="dv-notes" role="dialog" aria-label="Comments on this line" style={{ left, top, width: w }}>
      {open.map((n) => {
        const a = sel.person(s, n.authorId);
        return (
          <div key={n.id} className="dv-note">
            <div className="dv-note-h"><Avatar person={a} size="xs" /><b>{a.short}</b><span className="mute">{fmtAgoLong(n.createdAt)}</span>
              {s.viewer.role === 'studio' || n.authorId === s.viewer.personId ? <button type="button" className="ib sm dv-note-ok" aria-label="Resolve" title="Resolve" onClick={() => { actions.setNoteStatus(n.id, 'resolved'); toast('Resolved', { action: { label: 'Undo', run: () => actions.setNoteStatus(n.id, 'open') } }); }}><Icon name="check" size={15} /></button> : null}
            </div>
            <p>{n.body}</p>
            {n.replies.map((r) => { const ra = sel.person(s, r.authorId); return <div key={r.id} className="dv-reply"><Avatar person={ra} size="xs" /><p><b>{ra.short}</b> {r.body}</p></div>; })}
          </div>
        );
      })}
      {needsName ? (
        // someone who came by a link says who they are once, so the studio knows who is talking
        <form className="dv-note-f" onSubmit={(e) => { e.preventDefault(); const n = who.trim(); if (n) actions.setGuestName(n); }}>
          <input className="dv-note-in" autoFocus value={who} maxLength={40} placeholder="Your name, so the studio knows who’s talking" aria-label="Your name" onChange={(e) => setWho(e.target.value)} />
          <button type="submit" className="ib sm pri" disabled={!who.trim()} aria-label="Continue"><Icon name="arrowRight" size={15} /></button>
        </form>
      ) : (
        <form className="dv-note-f" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea
            className="dv-note-in" rows={1} autoFocus value={text} placeholder={open.length ? 'Reply' : 'Comment on this line'} aria-label={open.length ? 'Reply' : 'Comment on this line'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          />
          <button type="submit" className="ib sm pri" disabled={!text.trim()} aria-label="Send"><Icon name="arrowUp" size={15} /></button>
        </form>
      )}
    </div>,
    document.body,
  );
}

/* ====================================================================================================
   a Library thing, seen from the sentence that names it: its face, what it is, and where else it works
   ==================================================================================================== */
function Peek({ item, rect, studio }: { item: LibraryItem; rect: DOMRect; studio: boolean }) {
  const n = item.usedIn.length;
  const below = rect.bottom + 132 < window.innerHeight;
  return (
    <div className="dv-thing" role="tooltip" style={{ left: Math.max(12, Math.min(rect.left, window.innerWidth - 272)), ...(below ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }) }}>
      <span className="dv-thing-th">{item.images[0] ? <img src={item.images[0]} alt="" /> : <Icon name={KIND_LABEL[item.kind].icon} size={20} />}</span>
      <span className="dv-thing-tx">
        <b className="ellipsis">{item.name}</b>
        <small>{KIND_LABEL[item.kind].one}{studio && n ? ` · in ${n} ${n === 1 ? 'project' : 'projects'}` : ''}</small>
        {studio ? <small className="dv-thing-do">{VERB[item.kind]} it with @ wherever you generate</small> : null}
      </span>
    </div>
  );
}

/* ====================================================================================================
   the page
   ==================================================================================================== */
export function DocView({ project: p, readOnly = false, share = false }: {
  project: Project; readOnly?: boolean;
  /** read through a review link: the page without the studio's own to-dos or its history */
  share?: boolean;
}) {
  const s = useAppState();
  const { query, hash } = useLocation();
  const doc = sel.doc(s, p.id);
  const studio = s.viewer.role === 'studio';
  const snap = share ? undefined : doc?.history.find((h) => h.id === query.get('h'));
  const ro = readOnly || !studio || !!snap;
  const blocks = useMemo(() => {
    const all = snap ? snap.blocks : doc?.blocks ?? [];
    if (!share) return all;
    const kept = all.filter((b, i) => b.type !== 'task' && (i < all.length - 1 || b.type !== 'p' || docText(b.html)));
    // a heading that only held to-dos goes with them
    return kept.filter((b, i) => b.type !== 'h' || (!!kept[i + 1] && kept[i + 1].type !== 'h'));
  }, [snap, doc?.blocks, share]);
  const notes = sel.docNotes(s, p.id);
  const people = team(s);
  const dirs = sel.directions(s, p.id);
  const untitled = !p.title.trim() || p.title === 'Untitled';

  const [want, setWant] = useState<{ id: string; at: number | 'end' } | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [bar, setBar] = useState<{ x: number; y: number; blockId: string } | null>(null);
  const [thread, setThread] = useState<{ blockId: string; rect: DOMRect } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [peek, setPeek] = useState<{ item: LibraryItem; rect: DOMRect } | null>(null);
  /** the gallery that was just called for: the caret starts in its field */
  const [fresh, setFresh] = useState<string | null>(null);
  /** where a drag would land: in a gallery, or on the line between two blocks */
  const [drop, setDrop] = useState<{ into?: string; after?: string | null; y?: number } | null>(null);
  /** the line that holds the caret, and how the words there are set: what the toolbar acts on and shows */
  const [cur, setCur] = useState<string | null>(null);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  /** the page's own Undo and Redo: what it said before each change, typing taken a burst at a time */
  const hist = useRef<{ pid: string; past: DocBlock[][]; future: DocBlock[][]; last: DocBlock[]; json: string; at: number }>({ pid: '', past: [], future: [], last: [], json: '', at: 0 });
  const [, setTick] = useState(0);
  const [mediaOpen, setMediaOpen] = useState(false);
  useEffect(() => { setMediaOpen(false); }, [p.id]);
  const toggleMedia = useCallback(() => setMediaOpen((o) => !o), []);
  /** the line the caret was last in, and the gallery the Media Panel is filling */
  const lastAt = useRef<string | null>(null);
  const filling = useRef<string | null>(null);
  const uploadFor = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const timers = useRef(new Map<string, number>());

  const lineEl = (id: string) => page.current?.querySelector<HTMLDivElement>(`[data-edit="${id}"]`) ?? null;

  /* ---------- a Library thing named in a sentence: point at it to see it, click to open it ---------- */
  const thingAt = (target: EventTarget | null) => {
    const a = target instanceof Element ? target.closest<HTMLAnchorElement>('a[href^="/library/item/"]') : null;
    const id = a?.getAttribute('href')?.split('/').pop();
    return a ? { a, item: id ? sel.libraryItem(s, id) : undefined } : null;
  };

  /* ---------- typing reaches the store a beat later; structure changes flush first ---------- */
  const commit = useCallback((id: string, el?: HTMLElement | null) => {
    const t = timers.current.get(id);
    if (t) { window.clearTimeout(t); timers.current.delete(id); }
    const node = el ?? lineEl(id);
    if (node) actions.docType(p.id, id, clean(node.innerHTML));
  }, [p.id]);
  const later = (id: string, el: HTMLElement) => {
    const t = timers.current.get(id);
    if (t) window.clearTimeout(t);
    timers.current.set(id, window.setTimeout(() => { timers.current.delete(id); if (el.isConnected) actions.docType(p.id, id, clean(el.innerHTML)); }, 220));
  };
  useEffect(() => () => { timers.current.forEach((t, id) => { window.clearTimeout(t); const el = document.querySelector<HTMLElement>(`[data-edit="${id}"]`); if (el) actions.docType(p.id, id, clean(el.innerHTML)); }); }, [p.id]);

  /* ---------- the caret goes where it was asked to, once the line is there ---------- */
  useLayoutEffect(() => {
    if (!want) return;
    const el = lineEl(want.id);
    if (el) setCaret(el, want.at);
    setWant(null);
  }, [want]);

  // a new, empty page starts with the caret in its title; a link to a line (#blk_…) shows that line
  useEffect(() => {
    if (ro) return;
    const empty = blocks.every((b) => isLine(b) && !docText(b.html));
    if (untitled && empty && title.current) { setCaret(title.current, 'end'); return; }
    if (!untitled && empty && blocks[0]) setWant({ id: blocks[0].id, at: 'end' });
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = hash.replace(/^#/, '');
    if (!id) return;
    const el = page.current?.querySelector<HTMLElement>(`[data-block="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash(id);
    const t = window.setTimeout(() => setFlash(null), 1800);
    // a line someone left a note on shows what they said (this is where "a note on the brief" leads)
    const open = notes.some((n) => n.blockId === id && n.status !== 'resolved')
      ? window.setTimeout(() => { if (el.isConnected) setThread({ blockId: id, rect: el.getBoundingClientRect() }); }, 420) : 0;
    return () => { window.clearTimeout(t); window.clearTimeout(open); };
  }, [hash, p.id]);

  // one title on screen: the bar's copy shows only once the page's own has scrolled away
  useEffect(() => {
    const h = title.current;
    const root = h?.closest('.prj, .sh-doc');
    if (!h || !root || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => root.toggleAttribute('data-doc-titled', e.isIntersecting), { threshold: 0.4 });
    io.observe(h);
    return () => { io.disconnect(); root.removeAttribute('data-doc-titled'); };
  }, [p.id]);

  /* ---------- the selection bar, and what the toolbar knows about the caret ---------- */
  const readMarks = useCallback(() => {
    const sl = window.getSelection();
    const at = sl && sl.rangeCount ? sl.anchorNode : null;
    const el = at ? (at.nodeType === 1 ? (at as Element) : at.parentElement) : null;
    const host = el?.closest<HTMLElement>('[data-edit]');
    if (!host || !page.current?.contains(host)) return;
    setCur(host.dataset.edit!);
    const q = (c: string) => { try { return document.queryCommandState(c); } catch { return false; } };
    const now: Marks = { bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'), code: !!el?.closest('code') };
    setMarks((m) => (m.bold === now.bold && m.italic === now.italic && m.underline === now.underline && m.strike === now.strike && m.code === now.code ? m : now));
  }, []);
  useEffect(() => {
    if (ro) return;
    const onSel = () => {
      readMarks();
      const sl = window.getSelection();
      const node = sl && sl.rangeCount && !sl.isCollapsed ? sl.anchorNode : null;
      const host = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>('[data-edit]') : null;
      if (!sl || !host || !page.current?.contains(host)) { setBar(null); return; }
      const r = sl.getRangeAt(0).getBoundingClientRect();
      if (!r.width) { setBar(null); return; }
      setBar({ x: r.left + r.width / 2, y: r.top, blockId: host.dataset.edit! });
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [ro, readMarks]);

  /* ---------- Undo and Redo, for the whole page ---------- */
  useEffect(() => {
    if (ro) return;
    const h = hist.current;
    const json = sig(blocks);
    if (h.pid !== p.id) { hist.current = { pid: p.id, past: [], future: [], last: blocks, json, at: 0 }; setTick((n) => n + 1); return; }
    if (json === h.json) return; // nothing on the page changed (or the change was an Undo)
    const now = Date.now();
    const shape = h.last.length !== blocks.length || blocks.some((b, i) => h.last[i]?.id !== b.id || h.last[i].type !== b.type || h.last[i].align !== b.align);
    // a burst of typing is one step back; anything that changes the page's shape is its own
    if (shape || now - h.at > 900) { h.past.push(h.last); if (h.past.length > 200) h.past.shift(); }
    h.future = []; h.at = now; h.last = blocks; h.json = json;
    setTick((n) => n + 1);
  }, [blocks, p.id, ro]);
  const stepPage = (dir: 'undo' | 'redo') => {
    // what is still on its way from the keyboard is part of the page first
    timers.current.forEach((t, id) => { window.clearTimeout(t); const el = lineEl(id); if (el) actions.docType(p.id, id, clean(el.innerHTML)); });
    timers.current.clear();
    const h = hist.current;
    const now = sel.doc(getState(), p.id)?.blocks ?? [];
    const json = sig(now);
    if (json !== h.json) { h.past.push(h.last); h.future = []; h.last = now; h.json = json; }
    const to = (dir === 'undo' ? h.past : h.future).pop();
    if (!to) return;
    (dir === 'undo' ? h.future : h.past).push(h.last);
    const was = h.last;
    h.last = to; h.json = sig(to); h.at = 0;
    actions.docSet(p.id, to);
    // the caret goes to the first line that changed
    const hit = to.find((b, i) => isLine(b) && (was[i]?.id !== b.id || was[i].html !== b.html || was[i].type !== b.type || was[i].align !== b.align)) ?? to.find((b) => b.id === cur);
    if (hit && isLine(hit)) setWant({ id: hit.id, at: 'end' });
    setTick((n) => n + 1);
  };

  /* ---------- the toolbar: the line with the caret, and the words selected in it ---------- */
  const curBlock = cur ? blocks.find((x) => x.id === cur && isLine(x)) : undefined;
  const setKind = (type: DocBlockType, menu?: boolean) => {
    if (!curBlock) return;
    const el = lineEl(curBlock.id);
    actions.docPatch(p.id, curBlock.id, { type, html: el ? clean(el.innerHTML) : curBlock.html, ...(type === 'p' || type === 'h' || type === 'quote' ? null : { align: undefined }) });
    if (menu || document.activeElement !== el) setWant({ id: curBlock.id, at: 'end' });
  };
  const setAlign = (a: Align) => { if (curBlock) actions.docPatch(p.id, curBlock.id, { align: a === 'left' ? undefined : a }); };
  const setMark = (m: keyof Marks) => {
    if (!curBlock) return;
    const el = lineEl(curBlock.id);
    if (!el) return;
    if (document.activeElement !== el) setCaret(el, 'end');
    if (m === 'code') toggleCode(); else document.execCommand(m === 'strike' ? 'strikeThrough' : m);
    commit(curBlock.id, el);
    readMarks();
  };
  /** a divider goes under the line with the caret (an empty line becomes it), and writing goes on below */
  const addDivider = () => {
    if (!curBlock) return;
    const el = lineEl(curBlock.id);
    if (el) commit(curBlock.id, el);
    const empty = curBlock.type === 'p' && !(el?.textContent ?? docText(curBlock.html));
    const id = empty ? curBlock.id : actions.docInsert(p.id, curBlock.id, { type: 'hr' });
    if (empty) actions.docPatch(p.id, id, { type: 'hr', html: '' });
    setWant({ id: lineAfter(id), at: 0 });
  };

  /* ---------- what "/" and "@" offer ---------- */
  const picks = useMemo<Pick[]>(() => {
    if (!picker) return [];
    const q = picker.query.toLowerCase();
    if (picker.via === 'at') {
      const who = people.filter((x) => !q || x.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || x.title.toLowerCase().startsWith(q))
        .map((x): Pick => ({ kind: 'person', person: x, label: x.short, keys: x.name }));
      const things = libraryAt(s, picker.query, { workspaceId: p.workspaceId, projectId: p.id, max: q ? 6 : 4 })
        .map((o): Pick => ({ kind: 'lib', id: o.id, label: o.label, hint: o.hint, image: o.image, icon: o.icon, keys: o.label }));
      return [...who, ...things];
    }
    const at = blocks.findIndex((x) => x.id === picker.blockId);
    const all: Pick[] = [
      ...KINDS.filter((k) => (k.kind !== 'type' || k.type !== 'frame' || dirs.length > 0) && (k.kind !== 'board' || linesAbove(blocks, at).length > 0)),
      { kind: 'ava', label: 'Ask AVA to write it', icon: 'sparkle', keys: 'ava write draft ai', group: WRITE },
    ];
    return q ? all.filter((k) => k.label.toLowerCase().includes(q) || k.keys.includes(q)) : all;
  }, [picker, people, dirs.length, s, p.id, p.workspaceId, blocks]);

  /* ---------- media in the page ---------- */
  /** a line to go on writing on, right after a block that is not text */
  const lineAfter = (id: string): string => {
    const all = sel.doc(getState(), p.id)?.blocks ?? [];
    const next = all[all.findIndex((x) => x.id === id) + 1];
    return next && isTextBlock(next.type) ? next.id : actions.docInsert(p.id, id, { type: 'p' });
  };
  const show = (id: string) => requestAnimationFrame(() => page.current?.querySelector<HTMLElement>(`[data-block="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  /** show these words: four pictures under the line they are in */
  const visualise = (blockId: string, words: string) => {
    const q = words.trim().replace(/\s+/g, ' ');
    if (!q) return;
    commit(blockId);
    const id = actions.docInsert(p.id, blockId, { type: 'gallery', html: esc(q), items: makeItems(p, 'image', q) });
    lineAfter(id);
    window.getSelection()?.removeAllRanges();
    setBar(null);
    show(id);
  };
  /** put media in the page: into the gallery it lands on, or as a new one after a block (null: first) */
  const putMedia = (items: DocMedia[], at: { into?: string; after?: string | null }): string | null => {
    if (!items.length) return null;
    const all = sel.doc(getState(), p.id)?.blocks ?? [];
    const g = at.into ? all.find((x) => x.id === at.into && x.type === 'gallery') : undefined;
    if (g) { actions.docPatch(p.id, g.id, { items: [...(g.items ?? []), ...items], make: undefined }); return g.id; }
    const anchor = at.after ? all.find((x) => x.id === at.after) : undefined;
    // an empty line gives its place; anything else keeps it
    if (anchor && anchor.type === 'p' && !docText(anchor.html) && all.length > 1) { actions.docPatch(p.id, anchor.id, { type: 'gallery', html: '', items }); lineAfter(anchor.id); return anchor.id; }
    const id = actions.docInsert(p.id, at.after ?? null, { type: 'gallery', html: '', items });
    lineAfter(id);
    return id;
  };
  /* the Media Panel's + puts a thing where the caret last was; the next ones join it */
  useEffect(() => {
    if (ro) return;
    const h = (e: Event) => {
      const list = (e as CustomEvent<DocAdd[]>).detail ?? [];
      const items = list.map((a) => itemFromAsset(p, a));
      const all = sel.doc(getState(), p.id)?.blocks ?? [];
      const open = all.find((x) => x.id === filling.current && x.type === 'gallery' && !x.board);
      const after = all.find((x) => x.id === lastAt.current)?.id ?? [...all].reverse().find((x) => !isTextBlock(x.type) || docText(x.html))?.id ?? null;
      const id = putMedia(items, open ? { into: open.id } : { after });
      if (id) { filling.current = id; show(id); }
    };
    window.addEventListener(DOC_ADD, h);
    return () => window.removeEventListener(DOC_ADD, h);
  }, [ro, p]); // eslint-disable-line react-hooks/exhaustive-deps

  /* a drag over the page: a line shows where it would land */
  const landing = (e: DragEvent<HTMLElement>): { into?: string; after?: string | null; y?: number } => {
    const root = page.current;
    if (!root) return { after: null };
    const over = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-block]') : null;
    const ob = over ? blocks.find((x) => x.id === over.dataset.block) : undefined;
    if (ob?.type === 'gallery' && !ob.board) return { into: ob.id };
    const top = root.getBoundingClientRect().top;
    const els = [...root.querySelectorAll<HTMLElement>(':scope > [data-block]')];
    let after: string | null = null;
    let y = (els[0]?.getBoundingClientRect().top ?? top) - top - 6;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) break;
      after = el.dataset.block ?? null;
      y = r.bottom - top + 5;
    }
    return { after, y };
  };
  const dragProps = ro ? {} : {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!carriesMedia(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      const t = landing(e);
      setDrop((cur) => (cur && cur.into === t.into && cur.after === t.after ? cur : t));
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null); },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!carriesMedia(e.dataTransfer)) return;
      e.preventDefault();
      const t = landing(e);
      setDrop(null);
      const items = itemsFromTransfer(p, e.dataTransfer);
      if (!items.length) { toast('Only video, pictures and sound go in the page'); return; }
      const id = putMedia(items, t);
      if (id) show(id);
    },
  };

  // the option the arrow keys are on stays in view
  useEffect(() => { if (picker) document.querySelector('.dv-pick [data-on]')?.scrollIntoView({ block: 'nearest' }); }, [picker?.i]); // eslint-disable-line react-hooks/exhaustive-deps

  /** the line becomes that person's task; a day already written in it ("… by Friday") becomes its day */
  const giveTo = (b: DocBlock, el: HTMLElement, person: Person) => {
    const html = clean(el.innerHTML);
    const due = parseDue(docText(html));
    actions.docPatch(p.id, b.id, { type: 'task', html: due ? clean(html.replace(due.match, '').trimEnd()) : html, assigneeId: person.id, ...(due ? { due: due.day } : {}) });
    setWant({ id: b.id, at: 'end' });
  };

  const choose = (pick: Pick | undefined) => {
    const pk = picker;
    setPicker(null);
    if (!pk || !pick) return;
    const el = lineEl(pk.blockId);
    const b = blocks.find((x) => x.id === pk.blockId);
    if (!el || !b) return;
    if (pick.kind === 'person') {
      // the name leaves the sentence and becomes whose line it is
      dropMention(el);
      giveTo(b, el, pick.person);
      return;
    }
    if (pick.kind === 'lib') {
      // the thing stays in the sentence, by name
      dropMention(el);
      document.execCommand('insertHTML', false, `${libraryLink({ id: pick.id, name: pick.label })} `);
      commit(b.id, el);
      actions.useLibraryItem(pick.id, p.id);
      return;
    }
    if (pick.kind === 'ava') {
      actions.docPatch(p.id, b.id, { html: '' });
      openChat();
      avaSend(threadKeyFor(s, p.id), 'Write the brief for this project in the Doc.');
      return;
    }
    if (pick.kind === 'make') {
      // the line becomes a question: what should be here? Its answer is made in place.
      actions.docPatch(p.id, b.id, { type: 'gallery', html: '', items: [], make: pick.make });
      setFresh(b.id);
      return;
    }
    if (pick.kind === 'board') {
      const lines = linesAbove(blocks, blocks.findIndex((x) => x.id === b.id));
      if (!lines.length) return;
      actions.docPatch(p.id, b.id, { type: 'gallery', html: '', board: true, items: makeBoard(p, lines) });
      setWant({ id: lineAfter(b.id), at: 0 });
      return;
    }
    if (pick.kind === 'upload') {
      actions.docPatch(p.id, b.id, { html: '' });
      uploadFor.current = b.id;
      fileRef.current?.click();
      return;
    }
    if (pick.type === 'media' || pick.type === 'frame' || pick.type === 'cut') {
      const used = new Set(blocks.map((x) => x.directionId));
      actions.docPatch(p.id, b.id, pick.type === 'media'
        ? { type: 'media', html: '', folder: sel.generations(s, p.id).find((g) => g.upload)?.folder ?? 'Uploads' }
        : pick.type === 'cut' ? { type: 'cut', html: '' }
        : { type: 'frame', html: '', directionId: (dirs.find((d) => !used.has(d.id)) ?? dirs[0])?.id });
      setWant({ id: lineAfter(b.id), at: 0 });
      return;
    }
    if (pick.type === 'hr') { actions.docPatch(p.id, b.id, { type: 'hr', html: '' }); setWant({ id: lineAfter(b.id), at: 0 }); return; }
    actions.docPatch(p.id, b.id, { type: pick.type, html: '' });
    setWant({ id: b.id, at: 0 });
  };

  /* ---------- keys ---------- */
  const neighbour = (i: number, d: -1 | 1) => { for (let j = i + d; j >= 0 && j < blocks.length; j += d) if (isLine(blocks[j])) return blocks[j]; return undefined; };

  const onKeyDown = (b: DocBlock, i: number) => (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    if (picker && picker.blockId === b.id) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = picks.length || 1; setPicker({ ...picker, i: (picker.i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(picks[picker.i]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPicker(null); return; }
    }
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === 'b' || e.key === 'i' || e.key === 'u')) { e.preventDefault(); document.execCommand(e.key === 'b' ? 'bold' : e.key === 'i' ? 'italic' : 'underline'); later(b.id, el); readMarks(); return; }
    // the page's own Undo: lines, lists and dividers come back too, not only the words of this line
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); stepPage(e.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); stepPage('redo'); return; }
    if (mod && e.key === 'Enter' && b.type === 'task') { e.preventDefault(); actions.toggleTask(p.id, b.id); return; }
    // ⌘↵ on a line shows it: the selected words, or the whole line
    if (mod && e.key === 'Enter') { e.preventDefault(); const picked = window.getSelection()?.toString().trim(); visualise(b.id, picked || el.textContent || ''); return; }
    const c = caretAt(el);
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // an empty list line or task ends the list
      if (!el.textContent && b.type !== 'p') { actions.docPatch(p.id, b.id, { type: 'p', html: '' }); setWant({ id: b.id, at: 0 }); return; }
      const tail = splitAtCaret(el);
      let html = clean(el.innerHTML);
      // "… by Friday" at the end of a task is its day
      const due = b.type === 'task' && !tail ? parseDue(docText(html)) : null;
      if (due) { html = clean(html.replace(due.match, '').trimEnd()); actions.docPatch(p.id, b.id, { html, due: due.day }); }
      else commit(b.id, el);
      const next = b.type === 'li' || b.type === 'ol' || b.type === 'task' ? b.type : 'p';
      setWant({ id: actions.docInsert(p.id, b.id, { type: next, html: tail }), at: 0 });
      return;
    }
    if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '\n'); later(b.id, el); return; }
    if (e.key === 'Backspace' && c.collapsed && c.off === 0) {
      if (b.type !== 'p') { e.preventDefault(); actions.docPatch(p.id, b.id, { type: 'p', html: clean(el.innerHTML) }); setWant({ id: b.id, at: 0 }); return; }
      const prev = blocks[i - 1];
      if (!prev) return;
      e.preventDefault();
      // a picture or a strip above an empty line: the line goes, the caret moves up; above text: the block itself goes
      if (!isLine(prev)) {
        if (el.textContent) { actions.docRemove(p.id, prev.id); setWant({ id: b.id, at: 0 }); }
        else { const up = neighbour(i, -1); actions.docRemove(p.id, b.id); if (up) setWant({ id: up.id, at: 'end' }); }
        return;
      }
      const at = (lineEl(prev.id)?.textContent ?? '').length;
      const into = actions.docJoin(p.id, b.id, clean(el.innerHTML));
      if (into) setWant({ id: into, at });
      return;
    }
    if (e.key === 'ArrowUp' && c.collapsed && c.first) {
      const n = neighbour(i, -1);
      e.preventDefault();
      if (n) setWant({ id: n.id, at: 'end' }); else if (title.current) setCaret(title.current, 'end');
      return;
    }
    if (e.key === 'ArrowDown' && c.collapsed && c.last) { const n = neighbour(i, 1); if (n) { e.preventDefault(); setWant({ id: n.id, at: 0 }); } return; }
    if (e.key === 'Escape') el.blur();
  };

  const onInput = (b: DocBlock) => (el: HTMLDivElement) => {
    const text = (el.textContent ?? '').replace(/ /g, ' ');
    // shortcuts at the start of a plain line
    if (b.type === 'p') {
      // three dashes are a divider
      if (text === '---') { setPicker(null); actions.docPatch(p.id, b.id, { type: 'hr', html: '' }); setWant({ id: lineAfter(b.id), at: 0 }); return; }
      const m = /^(#{1,3}|-|\*|\[\s?\]|>|1\.)\s$/.exec(text);
      if (m) {
        const type: DocBlockType = m[1].startsWith('#') ? 'h' : m[1] === '>' ? 'quote' : m[1].startsWith('[') ? 'task' : m[1] === '1.' ? 'ol' : 'li';
        setPicker(null);
        actions.docPatch(p.id, b.id, { type, html: '' });
        setWant({ id: b.id, at: 0 });
        return;
      }
    }
    // a line that opens with a name written out in full is given to that person without stopping at the list:
    // "@Marco cut a 15 second version by Friday". A name inside a sentence stays a mention.
    const typed = mentionTyped(el);
    if (typed) {
      const named = people.filter((x) => sameName(x.short, typed));
      if (named.length === 1) { setPicker(null); dropTyped(el); giveTo(b, el, named[0]); return; }
    }
    const slash = /^\/([a-z]*)$/i.exec(text);
    const at = slash ? null : mentionQuery(el);
    if (slash || at !== null) {
      const r = caretRect(el);
      setPicker((cur) => ({ via: slash ? 'slash' : 'at', blockId: b.id, query: slash ? slash[1] : at ?? '', x: cur?.blockId === b.id ? cur.x : r.left, y: r.bottom, i: 0 }));
    } else if (picker) setPicker(null);
    later(b.id, el);
  };

  const onPaste = (b: DocBlock) => (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.clipboardData.files.length) {
      const items = itemsFromTransfer(p, e.clipboardData);
      if (items.length) { commit(b.id, e.currentTarget); const id = putMedia(items, { after: b.id }); if (id) show(id); }
      return;
    }
    const lines = e.clipboardData.getData('text/plain').replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter((l, i, a) => l || (i > 0 && i < a.length - 1));
    if (!lines.length) return;
    document.execCommand('insertText', false, lines[0]);
    const el = e.currentTarget;
    if (lines.length === 1) { later(b.id, el); return; }
    commit(b.id, el);
    let after = b.id;
    lines.slice(1).filter(Boolean).forEach((l) => {
      const m = /^(?:[-*•]\s+|\[\s?\]\s+)/.exec(l);
      const type: DocBlockType = m ? (m[0].startsWith('[') ? 'task' : 'li') : /^#{1,3}\s/.test(l) ? 'h' : 'p';
      const txt = l.replace(/^(?:[-*•]\s+|\[\s?\]\s+|#{1,3}\s+)/, '');
      after = actions.docInsert(p.id, after, { type, html: txt.replace(/&/g, '&amp;').replace(/</g, '&lt;') });
    });
    setWant({ id: after, at: 'end' });
  };

  const addNote = (blockId: string) => {
    const el = page.current?.querySelector<HTMLElement>(`[data-block="${blockId}"]`);
    if (el) setThread({ blockId, rect: el.getBoundingClientRect() });
  };

  /* ---------- the page ---------- */
  const lastIsLine = isLine(blocks[blocks.length - 1]);
  /** the people who make the page have the project's media one press away, as on the Canvas and in the Editor */
  const tools = studio && !ro && !share;
  /** an asked-for picture that got no answer: the line is a line again */
  const unask = (b: DocBlock, how: 'back' | 'left') => {
    setFresh(null);
    actions.docPatch(p.id, b.id, { type: 'p', html: '', items: undefined, make: undefined, board: undefined });
    if (how === 'back') setWant({ id: b.id, at: 0 });
  };
  const snapBy = snap ? sel.person(s, snap.by) : null;
  return (
    <div className={`dv${ro ? ' ro' : ''}${mediaOpen && tools ? ' media-open' : ''}`} data-id={p.id}>
      {snap && snapBy ? (
        <div className="dv-past" role="status">
          <Avatar person={snapBy} size="xs" />
          <span>The page as {snapBy.short} left it, {fmtAgoLong(snap.at)}</span>
          {studio && !readOnly ? <button type="button" className="btn xs" onClick={() => { actions.docRestore(p.id, snap.id); setQuery({ h: null }); toast('Restored. What it said before is in the history.'); }}>Restore</button> : null}
          <button type="button" className="btn xs ghost" onClick={() => setQuery({ h: null })}>Back to now</button>
        </div>
      ) : null}
      <div className="dv-scroll" onPointerDown={(e) => {
        // a click on the paper below the last line continues the page (the room around the sheet is not the page)
        if (ro || e.target !== page.current) return;
        const lastEl = page.current?.querySelector<HTMLElement>('.dv-b:last-of-type');
        if (lastEl && e.clientY < lastEl.getBoundingClientRect().bottom) return;
        const last = blocks[blocks.length - 1];
        if (lastIsLine && last && !docText(last.html)) { e.preventDefault(); setWant({ id: last.id, at: 'end' }); }
        else { e.preventDefault(); setWant({ id: actions.docInsert(p.id, blocks.length ? blocks[blocks.length - 1].id : null, { type: 'p' }), at: 0 }); }
      }}>
        <article
          ref={page} className="dv-page"
          {...dragProps}
          onFocusCapture={(e) => { const id = (e.target as HTMLElement).dataset?.edit; if (id) { lastAt.current = id; filling.current = null; setCur(id); } }}
          onBlurCapture={(e) => {
            // the toolbar and its style list act on the line that was left; anywhere else, it rests
            const to = e.relatedTarget as HTMLElement | null;
            if (to?.closest('.dv-page, .dv-fmt, .menu')) return;
            if ((e.target as HTMLElement).dataset?.edit) setCur(null);
          }}
          onClick={(e) => {
            const t = thingAt(e.target);
            if (!t) return;
            e.preventDefault();
            setPeek(null);
            // the Library is the studio's; what sits in someone's own library opens for them alone
            if (studio && t.item && sel.library(s, undefined, t.item.workspaceId).some((i) => i.id === t.item!.id)) navigate(routes.libraryItem(t.item.id));
          }}
          onPointerOver={(e) => {
            if (e.pointerType !== 'mouse') return;
            const t = thingAt(e.target);
            setPeek(t?.item ? { item: t.item, rect: t.a.getBoundingClientRect() } : null);
          }}
          onPointerLeave={() => setPeek(null)}
        >
          <h1
            ref={title}
            className="dv-title"
            data-ph="Untitled"
            contentEditable={!ro && !snap}
            suppressContentEditableWarning
            spellCheck={false}
            role="textbox"
            aria-label="Title"
            onBlur={(e) => { const t = (e.currentTarget.textContent ?? '').trim(); if (t && t !== p.title) actions.renameProject(p.id, t); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault();
                e.currentTarget.blur();
                const first = blocks.find(isLine);
                setWant({ id: first && (e.key === 'ArrowDown' || !docText(first.html)) ? first.id : actions.docInsert(p.id, null, { type: 'p' }), at: e.key === 'Enter' ? 0 : 'end' });
              }
            }}
            onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); }}
          >{snap ? snap.title : untitled ? '' : p.title}</h1>

          {blocks.map((b, i) => {
            const mine = notes.filter((n) => n.blockId === b.id && n.status !== 'resolved');
            const cls = `dv-b t-${b.type}${b.align ? ` al-${b.align}` : ''}${b.done ? ' done' : ''}${flash === b.id ? ' flash' : ''}${thread?.blockId === b.id ? ' noted' : ''}${drop?.into === b.id ? ' drop' : ''}`;
            if (b.type === 'hr') return (
              <div key={b.id} className={cls} data-block={b.id} role="separator">
                <hr />
                {!ro ? <button type="button" className="dv-hr-x" aria-label="Remove the divider" title="Remove" onClick={() => actions.docRemove(p.id, b.id)}><Icon name="close" size={13} /></button> : null}
              </div>
            );
            // a numbered line counts from the first of its run
            let num = 0;
            if (b.type === 'ol') for (let j = i; j >= 0 && blocks[j].type === 'ol'; j -= 1) num += 1;
            if (b.type === 'media') return <div key={b.id} className={cls} data-block={b.id}><MediaBlock project={p} block={b} ro={ro} /></div>;
            if (b.type === 'frame') return <div key={b.id} className={cls} data-block={b.id}><FrameBlock project={p} block={b} ro={ro} /></div>;
            if (b.type === 'cut') return <div key={b.id} className={cls} data-block={b.id}><CutBlock project={p} block={b} ro={ro} /></div>;
            if (b.type === 'gallery') {
              // an empty one is a question, and only the people who write the page are asked
              if (ro && !b.items?.length) return null;
              return <div key={b.id} className={cls} data-block={b.id}><GalleryBlock project={p} block={b} ro={ro} focus={fresh === b.id} onMade={() => { setFresh(null); setWant({ id: lineAfter(b.id), at: 0 }); }} onCancel={(how) => unask(b, how)} /></div>;
            }
            const only = blocks.length === 1 && !docText(b.html);
            return (
              <div key={b.id} className={cls} data-block={b.id}>
                {b.type === 'task' ? (
                  <button
                    key="lead" type="button" className="dv-check" role="checkbox" aria-checked={!!b.done} disabled={ro && b.assigneeId !== s.viewer.personId}
                    aria-label={b.done ? 'Done. Mark as not done' : 'Mark as done'} onClick={() => actions.toggleTask(p.id, b.id)}
                  ><Icon name="check" size={13} /></button>
                ) : b.type === 'li' ? <span key="lead" className="dv-dot" aria-hidden="true" /> : b.type === 'ol' ? <span key="lead" className="dv-num" aria-hidden="true">{num}.</span> : null}
                <Line
                  key="ed" b={b} ro={ro}
                  label={b.type === 'task' ? 'Task' : b.type === 'h' ? 'Heading' : 'Text'}
                  placeholder={ro ? undefined : PLACEHOLDER[b.type] ?? (only || i === 0 ? 'Write the brief, or press / for more' : 'Press / for more')}
                  onKeyDown={onKeyDown(b, i)} onInput={onInput(b)} onPaste={onPaste(b)}
                  onBlur={(el) => { commit(b.id, el); if (picker?.blockId === b.id) window.setTimeout(() => setPicker((cur) => (cur?.blockId === b.id ? null : cur)), 120); }}
                />
                {b.type === 'task' ? <TaskMeta key="meta" p={p} b={b} ro={ro} /> : null}
                {!snap ? (
                  <button
                    key="note" type="button" className={`dv-pin${mine.length ? ' has' : ''}`} contentEditable={false}
                    aria-label={mine.length ? `${mine.length} ${mine.length === 1 ? 'comment' : 'comments'} on this line` : 'Comment on this line'} title={mine.length ? undefined : 'Comment on this line'}
                    onClick={() => addNote(b.id)}
                  >{mine.length > 1 ? mine.length : mine.length ? '' : <Icon name="note" size={15} />}</button>
                ) : null}
              </div>
            );
          })}
          {drop && drop.y !== undefined && !drop.into ? <div className="dv-dropline" style={{ top: drop.y }} aria-hidden="true" /> : null}
        </article>
        {!ro ? (
          <DocToolbar
            block={curBlock} marks={curBlock ? marks : NO_MARKS}
            canUndo={hist.current.past.length > 0} canRedo={hist.current.future.length > 0}
            onUndo={() => stepPage('undo')} onRedo={() => stepPage('redo')}
            onType={setKind} onAlign={setAlign} onMark={setMark} onDivider={addDivider}
          />
        ) : null}
      </div>

      {tools ? (
        <div className="dv-tools">
          <div className="ck2-isl dv-isl" role="toolbar" aria-label="Page tools" aria-orientation="vertical">
            <IslandButton
              label={mediaOpen ? 'Close media' : 'Media'} icon="plus" primary pressed={mediaOpen} expanded={mediaOpen}
              controls={mediaOpen ? mediaPanelId(p.id) : undefined} className="ck2-plus" onClick={toggleMedia}
            />
          </div>
          <AssetsDrawer project={p} open={mediaOpen} onToggle={toggleMedia} floating />
        </div>
      ) : null}
      {tools ? (
        <input
          ref={fileRef} type="file" multiple hidden accept="video/*,image/*,audio/*"
          onChange={(e) => {
            const fs = [...(e.target.files ?? [])];
            e.target.value = '';
            const at = uploadFor.current;
            uploadFor.current = null;
            const added = fs.length ? ingest(p.id, fs, DOC_FOLDER).added : [];
            if (!added.length) { if (fs.length) toast('Only video, pictures and sound go in the page'); return; }
            const id = putMedia(added.map((u) => ({ id: dm(), gen: u.id })), { after: at });
            if (id) show(id);
          }}
        />
      ) : null}

      {picker && picks.length ? createPortal(
        <div className="menu dv-pick" role="listbox" aria-label={picker.via === 'at' ? 'People and the Library' : 'Turn this line into'} style={{ left: Math.max(8, Math.min(picker.x - 8, window.innerWidth - 268)), top: Math.min(picker.y + 6, window.innerHeight - Math.min(picks.length * 36 + 64, 340)), width: 260, maxHeight: 332 }}>
          {picks.map((k, n) => {
            const prev = picks[n - 1];
            const head = picker.via === 'at' ? (k.kind !== prev?.kind ? (k.kind === 'person' ? 'Give this line to' : 'Library') : null)
              : !picker.query && 'group' in k && (!prev || !('group' in prev) || prev.group !== k.group) ? k.group : null;
            return (
              <div key={k.kind === 'lib' ? k.id : k.label} data-on={n === picker.i || undefined}>
                {head ? <div className="menu-h">{head}</div> : null}
                <button
                  type="button" role="option" aria-selected={n === picker.i} className={`menu-i${n === picker.i ? ' on' : ''}`}
                  onPointerDown={(e) => { e.preventDefault(); choose(k); }} onPointerEnter={() => setPicker((cur) => (cur ? { ...cur, i: n } : cur))}
                >
                  {k.kind === 'person' ? <Avatar person={k.person} size="xs" />
                    : k.kind === 'lib' ? <span className="at-th" aria-hidden="true">{k.image ? <img src={k.image} alt="" loading="lazy" /> : <Icon name={k.icon ?? 'library'} size={14} />}</span>
                    : k.kind === 'ava' ? <AvaGlyph size={16} />
                    : <Icon name={k.icon} />}
                  <span className="ellipsis">{k.label}</span>
                  {k.kind === 'person' ? <small>{k.person.title}</small> : k.kind === 'lib' && k.hint ? <small>{k.hint}</small> : null}
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      ) : null}

      {peek && !picker ? createPortal(<Peek item={peek.item} rect={peek.rect} studio={studio} />, document.body) : null}

      {bar && !ro ? createPortal(
        <div className="dv-bar" role="toolbar" aria-label="Format" style={{ left: Math.max(150, Math.min(bar.x, window.innerWidth - 150)), top: Math.max(8, bar.y - 46) }} onPointerDown={(e) => e.preventDefault()}>
          <button type="button" className="dv-bar-see" title="Show these words as pictures  ⌘↵" onClick={() => visualise(bar.blockId, window.getSelection()?.toString() ?? '')}><AvaGlyph size={14} />Visualise</button>
          <span className="dv-bar-sep dv-bar-fmt" />
          <button type="button" className="ib sm dv-bar-fmt" aria-label="Bold" title="Bold  ⌘B" onClick={() => { document.execCommand('bold'); commit(bar.blockId); }}><Icon name="bold" size={16} /></button>
          <button type="button" className="ib sm dv-bar-fmt" aria-label="Italic" title="Italic  ⌘I" onClick={() => { document.execCommand('italic'); commit(bar.blockId); }}><Icon name="italic" size={16} /></button>
          <span className="dv-bar-sep dv-bar-fmt" />
          <button type="button" className="ib sm dv-bar-fmt" aria-label="Heading" title="Heading" onClick={() => { const b = blocks.find((x) => x.id === bar.blockId); const el = lineEl(bar.blockId); if (b && el) actions.docPatch(p.id, b.id, { type: b.type === 'h' ? 'p' : 'h', html: clean(el.innerHTML) }); setBar(null); }}><Icon name="heading" size={16} /></button>
          <button type="button" className="ib sm dv-bar-fmt" aria-label="Task" title="Task" onClick={() => { const b = blocks.find((x) => x.id === bar.blockId); const el = lineEl(bar.blockId); if (b && el) actions.docPatch(p.id, b.id, { type: b.type === 'task' ? 'p' : 'task', html: clean(el.innerHTML) }); setBar(null); }}><Icon name="checkCircle" size={16} /></button>
          <span className="dv-bar-sep" />
          <button type="button" className="ib sm" aria-label="Comment on this line" title="Note" onClick={() => { const id = bar.blockId; setBar(null); window.getSelection()?.removeAllRanges(); addNote(id); }}><Icon name="note" size={16} /></button>
        </div>,
        document.body,
      ) : null}

      {thread ? <LineNotes p={p} blockId={thread.blockId} notes={notes.filter((n) => n.blockId === thread.blockId)} anchor={thread.rect} onClose={() => setThread(null)} /> : null}
    </div>
  );
}
