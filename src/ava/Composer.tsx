/* The composer: one quiet field that grows with what you type, and nothing else until it is needed.

   A line about video usually points at something, so the field can hold what you point at as small frames above
   the words. The plus at its left edge is the one way to attach, the same wherever the chat is shown (a project's
   panel, a page of its own, beside another page, a phone's sheet): files from the computer, the moment on screen
   when a video is in the Editor, a video, footage and pictures, anything in the Library. Files can also be dropped
   or pasted, a video named with "@" (which also names someone on the project, or AVA), and "/" picks a skill or
   anything else in the Library; the same list ends with the model and the way into the Library. The arrow that
   sends appears with the first letter. Enter sends, Shift+Enter is a new line. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { KIND_LABEL, fmtTime, sel, useAppState } from '@/data/store';
import type { AvaRef, GenKind, LibraryItem, LibraryKind, Person } from '@/data/types';
import { navigate, routes, useLocation } from '@/app/router';
import { AVA_WRITE } from '@/shell/events';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { editor } from '@/screens/project/video/clock';
import { isAssetDrag, isFileDrag, readDrag } from '@/screens/project/media/assets';
import { MODELS, readModel, saveModel, type AvaModel } from './engine';
import { ModeSwitch, StopGlyph } from './glyphs';
import { Still } from './Frames';
import { pointing, refKey, usePointing } from './picks';
import { editorFor, momentText, playheadNow } from './stills';

type Ref = { id: string; name: string; kind: LibraryKind };
type Picking = { mode: '/' | '@' | '+'; q: string; start: number; i: number };
/** a row in the "/" menu (something to use, or the way into the Library) or in the "@" menu (someone to speak to,
    or something to point at: a video, a piece of footage, a picture) */
type Opt =
  | { t: 'item'; it: LibraryItem; head?: string } | { t: 'model' } | { t: 'lib' } | { t: 'person'; p: Person } | { t: 'ava' }
  | { t: 'point'; ref: AvaRef; name: string; sub: string; pic?: string; head?: string }
  /** the plus: files from the computer, and the moment on screen */
  | { t: 'upload' } | { t: 'moment'; time: number };

/** what a file is, for the field: a picture, a clip or a sound (anything else is not something to point at) */
const kindOf = (f: File): GenKind | null => (f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : null);

/** unsent text per thread, so closing the panel or switching projects doesn't lose it */
const drafts = new Map<string, { text: string; refs: Ref[] }>();

const words = (q: string, name: string) => !q || name.toLowerCase().split(/[\s:,·-]+/).some((w) => w.startsWith(q)) || name.toLowerCase().includes(q);

/** what is being typed is something to generate: the console is one press away, and its half of the switch says so */
const MAKES_RE = /^\s*(?:generate|create|make|render|draw|animate|design|give me)\b.{0,60}\b(?:images?|pictures?|photos?|stills?|shots?|videos?|clips?|frames?|animations?|music|tracks?|sound effects?|voice ?overs?)\b/i;

export function Composer({ thread, projectId, people, busy, autoFocus, onSend, onStop, go = navigate, placeholder, onConsole }: {
  thread: string;
  projectId?: string;
  /** the people "@" can name: the chat of a project passes its team; without it the box speaks to AVA alone */
  people?: Person[];
  busy: boolean;
  autoFocus: boolean;
  onSend: (text: string, model: AvaModel, refs?: AvaRef[]) => void;
  onStop: () => void;
  /** how the composer leaves the dock (the Library row); the panel closes its phone sheet first */
  go?: (to: string) => void;
  placeholder?: string;
  /** the field opens into the generation console (Console mode), and what is typed goes with it */
  onConsole?: (text: string) => void;
}) {
  const s = useAppState();
  const [text, setText] = useState(() => drafts.get(thread)?.text ?? '');
  const [refs, setRefs] = useState<Ref[]>(() => drafts.get(thread)?.refs ?? []);
  const [pick, setPick] = useState<Picking | null>(null);
  const [model, setModel] = useState<AvaModel>(readModel);
  const [over, setOver] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const { path } = useLocation();
  const listId = useId();
  const focusTimer = useRef(0);
  const held = usePointing(thread);
  const studio = s.viewer.role === 'studio';

  useEffect(() => { drafts.set(thread, { text, refs }); }, [thread, text, refs]);

  // words handed over from somewhere else (a clip's menu in the Editor): they are written here, ready to go on
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; thread?: string }>).detail;
      const t = d?.text;
      if (typeof t !== 'string' || (d.thread && d.thread !== thread)) return;
      setText(t);
      requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(t.length, t.length); } });
    };
    window.addEventListener(AVA_WRITE, on);
    return () => window.removeEventListener(AVA_WRITE, on);
  }, [thread]);

  // grow with the text, up to about seven lines
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus) ta.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(focusTimer.current);
    // only when the dock opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lib = useMemo(() => sel.library(s), [s]);
  const has = (id: string) => refs.some((r) => r.id === id);

  /** skills first; once something is typed, matching Library items too; the Library row always closes the list */
  const found = useMemo(() => {
    if (!pick) return { skills: [] as LibraryItem[], items: [] as LibraryItem[] };
    const q = pick.q.toLowerCase();
    const hit = (i: LibraryItem) => !q || i.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || i.name.toLowerCase().includes(q) || KIND_LABEL[i.kind].many.toLowerCase().startsWith(q);
    const free = lib.filter((i) => !has(i.id) && hit(i));
    return {
      skills: free.filter((i) => i.kind === 'skill').slice(0, 6),
      items: q ? free.filter((i) => i.kind !== 'skill').slice(0, 4) : [],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, lib, refs]);

  /** "@": who is here, then what can be pointed at: videos first, then this project's footage and pictures.
      The plus: files from the computer and the moment on screen first, then the same things, then the Library. */
  const who: Opt[] = useMemo(() => {
    if (!pick || pick.mode === '/') return [];
    const q = pick.q.toLowerCase();
    const plus = pick.mode === '+';
    const hit = (x: Person) => !q || x.short.toLowerCase().startsWith(q) || x.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
    const out: Opt[] = plus ? [] : [...(people ?? []).filter(hit).map((p) => ({ t: 'person' as const, p })), ...(people && (!q || 'ava'.startsWith(q)) ? [{ t: 'ava' as const }] : [])];
    if (!studio) return out;
    if (plus && !q) {
      out.push({ t: 'upload' });
      const c = projectId && path === `/p/${projectId}` && !held.some((r) => r.k === 'moment') ? editorFor({ projectId }) : null;
      if (c && c.len > 0) out.push({ t: 'moment', time: Math.floor(c.t) });
    }
    const taken = new Set(held.map(refKey));
    const add = (o: Extract<Opt, { t: 'point' }>, head: string) => { if (!taken.has(refKey(o.ref))) out.push({ ...o, head: out.some((x) => x.t === 'point' && x.head === head) ? undefined : head }); };
    const here = projectId ? sel.project(s, projectId) : undefined;
    if (here) {
      const tls = sel.timelines(s, here.id);
      tls.filter((tl) => words(q, tl.name)).slice(0, q ? 4 : 2).forEach((tl) => {
        const v = sel.latest(s, here.id, tl.id);
        add({ t: 'point', ref: { k: 'video', projectId: here.id, tl: tl.id }, name: tl.name, sub: v ? `v${v.n} · ${fmtTime(v.duration)}` : 'Not rendered yet', pic: v?.poster ?? here.poster }, 'Videos');
      });
      sel.generations(s, here.id).filter((g) => g.status === 'ready' && g.kind !== 'audio' && !!g.src && words(q, g.prompt)).slice(0, q ? 6 : 4).forEach((g) => {
        add({ t: 'point', ref: { k: 'media', id: g.id, name: g.prompt, kind: g.kind, src: g.src, poster: g.poster, aspect: g.aspect, duration: g.duration }, name: g.prompt, sub: g.kind === 'video' ? 'Clip' : 'Picture', pic: g.kind === 'image' ? g.src : g.poster }, 'Footage and pictures');
      });
    } else {
      sel.projects(s).filter((p) => words(q, p.title)).slice(0, q ? 6 : 5).forEach((p) => {
        const v = sel.latest(s, p.id);
        add({ t: 'point', ref: { k: 'video', projectId: p.id }, name: p.title, sub: v ? `v${v.n} · ${fmtTime(v.duration)}` : 'No render yet', pic: v?.poster ?? p.poster }, 'Videos');
      });
    }
    if (plus) {
      // creative assets: what the Library keeps (a character, a product, a style, a voice) goes with the words as a chip
      lib.filter((i) => i.kind !== 'skill' && !has(i.id) && words(q, i.name)).slice(0, q ? 8 : 5)
        .forEach((it, n) => out.push({ t: 'item', it, head: n === 0 ? 'Library' : undefined }));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, people, studio, held, projectId, s, path, refs]);
  const options: Opt[] = useMemo(
    () => (!pick ? [] : pick.mode !== '/' ? who : [...found.skills.map((it) => ({ t: 'item' as const, it })), ...found.items.map((it) => ({ t: 'item' as const, it })), ...(pick.q ? [] : [{ t: 'model' as const }]), { t: 'lib' as const }]),
    [pick, found, who],
  );

  const focusAt = (pos?: number) => {
    window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => {
      const el = ta.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      if (pos !== undefined) el.setSelectionRange(pos, pos);
    }, 0);
  };

  const addRef = (it: LibraryItem) => setRefs((r) => (r.some((x) => x.id === it.id) ? r : [...r, { id: it.id, name: it.name, kind: it.kind }]));

  /** typing "/" or "@" after a space (or at the start) opens its picker; what follows filters it */
  const detect = (value: string, caret: number | null) => {
    const m = /(^|\s)([/@])([^\s@/]{0,24})$/.exec(value.slice(0, caret ?? value.length));
    if (!m || (m[2] === '@' && !people && !studio)) { setPick(null); return; }
    const mode = m[2] as Picking['mode'];
    const q = m[3];
    const start = (caret ?? value.length) - q.length - 1;
    setPick((p) => ({ mode, q, start, i: p && p.mode === mode && p.q === q ? p.i : 0 }));
  };

  /** files become what the next line points at: pictures, clips and sounds */
  const addFiles = (files: Iterable<File>) => {
    let n = 0;
    for (const f of files) {
      const kind = kindOf(f);
      if (!kind || n >= 6) continue;
      n += 1;
      pointing.add(thread, { k: 'media', name: f.name.replace(/\.[^.]+$/, '') || f.name, kind, src: URL.createObjectURL(f) });
    }
    return n;
  };
  const openPlus = () => { setPick((p) => (p?.mode === '+' ? null : { mode: '+', q: '', start: 0, i: 0 })); };
  // the plus's list goes when something outside the field is pressed
  useEffect(() => {
    if (pick?.mode !== '+') return;
    const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setPick(null); };
    document.addEventListener('pointerdown', out, true);
    return () => document.removeEventListener('pointerdown', out, true);
  }, [pick?.mode]);

  const choose = (o: Opt) => {
    const el = ta.current;
    if (o.t === 'upload') { setPick(null); fileIn.current?.click(); return; }
    if (o.t === 'moment') {
      setPick(null);
      editor.clock?.pause();
      const at = projectId ? playheadNow(projectId) : null;
      if (at) pointing.add(thread, { k: 'moment', ...at });
      focusAt();
      return;
    }
    if (pick?.mode === '+') {
      // nothing was typed to find it: the words stay as they are
      setPick(null);
      if (o.t === 'point') pointing.add(thread, o.ref); else if (o.t === 'item') addRef(o.it);
      focusAt();
      return;
    }
    if (o.t === 'person' || o.t === 'ava') {
      // a name stays in the words, as it would in any chat
      const ins = `@${o.t === 'ava' ? 'AVA' : o.p.short} `;
      if (pick && el) {
        const caret = el.selectionStart ?? text.length;
        setText(text.slice(0, pick.start) + ins + text.slice(Math.max(caret, pick.start + 1)));
        focusAt(pick.start + ins.length);
      }
      setPick(null);
      return;
    }
    if (o.t === 'model') {
      // the next model in the list; the row stays under the pointer so it can be pressed again
      const next = MODELS[(MODELS.findIndex((m) => m.value === model) + 1) % MODELS.length].value;
      setModel(next);
      saveModel(next);
      return;
    }
    // everything else leaves the words: what was typed to find it is taken out
    if (pick && el) {
      const caret = el.selectionStart ?? text.length;
      setText(text.slice(0, pick.start) + text.slice(Math.max(caret, pick.start + 1)));
      if (o.t !== 'lib') focusAt(pick.start);
    }
    setPick(null);
    if (o.t === 'lib') { go('/library/shelf'); return; }
    // what is pointed at sits over the words as a frame
    if (o.t === 'point') { pointing.add(thread, o.ref); return; }
    addRef(o.it);
  };

  const submit = () => {
    if (busy) return;
    const body = text.trim();
    if (!body && !refs.length && !held.length) return;
    const tokens = refs.map((r) => `${r.kind === 'skill' ? '/' : '@'}[${r.name}]`);
    onSend([...tokens, body].filter(Boolean).join(' '), model, held.length ? held : undefined);
    // the first line of a new conversation takes this field away with it: what was kept for it goes now, not on the next draw
    drafts.delete(thread);
    setText('');
    setRefs([]);
    setPick(null);
    pointing.clear(thread);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (pick) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPick(null); return; }
      if (options.length) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const d = e.key === 'ArrowDown' ? 1 : -1;
          setPick({ ...pick, i: (pick.i + d + options.length) % options.length });
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) { e.preventDefault(); choose(options[Math.min(pick.i, options.length - 1)]); return; }
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); return; }
    if (e.key === 'Backspace' && !text) {
      if (refs.length) { e.preventDefault(); setRefs((r) => r.slice(0, -1)); }
      else if (held.length) { e.preventDefault(); pointing.remove(thread, held[held.length - 1]); }
    }
  };

  /* ---------- footage dropped on the field: from the Media Panel, or files from the desktop ---------- */
  const carries = (e: DragEvent<HTMLElement>) => studio && (isAssetDrag(e) || isFileDrag(e));
  const onDragOver = (e: DragEvent<HTMLFormElement>) => { if (!carries(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!over) setOver(true); };
  const onDragLeave = (e: DragEvent<HTMLFormElement>) => { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX <= r.left || e.clientX >= r.right || e.clientY <= r.top || e.clientY >= r.bottom) setOver(false); };
  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    if (!carries(e)) return;
    e.preventDefault();
    setOver(false);
    const a = readDrag(e);
    if (a) {
      if (a.kind !== 'audio') pointing.add(thread, { k: 'media', id: a.id, name: a.name, kind: a.kind, src: a.src, poster: a.poster });
    } else addFiles(Array.from(e.dataTransfer.files ?? []));
    focusAt();
  };
  /** a picture or a clip pasted into the words is attached, not typed */
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!studio) return;
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => kindOf(f));
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  };
  /** the keys of the plus's own search: the same list, the same keys */
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!pick) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPick(null); focusAt(); return; }
    if (!options.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick({ ...pick, i: (pick.i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length }); return; }
    if (e.key === 'Enter') { e.preventDefault(); choose(options[Math.min(pick.i, options.length - 1)]); }
  };

  const active = pick && options.length ? `${listId}-${Math.min(pick.i, options.length - 1)}` : undefined;

  const ready = !!text.trim() || refs.length > 0 || held.length > 0;
  const modelHint = MODELS.find((m) => m.value === model)?.hint;

  return (
    <div className="av-comp-wrap" ref={wrap}>
      <input ref={fileIn} type="file" hidden multiple accept="image/*,video/*,audio/*" aria-hidden="true" tabIndex={-1} onChange={(e) => { addFiles(Array.from(e.currentTarget.files ?? [])); e.currentTarget.value = ''; focusAt(); }} />
      {pick && pick.mode !== '/' ? (
        options.length || pick.mode === '+' ? (
          <div className={`av-pick${pick.mode === '+' ? ' av-pick-plus' : ''}`} role="listbox" id={listId} aria-label={pick.mode === '+' ? 'Attach' : 'People, videos and footage'}>
            {pick.mode === '+' ? (
              <input
                className="av-pick-q" autoFocus placeholder="Search" aria-label="Search what to attach" value={pick.q}
                onChange={(e) => setPick({ ...pick, q: e.target.value, i: 0 })} onKeyDown={onSearchKey}
              />
            ) : null}
            {options.map((o, i) => {
              if (o.t === 'model' || o.t === 'lib') return null;
              const head = o.t === 'point' || o.t === 'item' ? o.head : undefined;
              return (
                <div key={o.t === 'person' ? o.p.id : o.t === 'ava' ? 'ava' : o.t === 'point' ? refKey(o.ref) : o.t === 'item' ? o.it.id : o.t} style={{ display: 'contents' }}>
                  {head ? <div className="av-pick-h">{head}</div> : null}
                  <div
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === pick.i}
                    className={`av-opt av-opt-who${o.t === 'point' ? ' av-opt-point' : ''}`}
                    data-opt={o.t}
                    onPointerDown={(e) => e.preventDefault()}
                    onPointerEnter={() => setPick({ ...pick, i })}
                    onClick={() => choose(o)}
                  >
                    {o.t === 'upload' ? (
                      <>
                        <span className="av-opt-ic" aria-hidden="true"><Icon name="upload" size={14} /></span>
                        <span className="ellipsis">Upload a file</span>
                      </>
                    ) : o.t === 'moment' ? (
                      <>
                        <span className="av-opt-ic" aria-hidden="true"><Icon name="frame" size={14} /></span>
                        <span className="ellipsis">Current frame</span>
                        <small className="tc">{fmtTime(o.time)}</small>
                      </>
                    ) : o.t === 'item' ? (
                      <>
                        {o.it.images[0] ? <span className="av-opt-th" style={{ backgroundImage: `url(${o.it.images[0]})` }} aria-hidden="true" /> : <span className="av-opt-ic" aria-hidden="true"><Icon name={KIND_LABEL[o.it.kind].icon} size={14} /></span>}
                        <span className="ellipsis">{o.it.name}</span>
                        <small className="ellipsis">{KIND_LABEL[o.it.kind].one}</small>
                      </>
                    ) : o.t === 'person' ? (
                      <>
                        <Avatar person={o.p} size="sm" />
                        <span className="ellipsis">{o.p.name}</span>
                        <small className="ellipsis">{o.p.title}</small>
                      </>
                    ) : o.t === 'ava' ? (
                      <>
                        <span className="av-opt-ava" aria-hidden="true"><AvaGlyph size={14} /></span>
                        <span className="ellipsis">AVA</span>
                        <small>Does the work</small>
                      </>
                    ) : (
                      <>
                        <span className="av-opt-th" style={o.pic ? { backgroundImage: `url(${o.pic})` } : undefined} aria-hidden="true" />
                        <span className="ellipsis">{o.name}</span>
                        <small className="ellipsis">{o.sub}</small>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null
      ) : pick ? (
        <div className="av-pick" role="listbox" id={listId} aria-label="Skills and the Library">
          <div className="av-pick-h">Skills</div>
          {!found.skills.length ? <div className="av-opt-none">{pick.q ? <>No skill matches “{pick.q}”.</> : 'No skills yet.'}</div> : null}
          {options.map((o, i) => {
            if (o.t !== 'item' && o.t !== 'lib' && o.t !== 'model') return null;
            const lead = o.t === 'item' && o.it.kind !== 'skill' && found.items[0] === o.it;
            const tail = o.t === 'model' || (o.t === 'lib' && !options.some((x) => x.t === 'model'));
            return (
              <div key={o.t === 'item' ? o.it.id : o.t} style={{ display: 'contents' }}>
                {lead ? <div className="av-pick-h">From the Library</div> : null}
                {tail ? <div className="av-pick-sep" role="presentation" /> : null}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === pick.i}
                  className={`av-opt${o.t === 'item' ? '' : ' av-opt-lib'}`}
                  data-id={o.t === 'item' ? o.it.id : o.t === 'lib' ? 'library' : 'model'}
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerEnter={() => setPick({ ...pick, i })}
                  onClick={() => choose(o)}
                >
                  {o.t === 'lib' ? (
                    <>
                      <span className="av-opt-ic" aria-hidden="true"><Icon name="library" size={14} /></span>
                      <span className="ellipsis">Open the Library</span>
                      <small><Icon name="external" size={12} /></small>
                    </>
                  ) : o.t === 'model' ? (
                    <>
                      <span className="av-opt-ic" aria-hidden="true"><Icon name="bolt" size={14} /></span>
                      <span className="ellipsis">Model: {model}</span>
                      <small className="ellipsis">{modelHint}</small>
                    </>
                  ) : (
                    <>
                      {o.it.images[0] ? <span className="av-opt-th" style={{ backgroundImage: `url(${o.it.images[0]})` }} aria-hidden="true" /> : <span className="av-opt-ic" aria-hidden="true"><Icon name={KIND_LABEL[o.it.kind].icon} size={14} /></span>}
                      <span className="ellipsis">{o.it.name}</span>
                      <small>{KIND_LABEL[o.it.kind].one}</small>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      <form className={`av-comp${ready || busy ? ' has' : ''}${over ? ' is-over' : ''}`} onSubmit={(e) => { e.preventDefault(); submit(); }} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
        {held.length || refs.length ? (
          <div className="av-refs">
            {held.map((r) => <Token key={refKey(r)} r={r} onRemove={() => { pointing.remove(thread, r); focusAt(); }} />)}
            {refs.map((r) => {
              // the same chip as anything else the line holds: its picture (or its kind), its name, a way to let go
              const pic = lib.find((x) => x.id === r.id)?.images[0];
              return (
                <span key={r.id} className="av-tok" data-kind="library" data-id={r.id}>
                  <span className={`fr av-tok-f${pic ? '' : ' av-tok-k'}`}>{pic ? <img src={pic} alt="" draggable={false} /> : <Icon name={KIND_LABEL[r.kind].icon} size={14} />}</span>
                  <span className="ellipsis">{r.name}</span>
                  <button type="button" aria-label={`Remove ${r.name}`} onClick={() => { setRefs((x) => x.filter((y) => y.id !== r.id)); focusAt(); }}>
                    <Icon name="close" size={11} />
                  </button>
                </span>
              );
            })}
          </div>
        ) : null}
        {studio ? (
          <button type="button" className="av-plus" onClick={openPlus} aria-haspopup="listbox" aria-expanded={pick?.mode === '+'} aria-label="Attach" title="Attach">
            <Icon name="plus" size={17} />
          </button>
        ) : null}
        <textarea
          ref={ta}
          className="av-ta"
          rows={1}
          value={text}
          placeholder={placeholder ?? (people?.length ? 'Message the team, or ask AVA' : 'Ask AVA')}
          aria-label={people?.length ? 'Message the team or AVA' : 'Message AVA'}
          role="combobox"
          aria-expanded={!!pick}
          aria-controls={pick ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={active}
          enterKeyHint="send"
          onChange={(e) => { setText(e.target.value); detect(e.target.value, e.target.selectionStart); }}
          onSelect={(e) => { if (pick) detect(e.currentTarget.value, e.currentTarget.selectionStart); }}
          onBlur={() => { if (pick?.mode !== '+') setPick(null); }}
          onKeyDown={onKey}
          onPaste={onPaste}
        />
        {onConsole && !busy ? <ModeSwitch mode="chat" hint={MAKES_RE.test(text)} onChange={() => { const now = text; drafts.delete(thread); setText(''); onConsole(now); }} /> : null}
        {busy ? (
          <button type="button" className="ib av-stop" onClick={onStop} aria-label="Stop AVA" title="Stop">
            <StopGlyph />
          </button>
        ) : (
          <button type="submit" className="ib pri av-send" disabled={!ready} tabIndex={ready ? 0 : -1} aria-label="Send" title="Send  ↵">
            <Icon name="arrowUp" />
          </button>
        )}
      </form>
    </div>
  );
}

/** Something the next line points at: its picture, a word for it, and a way to let go of it. */
function Token({ r, onRemove }: { r: AvaRef; onRemove: () => void }) {
  const s = useAppState();
  let pic: ReactNode = null;
  let name = '';
  if (r.k === 'moment') { pic = <Still at={r} className="av-tok-f" />; name = momentText(r); }
  else if (r.k === 'media') {
    const still = r.kind === 'image' ? r.src : r.poster;
    pic = <span className="fr av-tok-f">{still ? <img src={still} alt="" draggable={false} /> : null}</span>;
    // a made shot is named by the sentence that made it, which is too long for a word beside its picture
    name = r.name.length > 26 ? (r.kind === 'video' ? 'Shot' : r.kind === 'image' ? 'Picture' : 'Sound') : r.name;
  }
  else {
    const p = sel.project(s, r.projectId);
    const tl = sel.timeline(s, r.tl);
    const v = p ? sel.latest(s, p.id, tl?.id) : undefined;
    const still = v?.poster ?? p?.poster;
    pic = <span className="fr av-tok-f">{still ? <img src={still} alt="" draggable={false} /> : null}</span>;
    name = tl && p && sel.timelines(s, p.id).length > 1 ? tl.name : p?.title ?? 'Video';
  }
  return (
    <span className="av-tok" data-kind={r.k}>
      {pic}
      <span className={r.k === 'moment' ? 'av-tok-tc' : 'ellipsis'}>{name}</span>
      <button type="button" aria-label={`Stop pointing at ${name}`} onClick={onRemove}><Icon name="close" size={11} /></button>
    </span>
  );
}
