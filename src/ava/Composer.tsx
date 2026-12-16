/* The composer: one box that grows with what you type. "@" names someone on the project (or AVA), so the message
   is for them. "/" picks a skill (or anything else in the Library) and it becomes a chip; the last row of that
   menu opens the Library itself. The / button does the same for people who don't type shortcuts. When a video has open comments, a small badge floats just above the
   box: one click adds them to the message as context. The model chip remembers its choice in this browser.
   Enter sends, Shift+Enter is a new line. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { fmtTime, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { LibraryItem, LibraryKind, Note, Person, State } from '@/data/types';
import { navigate, routes, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar, Menu } from '@/ui/parts';
import { MODELS, readModel, saveModel, type AvaModel } from './engine';
import { SlashGlyph, StopGlyph } from './glyphs';

type MenuItems = Parameters<typeof Menu>[0]['items'];
type Ref = { id: string; name: string; kind: LibraryKind };
type Picking = { mode: '/' | '@'; q: string; start: number; i: number };
/** a row in the "/" menu (something to use, or the way into the Library) or in the "@" menu (someone to speak to) */
type Opt = { t: 'item'; it: LibraryItem } | { t: 'lib' } | { t: 'person'; p: Person } | { t: 'ava' };
/** the video's comments, attached to the message as context */
type Ctx = { ids: string[]; label: string };

/** unsent text per thread, so closing the dock or switching projects doesn't lose it */
const drafts = new Map<string, { text: string; refs: Ref[]; ctx: Ctx | null }>();
/** comments the person already added or waved away, per thread: the badge only comes back for new ones */
const seen = new Map<string, Set<string>>();

/** "3 comments on v4" (or across cuts when they sit on more than one version) */
function commentsLabel(s: State, notes: Note[]): string {
  const n = notes.length;
  const words = `${n} ${n === 1 ? 'comment' : 'comments'}`;
  const vids = [...new Set(notes.map((x) => x.versionId))];
  const v = vids.length === 1 ? sel.version(s, vids[0]) : undefined;
  return v ? `${words} on v${v.n}` : words;
}

/** what AVA reads: one line per comment, in front of the message */
function commentsBlock(s: State, ctx: Ctx): string {
  const notes = ctx.ids.map((id) => s.notes.find((n) => n.id === id)).filter((n): n is Note => !!n);
  if (!notes.length) return '';
  const lines = notes.map((n) => `${sel.person(s, n.authorId).short} at ${fmtTime(n.t)}: “${n.body.replace(/\s+/g, ' ').trim()}”`);
  return `Using these ${ctx.label}:\n${lines.join('\n')}\n\n`;
}

/** open comments on the cut being watched: the timeline (?tl) and version (?v) in the URL, else the latest */
function useOpenComments(projectId?: string): Note[] {
  const s = useAppState();
  const { query } = useLocation();
  if (!projectId || !sel.project(s, projectId)) return [];
  const tl = sel.timeline(s, query.get('tl')) ?? sel.timelines(s, projectId)[0];
  if (!tl) return sel.openNotes(s, projectId);
  const vs = sel.visibleVersions(s, projectId, tl.id);
  const v = vs.find((x) => String(x.n) === query.get('v')) ?? vs[vs.length - 1];
  if (!v) return [];
  return sel.notes(s, projectId, v.id).filter((n) => n.status === 'open' || n.status === 'claude');
}

export function Composer({ thread, projectId, people, busy, autoFocus, onSend, onStop, go = navigate }: {
  thread: string;
  projectId?: string;
  /** the people "@" can name: the chat of a project passes its team; without it the box speaks to AVA alone */
  people?: Person[];
  busy: boolean;
  autoFocus: boolean;
  onSend: (text: string, model: AvaModel) => void;
  onStop: () => void;
  /** how the composer leaves the dock (the Library row); the panel closes its phone sheet first */
  go?: (to: string) => void;
}) {
  const s = useAppState();
  const [text, setText] = useState(() => drafts.get(thread)?.text ?? '');
  const [refs, setRefs] = useState<Ref[]>(() => drafts.get(thread)?.refs ?? []);
  const [ctx, setCtx] = useState<Ctx | null>(() => drafts.get(thread)?.ctx ?? null);
  const [, bump] = useState(0);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef(0);
  const [pick, setPick] = useState<Picking | null>(null);
  const [model, setModel] = useState<AvaModel>(readModel);
  const ta = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const focusTimer = useRef(0);

  useEffect(() => { drafts.set(thread, { text, refs, ctx }); }, [thread, text, refs, ctx]);
  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  /* ---------- the comments badge: live, so it shows up the moment someone leaves a comment ---------- */
  const open = useOpenComments(projectId);
  const gone = seen.get(thread);
  const fresh = open.filter((n) => !gone?.has(n.id) && !ctx?.ids.includes(n.id));
  const markSeen = (ids: string[]) => {
    const set = seen.get(thread) ?? new Set<string>();
    ids.forEach((id) => set.add(id));
    seen.set(thread, set);
    bump((x) => x + 1);
  };
  const addComments = () => {
    const ids = [...new Set([...(ctx?.ids ?? []), ...fresh.map((n) => n.id)])];
    const notes = ids.map((id) => s.notes.find((n) => n.id === id)).filter((n): n is Note => !!n);
    setCtx({ ids, label: commentsLabel(s, notes) });
    markSeen(fresh.map((n) => n.id));
    setAdded(true);
    window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => setAdded(false), 1400);
    focusAt();
  };
  const dismiss = () => { markSeen(fresh.map((n) => n.id)); focusAt(); };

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
  const skills = lib.filter((i) => i.kind === 'skill');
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
  /** "@": the people on the project whose name starts with what was typed, then AVA */
  const who: Opt[] = useMemo(() => {
    if (!pick || pick.mode !== '@') return [];
    const q = pick.q.toLowerCase();
    const hit = (x: Person) => !q || x.short.toLowerCase().startsWith(q) || x.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q));
    return [...(people ?? []).filter(hit).map((p) => ({ t: 'person' as const, p })), ...(!q || 'ava'.startsWith(q) ? [{ t: 'ava' as const }] : [])];
  }, [pick, people]);
  const options: Opt[] = useMemo(
    () => (!pick ? [] : pick.mode === '@' ? who : [...found.skills.map((it) => ({ t: 'item' as const, it })), ...found.items.map((it) => ({ t: 'item' as const, it })), { t: 'lib' as const }]),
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
    if (!m || (m[2] === '@' && !people)) { setPick(null); return; }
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
    if (pick && el) {
      const caret = el.selectionStart ?? text.length;
      setText(text.slice(0, pick.start) + text.slice(Math.max(caret, pick.start + 1)));
      if (o.t === 'item') focusAt(pick.start);
    }
    setPick(null);
    if (o.t === 'lib') { go(routes.library()); return; }
    addRef(o.it);
  };
  const openLibrary = () => go(routes.library());

  const submit = () => {
    if (busy) return;
    const body = text.trim();
    if (!body && !refs.length && !ctx) return;
    const tokens = refs.map((r) => `${r.kind === 'skill' ? '/' : '@'}[${r.name}]`);
    const lead = ctx ? commentsBlock(s, ctx) : '';
    onSend(lead + [...tokens, body].filter(Boolean).join(' '), model);
    setText('');
    setRefs([]);
    setCtx(null);
    setPick(null);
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
    if (e.key === 'Backspace' && !text && refs.length) { e.preventDefault(); setRefs((r) => r.slice(0, -1)); return; }
    if (e.key === 'Backspace' && !text && ctx) { e.preventDefault(); setCtx(null); }
  };

  const skillItems: MenuItems = [
    ...(skills.length
      ? [
          { header: 'Skills' },
          ...skills.slice(0, 8).map((i) => ({ label: i.name, icon: 'skill', disabled: has(i.id), onSelect: () => { addRef(i); focusAt(); } })),
        ]
      : [{ header: 'No skills yet' }]),
    'sep' as const,
    { label: 'Open the Library', icon: 'library', onSelect: openLibrary },
  ];
  const modelItems: MenuItems = [
    { header: 'Model' },
    ...MODELS.map((m) => ({ label: m.value, hint: m.hint, checked: m.value === model, onSelect: () => { setModel(m.value); saveModel(m.value); } })),
  ];

  const active = pick && options.length ? `${listId}-${Math.min(pick.i, options.length - 1)}` : undefined;

  return (
    <div className="av-comp-wrap">
      {!pick && fresh.length ? (
        <div className="av-cbadge" role="status" key={fresh.map((n) => n.id).join()}>
          <span className="av-cbadge-dot" aria-hidden="true" />
          <span className="av-cbadge-t ellipsis">{commentsLabel(s, fresh)}</span>
          <button type="button" className="av-cbadge-add" onClick={addComments} title="Add these comments to your message">
            <Icon name="plus" size={13} />Add as context
          </button>
          <button type="button" className="av-cbadge-x" onClick={dismiss} aria-label="Dismiss" title="Not now">
            <Icon name="close" size={12} />
          </button>
        </div>
      ) : !pick && added ? (
        <div className="av-cbadge done" role="status">
          <Icon name="check" size={13} />
          <span className="av-cbadge-t">Added to your message</span>
        </div>
      ) : null}
      {pick && pick.mode === '@' ? (
        options.length ? (
          <div className="av-pick" role="listbox" id={listId} aria-label="People on this project">
            {options.map((o, i) => (
              <div
                key={o.t === 'person' ? o.p.id : 'ava'}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === pick.i}
                className="av-opt av-opt-who"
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
                ) : (
                  <>
                    <span className="av-opt-ava" aria-hidden="true"><AvaGlyph size={14} /></span>
                    <span className="ellipsis">AVA</span>
                    <small>Does the work</small>
                  </>
                )}
              </div>
            ))}
          </div>
        ) : null
      ) : pick ? (
        <div className="av-pick" role="listbox" id={listId} aria-label="Skills and the Library">
          <div className="av-pick-h">Skills</div>
          {!found.skills.length ? <div className="av-opt-none">{pick.q ? <>No skill matches “{pick.q}”.</> : 'No skills yet.'}</div> : null}
          {options.map((o, i) => {
            if (o.t !== 'item' && o.t !== 'lib') return null;
            const lead = o.t === 'item' && o.it.kind !== 'skill' && found.items[0] === o.it;
            const libRow = o.t === 'lib';
            return (
              <div key={o.t === 'item' ? o.it.id : 'lib'} style={{ display: 'contents' }}>
                {lead ? <div className="av-pick-h">From the Library</div> : null}
                {libRow ? <div className="av-pick-sep" role="presentation" /> : null}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === pick.i}
                  className={`av-opt${libRow ? ' av-opt-lib' : ''}`}
                  data-id={o.t === 'item' ? o.it.id : 'library'}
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
      <form className="av-comp" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {refs.length || ctx ? (
          <div className="av-refs">
            {ctx ? (
              <span className="av-ref av-ref-notes" title={ctx.label}>
                <span className="av-cbadge-dot" aria-hidden="true" />
                <span className="ellipsis">{ctx.label}</span>
                <button type="button" aria-label={`Remove ${ctx.label}`} onClick={() => { setCtx(null); focusAt(); }}>
                  <Icon name="close" size={11} />
                </button>
              </span>
            ) : null}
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
        <textarea
          ref={ta}
          className="av-ta"
          rows={1}
          value={text}
          placeholder={ctx ? 'Ask AVA about these comments…' : people ? (people.length ? 'Message the team, or ask AVA…' : 'Ask AVA anything about this project…') : 'Ask AVA… type / for skills'}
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
        <div className="av-comp-bar">
          <Menu
            placement="top"
            width={280}
            items={skillItems}
            trigger={(t) => <button type="button" className="ib sm" {...t} aria-label="Use a skill" title="Skills  /"><SlashGlyph /></button>}
          />
          <span className="spacer" />
          <Menu
            placement="top"
            align="end"
            width={240}
            items={modelItems}
            trigger={(t) => (
              <button type="button" className="av-model" {...t} aria-label={`Model: ${model}. Change model`}>
                {model}
                <Icon name="chevronDown" size={13} />
              </button>
            )}
          />
          {busy ? (
            <button type="button" className="ib av-stop" onClick={onStop} aria-label="Stop AVA" title="Stop">
              <StopGlyph />
            </button>
          ) : (
            <button type="submit" className="ib pri av-send" disabled={!text.trim() && !refs.length && !ctx} aria-label="Send" title="Send  ↵">
              <Icon name="arrowUp" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
