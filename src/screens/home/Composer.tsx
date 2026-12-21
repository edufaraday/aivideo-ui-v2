/* The one field. Everything starts here, and nothing has to be set up first.

   Enter asks AVA: it reads what was said and opens the project in the view that suits it. The three names under the
   field open a project in that view at once, blank or with what is already in the field. Files dropped anywhere on
   Home travel with it. "@Marco … by Friday" gives the work to Marco: the sentence is the form (see assign.ts).
   For a client the field is a brief to the studio. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { LibraryItem, TrayItem } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { viewPath, type ProjectView } from '@/app/open';
import { ClaudeGlyph, Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Menu } from '@/ui/parts';
import { MiniFrame } from '@/ui/MiniFrame';
import { toast } from '@/ui/toast';
import { AtMenu, atKey, atMatch, atQuery, type AtOption, type AtState } from '@/ui/AtMenu';
import { buildPrompt, openInClaude, TARGETS } from '@/claude/handoff';
import { flowBusy, registerDashboard, startFlow, useFlow, type StartOpts } from '@/flow/flow';
import { avaSend } from '@/ava/engine';
import { titleFrom, wantsProject, type Intent } from './intents';
import { pageFrom, withLibrary } from './assign';
import { LibraryPicker, type PickerClose } from './LibraryPicker';
import { libraryAt } from '@/screens/library/at';

type Dest = 'aivideo' | 'code' | 'chat';
type Attached = { id: string; name: string; type: string; file?: File };
type PickerState = { via: 'plus' | 'button' | 'at'; at?: number };
type MenuItems = Parameters<typeof Menu>[0]['items'];

const DEST_KEY = 'aivideo.home.dest';
const DRAFT_KEY = 'aivideo.home.draft';
const LINE = 24; // px, matches .hm-ta line-height
const MAX_LINES = 4;

function readLS(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLS(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private mode: the draft just isn't kept */ }
}

const fileIcon = (type: string) => (type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'film' : type.startsWith('audio/') ? 'audio' : 'attach');

/** Reports its open state to the parent; lets the hero pause while one of the composer's menus is open. */
function OpenSpy({ open, onChange }: { open: boolean; onChange: (open: boolean) => void }) {
  useEffect(() => { onChange(open); }, [open, onChange]);
  useEffect(() => () => onChange(false), [onChange]);
  return null;
}

export function Composer({ intent, inputRef, onBusy, onStep }: {
  intent: Intent;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onBusy: (busy: boolean) => void;
  onStep: (dir: 1 | -1) => void;
}) {
  const s = useAppState();
  const client = s.viewer.role !== 'studio';
  const [text, setText] = useState(() => readLS(DRAFT_KEY) ?? '');
  const [refs, setRefs] = useState<string[]>([]);
  const [files, setFiles] = useState<Attached[]>([]);
  const [focused, setFocused] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [destOpen, setDestOpen] = useState(false);
  const [destUnderOpen, setDestUnderOpen] = useState(false);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [destPref, setDestPref] = useState(() => readLS(DEST_KEY));
  const [dropping, setDropping] = useState(false);
  const [at, setAt] = useState<AtState | null>(null);
  // The Flow (src/flow): from Enter until the project has settled the field is locked, with its words still in it
  const flow = useFlow();
  const locked = flow.phase === 'letgo' || flow.phase === 'assemble';
  const fileRef = useRef<HTMLInputElement>(null);
  const plusRef = useRef<HTMLElement | null>(null);
  const atRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // AIVideo unless this person chose to start in Claude; then whichever Claude they use
  // v2: a project always starts in AIVideo (no Claude destination)
  const dest = 'aivideo' as Dest;
  void destPref;
  const destLabel = dest === 'aivideo' ? 'AIVideo' : TARGETS.find((t) => t.value === dest)?.label ?? 'Claude';
  const library = sel.library(s);
  const refItems = refs.map((id) => sel.libraryItem(s, id)).filter((i): i is LibraryItem => !!i && i.workspaceId === s.workspaceId);
  const canSend = text.trim().length > 0;
  const busy = focused || canSend || refItems.length > 0 || files.length > 0 || plusOpen || destOpen || destUnderOpen || !!picker;

  useEffect(() => { onBusy(busy); }, [busy, onBusy]);
  useEffect(() => { writeLS(DRAFT_KEY, text ? text : null); }, [text]);

  // grow from one line to four, then scroll
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = LINE * MAX_LINES + 20;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }, [text, intent.id, inputRef]);

  const focusInput = (caret?: number) => {
    window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      if (caret !== undefined) el.setSelectionRange(caret, caret);
    }, 0);
  };

  const toggleRef = (id: string) => setRefs((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));

  const addFiles = (list: FileList | File[] | null) => {
    if (!list?.length) return;
    const next = [...list].map((f): Attached => ({ id: `${f.name}-${f.size}-${f.lastModified}`, name: f.name, type: f.type, file: f }));
    setFiles((cur) => [...cur, ...next.filter((n) => !cur.some((c) => c.id === n.id))]);
  };

  // files dropped anywhere on Home land in the field
  const addRef = useRef(addFiles);
  addRef.current = addFiles;
  useEffect(() => {
    const page = formRef.current?.closest<HTMLElement>('.hm-page');
    if (!page) return;
    let depth = 0;
    const has = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setDropping(true); } };
    const over = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (has(e) && --depth <= 0) { depth = 0; setDropping(false); } };
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault();
      depth = 0;
      setDropping(false);
      addRef.current(e.dataTransfer?.files ?? null);
      inputRef.current?.focus();
    };
    page.addEventListener('dragenter', enter);
    page.addEventListener('dragover', over);
    page.addEventListener('dragleave', leave);
    page.addEventListener('drop', drop);
    return () => {
      page.removeEventListener('dragenter', enter);
      page.removeEventListener('dragover', over);
      page.removeEventListener('dragleave', leave);
      page.removeEventListener('drop', drop);
    };
  }, [inputRef]);

  // "@": the people this can be given to, and the Library things it should use
  const me = sel.me(s);
  const atOptions = useMemo<AtOption[]>(() => {
    if (!at) return [];
    const people: AtOption[] = s.people
      .filter((x) => x.org === 'studio' && x.id !== me.id && atMatch(at.query, x.name))
      .map((x) => ({ id: x.id, label: x.short, hint: x.title, person: x, group: 'Give it to' }));
    return [...people, ...libraryAt(s, at.query, { max: at.query ? 6 : 4 }).filter((o) => !refs.includes(o.id))];
  }, [at, s, me.id, refs]);
  const pickAt = (o: AtOption) => {
    if (!at) return;
    if (!o.person) {
      // a Library thing: its name stays in the sentence, and the thing itself rides along as a chip
      const ins = `${o.label} `;
      const next = text.slice(0, at.start) + ins + text.slice(at.start + 1 + at.query.length).replace(/^ /, '');
      setText(next);
      setAt(null);
      setRefs((r) => (r.includes(o.id) ? r : [...r, o.id]));
      focusInput(at.start + ins.length);
      return;
    }
    const ins = `@${o.label} `;
    const next = text.slice(0, at.start) + ins + text.slice(at.start + 1 + at.query.length).replace(/^ /, '');
    setText(next);
    setAt(null);
    focusInput(at.start + ins.length);
  };

  const openPicker = (via: PickerState['via'], at?: number) => setPicker({ via, at });

  const closePicker = (how: PickerClose) => {
    const p = picker;
    setPicker(null);
    // the picker's input unmounts without a blur event, so read where focus actually ended up
    window.setTimeout(() => setFocused(!!formRef.current?.contains(document.activeElement)), 30);
    if (!p) return;
    if (p.via === 'at' && p.at !== undefined) {
      const at = p.at;
      const drop = how.picked || how.backspace;
      if (drop) setText((t) => (t[at] === '@' ? t.slice(0, at) + t.slice(at + 1) : t));
      if (how.refocus || how.picked) focusInput(drop ? at : at + 1);
      return;
    }
    if (how.picked) focusInput();
    else if (how.refocus) (p.via === 'plus' ? plusRef.current : atRef.current)?.focus();
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    const caret = e.target.selectionStart ?? v.length;
    const typedAt = v.length === text.length + 1 && v[caret - 1] === '@' && (caret === 1 || /\s/.test(v[caret - 2] ?? ''));
    setText(v);
    void typedAt;
    const q = client ? null : atQuery(v, caret);
    setAt(q ? { ...q, i: 0 } : null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (atKey(e, at, atOptions, setAt, pickAt)) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // motion lab: hold Option to watch the flow at quarter speed
      void submit(e.altKey ? { slow: 4 } : undefined);
      return;
    }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !text && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      onStep(e.key === 'ArrowRight' ? 1 : -1);
    }
  };

  const reset = () => {
    setText('');
    setRefs([]);
    setFiles([]);
    writeLS(DRAFT_KEY, null);
  };

  async function submit(lab?: Pick<StartOpts, 'slow' | 'hold' | 'view' | 'lab'>) {
    const body = text.trim();
    if (!body || flowBusy()) return;
    const st = getState();
    const lib = refItems;
    const me = sel.me(st);
    // what the message becomes on the project's page; a name in it ("@Marco … by Friday") makes it their task
    const page = withLibrary(pageFrom(st, body, files), lib);
    const title = page.title ?? titleFrom(body, intent.label);
    const extra: string[] = [];
    if (lib.length) extra.push(`From the Library: ${lib.map((i) => `${i.name} (${KIND_LABEL[i.kind].one.toLowerCase()})`).join(', ')}.`);
    if (files.length) extra.push(`Files ${me.short} has for this: ${files.map((f) => f.name).join(', ')}.`);
    const poster = lib.find((i) => i.images[0])?.images[0] ?? '';
    const brief = [body, ...extra].join('\n\n');

    // A question, or something for AVA to do somewhere in the product, needs no project: it is a conversation, kept
    // under Chats, and it can become a project later. Only a sentence that clearly asks for something to be made
    // (or brings files, or hands work to someone) starts the project.
    if (!client && dest === 'aivideo' && !lab && !wantsProject(body, { files: files.length > 0, assignee: !!page.assignee })) {
      const id = actions.createTalk({ title: titleFrom(body, 'New chat') });
      reset();
      navigate(routes.talk(id));
      avaSend(id, [body, ...lib.map((i) => `${i.kind === 'skill' ? '/' : '@'}[${i.name}]`)].join(' '));
      return;
    }

    // The studio's way in is the Flow (MOTION.md): AVA reads the prompt, picks the view that suits it (Editor, Canvas
    // or Playground), and the dashboard becomes that view around the words just typed. The flow creates the project
    // itself; the field keeps its words until it has settled (Esc brings everything back).
    if (!client && dest === 'aivideo') {
      const started = startFlow({
        prompt: body, files, heroIntent: intent, brief, poster, blocks: page.blocks, members: page.members,
        // work given to someone opens on the page that holds their task
        ...(page.assignee ? { view: 'doc' as const, title } : null),
        ...lab, onSettle: () => writeLS(DRAFT_KEY, null),
      });
      if (started) return;
    }

    const id = actions.createProject({ title, kind: intent.kind, aspect: intent.aspect, brief, canvas: intent.canvas, poster, blocks: client ? undefined : page.blocks, members: page.members });
    reset();

    if (client) {
      toast('Sent to AIVideo Studio. They’ll reply in the project.');
      navigate(routes.project(id));
      return;
    }
    if (dest === 'aivideo') {
      navigate(intent.canvas ? routes.canvas(id) : routes.project(id));
      toast('Project created');
      return;
    }
    const items: TrayItem[] = [{ kind: 'project', id }, ...lib.map((i) => ({ kind: 'library' as const, id: i.id }))];
    const ask = `New project from AIVideo Home: “${title}”. The brief is below. ${intent.canvas ? 'Put the first directions on its canvas' : 'Deliver the first version into it'} so the team can review it in AIVideo.`;
    const prompt = buildPrompt(getState(), items, ask);
    toast(`Opening ${destLabel} with the brief. Claude will deliver into ${window.location.host}/p/${id}`, {
      action: { label: 'Open project', run: () => navigate(intent.canvas ? routes.canvas(id) : routes.project(id)) },
      ms: 8000,
    });
    await openInClaude(dest, prompt);
    actions.setWorking(id, { by: 'claude', via: `${me.short}’s ${destLabel}`, what: intent.canvas ? 'Drafting the first directions' : 'Making the first cut', since: new Date().toISOString() });
  }

  /** Doc, Canvas or Editor: a project in that view, now. Blank, or holding what is already in the field. */
  function start(view: ProjectView) {
    if (flowBusy()) return;
    const body = text.trim();
    const st = getState();
    // here the title is known before the page is written, so the page starts after it
    const named = body ? titleFrom(body, 'Untitled') : 'Untitled';
    const page = withLibrary(pageFrom(st, body, files, named), refItems);
    const title = page.title ?? named;
    const blocks = page.blocks.length ? page.blocks : undefined;
    const started = startFlow({ prompt: body, files, view, plain: true, title, brief: body, blocks, members: page.members, onSettle: () => writeLS(DRAFT_KEY, null) });
    if (started) return;
    const id = actions.createProject({ title, kind: 'ad', brief: body, canvas: view === 'canvas', blocks, members: page.members });
    reset();
    navigate(viewPath(id, view));
  }

  // the motion lab (window.__flow) types and sends through the real composer
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    registerDashboard({
      setText: (t) => flushSync(() => setText(t)),
      submit: (o) => { void submitRef.current(o); },
    });
    return () => registerDashboard(null);
  }, []);

  const shelf = sel.library(s, intent.shelf).slice(0, 6);
  const plusItems: MenuItems = [
    { label: 'Upload a file', icon: 'upload', onSelect: () => fileRef.current?.click() },
  ];

  const pickDest = (d: Dest) => {
    if (d === 'aivideo') {
      setDestPref('aivideo');
      writeLS(DEST_KEY, 'aivideo');
      return;
    }
    setDestPref('claude');
    writeLS(DEST_KEY, 'claude');
    actions.setClaudeTarget(d);
  };
  const destItems: MenuItems = [
    { header: 'Make it in' },
    { label: 'AIVideo', checked: dest === 'aivideo', onSelect: () => pickDest('aivideo') },
    ...TARGETS.filter((t): t is typeof t & { value: 'code' | 'chat' } => t.value === 'code' || t.value === 'chat')
      .map((t) => ({ label: t.label, checked: dest === t.value, onSelect: () => pickDest(t.value) })),
  ];

  const sendLabel = client ? 'Send brief to AIVideo Studio' : dest === 'aivideo' ? 'Create the project' : `Open in ${destLabel}`;
  const attached = refItems.length + files.length;

  const destination = (where: 'pill' | 'under') =>
    client ? (
      <span className={`hm-to hm-to-${where}`}>To AIVideo Studio</span>
    ) : (
      <Menu
        align={where === 'pill' ? 'end' : 'start'}
        width={220}
        items={destItems}
        trigger={(p) => (
          <>
            <button type="button" className={`btn line sm hm-dest hm-dest-${where}`} {...p} aria-label={`Make it in ${destLabel}`}>
              {dest !== 'aivideo' ? <ClaudeGlyph size={14} className="claude-mark" /> : null}
              <span className="hm-dest-in">{where === 'under' ? 'Make it in ' : 'In '}</span>{destLabel}
              <Icon name="chevronDown" size={14} />
            </button>
            <OpenSpy open={p['aria-expanded']} onChange={where === 'pill' ? setDestOpen : setDestUnderOpen} />
          </>
        )}
      />
    );

  return (
    <>
      <form
        ref={formRef}
        className={`hm-comp${dropping ? ' hm-drop' : ''}`}
        aria-label={client ? 'Brief for AIVideo Studio' : 'Start a project'}
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
        onFocus={() => setFocused(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
      >
        {attached ? (
          <ul className="hm-refs" aria-label="Attached">
            {refItems.map((it) => (
              <li key={it.id} className="chip hm-ref" data-id={it.id} title={`${KIND_LABEL[it.kind].one}: ${it.name}`}>
                <span className="hm-ref-th" aria-hidden="true">
                  {it.images[0] ? <img src={it.images[0]} alt="" /> : <Icon name={KIND_LABEL[it.kind].icon} size={12} />}
                </span>
                <span className="ellipsis">{it.name}</span>
                <button type="button" className="hm-ref-x" aria-label={`Remove ${it.name}`} onClick={() => { toggleRef(it.id); focusInput(); }}>
                  <Icon name="close" size={12} />
                </button>
              </li>
            ))}
            {files.map((f) => (
              <li key={f.id} className="chip hm-ref" title={f.name}>
                <span className="hm-ref-th" aria-hidden="true"><Icon name={fileIcon(f.type)} size={12} /></span>
                <span className="ellipsis">{f.name}</span>
                <button type="button" className="hm-ref-x" aria-label={`Remove ${f.name}`} onClick={() => { setFiles((cur) => cur.filter((x) => x.id !== f.id)); focusInput(); }}>
                  <Icon name="close" size={12} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="hm-row">
          <Menu
            width={260}
            items={plusItems}
            trigger={(p) => (
              <>
                <button
                  type="button"
                  className="ib hm-plus"
                  aria-label="Upload a file"
                  title="Upload a file"
                  onClick={p.onClick}
                  aria-haspopup={p['aria-haspopup']}
                  aria-expanded={p['aria-expanded']}
                  ref={(el) => { p.ref(el); plusRef.current = el; }}
                >
                  <Icon name="plus" />
                </button>
                <OpenSpy open={p['aria-expanded']} onChange={setPlusOpen} />
              </>
            )}
          />

          <textarea
            ref={inputRef}
            className="hm-ta"
            rows={1}
            value={text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onBlur={() => setAt(null)}
            readOnly={locked}
            placeholder={intent.placeholder(s)}
            aria-label={client ? 'Your brief for AIVideo Studio' : `Describe it: ${intent.label.toLowerCase()}`}
            aria-describedby="hm-comp-hint"
            spellCheck
          />
          <span id="hm-comp-hint" className="vh">Enter to send, Shift and Enter for a new line. Type @ to give it to someone or to use something from the Library. With the field empty, left and right arrows change the idea.</span>

          <div className="hm-tools">
            {/* v2: no Library, no destination picker */}
            <button
              ref={atRef}
              hidden
              type="button"
              className="btn ghost sm hm-at"
              aria-label="Reference something from the Library"
              aria-expanded={!!picker}
              aria-haspopup="dialog"
              title="Reference the Library (or type @)"
              onClick={() => (picker ? closePicker({ picked: false, refocus: false }) : openPicker('button'))}
            >
              <span className="hm-at-sym" aria-hidden="true">@</span>
              <span className="hm-at-t">Library</span>
            </button>


            <button type="submit" className="ib pri lg hm-send" disabled={!canSend} aria-label={sendLabel} title={sendLabel}>
              <Icon name="arrowUp" />
              {/* AVA's mark, in the arrow's place while AVA reads the prompt (a track of the Flow; hidden otherwise) */}
              <span className="hm-send-spark" aria-hidden="true"><NavIcon name="ava" active size={22} /></span>
            </button>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => { addFiles(e.target.files); e.target.value = ''; focusInput(); }}
        />

        {picker ? (
          <LibraryPicker
            anchor={(picker.via === 'plus' ? plusRef.current : atRef.current) ?? atRef.current ?? document.body}
            ignore={atRef.current}
            items={library}
            suggested={intent.shelf}
            selected={refs}
            onToggle={toggleRef}
            onClose={closePicker}
          />
        ) : null}
        {at ? <AtMenu anchor={formRef.current} options={atOptions} index={at.i} onIndex={(i) => setAt({ ...at, i })} onPick={pickAt} /> : null}
      </form>

      {!client ? (
        <div className="hm-start" role="group" aria-label="Start in">
          {/* the three frames of a project, as three ways to start one: paper, wall, screen */}
          {([['doc', 'Doc'], ['canvas', 'Canvas'], ['editor', 'Editor']] as const).map(([view, label]) => (
            <button
              key={view}
              type="button"
              className="hm-start-b"
              data-view={view}
              disabled={locked}
              title={canSend || files.length ? `Open this in the ${label}` : `Open a blank ${label}`}
              onClick={() => start(view)}
            >
              <MiniFrame view={view} />{label}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
