/* The console. Everything starts here, and nothing has to be set up first.

   At rest it is one quiet slab of glass under the greeting. Stepping up to it turns it on: light comes up behind
   it from where it was touched, the rest of Home steps back, and under it the workspace's Skills appear: things
   that can be run now, each with what it makes and the view it works in. From there it is one sentence away from
   anything:

   - a skill: a press takes it. It lies on the tray, the field asks for the one thing it needs, and Enter runs it
     in a new project with AVA already on its first step. One that needs nothing runs on the press. A few typed
     words narrow the list (skills.ts).
   - words: the sentence alone decides where it opens (a conversation, the Doc, the Canvas, the Editor), and the
     words that decided it carry a fine line for a moment. There is no place to choose in here.
   - material: files are dropped anywhere on Home, pasted, or picked; they lie on a tray over the words.
   - what already exists: "/" opens one searchable window on every project, board, Library thing, conversation and
     folder (ui/RefPicker). What is picked lies on the tray too, and where its name stands in the sentence it
     lights up. A name typed by hand is offered the same way (Tab links it).
   - people: "@Marco … by Friday" gives the work to Marco: the sentence is the form (assign.ts).

   Under the console, and outside it, stand the three surfaces themselves: Doc, Canvas, Editor. A press on one
   opens a new project in it at once, with no conversation: AVA is there to make the work easier, not to stand in
   the doorway.

   Enter asks AVA. The Flow (src/flow) takes the slab from there. For a client the console is a brief to the studio. */
import { Doors } from './Doors';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { actions, fmtDue, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Aspect, LibraryItem, Ref } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { isPhone, side } from '@/shell/side';
import { viewPath, type ProjectView } from '@/app/open';
import { Icon, type IconName } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Avatar } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { AtMenu, atKey, atMatch, atQuery, sameName, type AtOption, type AtState } from '@/ui/AtMenu';
import { RefPicker, type RefPickerClose } from '@/ui/RefPicker';
import { namesIn, refInfo, refKey, refLink, searchRefs, type RefInfo } from '@/data/refs';
import { integration, sourceId, sourceOf, sourceSaid } from '@/data/integrations';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { flowBusy, registerDashboard, startFlow, useFlow, type StartOpts } from '@/flow/flow';
import { analyze } from '@/flow/intent';
import { avaSend } from '@/ava/engine';
import { titleFrom, wantsProject, type Intent } from './intents';
import { pageFrom, withLibrary, withRefs } from './assign';
import { NO_TUNE, matchSkills, runSkills, skillThumb, subjectOf, tuned, type RunSkill, type SkillTune } from './skills';
import { SkillPanel } from './SkillPanel';
import { DEST, DestGlyph, HandGlyph, KeyGlyph, SkillGlyph, type Dest } from './glyphs';

type Attached = { id: string; name: string; type: string; file?: File; /** a picture of itself, for the tray: an image or a clip */ url?: string };
type Mark = { start: number; end: number; c: 'r' | 'w' | 'k' };

/** the formats a run can ask a project for */
const FORMATS: Aspect[] = ['9:16', '16:9', '1:1', '4:5', '3:4', '4:3'];
const DRAFT_KEY = 'aivideo.home.draft';
const LINE = 28; // px, matches .hm-ta line-height
const MAX_LINES = 5;

function readLS(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLS(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private mode: the draft just isn't kept */ }
}

const fileIcon = (type: string): IconName => (type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'film' : type.startsWith('audio/') ? 'wave' : 'doc');
const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toUpperCase();
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** the sentence cut where something in it is recognised: a thing on the tray, a person, a word that decided the place */
function cut(text: string, marks: Mark[]): { t: string; c?: Mark['c'] }[] {
  const rank = { r: 0, w: 1, k: 2 } as const;
  const kept: Mark[] = [];
  [...marks].sort((a, b) => rank[a.c] - rank[b.c] || a.start - b.start).forEach((m) => {
    if (m.end > m.start && !kept.some((k) => m.start < k.end && m.end > k.start)) kept.push(m);
  });
  kept.sort((a, b) => a.start - b.start);
  const out: { t: string; c?: Mark['c'] }[] = [];
  let at = 0;
  kept.forEach((m) => {
    if (m.start > at) out.push({ t: text.slice(at, m.start) });
    out.push({ t: text.slice(m.start, m.end), c: m.c });
    at = m.end;
  });
  if (at < text.length) out.push({ t: text.slice(at) });
  return out;
}

export function Composer({ intent, inputRef, onBusy, onStep }: {
  intent: Intent;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onBusy: (busy: boolean) => void;
  onStep: (dir: 1 | -1) => void;
}) {
  const s = useAppState();
  const client = s.viewer.role !== 'studio';
  const me = sel.me(s);
  const [text, setText] = useState(() => readLS(DRAFT_KEY) ?? '');
  const [refs, setRefs] = useState<Ref[]>(() => {
    // a place brought over from Context ("Use with AVA") lies on the tray when Home opens
    try { const w = new URLSearchParams(window.location.search).get('with'); return w && sourceOf(w) ? [{ kind: 'source', id: w }] : []; } catch { return []; }
  });
  const [files, setFiles] = useState<Attached[]>([]);
  const [focused, setFocused] = useState(false);
  /** the picker is open; `at` is where in the sentence the name it returns goes */
  const [picker, setPicker] = useState<{ at: number } | null>(null);
  /** the skill that was taken: it lies on the tray, and the field asks for the one thing it needs */
  const [skillId, setSkillId] = useState<string | null>(() => {
    // the Library's "Use" opens Home with the skill already taken (/?skill=<id>)
    try { return new URLSearchParams(window.location.search).get('skill'); } catch { return null; }
  });
  /** how this run differs from the skill as written: a format, a length, parts left out */
  const [tune, setTune] = useState<SkillTune>(NO_TUNE);
  const [dropping, setDropping] = useState(false);
  const [at, setAt] = useState<AtState | null>(null);
  const [sug, setSug] = useState(-1);
  /** where the light starts from, and how many times it has been lit (each time is drawn afresh) */
  const [ignite, setIgnite] = useState({ n: 0, x: 0.5, y: 0.5 });
  // The Flow (src/flow): from Enter until the project has settled the field is locked, with its words still in it
  const flow = useFlow();
  const locked = flow.phase === 'letgo' || flow.phase === 'assemble';
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const conRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLSpanElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  /** where the caret goes back to when the picker closes (it moves on as names are written) */
  const caretBack = useRef<number | undefined>(undefined);

  const infos = useMemo(() => refs.map((r) => refInfo(s, r)).filter((i): i is RefInfo => !!i), [refs, s]);
  const body = text.trim();
  const hasFootage = files.some((f) => f.type.startsWith('video/'));
  const page = useMemo(() => pageFrom(s, body, files), [s, body, files]);
  const due = page.assignee ? fmtDue(page.blocks.find((b) => b.type === 'task')?.due) : null;
  const analysis = useMemo(() => analyze(body, { hasFootage, heroIntent: intent }), [body, hasFootage, intent]);
  // where the sentence would open if it were sent now: read from it, unless a place was chosen by hand
  const read: Dest | null = !body ? (files.length ? 'editor' : null)
    : page.assignee ? 'doc'
    : wantsProject(body, { files: files.length > 0, assignee: false }) ? analysis.view : 'chat';
  const skills = useMemo(() => (client ? [] : runSkills(s)), [client, s]);
  const skill = skills.find((k) => k.id === skillId) ?? null;
  const dest: Dest | null = client ? null : skill ? skill.view : read;
  // words, or material alone, or a skill that was taken: any of them is enough to begin
  const canSend = body.length > 0 || files.length > 0 || !!skill;
  const lit = focused || !!picker;
  // while such a menu holds the caret, a press anywhere else puts the light out as a blur would have
  useEffect(() => {
    if (!focused) return;
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (conRef.current?.contains(t) || t?.closest?.('.menu')) return;
      if (!conRef.current?.contains(document.activeElement)) setFocused(false);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [focused]);
  const busy = lit || canSend || refs.length > 0;

  useEffect(() => { onBusy(busy); }, [busy, onBusy]);
  useEffect(() => {
    if (!/[?&](with|skill)=/.test(window.location.search)) return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    inputRef.current?.focus({ preventScroll: true });
  }, [inputRef]);
  useEffect(() => { writeLS(DRAFT_KEY, text ? text : null); }, [text]);

  /* ---------- the light ---------- */
  // the rest of Home steps back while the console is on
  useEffect(() => {
    const pageEl = formRef.current?.closest<HTMLElement>('.hm-page');
    pageEl?.toggleAttribute('data-lit', lit);
    return () => { pageEl?.removeAttribute('data-lit'); };
  }, [lit]);
  // it comes up from where the console was touched (from the middle when a key did it)
  const wasLit = useRef(false);
  useEffect(() => {
    if (lit && !wasLit.current) {
      const r = formRef.current?.getBoundingClientRect();
      const p = touch.current;
      setIgnite((g) => ({ n: g.n + 1, x: r && p ? (p.x - r.left) / r.width : 0.5, y: r && p ? (p.y - r.top) / r.height : 0.5 }));
    }
    if (!lit) touch.current = null;
    wasLit.current = lit;
  }, [lit]);
  // a glint on the slab's edge follows the pointer across the stage
  useEffect(() => {
    const con = conRef.current;
    const stage = con?.closest<HTMLElement>('.hm-stage');
    if (!con || !stage || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = formRef.current?.getBoundingClientRect();
        if (!r) return;
        con.style.setProperty('--lx', `${e.clientX - r.left}px`);
        con.style.setProperty('--ly', `${e.clientY - r.top}px`);
      });
    };
    stage.addEventListener('pointermove', move);
    return () => { stage.removeEventListener('pointermove', move); if (raf) cancelAnimationFrame(raf); };
  }, []);
  // every keystroke is felt in the light for a moment
  const beat = useCallback(() => {
    if (reduced()) return;
    auraRef.current?.animate([{ opacity: 0.82 }, { opacity: 0.6 }], { duration: 720, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  }, []);

  // grow from one line to five, then scroll
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = LINE * MAX_LINES;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
    if (mirrorRef.current) mirrorRef.current.style.transform = `translateY(${-el.scrollTop}px)`;
  }, [text, intent.id, inputRef, lit]);

  // the caret is put where it belongs in the same frame the words change, so a key pressed right after lands there
  const caretNext = useRef<number | null>(null);
  useLayoutEffect(() => {
    const c = caretNext.current;
    const el = inputRef.current;
    if (c === null || !el || document.activeElement !== el) return;
    caretNext.current = null;
    el.setSelectionRange(c, c);
  }, [text, inputRef]);
  const focusInput = (caret?: number) => {
    if (caret !== undefined) caretNext.current = caret;
    window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      // only if the frame above has not already put it there: a late caret would jump back over what was typed since
      const c = caretNext.current;
      if (c !== null) { caretNext.current = null; el.setSelectionRange(c, c); }
    }, 0);
  };

  /* ---------- what is brought ---------- */
  const addFiles = (list: FileList | File[] | null) => {
    if (!list?.length) return;
    setFiles((cur) => {
      const fresh = [...list].filter((f) => !cur.some((c) => c.id === `${f.name}-${f.size}-${f.lastModified}`));
      // a picture or a clip shows itself in the tray
      return [...cur, ...fresh.map((f): Attached => ({ id: `${f.name}-${f.size}-${f.lastModified}`, name: f.name, type: f.type, file: f, url: /^(image|video)\//.test(f.type) ? URL.createObjectURL(f) : undefined }))];
    });
  };
  const dropFile = (id: string) => setFiles((cur) => {
    const gone = cur.find((x) => x.id === id);
    if (gone?.url) URL.revokeObjectURL(gone.url);
    return cur.filter((x) => x.id !== id);
  });
  // the pictures made for the tray are let go when Home is left
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => () => { filesRef.current.forEach((f) => { if (f.url) URL.revokeObjectURL(f.url); }); }, []);

  // files dropped anywhere on Home land on the tray
  const addRef = useRef(addFiles);
  addRef.current = addFiles;
  useEffect(() => {
    const pageEl = formRef.current?.closest<HTMLElement>('.hm-page');
    if (!pageEl) return;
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
      touch.current = { x: e.clientX, y: e.clientY };
      addRef.current(e.dataTransfer?.files ?? null);
      inputRef.current?.focus({ preventScroll: true });
    };
    pageEl.addEventListener('dragenter', enter);
    pageEl.addEventListener('dragover', over);
    pageEl.addEventListener('dragleave', leave);
    pageEl.addEventListener('drop', drop);
    return () => {
      pageEl.removeEventListener('dragenter', enter);
      pageEl.removeEventListener('dragover', over);
      pageEl.removeEventListener('dragleave', leave);
      pageEl.removeEventListener('drop', drop);
    };
  }, [inputRef]);

  /* ---------- "/": what already exists ---------- */
  const keys = refs.map(refKey);
  const openPicker = (caret?: number) => {
    const at = caret ?? inputRef.current?.selectionStart ?? text.length;
    caretBack.current = at;
    setAt(null);
    setPicker({ at });
  };
  const pickRef = (info: RefInfo) => {
    const p = picker;
    // a skill that can be run is taken, not attached: the picker closes on the skill, large
    const asSkill = info.ref.kind === 'thing' ? skills.find((k) => k.id === info.ref.id) : undefined;
    if (asSkill) { setPicker(null); takeSkill(asSkill, true); return; }
    if (keys.includes(info.key)) { setRefs((r) => r.filter((x) => refKey(x) !== info.key)); return; }
    setRefs((r) => [...r, info.ref]);
    if (!p) return;
    // its name is written where the caret was, so the sentence says what it is for
    const lead = p.at > 0 && !/\s/.test(text[p.at - 1] ?? ' ') ? ' ' : '';
    const ins = `${lead}${info.name} `;
    setText(text.slice(0, p.at) + ins + text.slice(p.at).replace(/^ /, ''));
    caretBack.current = p.at + ins.length;
    setPicker({ at: p.at + ins.length });
    beat();
  };
  const closePicker = (how: RefPickerClose) => {
    void how;
    setPicker(null);
    focusInput(caretBack.current);
  };
  const dropRef = (key: string) => setRefs((r) => r.filter((x) => refKey(x) !== key));

  // a name typed by hand that something answers to: offered, and Tab links it
  const offer = useMemo<RefInfo | null>(() => {
    if (client || body.length < 4) return null;
    const known = searchRefs(s, '', 'project', { max: 200 }).items
      .concat(searchRefs(s, '', 'board').items, searchRefs(s, '', 'folder').items, searchRefs(s, '', 'thing', { max: 400 }).items)
      .filter((i) => i.name.length >= 5 && !keys.includes(i.key));
    // a longer name that is already on the tray keeps its words: "Jordan, kitchen interview" does not offer "Jordan"
    return namesIn(text, [...infos, ...known]).find((m) => !keys.includes(m.info.key))?.info ?? null;
  }, [client, body, text, s, infos, keys.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  // a place the organization connected, named in the sentence ("our Slack channel", "Meta ads"): offered the same way
  const said = useMemo(() => (client || body.length < 4 ? null : sourceSaid(s, text)), [client, body, text, s]);
  const saidKey = said?.connected && said.place ? `source:${sourceId(said.id, said.place)}` : null;
  const srcOffer = said && (!said.connected || (saidKey && !keys.includes(saidKey))) ? said : null;
  const takeSource = () => {
    if (!srcOffer) return;
    if (!srcOffer.connected || !srcOffer.place) { navigate(`${routes.context()}?tab=sources&at=${srcOffer.id}`); return; }
    setRefs((r) => [...r, { kind: 'source', id: sourceId(srcOffer.id, srcOffer.place!) }]);
    beat();
  };

  /* ---------- "@": who it is for ---------- */
  const team = useMemo(() => s.people.filter((x) => x.org === 'studio' && x.id !== me.id && x.id !== 'claude' && x.id !== 'ava'), [s.people, me.id]);
  const atOptions = useMemo<AtOption[]>(() => {
    if (!at) return [];
    return team.filter((x) => atMatch(at.query, x.name)).map((x) => ({ id: x.id, label: x.short, hint: x.title, person: x, group: 'Assign to' }));
  }, [at, team]);
  const pickAt = (o: AtOption) => {
    if (!at) return;
    const ins = `@${o.label} `;
    setText(text.slice(0, at.start) + ins + text.slice(at.start + 1 + at.query.length).replace(/^ /, ''));
    setAt(null);
    focusInput(at.start + ins.length);
  };
  const typeAt = () => {
    const el = inputRef.current;
    const caret = el?.selectionStart ?? text.length;
    const lead = caret > 0 && !/\s/.test(text[caret - 1] ?? ' ') ? ' ' : '';
    setText(text.slice(0, caret) + `${lead}@` + text.slice(caret));
    setAt({ start: caret + lead.length, query: '', i: 0 });
    focusInput(caret + lead.length + 1);
  };

  /* ---------- the sentence, as it is read ---------- */
  const marks = useMemo<Mark[]>(() => {
    const out: Mark[] = namesIn(text, infos).map((m) => ({ start: m.start, end: m.end, c: 'r' as const }));
    // the word that named a source lights up once its place is on the tray
    if (said && saidKey && keys.includes(saidKey)) out.push({ start: said.start, end: said.end, c: 'r' });
    for (const m of text.matchAll(/(^|[\s(])@([\p{L}]+)/gu)) {
      if (team.some((x) => sameName(x.short, m[2]))) out.push({ start: (m.index ?? 0) + m[1].length, end: (m.index ?? 0) + m[0].length, c: 'w' });
    }
    // the words that decided where it opens, while AVA is the one deciding
    if (!skill && read && read !== 'chat' && !page.assignee) {
      const lead = text.length - text.trimStart().length;
      analysis.matches.forEach(([a, b]) => out.push({ start: a + lead, end: b + lead, c: 'k' }));
    }
    return out;
  }, [text, infos, team, skill, read, page.assignee, analysis, said, saidKey, keys.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const pieces = useMemo(() => cut(text, marks), [text, marks]);
  // they show for a moment each time the place changes, as the needle moves; then the sentence is plain again
  const [why, setWhy] = useState(false);
  const readWas = useRef<Dest | null>(null);
  useEffect(() => {
    if (read === readWas.current) return;
    readWas.current = read;
    if (!read || read === 'chat' || skill) { setWhy(false); return; }
    setWhy(true);
    const id = window.setTimeout(() => setWhy(false), 1500);
    return () => window.clearTimeout(id);
  }, [read, skill]);

  /* ---------- skills: what the console offers when it is entered ---------- */
  // every skill while nothing has been said; a few typed words narrow them (and a sentence is left alone).
  // Once one is taken the words are its brief, not a search: the list shows them all, so another is one press away
  const shown = useMemo(() => matchSkills(skills, skill ? '' : body), [skill, skills, body]);
  const offering = lit && !picker && !at && !locked && !skill && !files.length && !refs.length && shown.length > 0;
  const paneled = offering || (!!skill && lit && !picker && !at && !locked);
  /** the run as it stands: what was chosen by hand, then what the words in the field ask for, then the skill as written */
  const run = useMemo(() => (skill ? tuned(skill.show, tune, body) : null), [skill, tune, body]);
  useEffect(() => { if (!offering) setSug(-1); }, [offering]);
  useEffect(() => { setSug((i) => (i >= shown.length ? -1 : i)); }, [shown.length]);
  // A press takes it: it lies on the tray and the panel shows it. Nothing runs on the press, not even a skill that
  // needs nothing: it can still be changed first, and Enter is what runs it.
  const takeSkill = (sk: RunSkill, keep = false) => {
    // the words that found it in the list were a search, not a brief (from the picker, the sentence stays)
    if (!keep && !skill) setText('');
    beat();
    setTune(NO_TUNE);
    setSkillId(sk.id);
    setSug(-1);
    focusInput(keep || skill ? undefined : 0);
  };
  const leaveSkill = () => { setTune(NO_TUNE); setSkillId(null); focusInput(); };
  /** a format, a length or a part changed by hand: the skill is taken with it */
  const tuneSkill = (sk: RunSkill, change: Partial<SkillTune>) => {
    if (skill?.id !== sk.id) { takeSkill(sk); setTune({ ...NO_TUNE, ...change }); return; }
    setTune((t) => ({ ...t, ...change }));
    beat();
    focusInput();
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    const caret = e.target.selectionStart ?? v.length;
    // "/" at the start of a word is not a character: it opens the window on everything that exists
    if (!client && v.length === text.length + 1 && v[caret - 1] === '/' && (caret === 1 || /\s/.test(v[caret - 2] ?? ''))) {
      setText(v.slice(0, caret - 1) + v.slice(caret));
      openPicker(caret - 1);
      return;
    }
    setText(v);
    beat();
    const q = client ? null : atQuery(v, caret);
    setAt(q ? { ...q, i: 0 } : null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (atKey(e, at, atOptions, setAt, pickAt)) return;
    // the list of skills lies under the field: Down steps into it and walks it, Up walks back and returns to the field
    if (offering && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.key === 'ArrowDown' || sug >= 0)) {
      e.preventDefault();
      setSug((i) => (e.key === 'ArrowUp' ? i - 1 : Math.min(shown.length - 1, i + 1)));
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (offering && sug >= 0 && shown[sug]) { takeSkill(shown[sug]); return; }
      // motion lab: hold Option to watch the flow at quarter speed
      void submit(e.altKey ? { slow: 4 } : undefined);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && srcOffer?.connected) { e.preventDefault(); takeSource(); return; }
    if (e.key === 'Tab' && !e.shiftKey && offer) {
      e.preventDefault();
      setRefs((r) => [...r, offer.ref]);
      beat();
      return;
    }
    if (e.key === 'Backspace' && skill && !text) { e.preventDefault(); leaveSkill(); return; }
    if (e.key === 'Escape') {
      if (sug >= 0) { e.preventDefault(); setSug(-1); return; }
      e.currentTarget.blur();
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
    setSkillId(null);
    files.forEach((f) => { if (f.url) URL.revokeObjectURL(f.url); });
    setFiles([]);
    writeLS(DRAFT_KEY, null);
  };

  async function submit(lab?: Pick<StartOpts, 'slow' | 'hold' | 'view' | 'lab'>) {
    if (flowBusy()) return;
    if (skill && !client) { runSkill(skill, body); return; }
    // material and no words opens in the Editor, where material goes
    if (!body) { if (!client && files.length) start('editor'); return; }
    const st = getState();
    const things = infos.filter((i) => i.ref.kind === 'thing').map((i) => sel.libraryItem(st, i.ref.id)).filter((i): i is LibraryItem => !!i);
    const others = infos.filter((i) => i.ref.kind !== 'thing');
    // what the message becomes on the project's page; a name in it ("@Marco … by Friday") makes it their task
    const made = withRefs(withLibrary(pageFrom(st, body, files), things), others.map((i) => ({ name: i.name, link: refLink(i) })));
    const title = made.title ?? titleFrom(body, intent.label);
    const extra: string[] = [];
    if (things.length) extra.push(`From Storage: ${things.map((i) => `${i.name} (${KIND_LABEL[i.kind].one.toLowerCase()})`).join(', ')}.`);
    if (others.length) extra.push(`With ${others.map((i) => `${i.name} (${i.kind.toLowerCase()})`).join(', ')}.`);
    if (files.length) extra.push(`Files ${sel.me(st).short} has for this: ${files.map((f) => f.name).join(', ')}.`);
    const poster = things.find((i) => i.images[0])?.images[0] ?? '';
    const brief = [body, ...extra].join('\n\n');

    // A question, or something for AVA to do somewhere in the product, needs no project: it is a conversation, kept
    // under Chats, and it can become a project later. Only a sentence that clearly asks for something to be made
    // (or brings files, or hands work to someone) starts the project.
    const talk = !wantsProject(body, { files: files.length > 0, assignee: !!made.assignee });
    if (!client && !lab && talk) {
      const id = actions.createTalk({ title: titleFrom(body, 'New chat') });
      // what was brought along is held in mind there: the conversation's side lists it, and it can be let go
      refs.forEach((r) => actions.talkConnect(id, r));
      reset();
      navigate(routes.talk(id));
      const places = others.filter((i) => i.source && !body.toLowerCase().includes(integration(i.source.id).name.toLowerCase().split(' ')[0])).map((i) => `(${i.name} in ${i.kind})`);
      avaSend(id, [body, ...places, ...things.map((i) => `${i.kind === 'skill' ? '/' : '@'}[${i.name}]`)].join(' '));
      return;
    }

    // The studio's way in is the Flow (MOTION.md): AVA reads the prompt, picks the view that suits it, and the
    // dashboard becomes that view around the words just typed. The flow creates the project itself; the field keeps
    // its words until it has settled (Esc brings everything back).
    if (!client) {
      const started = startFlow({
        prompt: body, files, heroIntent: intent, brief, poster, blocks: made.blocks, members: made.members, refs,
        // work given to someone opens on the page that holds their task
        ...(made.assignee ? { view: 'doc' as const, title } : null),
        ...lab, onSettle: () => writeLS(DRAFT_KEY, null),
      });
      if (started) return;
    }

    const id = actions.createProject({ title, kind: intent.kind, aspect: intent.aspect, brief, canvas: intent.canvas, poster, blocks: client ? undefined : made.blocks, members: made.members, refs });
    reset();
    if (client) {
      toast('Sent to AIVideo Studio. They’ll reply in the project.');
      navigate(routes.project(id));
      return;
    }
    navigate(intent.canvas ? routes.canvas(id) : routes.project(id));
    toast('Project created');
  }

  /** A skill, run: a project in the view it works in, with what it was given, and AVA already on its first step. */
  function runSkill(sk: RunSkill, given: string) {
    if (flowBusy()) return;
    if (sk.on === 'project') { runOnProject(sk, given); return; }
    // it counts, and it comes first on the shelf the next time
    actions.ranSkill(sk.id);
    const st = getState();
    const things = infos.filter((i) => i.ref.kind === 'thing').map((i) => sel.libraryItem(st, i.ref.id)).filter((i): i is LibraryItem => !!i);
    const others = infos.filter((i) => i.ref.kind !== 'thing');
    // the project is named after what it is about, not after how it was asked for ("…, 30 seconds, no offer")
    const title = sk.title(subjectOf(sk.show, given));
    const made = withRefs(withLibrary(pageFrom(st, given, files, title), things), others.map((i) => ({ name: i.name, link: refLink(i) })));
    const withSkill: Ref[] = [{ kind: 'thing', id: sk.id }, ...refs.filter((r) => !(r.kind === 'thing' && r.id === sk.id))];
    // the skill is where it starts, not all it does: what was changed for this run goes with it, and AVA says so
    const now = tuned(sk.show, tune, given);
    const changes = now.changed.length ? `For this run: ${now.changed.join(', ')}.` : '';
    const brief = [`Made with the skill ${sk.full}.`, changes, given, files.length ? `Files: ${files.map((f) => f.name).join(', ')}.` : ''].filter(Boolean).join('\n\n');
    const prompt = given ? `/${sk.full} ${given}` : `/${sk.full}`;
    const blocks = made.blocks.length ? made.blocks : undefined;
    const first = sk.opening(given);
    const opening = changes ? { ...first, reply: `${first.reply}\n${changes}` } : first;
    const aspect = sk.show.kind === 'page' ? undefined : FORMATS.find((a) => a === now.ratio);
    const started = startFlow({
      prompt, files, view: sk.view, title, brief, blocks, members: made.members, refs: withSkill, opening,
      heroIntent: aspect ? { aspect, canvas: sk.view === 'canvas' } : undefined,
      onSettle: () => writeLS(DRAFT_KEY, null),
    });
    if (started) return;
    const id = actions.createProject({ title, kind: 'ad', aspect, brief, canvas: sk.view === 'canvas', blocks, members: made.members, refs: withSkill });
    reset();
    navigate(viewPath(id, sk.view));
  }

  /** A skill that works on a project that exists (a check, a change to its code) starts nothing new: it runs
      there, and AVA says what it found or did in that project's own conversation. */
  function runOnProject(sk: RunSkill, given: string) {
    const st = getState();
    // the project brought with "/", or the one the words name
    const brought = infos.find((i) => i.ref.kind === 'project')?.ref.id;
    const words = given.trim().toLowerCase();
    const named = !brought && words.length > 2
      ? sel.projects(st).filter((x) => x.title.toLowerCase().includes(words) || words.includes(x.title.toLowerCase()))
      : [];
    const pid = brought ?? (named.length === 1 ? named[0].id : undefined);
    // no project yet: the picker is the question
    if (!pid) { openPicker(); return; }
    actions.ranSkill(sk.id);
    const out = sk.result?.(st, pid) ?? { reply: sk.opening(given).reply, suggestions: [] };
    actions.avaPush(pid, { role: 'user', authorId: st.viewer.personId, text: `/${sk.full}` });
    actions.avaPush(pid, { role: 'ava', text: out.reply, parts: out.parts, suggestions: out.suggestions });
    reset();
    navigate(routes.project(pid));
    if (isPhone()) actions.avaToggle(true); else side.show('chat');
  }

  /** Doc, Canvas or Editor with no sentence: a project in that view, now. Blank, or holding what is on the tray. */
  function start(view: ProjectView, dropped?: File[]) {
    if (flowBusy()) return;
    const st = getState();
    // what was let go on the door itself joins what is on the tray
    const files = dropped?.length ? [...filesRef.current.filter((f) => !dropped.some((d) => f.id === `${d.name}-${d.size}-${d.lastModified}`)), ...dropped.map((f): Attached => ({ id: `${f.name}-${f.size}-${f.lastModified}`, name: f.name, type: f.type, file: f }))] : filesRef.current;
    const things = infos.filter((i) => i.ref.kind === 'thing').map((i) => sel.libraryItem(st, i.ref.id)).filter((i): i is LibraryItem => !!i);
    const named = body ? titleFrom(body, 'Untitled') : 'Untitled';
    const made = withLibrary(pageFrom(st, body, files, named), things);
    const title = made.title ?? named;
    const blocks = made.blocks.length ? made.blocks : undefined;
    const started = startFlow({ prompt: body, files, view, plain: true, title, brief: body, blocks, members: made.members, refs, onSettle: () => writeLS(DRAFT_KEY, null) });
    if (started) return;
    const id = actions.createProject({ title, kind: 'ad', brief: body, canvas: view === 'canvas', blocks, members: made.members, refs });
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

  // what the empty field says: one idea after another, and while something is carried over the page, where it goes
  // a skill that was taken asks for the one thing it needs, and for whatever should be different this time
  const ph = dropping ? 'Drop it anywhere' : skill ? (skill.needs ? `${skill.needs}, and anything you want different` : 'Anything you want different? Enter runs it') : intent.placeholder(s);
  const [line, setLine] = useState<{ now: string; was?: string }>({ now: ph });
  useEffect(() => { setLine((l) => (l.now === ph ? l : { now: ph, was: l.now })); }, [ph]);

  const into = DEST.find((d) => d.id === dest);
  const sendLabel = client ? 'Send brief to AIVideo Studio'
    : skill ? `Run ${skill.name} in ${into?.into ?? 'a project'}`
    : !body && files.length ? 'Open it in the Editor'
    : into ? `Send, opens in ${into.into}` : 'Send';
  const onTray = infos.length + files.length + (skill ? 1 : 0);

  return (
    <>
    <div
      ref={conRef}
      className="hm-con"
      data-lit={lit || undefined}
      data-live={canSend || onTray > 0 || undefined}
      data-drop={dropping || undefined}
      data-dest={dest ?? undefined}
      // the panel of skills belongs to the console: the light stays on while the caret or a press is in either
      onFocus={(e) => { if (e.currentTarget.contains(e.target as Node)) setFocused(true); }}
      onBlur={(e) => {
        // a menu opened from the panel is drawn outside the console and takes the caret: the light stays on
        const to = e.relatedTarget as HTMLElement | null;
        if (!e.currentTarget.contains(to) && !to?.closest?.('.menu')) setFocused(false);
      }}
    >
      {/* the light: behind the slab, and under it on the floor */}
      <span ref={auraRef} className="hm-aura" aria-hidden="true" />
      <span className="hm-floor" aria-hidden="true" />

      <form
        ref={formRef}
        className={`hm-comp${dropping ? ' hm-drop' : ''}${onTray ? ' has-tray' : ''}${locked ? ' is-locked' : ''}`}
        aria-label={client ? 'Brief for AIVideo Studio' : 'Start something'}
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
        onPointerDownCapture={(e) => { touch.current = { x: e.clientX, y: e.clientY }; }}
        onPointerDown={(e) => {
          // a press on the glass itself is a press on the field
          const t = e.target as HTMLElement;
          if (t.closest('button, textarea, input, a')) return;
          e.preventDefault();
          inputRef.current?.focus({ preventScroll: true });
        }}
      >
        <i className="hm-edge" aria-hidden="true" />
        <i className="hm-clip" aria-hidden="true">{ignite.n ? <i key={ignite.n} className="hm-ignite" style={{ left: `${ignite.x * 100}%`, top: `${ignite.y * 100}%` } as CSSProperties} /> : null}</i>

        {onTray ? (
          <ul className="hm-tray" aria-label="Attached">
            {skill ? (
              <li className="hm-card is-skill" data-tip={skill.makes}>
                <span className="hm-card-m">{skillThumb(skill.show) ? <img src={skillThumb(skill.show)} alt="" draggable={false} /> : <SkillGlyph id={skill.mark} />}</span>
                <span className="hm-card-t"><b className="ellipsis">{skill.name}</b><span>Skill{skill.version ? ` ${skill.version}` : ''}</span></span>
                <button type="button" className="hm-card-x" aria-label={`Remove ${skill.name}`} onClick={leaveSkill}><Icon name="close" size={11} /></button>
              </li>
            ) : null}
            {infos.map((it) => (
              <li key={it.key} className="hm-card" data-kind={it.ref.kind} data-tip={`${it.kind}${it.where ? `, ${it.where}` : ''}`}>
                <span className="hm-card-m">{it.source ? <IntegrationMark id={it.source.id} size={18} /> : it.image ? <img src={it.image} alt="" draggable={false} /> : <Icon name={it.icon} size={16} />}</span>
                <span className="hm-card-t"><b className="ellipsis">{it.name}</b><span>{it.kind}</span></span>
                <button type="button" className="hm-card-x" aria-label={`Remove ${it.name}`} onClick={() => { dropRef(it.key); focusInput(); }}><Icon name="close" size={11} /></button>
              </li>
            ))}
            {files.map((f) => (
              <li key={f.id} className="hm-card is-file" data-tip={f.name}>
                <span className="hm-card-m">
                  {f.url && f.type.startsWith('video/') ? <video src={`${f.url}#t=0.1`} muted playsInline preload="metadata" />
                    : f.url ? <img src={f.url} alt="" draggable={false} />
                    : <Icon name={fileIcon(f.type)} size={16} />}
                </span>
                <span className="hm-card-t"><b className="ellipsis">{f.name.replace(/\.[a-z0-9]{1,5}$/i, '')}</b><span>{extOf(f.name) || 'File'}</span></span>
                <button type="button" className="hm-card-x" aria-label={`Remove ${f.name}`} onClick={() => { dropFile(f.id); focusInput(); }}><Icon name="close" size={11} /></button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="hm-field">
          {/* the same words, drawn under the caret, with what was recognised in them lit */}
          <div className="hm-mirror" aria-hidden="true"><div ref={mirrorRef} data-why={why || undefined}>{pieces.map((p, i) => (p.c ? <mark key={i} className={`hm-m-${p.c}`}>{p.t}</mark> : <span key={i}>{p.t}</span>))}{'\u200b'}</div></div>
          <textarea
            ref={inputRef}
            className="hm-ta"
            rows={1}
            value={text}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onScroll={(e) => { if (mirrorRef.current) mirrorRef.current.style.transform = `translateY(${-e.currentTarget.scrollTop}px)`; }}
            onPaste={(e) => {
              // a picture or a file on the clipboard lands on the tray
              const got = [...e.clipboardData.files];
              if (!got.length) return;
              e.preventDefault();
              addFiles(got);
            }}
            onBlur={() => setAt(null)}
            readOnly={locked}
            placeholder={ph}
            aria-label={client ? 'Your brief for AIVideo Studio' : 'Say what you want to make'}
            aria-describedby="hm-comp-hint"
            spellCheck
          />
          {/* the placeholder, drawn so one idea can leave as the next arrives */}
          {!text ? (
            <span className="hm-ph" aria-hidden="true">
              {line.was ? <span key={`was ${line.was}`} className="hm-ph-l is-out" onAnimationEnd={() => setLine((l) => ({ now: l.now }))}>{line.was}</span> : null}
              <span key={line.now} className="hm-ph-l">{line.now}</span>
            </span>
          ) : null}
          <span id="hm-comp-hint" className="vh">Enter to send, Shift and Enter for a new line. Type a slash to bring in a project, a board or something from Storage, and @ to give the work to someone. Paste or drop files to attach them. With the field empty, the down arrow walks the skills that can be run.</span>
        </div>

        <div className="hm-bar">
          <button type="button" className="hm-tool hm-add" disabled={locked} onPointerDown={(e) => e.preventDefault()} onClick={() => fileRef.current?.click()} aria-label="Add footage, images, sound or documents" data-tip="Footage, images, sound, documents">
            <HandGlyph /><span>{dropping ? 'Drop' : 'Add'}</span>
          </button>
          {!client ? (
            <>
              <button type="button" className="hm-tool hm-ref" disabled={locked} aria-haspopup="dialog" aria-expanded={!!picker} onPointerDown={(e) => e.preventDefault()} onClick={() => (picker ? closePicker({}) : openPicker())} aria-label="Reference a project, a board, Storage or a connected source" data-tip="A project, Storage, a Slack channel  /">
                <KeyGlyph k="/" /><span>Reference</span>
              </button>
              <button type="button" className="hm-tool hm-who" disabled={locked} onPointerDown={(e) => e.preventDefault()} onClick={typeAt} aria-label="Assign to someone" data-tip="Assign to someone  @">
                <KeyGlyph k="@" /><span>Assign</span>
              </button>
            </>
          ) : null}
          <span className="hm-bar-gap" />

          {/* what was understood, as it is understood */}
          {srcOffer && !picker ? (
            <button type="button" className="hm-read hm-link hm-src" onPointerDown={(e) => e.preventDefault()} onClick={takeSource} data-tip={srcOffer.connected ? `Read ${srcOffer.place} in ${integration(srcOffer.id).name}  ⇥` : `${integration(srcOffer.id).name} is not connected yet`}>
              <IntegrationMark id={srcOffer.id} size={14} /><span className="ellipsis">{srcOffer.connected ? srcOffer.place : `Connect ${integration(srcOffer.id).name}`}</span>{srcOffer.connected ? <kbd>⇥</kbd> : null}
            </button>
          ) : offer && !picker ? (
            <button type="button" className="hm-read hm-link" onPointerDown={(e) => e.preventDefault()} onClick={() => { setRefs((r) => [...r, offer.ref]); beat(); }} data-tip={`Bring ${offer.name} along  ⇥`}>
              <Icon name="link" size={13} /><span className="ellipsis">{offer.name}</span><kbd>⇥</kbd>
            </button>
          ) : null}
          {page.assignee ? (
            <span className="hm-read hm-read-who" data-tip={`Becomes ${page.assignee.short}’s task`}>
              <Avatar person={page.assignee} size="xs" /><span>{page.assignee.short}</span>{due ? <i>{due.label}</i> : null}
            </span>
          ) : null}

          {client ? <span className="hm-to">To AIVideo Studio</span> : null}

          <button type="submit" className="ib pri lg hm-send" disabled={!canSend} aria-label={sendLabel} data-tip={`${sendLabel}  ↵`}>
            <Icon name="arrowUp" />
            {/* AVA's mark, in the arrow's place while AVA reads the prompt (a track of the Flow; hidden otherwise) */}
            <span className="hm-send-spark" aria-hidden="true"><NavIcon name="ava" active size={22} /></span>
          </button>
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
        {at ? <AtMenu anchor={formRef.current} options={atOptions} index={at.i} onIndex={(i) => setAt({ ...at, i })} onPick={pickAt} /> : null}
      </form>

      {picker ? <RefPicker anchor={formRef.current} width={formRef.current?.offsetWidth} picked={keys} onPick={pickRef} onClose={closePicker} /> : null}

      {/* skills, as what they make: every one by name, and beside them the one in hand, open to change */}
      {paneled ? (
        <SkillPanel
          skills={shown} index={sug} taken={skill} tune={run ?? NO_TUNE}
          onIndex={setSug} onTake={(sk) => takeSkill(sk)} onLeave={leaveSkill} onTune={tuneSkill}
        />
      ) : null}
    </div>

    {/* straight in, without a word: the three surfaces themselves (Doors.tsx) */}
    {!client ? <Doors locked={locked} dropping={dropping} onStart={start} /> : null}
    </>
  );
}
