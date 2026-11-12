/* The generation console: a floating glass bar at the bottom of the Playground. One prompt, the few settings that
   change the result, an honest credit estimate, and the pink generate button (the one primary action here).
   On phones it docks as a compact bar (prompt + generate) and opens into a bottom sheet with every option. */
import {
  useEffect, useImperativeHandle, useLayoutEffect, useRef, useState,
  type DragEvent, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode, type Ref,
} from 'react';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Aspect, GenKind, LibraryItem, LibraryKind, Project } from '@/data/types';
import { Link, routes } from '@/app/router';
import { flowSeed } from '@/flow/flow';
import { firstTakes } from '@/flow/arrive/playground';
import { Icon } from '@/ui/Icon';
import { AspectIcon, Menu, Segmented } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { ASSET_TYPE } from './Card';
import {
  ASPECTS, CON_KINDS, conKindMeta, conKindOf, costOf, genKindOf, joinRefs, LENGTHS, MAX_COUNT, modelLabel, MODELS, readLS,
  reducedMotion, RESOLUTIONS, splitRefs, surprise, VOICE_PREFIX, writeLS, type ConKind, type Len, type Res,
} from './model';

export type Prefill = { kind?: ConKind; prompt?: string; model?: string; aspect?: Aspect; refNames?: string[] };
export type ConsoleApi = { prefill: (x: Prefill) => void; focus: () => void };

const KEY = 'aivideo.playground.console';
type Saved = { kind: ConKind; models: Record<ConKind, string>; len: Len; res: Res; count: number };
const DEFAULTS: Saved = { kind: 'video', models: { video: 'H3 Max', image: 'Nano Banana Pro', voice: '' }, len: '5', res: '768P', count: 1 };
const REF_KINDS: LibraryKind[] = ['style', 'character', 'product'];
const MAX_REFS = 4;

function loadSaved(): Saved {
  const x = readLS<Partial<Saved>>(KEY, {});
  return {
    kind: CON_KINDS.some((k) => k.value === x.kind) ? (x.kind as ConKind) : DEFAULTS.kind,
    models: { ...DEFAULTS.models, ...(x.models ?? {}) },
    len: (LENGTHS as readonly string[]).includes(x.len ?? '') ? (x.len as Len) : DEFAULTS.len,
    res: (RESOLUTIONS as readonly string[]).includes(x.res ?? '') ? (x.res as Res) : DEFAULTS.res,
    count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(x.count) || 1))),
  };
}

const PLACEHOLDER: Record<ConKind, [string, string]> = {
  video: ['Describe a shot… e.g. ‘Isometric hourglass on Lesson yellow, slow push-in’', 'Describe a shot…'],
  image: ['Describe an image… e.g. ‘Wall calendar with a red ring on the 1st, pastel, isometric’', 'Describe an image…'],
  voice: ['Type the line to read… e.g. ‘Fixed costs are the bills that stay the same every month.’', 'Type a line to read…'],
};

type Props = {
  project: Project;
  /** the folder chip that is open; new takes go there */
  folder: string | null;
  apiRef: Ref<ConsoleApi>;
  onGenerated: (kind: GenKind, prompt: string, label: string) => void;
  phone: boolean;
  /** the Claude tray is showing at the bottom of the window */
  lift: boolean;
};

export function Console({ project: p, folder, apiRef, onGenerated, phone, lift }: Props) {
  const s = useAppState();
  const [init] = useState(loadSaved);
  // arriving from the dashboard (src/flow): the words typed there are already in the console, and it is set to make
  // what they ask for (a first set of takes, stills or clips)
  const [seed] = useState(() => flowSeed(p.id, 'playground'));
  const [first] = useState(() => (seed ? firstTakes(seed) : null));
  const [kind, setKind] = useState<ConKind>(first?.kind ?? init.kind);
  const [models, setModels] = useState(init.models);
  const [len, setLen] = useState<Len>(init.len);
  const [res, setRes] = useState<Res>(init.res);
  const [count, setCount] = useState(first?.count ?? init.count);
  const [aspect, setAspect] = useState<Aspect>(p.aspect);
  const [refs, setRefs] = useState<string[]>([]);
  const [prompt, setPrompt] = useState(seed ?? '');
  const [sheet, setSheet] = useState(false);
  const [picker, setPicker] = useState(false);
  const [drop, setDrop] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLFormElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const last = useRef('');

  // what the flow chose for its first takes is not a preference: it is only kept once you change a setting yourself
  const chosen = useRef(first ? { kind, models, len, res, count } : null);
  useEffect(() => {
    const c = chosen.current;
    if (c && c.kind === kind && c.models === models && c.len === len && c.res === res && c.count === count) return;
    chosen.current = null;
    writeLS(KEY, { kind, models, len, res, count });
  }, [kind, models, len, res, count]);
  useEffect(() => { if (!phone) setSheet(false); }, [phone]);

  const voices = sel.library(s, 'voice', p.workspaceId);
  const list = kind === 'voice' ? voices.map((v) => VOICE_PREFIX + v.name) : MODELS[kind].map((m) => m.name);
  const model = list.includes(models[kind]) ? models[kind] : list[0] ?? '';
  const credits = model ? costOf(kind, model, len, res) * count : 0;
  const refItems = refs.map((id) => sel.libraryItem(s, id)).filter((x): x is LibraryItem => !!x);
  const meta = conKindMeta(kind);
  const canRef = kind === 'video' || kind === 'image';
  const canGo = !!prompt.trim() && !!model;
  const noun = count === 1 ? meta.noun[0] : meta.noun[1];

  const focusEnd = () => requestAnimationFrame(() => {
    const el = ta.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const n = el.value.length;
    el.setSelectionRange(n, n);
  });

  const apply = (x: Prefill) => {
    const k = x.kind ?? kind;
    if (x.kind) setKind(x.kind);
    if (x.model) setModels((m) => ({ ...m, [k]: x.model! }));
    if (x.aspect && k === 'video') setAspect(x.aspect);
    if (x.prompt !== undefined) setPrompt(x.prompt);
    if (x.refNames) {
      const lib = sel.library(getState(), undefined, p.workspaceId).filter((i) => REF_KINDS.includes(i.kind));
      setRefs(x.refNames.map((n) => lib.find((i) => i.name === n)?.id).filter((id): id is string => !!id).slice(0, MAX_REFS));
    }
    // phones: show the prompt with its settings in the sheet, instead of raising the keyboard over a one-line bar
    if (phone) setSheet(true); else focusEnd();
  };
  useImperativeHandle(apiRef, () => ({ prefill: apply, focus: focusEnd }));

  /* the prompt grows with what you type, up to a few lines */
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, phone && !sheet ? 104 : 168)}px`;
  }, [prompt, phone, sheet, kind]);

  /* phones: ride above the on-screen keyboard */
  useEffect(() => {
    const vv = window.visualViewport;
    if (!phone || !vv) return;
    let raf = 0;
    const upd = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        root.current?.style.setProperty('--pg-kb', `${kb}px`);
      });
    };
    vv.addEventListener('resize', upd);
    vv.addEventListener('scroll', upd);
    upd();
    return () => { vv.removeEventListener('resize', upd); vv.removeEventListener('scroll', upd); cancelAnimationFrame(raf); };
  }, [phone]);

  /* the phone sheet takes focus on its close button (not the prompt: that would pull up the keyboard) */
  useEffect(() => { if (phone && sheet) closeRef.current?.focus({ preventScroll: true }); }, [phone, sheet]);

  /* Esc and outside clicks close the reference picker and the phone sheet; Tab stays inside the sheet */
  useEffect(() => {
    if (!picker && !sheet) return;
    const key = (e: KeyboardEvent) => {
      const el = root.current;
      if (e.key === 'Tab' && sheet && el && !document.querySelector('.menu, .dialog')) {
        const els = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input:not([disabled])')].filter((x) => x.offsetParent !== null);
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1], at = document.activeElement;
        if (!el.contains(at)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
        return;
      }
      if (e.key !== 'Escape' || document.querySelector('.dialog, .pg-lb')) return;
      if (picker) setPicker(false); else setSheet(false);
    };
    const away = (e: PointerEvent) => {
      if (!picker || sheet) return;
      const t = e.target as HTMLElement;
      if (root.current?.contains(t) || t.closest('.menu')) return;
      setPicker(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); };
  }, [picker, sheet]);

  const toggleRef = (id: string) => {
    if (refs.includes(id)) { setRefs(refs.filter((x) => x !== id)); return; }
    if (refs.length >= MAX_REFS) { toast(`Up to ${MAX_REFS} references per prompt`); return; }
    setRefs([...refs, id]);
  };

  const go = () => {
    const text = prompt.trim();
    if (!text) { ta.current?.focus(); return; }
    if (!model) { toast('Add a voice to the Library first.'); return; }
    const gk = genKindOf(kind);
    const full = joinRefs(text, canRef ? refItems.map((r) => r.name) : []);
    actions.generate({
      projectId: p.id, kind: gk, prompt: full, model,
      aspect: kind === 'video' ? aspect : kind === 'image' ? '1:1' : p.aspect,
      count, folder: folder ?? undefined, by: getState().viewer.personId,
    });
    last.current = text;
    setPrompt('');
    setPicker(false);
    if (phone) { setSheet(false); ta.current?.blur(); }
    onGenerated(gk, full, `Generating ${count} ${noun} with ${modelLabel(model)}${folder ? ` in ${folder}` : ''}`);
  };

  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); return; }
    if (e.key === 'ArrowUp' && !prompt && last.current) { e.preventDefault(); setPrompt(last.current); focusEnd(); return; }
    if (e.key === 'Escape' && !picker && !sheet) e.currentTarget.blur();
  };

  /* drop a Library item to reference it (or a voice to read with it), or a take to start from its prompt */
  const dragOver = (e: DragEvent<HTMLFormElement>) => {
    if (!e.dataTransfer.types.includes(ASSET_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!drop) setDrop(true);
  };
  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    setDrop(false);
    const raw = e.dataTransfer.getData(ASSET_TYPE);
    if (!raw) return;
    e.preventDefault();
    let id = '';
    try { id = String((JSON.parse(raw) as { id?: unknown }).id ?? ''); } catch { return; }
    const st = getState();
    const item = sel.library(st, undefined, p.workspaceId).find((i) => i.id === id || id.startsWith(`${i.id}_`));
    if (item?.kind === 'voice') {
      setKind('voice');
      setModels((m) => ({ ...m, voice: VOICE_PREFIX + item.name }));
      toast(`${item.name} will read the next line`);
      focusEnd();
      return;
    }
    if (item && REF_KINDS.includes(item.kind)) {
      if (!canRef) setKind('video');
      if (refs.includes(item.id)) toast(`${item.name} is already attached`);
      else if (refs.length >= MAX_REFS) toast(`Up to ${MAX_REFS} references per prompt`);
      else { setRefs([...refs, item.id]); toast(`${item.name} attached as a reference`); }
      focusEnd();
      return;
    }
    const g = st.generations.find((x) => x.id === id);
    if (g) {
      const sp = splitRefs(g.prompt);
      apply({ kind: conKindOf(g), prompt: sp.text, model: g.model, aspect: g.aspect, refNames: sp.refs });
      return;
    }
    toast('Drop a style, character, product or voice from the Library, or a take from this Playground.');
  };

  /* phone sheet: drag the handle down to put it away (moved in rAF, one paint per frame) */
  const sheetRef = useRef<{ y0: number; dy: number; id: number } | null>(null);
  const grabRaf = useRef(0);
  const sheetTimer = useRef(0);
  useEffect(() => () => { cancelAnimationFrame(grabRaf.current); window.clearTimeout(sheetTimer.current); }, []);
  const grabDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    sheetRef.current = { y0: e.clientY, dy: 0, id: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ }
    if (root.current) root.current.style.transition = 'none';
  };
  const grabMove = (e: RPointerEvent<HTMLDivElement>) => {
    const st = sheetRef.current;
    if (!st || st.id !== e.pointerId) return;
    st.dy = Math.max(0, e.clientY - st.y0);
    if (grabRaf.current) return;
    grabRaf.current = requestAnimationFrame(() => {
      grabRaf.current = 0;
      const cur = sheetRef.current;
      if (cur && root.current) root.current.style.transform = `translate3d(0, ${cur.dy}px, 0)`;
    });
  };
  const grabUp = (e: RPointerEvent<HTMLDivElement>) => {
    const st = sheetRef.current;
    if (!st || st.id !== e.pointerId) return;
    sheetRef.current = null;
    cancelAnimationFrame(grabRaf.current);
    grabRaf.current = 0;
    const el = root.current;
    if (!el) return;
    el.style.transition = reducedMotion() ? 'none' : 'transform 200ms cubic-bezier(.25,.1,.25,1)';
    window.clearTimeout(sheetTimer.current);
    if (st.dy > 90) {
      el.style.transform = 'translate3d(0, 100%, 0)';
      sheetTimer.current = window.setTimeout(() => { setSheet(false); el.style.transform = ''; el.style.transition = ''; }, reducedMotion() ? 0 : 200);
    } else {
      el.style.transform = '';
      sheetTimer.current = window.setTimeout(() => { el.style.transition = ''; }, 220);
    }
  };

  const sheetMode = phone && sheet;
  const compact = phone && !sheet;

  /* ---------- the option controls (menus on desktop, rows in the phone sheet) ---------- */
  const kindChoice = (
    <Choice
      sheet={sheetMode}
      label="Kind"
      icon={<Icon name={meta.icon} size={15} />}
      value={kind}
      display={meta.label}
      options={CON_KINDS.map((k) => ({ value: k.value, label: k.label, icon: k.icon }))}
      onChange={(k) => { setKind(k); setPicker(false); }}
    />
  );
  const modelChoice = kind === 'voice' && !list.length ? (
    <span className="pg-opt" aria-disabled="true"><Icon name="voice" size={15} /><span>No voices yet</span></span>
  ) : (
    <Choice
      sheet={sheetMode}
      seg={false}
      label={kind === 'voice' ? 'Voice' : 'Model'}
      icon={<Icon name={kind === 'voice' ? 'voice' : 'wand'} size={15} />}
      value={model}
      display={kind === 'voice' ? model.replace(VOICE_PREFIX, '') : modelLabel(model)}
      options={list.map((m) => ({ value: m, label: kind === 'voice' ? m.replace(VOICE_PREFIX, '') : m, hint: `≈ ${costOf(kind, m, len, res)}` }))}
      onChange={(m) => setModels((x) => ({ ...x, [kind]: m }))}
    />
  );
  const lenChoice = kind === 'video' ? (
    <Choice sheet={sheetMode} label="Length" icon={<Icon name="clock" size={15} />} value={len} display={`${len}s`} options={LENGTHS.map((l) => ({ value: l, label: `${l}s`, hint: `${l} seconds` }))} onChange={setLen} />
  ) : null;
  const resChoice = kind === 'video' || kind === 'image' ? (
    <Choice sheet={sheetMode} label="Quality" icon={<Icon name="fit" size={15} />} value={res} display={res} options={RESOLUTIONS.map((r) => ({ value: r, label: r, hint: r === '1080P' ? '×1.5 credits' : undefined }))} onChange={setRes} />
  ) : null;
  const aspectChoice = kind === 'video' ? (
    <Choice sheet={sheetMode} label="Shape" icon={<AspectIcon aspect={aspect} />} value={aspect} display={aspect} options={ASPECTS.map((a) => ({ value: a, label: a, hint: a === p.aspect ? 'Project' : undefined }))} onChange={setAspect} />
  ) : null;
  const stepper = (
    <div className="pg-count" role="group" aria-label="How many takes">
      <button type="button" onClick={() => setCount((c) => Math.max(1, c - 1))} disabled={count <= 1} aria-label="Fewer takes"><Icon name="minus" size={14} /></button>
      <output aria-live="polite" aria-label={`${count} ${noun}`}>{count}</output>
      <button type="button" onClick={() => setCount((c) => Math.min(MAX_COUNT, c + 1))} disabled={count >= MAX_COUNT} aria-label="More takes"><Icon name="plus" size={14} /></button>
    </div>
  );
  const creditsEl = <span className="pg-cr mono" title="Estimated credits">≈ {credits}{sheetMode ? ' credits' : ''}</span>;
  const folderTag = folder ? <span className="tag pg-con-folder" title={`New takes go in ${folder}`}><Icon name="folder" size={13} /><span className="ellipsis">{folder}</span></span> : null;

  return (
    <>
      {sheetMode ? <div className="pg-con-scrim" onClick={() => setSheet(false)} aria-hidden="true" /> : null}
      <form
        ref={root}
        className={`pg-con glass${sheetMode ? ' open' : ''}${compact ? ' compact' : ''}${lift ? ' lift' : ''}${drop ? ' drop' : ''}`}
        aria-label="Generate"
        role={sheetMode ? 'dialog' : undefined}
        aria-modal={sheetMode ? true : undefined}
        onSubmit={(e) => { e.preventDefault(); go(); }}
        onDragOver={dragOver}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(false); }}
        onDrop={onDrop}
      >
        {sheetMode ? (
          <div className="pg-sh-h" onPointerDown={grabDown} onPointerMove={grabMove} onPointerUp={grabUp} onPointerCancel={grabUp}>
            <span className="pg-grab" aria-hidden="true" />
            <b>New {meta.noun[0]}</b>
            <button ref={closeRef} type="button" className="ib" onClick={() => setSheet(false)} aria-label="Close options"><Icon name="chevronDown" /></button>
          </div>
        ) : null}

        {picker && !phone && canRef ? (
          <div className="pg-rp-pop">
            <RefPicker project={p} refs={refs} onToggle={toggleRef} />
          </div>
        ) : null}

        {refItems.length && canRef ? (
          <div className="pg-con-refs" aria-label="References">
            {refItems.map((r) => (
              <span className="pg-ref" key={r.id} title={`${KIND_LABEL[r.kind].one}: ${r.description}`}>
                {r.images[0] ? <img src={r.images[0]} alt="" loading="lazy" /> : <Icon name={KIND_LABEL[r.kind].icon} size={14} />}
                <span className="ellipsis">{r.name}</span>
                <button type="button" onClick={() => toggleRef(r.id)} aria-label={`Remove ${r.name}`}><Icon name="close" size={12} /></button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="pg-con-main">
          {compact ? (
            <button type="button" className="ib pg-con-tune" onClick={() => setSheet(true)} aria-expanded={false} aria-label={`Options: ${meta.label}, ${modelLabel(model) || 'no model'}, ${count} ${noun}`}>
              <Icon name={meta.icon} />
              {count > 1 ? <span className="pg-con-n">{count}</span> : null}
            </button>
          ) : null}
          <textarea
            ref={ta}
            className={`pg-ta${!prompt && !compact ? ' empty' : ''}`}
            rows={1}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={onKey}
            placeholder={PLACEHOLDER[kind][compact ? 1 : 0]}
            aria-label={kind === 'voice' ? 'Line to read' : 'Describe what to generate'}
            enterKeyHint="send"
          />
          {!prompt && !compact ? (
            <button type="button" className="pg-surprise" onClick={() => { setPrompt(surprise(getState(), p, kind, prompt)); if (!phone) focusEnd(); }}>
              <Icon name="sparkle" size={14} />Surprise me
            </button>
          ) : null}
          {compact ? (
            <button type="submit" className="ib pri pg-go" disabled={!canGo} aria-label={`Generate ${count} ${noun}`}><Icon name="arrowUp" /></button>
          ) : null}
        </div>

        {sheetMode ? (
          <>
            <div className="pg-sheet">
              {kindChoice}
              {modelChoice}
              {lenChoice}
              {resChoice}
              {aspectChoice}
              <div className="pg-sh-row"><span className="pg-sh-l">How many</span>{stepper}</div>
              {canRef ? (
                <div className="pg-sh-refs">
                  <span className="pg-sh-l">References</span>
                  <RefPicker project={p} refs={refs} onToggle={toggleRef} inline />
                </div>
              ) : null}
            </div>
            <div className="pg-sh-f">
              {creditsEl}
              {folderTag}
              <span className="spacer" />
              <button type="submit" className="btn pri pg-sh-go" disabled={!canGo}><Icon name="sparkle" />{count > 1 ? `Generate ${count}` : 'Generate'}</button>
            </div>
          </>
        ) : !compact ? (
          <div className="pg-con-row">
            <div className="pg-con-opts">
              {kindChoice}
              {modelChoice}
              {lenChoice}
              {resChoice}
              {aspectChoice}
              {canRef ? (
                <button type="button" className="pg-opt" aria-expanded={picker} onClick={() => setPicker((o) => !o)} aria-label={`References${refItems.length ? `: ${refItems.length} attached` : ''}`}>
                  <Icon name="attach" size={15} /><span>References</span>{refItems.length ? <span className="count">{refItems.length}</span> : null}
                </button>
              ) : null}
            </div>
            {folderTag}
            {stepper}
            {creditsEl}
            <button type="submit" className="ib pri pg-go" disabled={!canGo} aria-label={`Generate ${count} ${noun}`} title="Generate  ↵"><Icon name="arrowUp" /></button>
          </div>
        ) : null}

        {drop ? <div className="pg-con-drop" aria-hidden="true">Drop to use it in the next prompt</div> : null}
      </form>
    </>
  );
}

/* A setting: a menu pill in the console, or a labelled row in the phone sheet. */
function Choice<T extends string>({ sheet, seg = true, label, icon, value, display, options, onChange }: {
  sheet: boolean;
  seg?: boolean;
  label: string;
  icon?: ReactNode;
  value: T;
  display: ReactNode;
  options: { value: T; label: string; hint?: string; icon?: string }[];
  onChange: (v: T) => void;
}) {
  const menu = (
    <Menu
      placement="top"
      width={240}
      items={[{ header: label }, ...options.map((o) => ({ label: o.label, hint: o.hint, icon: o.icon, checked: o.value === value, onSelect: () => onChange(o.value) }))]}
      trigger={(t) => (
        <button type="button" className="pg-opt" {...t} aria-label={`${label}: ${typeof display === 'string' ? display : value}`}>
          {icon}<span>{display}</span><Icon name="chevronDown" size={12} className="pg-opt-c" />
        </button>
      )}
    />
  );
  if (!sheet) return menu;
  return (
    <div className="pg-sh-row">
      <span className="pg-sh-l">{label}</span>
      {seg ? <Segmented size="sm" label={label} value={value} onChange={onChange} options={options.map((o) => ({ value: o.value, label: o.label }))} /> : menu}
    </div>
  );
}

/* Library items you can attach to a prompt, as thumbnails. */
function RefPicker({ project, refs, onToggle, inline }: { project: Project; refs: string[]; onToggle: (id: string) => void; inline?: boolean }) {
  const s = useAppState();
  const groups = REF_KINDS.map((k) => [k, sel.library(s, k, project.workspaceId)] as const).filter(([, xs]) => xs.length);
  if (!groups.length) {
    return <p className="pg-rp-none">Nothing to reference yet.</p>;
  }
  return (
    <div className={`pg-rp${inline ? ' inline' : ''}`} role="group" aria-label="Attach references">
      {!inline ? <p className="pg-rp-h">Attach up to {MAX_REFS}. The model follows their look.</p> : null}
      {groups.map(([k, xs]) => (
        <section key={k} className="pg-rp-sec" aria-label={KIND_LABEL[k].many}>
          <h3 className="label">{KIND_LABEL[k].many}</h3>
          <div className="pg-rp-row">
            {xs.map((i) => {
              const on = refs.includes(i.id);
              return (
                <button key={i.id} type="button" className="pg-rp-i" aria-pressed={on} onClick={() => onToggle(i.id)} title={i.description}>
                  <span className="pg-rp-th">
                    {i.images[0] ? <img src={i.images[0]} alt="" loading="lazy" /> : <Icon name={KIND_LABEL[k].icon} />}
                    {on ? <span className="pg-rp-ck"><Icon name="check" size={12} /></span> : null}
                  </span>
                  <span className="pg-rp-n ellipsis">{i.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
