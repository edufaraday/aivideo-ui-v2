/* The prompt box at the foot of the media panel: references, the prompt, what to make and with which model, an
   honest credit estimate and the pink send (the panel's one primary action). Results land in the grid right above.
   "@" reaches the Library from inside the sentence: a character to cast, a product to place, a style to apply
   become references the take follows (the name stays in the words); a voice becomes the voice that reads the line. */
import {
  useEffect, useImperativeHandle, useLayoutEffect, useRef, useState,
  type DragEvent, type KeyboardEvent as RKeyboardEvent, type Ref,
} from 'react';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Aspect, GenKind, Project } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { AspectIcon, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import {
  CON_KINDS, conKindMeta, costOf, genKindOf, joinRefs, LENGTHS, modelLabel, MODELS, RESOLUTIONS, surprise, VOICE_PREFIX,
  type ConKind, type Len, type Res,
} from '../playground/model';
import { isAssetDrag, readDrag, stillOf, type DrawerAsset } from './assets';
import { AtMenu, atKey, atQuery, type AtOption, type AtState } from '@/ui/AtMenu';
import { libraryAt } from '@/screens/library/at';
import { AddRefIcon, CreditsIcon, SlidersIcon } from './icons';
import { LS, type PromptApi, type PromptPrefill, type PromptRef } from './shared';

const KEY = 'aivideo.media.prompt';
const MAX_REFS = 16;
const MAX_COUNT = 4;
const ASPECTS: Aspect[] = ['9:16', '16:9', '1:1', '4:5'];
type Saved = { kind: ConKind; models: Record<ConKind, string>; len: Len; res: Res; count: number };
const DEFAULTS: Saved = { kind: 'video', models: { video: 'H3 Max', image: 'GPT Image 2.5', voice: '' }, len: '5', res: '768P', count: 1 };

function loadSaved(): Saved {
  const x = LS.read<Partial<Saved>>(KEY, {});
  return {
    kind: CON_KINDS.some((k) => k.value === x.kind) ? (x.kind as ConKind) : DEFAULTS.kind,
    models: { ...DEFAULTS.models, ...(x.models && typeof x.models === 'object' ? x.models : {}) },
    len: (LENGTHS as readonly string[]).includes(x.len ?? '') ? (x.len as Len) : DEFAULTS.len,
    res: (RESOLUTIONS as readonly string[]).includes(x.res ?? '') ? (x.res as Res) : DEFAULTS.res,
    count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(x.count) || 1))),
  };
}

const PLACEHOLDER: Record<ConKind, string> = {
  video: 'Describe a shot… @ for the Library',
  image: 'Describe an image… @ for the Library',
  voice: 'Type the line to read…',
};
const ASPECT_WORD: Record<Aspect, string> = { '9:16': 'Vertical', '16:9': 'Wide', '1:1': 'Square', '4:5': 'Portrait' };

export function PromptBox({ project: p, folder, apiRef, onSubmitted, pickable }: {
  project: Project;
  /** where new takes are filed */
  folder: string;
  apiRef: Ref<PromptApi>;
  onSubmitted: (ids: string[], kind: GenKind) => void;
  /** pictures and clips in the panel that can be references */
  pickable: DrawerAsset[];
}) {
  const s = useAppState();
  const [init] = useState(loadSaved);
  const [kind, setKind] = useState<ConKind>(init.kind);
  const [models, setModels] = useState(init.models);
  const [len, setLen] = useState<Len>(init.len);
  const [res, setRes] = useState<Res>(init.res);
  const [count, setCount] = useState(init.count);
  const [aspect, setAspect] = useState<Aspect>(p.aspect);
  const [prompt, setPrompt] = useState('');
  const [refs, setRefs] = useState<PromptRef[]>([]);
  const [picker, setPicker] = useState(false);
  const [at, setAt] = useState<AtState | null>(null);
  const [drop, setDrop] = useState(false);
  const [live, setLive] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLFormElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const last = useRef('');

  useEffect(() => { LS.write(KEY, { kind, models, len, res, count }); }, [kind, models, len, res, count]);
  useEffect(() => { setAspect(p.aspect); }, [p.id, p.aspect]);

  const voices = sel.library(s, 'voice', p.workspaceId);
  const list = kind === 'voice' ? voices.map((v) => VOICE_PREFIX + v.name) : MODELS[kind].map((m) => m.name);
  const model = list.includes(models[kind]) ? models[kind] : list[0] ?? '';
  const meta = conKindMeta(kind);
  const canRef = kind === 'video' || kind === 'image';
  const credits = model ? costOf(kind, model, len, res) * count : 0;
  const canGo = !!prompt.trim() && !!model;
  const noun = count === 1 ? meta.noun[0] : meta.noun[1];

  const focusEnd = () => requestAnimationFrame(() => {
    const el = ta.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const n = el.value.length;
    el.setSelectionRange(n, n);
  });

  const addRefs = (xs: PromptRef[]) => {
    const next = [...refs];
    let capped = false;
    for (const r of xs) {
      if (next.some((x) => x.id === r.id)) continue;
      if (next.length >= MAX_REFS) { capped = true; break; }
      next.push(r);
    }
    setRefs(next);
    // references guide pictures and clips; from a voice prompt, switch to video
    if (!canRef) setKind('video');
    if (capped) toast(`Up to ${MAX_REFS} references per prompt`);
  };

  useImperativeHandle(apiRef, () => ({
    prefill: (x: PromptPrefill) => {
      const k = x.kind ?? kind;
      if (x.kind) setKind(x.kind);
      if (x.model) setModels((m) => ({ ...m, [k]: x.model! }));
      if (x.prompt !== undefined) setPrompt(x.prompt);
      focusEnd();
    },
    focus: focusEnd,
    addRefs: (xs) => { addRefs(xs); focusEnd(); },
  }));

  /* the prompt grows with what you type, up to a few lines */
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [prompt, kind]);

  /* Esc and a click outside close the reference picker */
  useEffect(() => {
    if (!picker) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.menu')) return;
      e.preventDefault();
      e.stopPropagation();
      setPicker(false);
      addBtn.current?.focus();
    };
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (root.current?.contains(t) || t.closest('.menu')) return;
      setPicker(false);
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', away); };
  }, [picker]);

  const go = () => {
    const text = prompt.trim();
    if (!text) { ta.current?.focus(); return; }
    if (!model) { toast('Add a voice to the Library first.'); return; }
    const gk = genKindOf(kind);
    const full = joinRefs(text, canRef ? refs.map((r) => r.name) : []);
    const ids = actions.generate({
      projectId: p.id, kind: gk, prompt: full, model,
      aspect: kind === 'video' ? aspect : kind === 'image' ? '1:1' : p.aspect,
      count, folder, by: getState().viewer.personId,
    });
    last.current = text;
    setPrompt('');
    setPicker(false);
    setLive(`Generating ${count} ${noun} with ${modelLabel(model)}. ${count === 1 ? 'It appears' : 'They appear'} at the top of the grid.`);
    onSubmitted(ids, gk);
  };

  /* "@": the Library, by name. Voices when a line is being read, else what a picture or a clip can follow. */
  const atOptions: AtOption[] = at ? libraryAt(s, at.query, { workspaceId: p.workspaceId, projectId: p.id, kinds: kind === 'voice' ? ['voice'] : ['character', 'product', 'style', 'brand'] }) : [];
  const pickAt = (o: AtOption) => {
    if (!at) return;
    const item = sel.libraryItem(s, o.id);
    if (!item) return;
    // the name stays in the sentence; what it stands for goes where the model reads it
    const ins = kind === 'voice' ? '' : `${item.name} `;
    const next = prompt.slice(0, at.start) + ins + prompt.slice(at.start + 1 + at.query.length).replace(/^ /, '');
    setPrompt(next);
    setAt(null);
    if (item.kind === 'voice') setModels((m) => ({ ...m, voice: VOICE_PREFIX + item.name }));
    else if (item.images[0]) addRefs([{ id: item.id, name: item.name, thumb: item.images[0] }]);
    actions.useLibraryItem(item.id, p.id);
    const caret = at.start + ins.length;
    requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(caret, caret); } });
  };

  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (atKey(e, at, atOptions, setAt, pickAt)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); return; }
    if (e.key === 'ArrowUp' && !prompt && last.current) { e.preventDefault(); setPrompt(last.current); focusEnd(); return; }
    if (e.key === 'Escape' && !picker) e.currentTarget.blur();
  };

  /* drop a picture or clip from the grid to use it as a reference */
  const onDragOver = (e: DragEvent<HTMLFormElement>) => {
    if (!isAssetDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!drop) setDrop(true);
  };
  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    setDrop(false);
    const a = readDrag(e);
    if (!a) return;
    e.preventDefault();
    if (a.kind === 'audio') { toast('Sound can’t be a reference. Use a picture or a clip.'); return; }
    addRefs([{ id: a.id, name: a.name, thumb: stillOf(a) }]);
    focusEnd();
  };

  const surpriseMe = () => { setPrompt(surprise(getState(), p, kind, prompt)); focusEnd(); };
  const toggleRef = (r: PromptRef) => {
    if (refs.some((x) => x.id === r.id)) setRefs(refs.filter((x) => x.id !== r.id));
    else if (refs.length >= MAX_REFS) toast(`Up to ${MAX_REFS} references per prompt`);
    else setRefs([...refs, r]);
  };

  const libRefs = sel.library(s, undefined, p.workspaceId).filter((i) => (i.kind === 'character' || i.kind === 'product' || i.kind === 'style') && i.images.length);
  const settingsLabel = [kind === 'video' ? `${len} s` : '', kind === 'video' || kind === 'image' ? res : '', `${count} ${count === 1 ? 'take' : 'takes'}`].filter(Boolean).join(' · ');

  return (
    <form
      ref={root}
      className={`md-pb${drop ? ' drop' : ''}`}
      onSubmit={(e) => { e.preventDefault(); go(); }}
      onDragOver={onDragOver}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(false); }}
      onDrop={onDrop}
      aria-label="Generate"
    >
      {canRef ? (
        <div className="md-pb-refs">
          <button
            ref={addBtn}
            type="button"
            className="md-slot"
            aria-expanded={picker}
            aria-label={`References, ${refs.length} of ${MAX_REFS}. Choose references`}
            title="Add references: pictures or clips the model should follow"
            onClick={() => setPicker((o) => !o)}
          >
            <AddRefIcon size={17} />
            <span className="md-slot-n mono">{refs.length}/{MAX_REFS}</span>
          </button>
          {refs.length ? (
            <ul className="md-refs" aria-label="References">
              {refs.map((r) => (
                <li key={r.id} className="md-ref" title={r.name}>
                  {r.thumb ? <img src={r.thumb} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="md-ref-ph" aria-hidden="true"><Icon name="image" size={14} /></span>}
                  <button type="button" className="md-ref-x" aria-label={`Remove reference ${r.name}`} onClick={() => setRefs(refs.filter((x) => x.id !== r.id))}><Icon name="close" size={11} /></button>
                </li>
              ))}
            </ul>
          ) : (
            <span className="md-pb-hint">Add pictures or clips to follow, or drop them here</span>
          )}
        </div>
      ) : null}

      {picker && canRef ? (
        <div className="md-pick" role="dialog" aria-label="Choose references">
          <div className="md-pick-h">
            <span className="label">References</span>
            <span className="md-pick-n mono">{refs.length}/{MAX_REFS}</span>
            <button type="button" className="btn xs" onClick={() => { setPicker(false); focusEnd(); }}>Done</button>
          </div>
          <div className="md-pick-b">
            {pickable.length ? (
              <section aria-label="In this project">
                <h4 className="md-pick-sh">In this project</h4>
                <ul className="md-pick-g">
                  {pickable.slice(0, 24).map((a) => {
                    const r = { id: a.id, name: a.label ?? a.name, thumb: stillOf(a) };
                    const on = refs.some((x) => x.id === a.id);
                    return (
                      <li key={a.id}>
                        <button type="button" className="md-pick-i" aria-pressed={on} title={r.name} aria-label={`${on ? 'Remove' : 'Use'} ${r.name}`} onClick={() => toggleRef(r)}>
                          {r.thumb ? <img src={r.thumb} alt="" loading="lazy" decoding="async" /> : <Icon name="film" size={16} />}
                          {on ? <span className="md-pick-on" aria-hidden="true"><Icon name="check" size={13} /></span> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
            {libRefs.length ? (
              <section aria-label="From the Library">
                <h4 className="md-pick-sh">From the Library</h4>
                <ul className="md-pick-g">
                  {libRefs.map((i) => {
                    const r = { id: i.id, name: i.name, thumb: i.images[0] };
                    const on = refs.some((x) => x.id === i.id);
                    return (
                      <li key={i.id}>
                        <button type="button" className="md-pick-i" aria-pressed={on} title={`${i.name} · ${KIND_LABEL[i.kind].one}`} aria-label={`${on ? 'Remove' : 'Use'} ${i.name}, ${KIND_LABEL[i.kind].one}`} onClick={() => { toggleRef(r); if (!on) actions.useLibraryItem(i.id, p.id); }}>
                          <img src={i.images[0]} alt="" loading="lazy" decoding="async" />
                          {on ? <span className="md-pick-on" aria-hidden="true"><Icon name="check" size={13} /></span> : null}
                        </button>
                        <span className="md-pick-l ellipsis">{i.name}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="md-pb-in">
        <textarea
          ref={ta}
          rows={2}
          value={prompt}
          onChange={(e) => { setPrompt(e.target.value); const q = atQuery(e.target.value, e.target.selectionStart ?? e.target.value.length); setAt(q ? { ...q, i: 0 } : null); }}
          onBlur={() => setAt(null)}
          onKeyDown={onKey}
          placeholder={kind === 'voice' && model ? `Type a line for ${modelLabel(model).replace(/^Voice · /, '')} to read…` : PLACEHOLDER[kind]}
          aria-label={`Prompt for ${meta.noun[0]}`}
          enterKeyHint="send"
        />
        {!prompt ? <button type="button" className="md-pb-sur" onClick={surpriseMe}>or surprise me</button> : null}
        {at ? <AtMenu anchor={ta.current} options={atOptions} index={at.i} onIndex={(i) => setAt({ ...at, i })} onPick={pickAt} /> : null}
      </div>

      <div className="md-pb-row">
        <Menu
          width={200}
          placement="top"
          items={[{ header: 'Make' }, ...CON_KINDS.map((k) => ({ label: k.label, icon: k.icon, checked: k.value === kind, onSelect: () => { setKind(k.value); focusEnd(); } }))]}
          trigger={(t) => (
            <button type="button" className="md-ctl" {...t} aria-label={`Make: ${meta.label}`} title={`Make: ${meta.label}`}>
              <Icon name={meta.icon} size={16} /><span className="md-ctl-l md-ctl-kind">{meta.label}</span>
            </button>
          )}
        />
        <Menu
          width={240}
          placement="top"
          items={list.length ? [
            { header: kind === 'voice' ? 'Library voices' : 'Model' },
            ...list.map((m) => ({ label: modelLabel(m).replace(/^Voice · /, ''), checked: m === model, hint: kind === 'voice' ? undefined : `${costOf(kind, m, len, res)} credits`, onSelect: () => setModels((x) => ({ ...x, [kind]: m })) })),
          ] : [{ header: 'No voices in the Library yet' }]}
          trigger={(t) => (
            <button type="button" className="md-ctl md-ctl-model" {...t} aria-label={`Model: ${model ? modelLabel(model) : 'none'}`} title={model ? modelLabel(model) : 'No model'}>
              <span className="ellipsis">{model ? modelLabel(model).replace(/^Voice · /, '') : 'No voices'}</span>
              <Icon name="chevronDown" size={13} />
            </button>
          )}
        />
        {kind === 'video' ? (
          <Menu
            width={200}
            placement="top"
            items={[{ header: 'Shape' }, ...ASPECTS.map((a) => ({ label: `${ASPECT_WORD[a]}  ${a}`, checked: a === aspect, hint: a === p.aspect ? 'Project' : undefined, onSelect: () => setAspect(a) }))]}
            trigger={(t) => (
              <button type="button" className="md-ctl" {...t} aria-label={`Shape: ${aspect}`} title={`Shape: ${aspect}`}>
                <AspectIcon aspect={aspect} /><span className="md-ctl-l mono">{aspect}</span>
              </button>
            )}
          />
        ) : null}
        <Menu
          width={220}
          placement="top"
          items={[
            ...(kind === 'video' ? [{ header: 'Length' }, ...LENGTHS.map((l) => ({ label: `${l} s`, checked: l === len, onSelect: () => setLen(l) }))] : []),
            ...(kind === 'video' || kind === 'image' ? [{ header: 'Resolution' }, ...RESOLUTIONS.map((r) => ({ label: r, checked: r === res, onSelect: () => setRes(r) }))] : []),
            { header: 'Takes' },
            ...[1, 2, 3, 4].map((n) => ({ label: `${n} ${n === 1 ? 'take' : 'takes'}`, checked: n === count, onSelect: () => setCount(n) })),
          ]}
          trigger={(t) => (
            <button type="button" className="md-ctl" {...t} aria-label={`Settings: ${settingsLabel}`} title={settingsLabel}>
              <SlidersIcon size={16} />{count > 1 ? <span className="md-ctl-l mono">×{count}</span> : null}
            </button>
          )}
        />
        <span className="spacer" />
        <span className="md-cr" title={`About ${credits} credits for ${count} ${noun}`} aria-label={`About ${credits} credits`}>
          <CreditsIcon /><span className="mono">{credits}</span>
        </span>
        <button
          type="submit"
          className={`ib md-send${canGo ? ' pri' : ''}`}
          disabled={!canGo}
          aria-label={canGo ? `Generate ${count} ${noun}` : 'Type a prompt to generate'}
          title={canGo ? `Generate · Enter` : 'Type a prompt first'}
        >
          <Icon name="arrowUp" size={17} />
        </button>
      </div>
      <span className="vh" aria-live="polite">{live}</span>
    </form>
  );
}
