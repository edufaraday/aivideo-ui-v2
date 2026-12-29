/* Making something new: ONE window for every kind (a character, a style, a product, a voice, a skill, a brand
   item). Whoever has made one has made them all. The same four things, in the same places, at the same sizes:
     the name     the hero line: "Name your character"
     references   what it is made from, all in one area: photos and clips, sounds, a .md or .txt file. Let go
                  anywhere on the window, or press to browse. What lands is laid out inside the area, which keeps
                  its size.
     the prompt   what AVA and Claude should know or make (for a skill, its instructions)
     the footer   where it will live · Cancel · Add <kind>
   Only what a kind needs differs, and it sits inside that structure (voice.tsx): a voice's references are sounds
   (one can also be recorded here or taken from the Library, and a voice with a sound is cloned from it), its six
   properties are words under its description, and it can be heard in three takes before it is added.
   Esc cancels, Enter in the name moves to the prompt, ⌘Enter adds. Nothing reaches the Library until "Add". */
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { LibraryKind } from '@/data/types';
import { KIND_LABEL, sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { stopAudio } from './audio';
import { modKey, uidLocal } from './bits';
import { captureDrop, fromFiles, intakesFrom, itemInput, voiceSampleFor, type Intake } from './intake';
import { addLabel, oneWord } from './model';
import { Img, PlayButton } from './Tiles';
import { Bars, VoiceProps, VoiceSound, VoiceTakes, clock, voiceMeta, voiceName, voiceValues, type VoiceTake, type VoiceValues } from './voice';

export { oneWord } from './model';

export type Settings = { stability: number; style: number; speed: number };
/** one reference dropped into the sheet */
export type Ref = { id: string; media: 'image' | 'video' | 'audio' | 'text'; name: string; src?: string; poster?: string; text?: string; session?: boolean };
export type Draft = {
  key: string;
  kind: LibraryKind;
  /** the section it will be added to */
  secId: string;
  name: string;
  /** what AVA and Claude should know or make; a skill's instructions */
  prompt: string;
  refs: Ref[];
  /** a voice's own: the properties set by hand, and the take that was chosen */
  voice?: { set: VoiceValues; take?: string };
};
export type DraftPatch = Partial<Draft> | ((d: Draft) => Partial<Draft>);

export const ACCENTS = ['US, neutral', 'US, Southern', 'UK, London', 'UK, received', 'Australian', 'Irish', 'Canadian', 'Indian English', 'Latin American Spanish'];
export const SAMPLE_LINE = 'Fixed costs are the bills that stay the same every month.';

/** what the drop area takes, per kind */
const DROP: Record<LibraryKind, { accept: string; max: number; what: string }> = {
  character: { accept: 'image/*,video/*', max: 12, what: 'Photos and clips of them' },
  product: { accept: 'image/*', max: 12, what: 'Product shots from every angle' },
  style: { accept: 'image/*', max: 12, what: 'Images that share the look' },
  brand: { accept: 'image/*', max: 8, what: 'Logos and pages of the guide' },
  voice: { accept: 'audio/*', max: 6, what: 'A sound of the voice' },
  skill: { accept: '.md,.markdown,.txt,text/markdown,text/plain', max: 6, what: '.md or .txt files' },
  file: { accept: 'image/*,video/*,audio/*', max: 12, what: 'Pictures, clips and sound' },
};
const PROMPT_PH: Record<LibraryKind, string> = {
  character: 'Describe them for AVA and Claude: who they are, how they talk, when to use them.',
  product: 'Describe it for AVA and Claude: what it is, the price line, the words to use and avoid.',
  style: 'Describe the look for AVA and Claude: palette, framing, texture, when to use it.',
  brand: 'Tell AVA and Claude how to use it: where it goes, and what never to do.',
  voice: 'Describe the voice: a warm British woman in her forties, unhurried…',
  skill: 'Write the instructions. What should AVA and Claude always do, and when?',
  file: 'Say what it is, so it can be found later.',
};

export function newDraft(kind: LibraryKind, secId: string): Draft {
  return { key: uidLocal('draft'), kind, secId, name: '', prompt: '', refs: [] };
}

export const draftHasContent = (d: Draft) => !!(d.name.trim() || d.prompt.trim() || d.refs.length || Object.values(d.voice?.set ?? {}).some(Boolean));

/** A voice, as the Library keeps it: cloned from its sound when it has one, else the take that was chosen (or the
    closest read to its description). DEMO ONLY: nothing is synthesized. */
export function voiceOf(d: Draft) {
  const values = voiceValues(d.prompt, d.voice?.set);
  const meta = voiceMeta(values);
  const sound = d.refs.find((r) => r.media === 'audio' && r.src);
  const know = d.prompt.trim();
  return {
    name: d.name.trim() || voiceName(values) || 'New voice',
    audio: sound?.src ?? d.voice?.take ?? voiceSampleFor(`${d.name} ${d.prompt} ${meta.line}`),
    description: sound ? know || `Cloned from ${sound.name}` : [know, meta.line].filter(Boolean).join(' · '),
    voice: { accent: meta.accent, settings: { stability: 0.6, style: 0.3, speed: meta.speed }, takes: [] },
  };
}

/** the parts of a draft the library item is made from */
export function draftParts(d: Draft) {
  const images: string[] = [];
  let video: string | undefined;
  d.refs.forEach((r) => {
    if (r.media === 'image' && r.src) images.push(r.src);
    else if (r.media === 'video') { if (!video && r.src) video = r.src; if (r.poster) images.push(r.poster); }
  });
  const audio = d.refs.find((r) => r.media === 'audio' && r.src)?.src;
  const texts = d.refs.filter((r) => r.media === 'text' && r.text?.trim()).map((r) => r.text!.trim());
  return { images, video, audio, texts };
}

const NO_VALUES: VoiceValues = {};

const accepts = (kind: LibraryKind, i: Intake): Ref['media'] | null => {
  if (kind === 'voice') return i.media === 'audio' && i.src ? 'audio' : null;
  if (kind === 'skill') return i.media === 'text' || i.media === 'link' ? 'text' : null;
  if (i.media === 'image' && i.src) return 'image';
  if (i.media === 'video' && (i.src || i.poster)) return kind === 'character' || i.poster ? 'video' : null;
  return null;
};

/* ====================================================================================================
   the sheet
   ==================================================================================================== */

export function CreateSheet({ draft, patch, onAdd, onCancel, docked, where }: {
  draft: Draft;
  patch: (p: DraftPatch) => void;
  onAdd: () => void;
  onCancel: () => void;
  /** inside a phone's bottom sheet: no card of its own */
  docked?: boolean;
  /** where it will live, when the sheet is opened outside a section (the Library's front page, a folder) */
  where?: ReactNode;
}) {
  const s = useAppState();
  const kind = draft.kind;
  const K = KIND_LABEL[kind];
  const one = oneWord(kind);
  const spec = DROP[kind];
  const nameRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const titleId = useId();

  /* ---- a voice's own ---- */
  const isVoice = kind === 'voice';
  const set = draft.voice?.set ?? NO_VALUES;
  const values = isVoice ? voiceValues(draft.prompt, set) : NO_VALUES;
  const sounded = isVoice && draft.refs.some((r) => r.media === 'audio');
  const described = !!draft.prompt.trim() || Object.keys(values).length > 0;
  const [takes, setTakes] = useState<'making' | VoiceTake[] | null>(null);
  const [pick, setPick] = useState(0);
  const [rec, setRec] = useState<number | null>(null);
  const round = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // a recording counts up while it runs
  useEffect(() => {
    if (rec === null) return;
    const t = window.setInterval(() => setRec((x) => (x === null ? x : x + 0.1)), 100);
    return () => window.clearInterval(t);
  }, [rec === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const stopRec = () => {
    const sec = rec ?? 0;
    setRec(null);
    if (sec < 1) return;
    // DEMO ONLY: what was "recorded" plays as a sample read
    patch((cur) => ({ refs: [...cur.refs, { id: uidLocal('ref'), media: 'audio' as const, name: 'Recording', src: voiceSampleFor('host') }].slice(0, spec.max) }));
  };
  const choose = (i: number, list: VoiceTake[]) => { setPick(i); patch((cur) => ({ voice: { set: cur.voice?.set ?? {}, take: list[i]?.src } })); };
  const hear = () => {
    if (!described) { promptRef.current?.focus(); return; }
    stopAudio(`${draft.key}:`);
    setTakes('making');
    const n = ++round.current;
    const first = voiceSampleFor(`${draft.prompt} ${Object.values(values).join(' ')}`);
    const pool = [first, ...['teen', 'host', 'creator', ''].map(voiceSampleFor).filter((x) => x !== first)];
    timer.current = window.setTimeout(() => {
      const list = pool.slice(0, 3).map((src, i) => ({ key: `${draft.key}:take:${n}:${i}`, src }));
      setTakes(list);
      choose(0, list);
    }, 1500);
  };
  const sounds = isVoice ? sel.library(s, 'voice').filter((i) => i.audio) : [];
  const fromLibrary = (name: string, src: string) => patch((cur) => ({ refs: [...cur.refs, { id: uidLocal('ref'), media: 'audio' as const, name, src }].slice(0, spec.max), name: cur.name || `${name} clone` }));

  useEffect(() => {
    const t = window.setTimeout(() => nameRef.current?.focus({ preventScroll: true }), 40);
    return () => window.clearTimeout(t);
  }, [draft.key]);
  useEffect(() => () => stopAudio(`${draft.key}:`), [draft.key]);

  const take = (list: Intake[]) => {
    const refs: Ref[] = [];
    list.forEach((i) => {
      const media = accepts(kind, i);
      if (!media) return;
      refs.push({
        id: uidLocal('ref'), media, name: i.name,
        src: i.src, poster: i.poster, session: !!i.session,
        text: media === 'text' ? itemInput(i, 'skill').skill?.body ?? '' : undefined,
      });
    });
    if (!refs.length) { toast(`Drop ${spec.what.charAt(0).toLowerCase()}${spec.what.slice(1)} here.`); return; }
    patch((cur) => {
      const room = spec.max - cur.refs.length;
      if (refs.length > room) toast(`Up to ${spec.max} references for a ${one}.`);
      const add = refs.slice(0, Math.max(0, room));
      return { refs: [...cur.refs, ...add], name: cur.name || (cur.refs.length === 0 && add.length === 1 ? add[0].name : '') };
    });
  };
  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    const { list } = await fromFiles(files);
    take(list);
  };
  const browse = () => fileRef.current?.click();

  /* things dropped anywhere on the sheet are references; text dragged inside its own fields keeps working */
  const wanted = (e: DragEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest?.('input, textarea')) return false;
    const types = Array.from(e.dataTransfer.types ?? []);
    return types.includes('Files') || types.includes('text/aivideo-asset') || types.includes('text/uri-list') || types.includes('text/html');
  };
  const drag = {
    onDragEnter: (e: DragEvent<HTMLElement>) => { if (!wanted(e)) return; e.preventDefault(); e.stopPropagation(); setOver(true); },
    onDragOver: (e: DragEvent<HTMLElement>) => { if (!wanted(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; if (!over) setOver(true); },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e: DragEvent<HTMLElement>) => {
      setOver(false);
      if (!wanted(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const p = captureDrop(e.dataTransfer);
      void intakesFrom(p).then(({ list }) => take(list));
    },
  };

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); return; }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); onAdd(); }
  };
  const remove = (r: Ref) => { stopAudio(`${draft.key}:${r.id}`); patch((cur) => ({ refs: cur.refs.filter((x) => x.id !== r.id) })); };
  const session = draft.refs.some((r) => r.session);
  const full = draft.refs.length >= spec.max;

  return (
    <section
      className={`lb-make k-${kind}${docked ? ' is-docked' : ' glass'}${over ? ' is-over' : ''}`}
      role={docked ? undefined : 'dialog'}
      aria-modal={docked ? undefined : true}
      aria-labelledby={titleId}
      data-make=""
      onKeyDown={keys}
      {...drag}
    >
      <header className="lb-make-h">
        <span className="lb-make-k" id={titleId}><Icon name={K.icon} size={14} />New {one}</span>
        {docked ? null : <button type="button" className="ib sm" onClick={onCancel} aria-label="Cancel" title="Cancel  Esc"><Icon name="close" /></button>}
      </header>

      <label className="vh" htmlFor={`${titleId}-n`}>Name</label>
      <input
        id={`${titleId}-n`}
        ref={nameRef}
        className="lb-make-title"
        value={draft.name}
        onChange={(e) => patch({ name: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); promptRef.current?.focus(); } }}
        placeholder={(isVoice && voiceName(values)) || `Name your ${one}`}
        maxLength={80}
        spellCheck={false}
        autoComplete="off"
      />

      <div className={`lb-make-drop${draft.refs.length ? ' has-refs' : ''}${over ? ' is-over' : ''}`}>
        {draft.refs.length ? (
          <ul className="lb-make-refs" aria-label="References" data-ck-scroll="">
            {draft.refs.map((r) => (
              <li key={r.id} className={`lb-make-ref is-${r.media}`} title={r.name}>
                {r.media === 'image' || r.media === 'video' ? <Img src={r.poster ?? r.src} className="lb-make-m" icon={r.media === 'video' ? 'film' : 'image'} />
                  : r.media === 'audio' && isVoice ? <VoiceSound k={`${draft.key}:${r.id}`} src={r.src ?? ''} name={r.name} />
                  : r.media === 'audio' ? <span className="lb-make-doc"><PlayButton playKey={`${draft.key}:${r.id}`} src={r.src ?? ''} name={r.name} size="sm" /><span className="ellipsis">{r.name}</span></span>
                  : <span className="lb-make-doc"><Icon name="skill" /><span className="ellipsis">{r.name}</span></span>}
                {r.media === 'video' ? <span className="lb-make-badge" aria-hidden="true"><Icon name="film" size={11} /></span> : null}
                <button type="button" className="lb-make-x" onClick={() => remove(r)} aria-label={`Remove ${r.name}`} title="Remove"><Icon name="close" size={11} /></button>
              </li>
            ))}
            {full ? null : (
              <li className="lb-make-ref is-add">
                <button type="button" onClick={browse} aria-label="Add more references" title="Add more"><Icon name="plus" /></button>
              </li>
            )}
          </ul>
        ) : rec !== null ? (
          <div className="lb-make-rec">
            <button type="button" className="lb-vrec" onClick={stopRec} aria-label="Stop recording" data-tip="Stop"><i /></button>
            <Bars seed="rec" n={48} live />
            <span className="lb-vlen mono">{clock(rec)}</span>
          </div>
        ) : (
          // the whole area browses; a voice has two more ways to bring its sound, said in the same line
          <div className="lb-make-empty" role="button" tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest('.lb-make-way')) browse(); }} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); browse(); } }}>
            <span className="lb-make-ic" aria-hidden="true"><Icon name={isVoice ? 'voice' : 'upload'} /></span>
            <span className="lb-make-l">{isVoice ? 'Drop a sound of the voice to clone it' : 'Drop all your references here'}</span>
            {isVoice ? (
              <span className="lb-make-s">
                or <u>browse</u>
                {' · '}<button type="button" className="lb-make-way" onClick={() => setRec(0)}>record</button>
                {' · '}<Menu
                  width={240} placement="top"
                  items={sounds.length ? [{ header: 'Voices in the Library' }, ...sounds.map((i) => ({ label: i.name, icon: 'voice' as const, onSelect: () => fromLibrary(i.name, i.audio!) }))] : [{ header: 'No voices in the Library yet' }]}
                  trigger={(t) => <button type="button" className="lb-make-way" {...t}>from the Library</button>}
                />
              </span>
            ) : <span className="lb-make-s">{spec.what} · or <u>browse</u></span>}
          </div>
        )}
      </div>

      <label className="vh" htmlFor={`${titleId}-p`}>{kind === 'skill' ? 'Instructions' : 'What AVA and Claude should know'}</label>
      <div className="lb-make-box">
        <textarea
          id={`${titleId}-p`}
          ref={promptRef}
          className="lb-make-prompt"
          value={draft.prompt}
          onChange={(e) => patch({ prompt: e.target.value })}
          placeholder={sounded ? 'Anything AVA and Claude should know about this voice' : PROMPT_PH[kind]}
          maxLength={kind === 'skill' ? 20000 : 1200}
          rows={kind === 'skill' ? 6 : 3}
        />
        {isVoice ? (
          <div className="lb-make-row">
            <VoiceProps prompt={draft.prompt} set={set} onSet={(next) => patch((cur) => ({ voice: { ...cur.voice, set: next } }))} />
            {sounded ? null : (
              <button type="button" className="lb-vhear" disabled={!described || takes === 'making'} onClick={hear} aria-label={Array.isArray(takes) ? 'Hear three new takes' : 'Hear three takes'} data-tip={Array.isArray(takes) ? 'Hear three new takes' : 'Hear three takes'}>
                <Icon name={Array.isArray(takes) ? 'loop' : 'play'} size={14} />
              </button>
            )}
          </div>
        ) : null}
      </div>
      {isVoice && takes && !sounded ? <VoiceTakes takes={takes} pick={pick} onPick={(i) => Array.isArray(takes) && choose(i, takes)} /> : null}

      <footer className="lb-make-f">
        {where ?? <span className="lb-make-hint">{session ? 'Clips and large files stay in this tab only' : `${modKey()}Enter to add`}</span>}
        <span className="spacer" />
        <button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn ink sm" onClick={onAdd}>{addLabel(kind)}</button>
      </footer>
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={spec.accept}
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void onFiles(f); }}
      />
    </section>
  );
}

/* ====================================================================================================
   voice settings, used by the inspector's voice studio
   ==================================================================================================== */

export function Slider({ label, value, min, max, step, fmt, lo, hi, disabled, onChange }: {
  label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; lo: string; hi: string; disabled?: boolean; onChange: (v: number) => void;
}) {
  const id = useId();
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="lb-slider">
      <div className="lb-slider-h">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="mono">{fmt(value)}</output>
      </div>
      <input
        id={id}
        className="lb-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--p' as string]: `${p}%` }}
        aria-valuetext={fmt(value)}
      />
      <div className="lb-slider-ends" aria-hidden="true"><span>{lo}</span><span>{hi}</span></div>
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const speed = (v: number) => `${v.toFixed(2)}×`;

export function VoiceSliders({ value, onChange, disabled }: { value: Settings; onChange: (k: keyof Settings, v: number) => void; disabled?: boolean }) {
  return (
    <div className="lb-sliders">
      <Slider label="Stability" value={value.stability} min={0} max={1} step={0.01} fmt={pct} lo="Expressive" hi="Steady" disabled={disabled} onChange={(v) => onChange('stability', v)} />
      <Slider label="Style" value={value.style} min={0} max={1} step={0.01} fmt={pct} lo="Plain" hi="Pronounced" disabled={disabled} onChange={(v) => onChange('style', v)} />
      <Slider label="Speed" value={value.speed} min={0.7} max={1.2} step={0.01} fmt={speed} lo="Slower" hi="Faster" disabled={disabled} onChange={(v) => onChange('speed', v)} />
    </div>
  );
}
