/* The composer: one quiet field that grows with what you type, and nothing else until it is needed.

   A line about video usually points at something, so the field can hold what you point at as small frames above
   the words: the moment under the playhead (the mark at its left edge reads where the playhead is; one press pins
   it), a shot marked up in the thread, footage dragged in from the Media Panel or the desktop, a video named with
   "@". "@" also names someone on the project (or AVA), so the message is for them. "/" picks a skill (or anything
   else in the Library) and it becomes a chip; the same list ends with the model and the way into the Library. The
   arrow that sends appears with the first letter. Enter sends, Shift+Enter is a new line. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { KIND_LABEL, fmtTime, sel, useAppState } from '@/data/store';
import type { AvaRef, LibraryItem, LibraryKind, Person } from '@/data/types';
import { navigate, routes, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { editor } from '@/screens/project/video/clock';
import { isAssetDrag, isFileDrag, readDrag } from '@/screens/project/media/assets';
import { MODELS, readModel, saveModel, type AvaModel } from './engine';
import { StopGlyph } from './glyphs';
import { Still } from './Frames';
import { pointing, refKey, usePointing } from './picks';
import { editorFor, momentText, playheadNow } from './stills';

type Ref = { id: string; name: string; kind: LibraryKind };
type Picking = { mode: '/' | '@'; q: string; start: number; i: number };
/** a row in the "/" menu (something to use, or the way into the Library) or in the "@" menu (someone to speak to,
    or something to point at: a video, a piece of footage, a picture) */
type Opt =
  | { t: 'item'; it: LibraryItem } | { t: 'model' } | { t: 'lib' } | { t: 'person'; p: Person } | { t: 'ava' }
  | { t: 'point'; ref: AvaRef; name: string; sub: string; pic?: string; head?: string };

/** unsent text per thread, so closing the panel or switching projects doesn't lose it */
const drafts = new Map<string, { text: string; refs: Ref[] }>();

const words = (q: string, name: string) => !q || name.toLowerCase().split(/[\s:,·-]+/).some((w) => w.startsWith(q)) || name.toLowerCase().includes(q);

export function Composer({ thread, projectId, people, busy, autoFocus, onSend, onStop, go = navigate }: {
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
}) {
  const s = useAppState();
  const [text, setText] = useState(() => drafts.get(thread)?.text ?? '');
  const [refs, setRefs] = useState<Ref[]>(() => drafts.get(thread)?.refs ?? []);
  const [pick, setPick] = useState<Picking | null>(null);
  const [model, setModel] = useState<AvaModel>(readModel);
  const [over, setOver] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const focusTimer = useRef(0);
  const held = usePointing(thread);
  const studio = s.viewer.role === 'studio';

  useEffect(() => { drafts.set(thread, { text, refs }); }, [thread, text, refs]);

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

  /** "@": who is here, then what can be pointed at: videos first, then this project's footage and pictures */
  const who: Opt[] = useMemo(() => {
    if (!pick || pick.mode !== '@') return [];
    const q = pick.q.toLowerCase();
    const hit = (x: Person) => !q || x.short.toLowerCase().startsWith(q) || x.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
    const out: Opt[] = [...(people ?? []).filter(hit).map((p) => ({ t: 'person' as const, p })), ...(people && (!q || 'ava'.startsWith(q)) ? [{ t: 'ava' as const }] : [])];
    if (!studio) return out;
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
    return out;
  }, [pick, people, studio, held, projectId, s]);
  const options: Opt[] = useMemo(
    () => (!pick ? [] : pick.mode === '@' ? who : [...found.skills.map((it) => ({ t: 'item' as const, it })), ...found.items.map((it) => ({ t: 'item' as const, it })), ...(pick.q ? [] : [{ t: 'model' as const }]), { t: 'lib' as const }]),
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

  const choose = (o: Opt) => {
    const el = ta.current;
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
    if (o.t === 'lib') { go(routes.library()); return; }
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
    } else {
      Array.from(e.dataTransfer.files ?? []).slice(0, 6).forEach((f) => {
        const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : null;
        if (kind) pointing.add(thread, { k: 'media', name: f.name.replace(/\.[^.]+$/, '') || f.name, kind, src: URL.createObjectURL(f) });
      });
    }
    focusAt();
  };

  const active = pick && options.length ? `${listId}-${Math.min(pick.i, options.length - 1)}` : undefined;

  const ready = !!text.trim() || refs.length > 0 || held.length > 0;
  const modelHint = MODELS.find((m) => m.value === model)?.hint;
  const moment = held.find((r) => r.k === 'moment');

  return (
    <div className="av-comp-wrap">
      {pick && pick.mode === '@' ? (
        options.length ? (
          <div className="av-pick" role="listbox" id={listId} aria-label="People, videos and footage">
            {options.map((o, i) => {
              if (o.t !== 'person' && o.t !== 'ava' && o.t !== 'point') return null;
              return (
                <div key={o.t === 'person' ? o.p.id : o.t === 'ava' ? 'ava' : refKey(o.ref)} style={{ display: 'contents' }}>
                  {o.t === 'point' && o.head ? <div className="av-pick-h">{o.head}</div> : null}
                  <div
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === pick.i}
                    className={`av-opt av-opt-who${o.t === 'point' ? ' av-opt-point' : ''}`}
                    onPointerDown={(e) => e.preventDefault()}
                    onPointerEnter={() => setPick({ ...pick, i })}
                    onClick={() => choose(o)}
                  >
                    {o.t === 'person' ? (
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
            {refs.map((r) => (
              <span key={r.id} className="av-ref" data-id={r.id}>
                <Icon name={KIND_LABEL[r.kind].icon} />
                <span className="ellipsis">{r.name}</span>
                <button type="button" aria-label={`Remove ${r.name}`} onClick={() => { setRefs((x) => x.filter((y) => y.id !== r.id)); focusAt(); }}>
                  <Icon name="close" size={11} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        {projectId && studio ? <Aim projectId={projectId} pinned={!!moment} onPin={(at) => { pointing.add(thread, { k: 'moment', ...at }); focusAt(); }} /> : null}
        <textarea
          ref={ta}
          className="av-ta"
          rows={1}
          value={text}
          placeholder={over ? 'Drop it here to point at it' : people?.length ? 'Message the team, or ask AVA' : projectId || !studio ? 'Ask AVA' : 'Ask AVA, or @ a video to talk about it'}
          aria-label={people?.length ? 'Message the team or AVA' : 'Message AVA'}
          role="combobox"
          aria-expanded={!!pick}
          aria-controls={pick ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={active}
          enterKeyHint="send"
          onChange={(e) => { setText(e.target.value); detect(e.target.value, e.target.selectionStart); }}
          onSelect={(e) => { if (pick) detect(e.currentTarget.value, e.currentTarget.selectionStart); }}
          onBlur={() => setPick(null)}
          onKeyDown={onKey}
        />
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

/** The mark at the field's left edge while a video is in the Editor: it reads where the playhead is, and one press
    pins that moment (with its picture) to what you are about to say. */
function Aim({ projectId, pinned, onPin }: { projectId: string; pinned: boolean; onPin: (at: NonNullable<ReturnType<typeof playheadNow>>) => void }) {
  const { path } = useLocation();
  const on = path === `/p/${projectId}`;
  const [t, setT] = useState<number | null>(null);
  useEffect(() => {
    if (!on) { setT(null); return; }
    const read = () => { const c = editorFor({ projectId }); setT(c && c.len > 0 ? Math.floor(c.t) : null); };
    read();
    // each timeline has a clock of its own, so there is no one clock to listen to: look a few times a second
    const id = window.setInterval(read, 300);
    return () => window.clearInterval(id);
  }, [on, projectId]);
  if (!on || t === null || pinned) return null;
  const pin = () => { editor.clock?.pause(); const at = playheadNow(projectId); if (at) onPin(at); };
  return (
    <button type="button" className="av-aim" onClick={pin} aria-label={`Point at ${fmtTime(t)}, the moment on screen`} title="Point at the moment on screen">
      <Icon name="frame" size={14} />
      <span>{fmtTime(t)}</span>
    </button>
  );
}
