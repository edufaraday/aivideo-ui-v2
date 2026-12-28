/* The console at the foot of the media panel, on the plan of the product's own: one row of small square slots, the
   prompt, then one row of controls (what to make, the model, settings, how many takes, an honest credit estimate and
   the pink send, the panel's one primary action). Results land in the grid right above.
   A slot is named by its drawing and its tooltip, never by words: first frame, last frame, images, videos, audio and
   a clip to extend. Filled, it shows what is in it. The row follows the model (console.ts): a slot the model has no
   use for is not there, and a clip to extend stands alone, as in the catalog.
   "@" reaches the Library from inside the sentence: a character to cast, a product to place, a style to apply
   become references the take follows (the name stays in the words); a voice becomes the voice that reads the line. */
import {
  useEffect, useImperativeHandle, useLayoutEffect, useRef, useState,
  type CSSProperties, type DragEvent, type KeyboardEvent as RKeyboardEvent, type ReactNode, type Ref,
} from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import type { Aspect, GenKind, Project } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Menu, Segmented } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { CON_KINDS, conKindMeta, genKindOf, joinRefs, modelLabel, MODELS, surprise, VOICE_PREFIX, type ConKind } from '../playground/model';
import { isAssetDrag, readDrag, stillOf, type AssetRef, type DrawerAsset } from './assets';
import { AtMenu, atKey, atQuery, type AtOption, type AtState } from '@/ui/AtMenu';
import { libraryAt } from '@/screens/library/at';
import { AudioRefIcon, CreditsIcon, ExtendIcon, FirstFrameIcon, ImageRefIcon, LastFrameIcon, SlidersIcon, VideoRefIcon } from './icons';
import { capsOf, creditsFor, EXPANSIONS, IMAGE_REFS, lengthFor, MAX_TAKES, resFor, shapeFor, SHAPE_WORD, type Expansion, type RefType } from './console';
import { MiniLibrary, Wave } from './MiniLibrary';
import { LS, type PromptApi, type PromptPrefill, type PromptRef } from './shared';

const KEY = 'aivideo.media.prompt';
type Saved = { kind: ConKind; models: Record<ConKind, string>; len: number; res: string; count: number; expansion: Expansion };
const DEFAULTS: Saved = { kind: 'video', models: { video: 'H3 Max', image: 'GPT Image 2.5', voice: '' }, len: 5, res: '768P', count: 1, expansion: 'balanced' };

function loadSaved(): Saved {
  const x = LS.read<Partial<Saved>>(KEY, {});
  const len = Number(x.len);
  return {
    kind: CON_KINDS.some((k) => k.value === x.kind) ? (x.kind as ConKind) : DEFAULTS.kind,
    models: { ...DEFAULTS.models, ...(x.models && typeof x.models === 'object' ? x.models : {}) },
    len: len >= 2 && len <= 15 ? Math.round(len) : DEFAULTS.len,
    res: typeof x.res === 'string' ? x.res : DEFAULTS.res,
    count: Math.max(1, Math.min(MAX_TAKES, Math.round(Number(x.count) || 1))),
    expansion: EXPANSIONS.some((e) => e.value === x.expansion) ? (x.expansion as Expansion) : DEFAULTS.expansion,
  };
}

const PLACEHOLDER: Record<ConKind, string> = {
  video: 'Describe your video idea…',
  image: 'Describe your image…',
  voice: 'Type the line to read…',
};
type SlotId = 'first' | 'last' | RefType | 'extend';
const REF_SLOT: Record<RefType, { name: string; icon: ReactNode }> = {
  image: { name: 'Images', icon: <ImageRefIcon /> },
  video: { name: 'Videos', icon: <VideoRefIcon /> },
  audio: { name: 'Audio', icon: <AudioRefIcon /> },
};
const isRefSlot = (x: unknown): x is RefType => x === 'image' || x === 'video' || x === 'audio';
type Sheet = SlotId | 'settings' | null;
const typeOf = (r: PromptRef): RefType => r.type ?? 'image';
const TYPE_WORD: Record<RefType, [string, string]> = { image: ['picture', 'pictures'], video: ['clip', 'clips'], audio: ['sound', 'sounds'] };

export function PromptBox({ project: p, folder, apiRef, onSubmitted, assets, folders, folderOf, tail, quietSend }: {
  project: Project;
  /** where new takes are filed */
  folder: string;
  apiRef: Ref<PromptApi>;
  onSubmitted: (ids: string[], kind: GenKind) => void;
  /** this project's media, its folders and where each thing is: what the references sheet browses */
  assets: DrawerAsset[];
  folders: string[];
  folderOf: (a: DrawerAsset) => string | undefined;
  /** something of the host's at the end of the bottom row, just before the arrow (AVA's field: the mode switch) */
  tail?: ReactNode;
  /** the arrow is there only when there is something to send, as in a chat field */
  quietSend?: boolean;
}) {
  const s = useAppState();
  const [init] = useState(loadSaved);
  const [kind, setKind] = useState<ConKind>(init.kind);
  const [models, setModels] = useState(init.models);
  const [len, setLen] = useState(init.len);
  const [res, setRes] = useState(init.res);
  const [count, setCount] = useState(init.count);
  const [expansion, setExpansion] = useState<Expansion>(init.expansion);
  const [aspect, setAspect] = useState<Aspect>(p.aspect);
  const [prompt, setPrompt] = useState('');
  const [first, setFirst] = useState<PromptRef | null>(null);
  const [last, setLast] = useState<PromptRef | null>(null);
  const [refs, setRefs] = useState<PromptRef[]>([]);
  /* a clip to extend: it stands alone */
  const [ext, setExt] = useState<PromptRef | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [at, setAt] = useState<AtState | null>(null);
  const [over, setOver] = useState<SlotId | 'box' | null>(null);
  const [live, setLive] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLFormElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const lastText = useRef('');

  useEffect(() => { LS.write(KEY, { kind, models, len, res, count, expansion }); }, [kind, models, len, res, count, expansion]);
  useEffect(() => { setAspect(p.aspect); }, [p.id, p.aspect]);

  const voices = sel.library(s, 'voice', p.workspaceId);
  const list = kind === 'voice' ? voices.map((v) => VOICE_PREFIX + v.name) : MODELS[kind].map((m) => m.name);
  const model = list.includes(models[kind]) ? models[kind] : list[0] ?? '';
  const meta = conKindMeta(kind);
  const caps = kind === 'video' ? capsOf(model) : null;
  /* what the chosen model makes of the settings asked for */
  const length = caps ? lengthFor(caps, len) : 0;
  const quality = caps ? resFor(caps, res) : '';
  const shape: Aspect = caps ? shapeFor(caps, aspect) : '1:1';
  const extending = !!caps?.extend && !!ext;
  const limit: Record<RefType, number> & { all: number } = caps ? caps.refs : kind === 'image' ? { image: IMAGE_REFS, video: 0, audio: 0, all: IMAGE_REFS } : { image: 0, video: 0, audio: 0, all: 0 };
  const refTypes = (['image', 'video', 'audio'] as RefType[]).filter((t) => limit[t] > 0);
  /* the references this model follows, of the ones put in */
  const sent = extending ? [] : refs.filter((r) => limit[typeOf(r)] > 0);
  const canRef = kind !== 'voice';
  const credits = model ? creditsFor(kind, model, { length, res: quality, takes: count, extend: extending }) : 0;
  const canGo = !!prompt.trim() && !!model;
  const noun = count === 1 ? meta.noun[0] : meta.noun[1];
  const short = modelLabel(model);

  const focusEnd = () => requestAnimationFrame(() => {
    const el = ta.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const n = el.value.length;
    el.setSelectionRange(n, n);
  });

  /** put references in, as many as the model follows of each type */
  const addRefs = (xs: PromptRef[], lim = limit, model_ = short) => {
    const next = [...refs];
    let said = false;
    for (const r of xs) {
      if (next.some((x) => x.id === r.id)) continue;
      const t = typeOf(r);
      const fits = lim[t] > 0 && next.filter((x) => typeOf(x) === t).length < lim[t] && next.length < lim.all;
      if (!fits) {
        if (!said) toast(lim[t] > 0 ? `${model_} follows up to ${lim[t]} ${TYPE_WORD[t][1]}${lim.all > lim[t] ? `, ${lim.all} references in all` : ''}` : `${model_} does not follow ${TYPE_WORD[t][1]}`);
        said = true;
        continue;
      }
      next.push(r);
    }
    setRefs(next);
  };
  const toggleRef = (r: PromptRef) => { if (refs.some((x) => x.id === r.id)) setRefs(refs.filter((x) => x.id !== r.id)); else addRefs([r]); };

  const promptNow = useRef(prompt);
  promptNow.current = prompt;
  useImperativeHandle(apiRef, () => ({
    prefill: (x: PromptPrefill) => {
      const k = x.kind ?? kind;
      if (x.kind) setKind(x.kind);
      if (x.model) setModels((m) => ({ ...m, [k]: x.model! }));
      if (x.prompt !== undefined) setPrompt(x.prompt);
      if (x.count) setCount(Math.min(MAX_TAKES, Math.max(1, Math.round(x.count))));
      if (x.first) {
        // a clip is continued where the model can; elsewhere its still is the frame the shot starts on
        const c = k === 'video' ? capsOf(x.model ?? models.video) : null;
        if (x.first.type === 'video' && c?.extend) setExt(x.first);
        else setFirst(x.first.type === 'video' ? { ...x.first, type: 'image', name: `${x.first.name}, frame` } : x.first);
        setSheet(null);
      }
      focusEnd();
    },
    focus: focusEnd,
    text: () => promptNow.current,
    addRefs: (xs) => {
      // references guide pictures and clips; from a voice prompt, switch to video
      if (!canRef) { setKind('video'); const c = capsOf(models.video); addRefs(xs, c.refs, modelLabel(models.video)); } else addRefs(xs);
      focusEnd();
    },
  }));

  /* the prompt grows with what you type, up to a few lines */
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [prompt, kind]);

  /* Esc and a click outside close the sheet that is open */
  const close = (refocus = true) => { setSheet(null); if (refocus) { const o = opener.current; requestAnimationFrame(() => (o?.isConnected ? o.focus({ preventScroll: true }) : ta.current?.focus({ preventScroll: true }))); } };
  useEffect(() => {
    if (!sheet) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.menu')) return;
      // a search with words in it is emptied first (the field does that itself)
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement && t.value && t.closest('.ml-search')) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (root.current?.contains(t) || t.closest('.menu')) return;
      setSheet(null);
    };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', away); };
  }, [sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  /* A sheet rises over the grid and never leaves the panel. Where the panel is short (a small window with the
     timeline open) the small Library stands on the panel's floor instead, over the console, so that it still has
     room to be browsed. */
  const [room, setRoom] = useState<{ h: number; cover: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!sheet) { setRoom(null); return; }
    const fit = () => {
      const f = root.current;
      if (!f) return;
      const top = Math.max(f.closest<HTMLElement>('.ad')?.getBoundingClientRect().top ?? 0, 0) + 8;
      const r = f.getBoundingClientRect();
      const above = r.top - 8 - top;
      setRoom(sheet === 'settings' || above >= 300 ? { h: Math.max(140, above), cover: false } : { h: r.bottom - top, cover: true });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [sheet]);
  /* a sheet belongs to what is being made: changing that puts it away */
  useEffect(() => { setSheet(null); }, [kind]);
  const open = (x: Exclude<Sheet, null>, el: HTMLElement | null) => { opener.current = el; setSheet((o) => (o === x ? null : x)); };

  const go = () => {
    const text = prompt.trim();
    if (!text) { ta.current?.focus(); return; }
    if (!model) { toast('Add a voice to the Library first.'); return; }
    const gk = genKindOf(kind);
    const names = caps ? [
      ...(extending && ext ? [`Continues ${ext.name}`] : []),
      ...(!extending && first ? [`First frame ${first.name}`] : []),
      ...(!extending && last ? [`Last frame ${last.name}`] : []),
      ...sent.map((r) => r.name),
    ] : sent.map((r) => r.name);
    const ids = actions.generate({
      projectId: p.id, kind: gk, prompt: joinRefs(text, names), model,
      aspect: kind === 'video' ? shape : kind === 'image' ? '1:1' : p.aspect,
      count, folder, by: getState().viewer.personId,
    });
    lastText.current = text;
    setPrompt('');
    setSheet(null);
    setLive(`Generating ${count} ${noun} with ${short}. ${count === 1 ? 'It appears' : 'They appear'} at the top of the grid.`);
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
    else if (item.images[0] && limit.image > 0) addRefs([{ id: item.id, name: item.name, thumb: item.images[0] }]);
    actions.useLibraryItem(item.id, p.id);
    const caret = at.start + ins.length;
    requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(caret, caret); } });
  };

  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (atKey(e, at, atOptions, setAt, pickAt)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); return; }
    if (e.key === 'ArrowUp' && !prompt && lastText.current) { e.preventDefault(); setPrompt(lastText.current); focusEnd(); return; }
    if (e.key === 'Escape' && !sheet) e.currentTarget.blur();
  };

  /* ---------- putting things in the slots ---------- */
  const refOf = (a: AssetRef & { label?: string }): PromptRef => ({ id: a.id, name: a.label ?? a.name, thumb: stillOf(a), type: a.kind });
  /** a frame is a picture; of a clip, its still */
  const setFrame = (which: 'first' | 'last', r: PromptRef): boolean => {
    const t = typeOf(r);
    if (t === 'audio' || (t === 'video' && !r.thumb)) { toast('A frame is a picture'); return false; }
    (which === 'first' ? setFirst : setLast)(t === 'video' ? { ...r, type: 'image', name: `${r.name}, frame` } : r);
    return true;
  };
  const setExtend = (r: PromptRef): boolean => {
    if (typeOf(r) !== 'video') { toast('Only a clip can be extended'); return false; }
    setExt(r);
    return true;
  };
  const slotAt = (e: DragEvent<HTMLElement>): SlotId | null => ((e.target as HTMLElement).closest<HTMLElement>('[data-slot]')?.dataset.slot as SlotId | undefined) ?? null;
  const onDragOver = (e: DragEvent<HTMLFormElement>) => {
    if (!isAssetDrag(e) || !canRef) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const at_ = slotAt(e) ?? 'box';
    if (over !== at_) setOver(at_);
  };
  const onDrop = (e: DragEvent<HTMLFormElement>) => {
    const slot = slotAt(e);
    setOver(null);
    const a = readDrag(e);
    if (!a || !canRef) return;
    e.preventDefault();
    const r = refOf(a);
    if (slot === 'first' || slot === 'last') { if (caps) setFrame(slot, r); } else if (slot === 'extend') setExtend(r); else addRefs([r]);
    focusEnd();
  };

  const surpriseMe = () => { setPrompt(surprise(getState(), p, kind, prompt)); focusEnd(); };

  /* ---------- the slots ---------- */
  const of = (t: RefType) => refs.filter((r) => typeOf(r) === t);
  const alone = 'Extending a clip takes nothing else';
  const frame = (which: 'first' | 'last') => {
    const cur = which === 'first' ? first : last;
    return (
      <Slot
        key={which} id={which} open={sheet === which} over={over === which} off={extending}
        name={which === 'first' ? 'First frame' : 'Last frame'}
        tip={extending ? alone : cur ? cur.name : which === 'first' ? 'First frame' : 'Last frame'}
        icon={which === 'first' ? <FirstFrameIcon /> : <LastFrameIcon />}
        thumbs={cur ? [cur] : []}
        onOpen={(el) => open(which, el)}
        onClear={cur ? () => (which === 'first' ? setFirst : setLast)(null) : undefined}
      />
    );
  };
  const slots: ReactNode = canRef ? (
    <div className={`md-slots${over ? ' is-drop' : ''}`}>
      {caps?.first ? frame('first') : null}
      {caps?.last ? frame('last') : null}
      {refTypes.map((t) => {
        const xs = of(t);
        return (
          <Slot
            key={t} id={t} open={sheet === t} over={over === t} off={extending}
            name={REF_SLOT[t].name} icon={REF_SLOT[t].icon}
            tip={extending ? alone : `${REF_SLOT[t].name} · up to ${limit[t]}`}
            thumbs={xs} count={`${xs.length}/${limit[t]}`}
            onOpen={(el) => open(t, el)}
            onClear={xs.length ? () => setRefs(refs.filter((r) => typeOf(r) !== t)) : undefined}
          />
        );
      })}
      {caps?.extend ? (
        <Slot
          id="extend" open={sheet === 'extend'} over={over === 'extend'}
          name="Extend video" tip={ext ? `Extending ${ext.name}` : 'Extend video'} icon={<ExtendIcon />}
          thumbs={ext ? [ext] : []}
          onOpen={(el) => open('extend', el)}
          onClear={ext ? () => setExt(null) : undefined}
        />
      ) : null}
    </div>
  ) : null;

  const settingsLabel = caps ? [`${SHAPE_WORD[shape]} ${shape}`, `${length} s`, quality].join(' · ') : '';

  return (
    <form
      ref={root}
      className={`md-pb${over ? ' drop' : ''}${room?.cover ? ' is-cover' : ''}`}
      style={room ? { '--md-room': `${Math.round(room.h)}px` } as CSSProperties : undefined}
      onSubmit={(e) => { e.preventDefault(); go(); }}
      onDragOver={onDragOver}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
      onDrop={onDrop}
      aria-label="Generate"
    >
      {slots}

      {sheet && sheet !== 'settings' ? (
        <MiniLibrary
          key={sheet}
          project={p}
          assets={assets}
          folders={folders}
          folderOf={folderOf}
          types={isRefSlot(sheet) ? [sheet] : sheet === 'extend' ? ['video'] : ['image']}
          picked={isRefSlot(sheet) ? of(sheet).map((r) => r.id) : sheet === 'extend' ? (ext ? [ext.id] : []) : sheet === 'first' ? (first ? [first.id] : []) : last ? [last.id] : []}
          tray={isRefSlot(sheet) ? of(sheet) : undefined}
          multi={isRefSlot(sheet) ? { n: of(sheet).length, max: limit[sheet] } : undefined}
          label={isRefSlot(sheet) ? REF_SLOT[sheet].name : sheet === 'extend' ? 'Extend video' : sheet === 'first' ? 'First frame' : 'Last frame'}
          onPick={(r) => {
            if (isRefSlot(sheet)) { toggleRef(r); return; }
            if (sheet === 'extend') {
              if (ext?.id === r.id) { setExt(null); return; }
              if (setExtend(r)) { setSheet(null); focusEnd(); }
              return;
            }
            const cur = sheet === 'first' ? first : last;
            if (cur?.id === r.id) { (sheet === 'first' ? setFirst : setLast)(null); return; }
            if (setFrame(sheet, r)) { setSheet(null); focusEnd(); }
          }}
          onClose={() => close()}
        />
      ) : null}

      {sheet === 'settings' ? (
        <div className="md-set" role="dialog" aria-label="Settings">
          {caps ? (
            <div className="md-set-r is-shapes">
              <span className="md-set-l">Shape</span>
              <div className="md-shapes" role="group" aria-label="Shape">
                {caps.shapes.map((a) => (
                  <button key={a} type="button" className="md-shape" aria-pressed={a === shape} onClick={() => setAspect(a)} title={`${SHAPE_WORD[a]}${a === p.aspect ? ' · this project' : ''}`} aria-label={`${SHAPE_WORD[a]}, ${a}`}>
                    <ShapeGlyph a={a} /><span className="mono">{a}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {caps ? (
            <div className="md-set-r">
              <span className="md-set-l" id="md-set-len">Length</span>
              {Array.isArray(caps.length)
                ? <Segmented size="sm" label="Length" value={String(length)} onChange={(v) => setLen(Number(v))} options={caps.length.map((n) => ({ value: String(n), label: `${n} s` }))} />
                : (
                  <span className="md-range">
                    <input type="range" min={caps.length.min} max={caps.length.max} step={1} value={length} onChange={(e) => setLen(Number(e.target.value))} aria-labelledby="md-set-len" aria-valuetext={`${length} seconds`} style={{ '--p': `${((length - caps.length.min) / (caps.length.max - caps.length.min)) * 100}%` } as CSSProperties} />
                    <output className="mono">{length} s</output>
                  </span>
                )}
            </div>
          ) : null}
          {caps ? (
            <div className="md-set-r">
              <span className="md-set-l">Resolution</span>
              <Segmented size="sm" label="Resolution" value={quality} onChange={setRes} options={caps.res.map((r) => ({ value: r.name, label: r.name }))} />
            </div>
          ) : null}
          {caps?.expansion ? (
            <div className="md-set-r">
              <span className="md-set-l">Prompt expansion</span>
              <Segmented size="sm" label="Prompt expansion" value={expansion} onChange={setExpansion} options={EXPANSIONS} />
            </div>
          ) : null}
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
          placeholder={kind === 'voice' && model ? `Type a line for ${short.replace(/^Voice · /, '')} to read…` : extending ? 'Describe what happens next…' : PLACEHOLDER[kind]}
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
            <button type="button" className="md-ctl md-ctl-kind" {...t} aria-label={`Make: ${meta.label}`} title={meta.label}>
              <Icon name={meta.icon} size={17} /><Icon name="chevronDown" size={12} />
            </button>
          )}
        />
        <Menu
          width={248}
          placement="top"
          items={list.length ? [
            { header: kind === 'voice' ? 'Library voices' : 'Model' },
            ...list.map((m) => ({
              label: modelLabel(m).replace(/^Voice · /, ''), checked: m === model,
              hint: kind === 'voice' ? undefined : `${creditsFor(kind, m, { length: kind === 'video' ? lengthFor(capsOf(m), len) : 0, res: kind === 'video' ? resFor(capsOf(m), res) : '', takes: 1, extend: false })} credits`,
              onSelect: () => setModels((x) => ({ ...x, [kind]: m })),
            })),
          ] : [{ header: 'No voices in the Library yet' }]}
          trigger={(t) => (
            <button type="button" className="md-ctl md-ctl-model" {...t} aria-label={`Model: ${model ? short : 'none'}`} title={kind === 'voice' ? 'Voice' : 'Model'}>
              <span className="ellipsis">{model ? short.replace(/^Voice · /, '') : 'No voices'}</span>
              <Icon name="chevronDown" size={12} />
            </button>
          )}
        />
        {caps ? (
          <button type="button" className="md-ctl md-ctl-set" aria-haspopup="dialog" aria-expanded={sheet === 'settings'} aria-label={`Settings: ${settingsLabel}`} data-tip={settingsLabel} onClick={(e) => open('settings', e.currentTarget)}>
            <SlidersIcon size={17} />
          </button>
        ) : null}
        <span className="md-step" role="group" aria-label="Takes">
          <button type="button" className="md-step-b" onClick={() => setCount((n) => Math.max(1, n - 1))} disabled={count <= 1} aria-label="One take fewer" title="Fewer"><Icon name="minus" size={13} /></button>
          <output className="mono" aria-live="polite" aria-label={`${count} ${count === 1 ? 'take' : 'takes'}`}>{count}</output>
          <button type="button" className="md-step-b" onClick={() => setCount((n) => Math.min(MAX_TAKES, n + 1))} disabled={count >= MAX_TAKES} aria-label="One take more" title="More"><Icon name="plus" size={13} /></button>
        </span>
        <span className="spacer" />
        <span className="md-cr" title={`About ${credits} credits for ${count} ${noun}`} aria-label={`About ${credits} credits`}>
          <CreditsIcon /><span className="mono">{credits}</span>
        </span>
        {tail}
        {quietSend && !canGo ? null : (
        <button
          type="submit"
          className={`ib md-send${canGo ? ' pri' : ''}`}
          disabled={!canGo}
          aria-label={canGo ? `Generate ${count} ${noun}` : 'Type a prompt to generate'}
          title={canGo ? `Generate  Enter` : 'Type a prompt first'}
        >
          <Icon name="arrowUp" size={17} />
        </button>
        )}
      </div>
      <span className="vh" aria-live="polite">{live}</span>
    </form>
  );
}

const thumbOf = (r: PromptRef): ReactNode => (r.thumb ? <img src={r.thumb} alt="" loading="lazy" decoding="async" draggable={false} /> : typeOf(r) === 'audio' ? <Wave seed={r.id} n={7} /> : <Icon name={typeOf(r) === 'video' ? 'film' : 'image'} size={13} />);

/** One place a reference goes: a small square named by its drawing and its tooltip. Filled, it shows what is in it
    (several stand as a small stack); pressed, it opens the small Library on what it takes; something carried over
    the console can be let go on it. */
function Slot({ id, name, icon, thumbs, count, open, over, off, tip, onOpen, onClear }: {
  id: SlotId; name: string; icon: ReactNode; thumbs: PromptRef[]; count?: string;
  open: boolean; over: boolean; off?: boolean; tip: string;
  onOpen: (el: HTMLElement) => void; onClear?: () => void;
}) {
  const full = thumbs.length > 0;
  return (
    <div className={`md-slot${full ? ' is-full' : ''}${thumbs.length > 1 ? ' is-many' : ''}${over && !off ? ' is-over' : ''}${off ? ' is-off' : ''}`} data-slot={id}>
      <button type="button" className="md-slot-b" aria-haspopup="dialog" aria-expanded={open} aria-disabled={off || undefined} aria-label={`${name}${count ? `, ${count}` : full ? `, ${thumbs[0].name}` : ''}`} data-tip={tip} onClick={(e) => { if (!off) onOpen(e.currentTarget); }}>
        {full ? <span className="md-slot-th">{thumbOf(thumbs[thumbs.length - 1])}</span> : icon}
        {count ? <span className="md-slot-n mono" aria-hidden="true">{count}</span> : null}
      </button>
      {onClear && !off ? <button type="button" className="md-slot-x" onClick={onClear} aria-label={`Clear ${name.toLowerCase()}`} title="Clear"><Icon name="close" size={10} /></button> : null}
    </div>
  );
}

/** a shape drawn as itself: the rectangle a 9:16 or a 21:9 picture is */
export function ShapeGlyph({ a, size = 16 }: { a: Aspect; size?: number }) {
  const [w, h] = a.split(':').map(Number);
  const k = (size - 3) / Math.max(w, h);
  const bw = Math.max(5, w * k), bh = Math.max(5, h * k);
  return (
    <svg className="ic md-shape-g" viewBox={`0 0 ${size} ${size}`} width={size} height={size} style={{ width: size, height: size }} aria-hidden="true">
      <rect x={(size - bw) / 2} y={(size - bh) / 2} width={bw} height={bh} rx={1.6} />
    </svg>
  );
}
