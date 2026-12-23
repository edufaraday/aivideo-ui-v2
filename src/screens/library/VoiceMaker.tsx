/* A new voice, made one of the two ways voices are made: cloned from a sound of the person, or generated from a
   description. It is a small console in the product's line, not a form: one switch at its head, one field, and
   under the field the voice's properties as chips. The chips follow the sentence while it is typed ("a warm British
   woman in her forties, unhurried" lights Female, 40s, English, British, Warm, Slow); a press sets one by hand, and
   it then stays as set. Generating gives three takes to hear; the one kept, named, goes into the Library's voices.
   DEMO ONLY: the takes and a recording play the prototype's sample reads. */
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { actions, getState, sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { Menu, Segmented, Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { stopAudio, toggleAudio, useAudioPlaying, useAudioProgress } from './audio';
import { voiceSampleFor } from './intake';
import { groupFor } from './space';
import './voicemaker.css';

type Prop = 'gender' | 'age' | 'language' | 'accent' | 'tone' | 'pace';
type Values = Partial<Record<Prop, string>>;
const PROPS: { key: Prop; name: string; options: string[] }[] = [
  { key: 'gender', name: 'Gender', options: ['Female', 'Male', 'Neutral'] },
  { key: 'age', name: 'Age', options: ['Child', 'Teen', '20s', '30s', '40s', '50s', '60s+'] },
  { key: 'language', name: 'Language', options: ['English', 'Spanish', 'Portuguese', 'French', 'German', 'Italian', 'Japanese'] },
  { key: 'accent', name: 'Accent', options: ['American', 'British', 'Australian', 'Irish', 'Indian', 'Latin American', 'Castilian'] },
  { key: 'tone', name: 'Tone', options: ['Warm', 'Calm', 'Bright', 'Deep', 'Confident', 'Playful', 'Serious'] },
  { key: 'pace', name: 'Pace', options: ['Slow', 'Measured', 'Fast'] },
];
/* what a sentence says about a voice: the first that matches, per property */
const READ: Record<Prop, [RegExp, string][]> = {
  gender: [
    [/\b(woman|women|female|girl|she|her|lady|mother|mom|mum|grandmother|aunt|actress)\b/, 'Female'],
    [/\b(man|men|male|boy|guy|he|him|his|father|dad|grandfather|uncle)\b/, 'Male'],
    [/\b(neutral|androgynous|non-?binary|genderless)\b/, 'Neutral'],
  ],
  age: [
    [/\b(child|kid|little (girl|boy)|eight|nine|ten)\b/, 'Child'],
    [/\b(teen|teens|teenage|teenager|adolescent|sixteen|seventeen)\b/, 'Teen'],
    [/\b(twenties|20s|young adult|young (wo)?man|youthful|young)\b/, '20s'],
    [/\b(thirties|30s)\b/, '30s'],
    [/\b(forties|40s|middle[- ]aged)\b/, '40s'],
    [/\b(fifties|50s)\b/, '50s'],
    [/\b(sixties|60s|seventies|70s|eighties|elderly|old|older|grandmother|grandfather|grandma|grandpa)\b/, '60s+'],
  ],
  language: [
    [/\b(spanish|español|espanol)\b/, 'Spanish'], [/\b(portuguese|português)\b/, 'Portuguese'], [/\b(french|français)\b/, 'French'],
    [/\b(german|deutsch)\b/, 'German'], [/\b(italian|italiano)\b/, 'Italian'], [/\b(japanese)\b/, 'Japanese'], [/\b(english)\b/, 'English'],
  ],
  accent: [
    [/\b(british|london|londoner|uk|received pronunciation|rp)\b/, 'British'], [/\b(american|us|midwest|midwestern|californian|new york)\b/, 'American'],
    [/\b(australian|aussie)\b/, 'Australian'], [/\b(irish|dublin)\b/, 'Irish'], [/\b(indian|mumbai|delhi)\b/, 'Indian'],
    [/\b(latin american|latino|latina|mexican|colombian|argentin\w*)\b/, 'Latin American'], [/\b(castilian|spain|madrid)\b/, 'Castilian'],
  ],
  tone: [
    [/\b(warm|friendly|kind|inviting|tender)\b/, 'Warm'], [/\b(calm|soothing|gentle|soft|quiet|relaxed)\b/, 'Calm'],
    [/\b(bright|energetic|upbeat|cheerful|lively|excited)\b/, 'Bright'], [/\b(deep|low|rich|gravelly|husky|baritone)\b/, 'Deep'],
    [/\b(confident|authoritative|bold|assured|commanding)\b/, 'Confident'], [/\b(playful|fun|quirky|cheeky|mischievous)\b/, 'Playful'],
    [/\b(serious|formal|professional|sober|newsreader)\b/, 'Serious'],
  ],
  pace: [
    [/\b(slow|slowly|unhurried|leisurely|takes (her|his|their) time)\b/, 'Slow'], [/\b(measured|steady|even|deliberate)\b/, 'Measured'],
    [/\b(fast|quick|quickly|rapid|brisk|snappy)\b/, 'Fast'],
  ],
};
export function readVoice(text: string): Values {
  const t = text.toLowerCase();
  const out: Values = {};
  for (const p of PROPS) { const hit = READ[p.key].find(([re]) => re.test(t)); if (hit) out[p.key] = hit[1]; }
  // an accent says the language it is of
  if (!out.language && out.accent) out.language = out.accent === 'Latin American' || out.accent === 'Castilian' ? 'Spanish' : 'English';
  return out;
}
const nameFor = (v: Values): string => {
  const who = v.gender === 'Female' ? 'woman' : v.gender === 'Male' ? 'man' : 'voice';
  const words = [v.tone, v.accent, who].filter(Boolean).join(' ');
  return words === 'voice' ? '' : words.charAt(0).toUpperCase() + words.slice(1).toLowerCase().replace(/\b(british|american|australian|irish|indian|latin|castilian)\b/g, (m) => m.charAt(0).toUpperCase() + m.slice(1));
};
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** how long a sound is, once the browser has read it */
function useDuration(src: string | undefined): number {
  const [d, setD] = useState(0);
  useEffect(() => {
    setD(0);
    if (!src) return;
    const a = new Audio();
    a.preload = 'metadata';
    const on = () => { if (isFinite(a.duration)) setD(a.duration); };
    a.addEventListener('loadedmetadata', on);
    a.src = src;
    return () => { a.removeEventListener('loadedmetadata', on); a.src = ''; };
  }, [src]);
  return d;
}

/** a sound drawn as bars; the part already heard is lit */
function Bars({ seed, n = 44, progress = 0, live }: { seed: string; n?: number; progress?: number; live?: boolean }) {
  const bars = useMemo(() => {
    let h = 7;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    return Array.from({ length: n }, (_, i) => { h = (h * 1664525 + 1013904223) >>> 0; const swell = 0.55 + 0.45 * Math.sin((i / n) * Math.PI * 3 + (h % 7)); return Math.max(0.14, Math.min(1, swell * (0.35 + ((h >>> 9) % 100) / 150))); });
  }, [seed, n]);
  return (
    <span className={`vm-bars${live ? ' is-live' : ''}`} aria-hidden="true">
      {bars.map((b, i) => <i key={i} className={i / n < progress ? 'on' : undefined} style={{ height: `${Math.round(b * 100)}%`, animationDelay: live ? `${(i % 9) * 70}ms` : undefined }} />)}
    </span>
  );
}

function PlayButton({ k, src, label }: { k: string; src: string; label: string }) {
  const playing = useAudioPlaying(k);
  return (
    <button type="button" className="vm-play" onClick={(e) => { e.stopPropagation(); toggleAudio(k, src); }} aria-label={`${playing ? 'Pause' : 'Play'} ${label}`} title={playing ? 'Pause' : 'Play'}>
      <Icon name={playing ? 'pause' : 'play'} size={14} />
    </button>
  );
}

function Take({ k, src, n, on, onPick }: { k: string; src: string; n: number; on: boolean; onPick: () => void }) {
  const progress = useAudioProgress(k);
  const d = useDuration(src);
  return (
    <div className={`vm-take${on ? ' is-on' : ''}`} role="radio" aria-checked={on} aria-label={`Take ${n}`} tabIndex={0} onClick={onPick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}>
      <PlayButton k={k} src={src} label={`take ${n}`} />
      <Bars seed={k} progress={progress} />
      <span className="vm-len mono">{d ? clock(d) : ''}</span>
      <span className="vm-dot" aria-hidden="true">{on ? <Icon name="check" size={12} /> : null}</span>
    </div>
  );
}

type Sample = { name: string; src: string; /** known already (a recording); else read from the file */ dur?: number };
type Mode = 'generate' | 'clone';

export function VoiceMaker({ libId, secId, onClose, onDone }: {
  libId: string; secId?: string;
  onClose: () => void;
  /** the new voice's id, and the folder it went to */
  onDone: (id: string, libId: string) => void;
}) {
  const s = useAppState();
  const lib = sel.libraryById(s, libId);
  const [mode, setMode] = useState<Mode>('generate');
  const [text, setText] = useState('');
  const [pinned, setPinned] = useState<Values>({});
  const [takes, setTakes] = useState<'making' | { key: string; src: string }[] | null>(null);
  const [pick, setPick] = useState(0);
  const [name, setName] = useState('');
  const [sample, setSample] = useState<Sample | null>(null);
  const [rec, setRec] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const round = useRef(0);
  const timer = useRef<number | null>(null);

  const read = useMemo(() => readVoice(text), [text]);
  const value = (p: Prop): string => (pinned[p] !== undefined ? pinned[p]! : read[p] ?? '');
  const values: Values = Object.fromEntries(PROPS.map((p) => [p.key, value(p.key)]).filter(([, v]) => v)) as Values;
  const described = !!text.trim() || Object.keys(values).length > 0;
  const suggested = nameFor(values);
  const sampleDur = useDuration(sample && sample.dur === undefined ? sample.src : undefined);
  const dur = sample ? sample.dur ?? sampleDur : 0;
  const cloneProgress = useAudioProgress('vm:clone');

  useEffect(() => { requestAnimationFrame(() => ta.current?.focus({ preventScroll: true })); }, []);
  useEffect(() => () => { stopAudio('vm:'); if (timer.current) window.clearTimeout(timer.current); }, []);
  useEffect(() => { stopAudio('vm:'); }, [mode]);
  /* a recording counts up while it runs */
  useEffect(() => {
    if (rec === null) return;
    const t = window.setInterval(() => setRec((x) => (x === null ? x : x + 0.1)), 100);
    return () => window.clearInterval(t);
  }, [rec === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = () => {
    if (!described) { ta.current?.focus(); return; }
    stopAudio('vm:');
    setTakes('making');
    const n = ++round.current;
    const hint = `${text} ${Object.values(values).join(' ')}`;
    const first = voiceSampleFor(hint);
    const pool = [first, ...['teen', 'host', 'creator', ''].map(voiceSampleFor).filter((x) => x !== first)];
    timer.current = window.setTimeout(() => {
      setTakes(pool.slice(0, 3).map((src, i) => ({ key: `vm:take:${n}:${i}`, src })));
      setPick(0);
    }, 1500);
  };

  const keep = (src: string, description: string, v: Values) => {
    const l = sel.libraryById(getState(), libId);
    if (!l) return;
    const sectionId = secId && l.sections.some((x) => x.id === secId) ? secId : groupFor(libId, 'voice');
    const id = actions.addLibraryItem({
      kind: 'voice', name: name.trim() || suggested || 'New voice', libraryId: libId, sectionId, description, audio: src,
      voice: { accent: [v.language, v.accent].filter(Boolean).join(', ') || 'English', settings: { stability: 0.6, style: 0.3, speed: v.pace === 'Slow' ? 0.9 : v.pace === 'Fast' ? 1.1 : 1 }, takes: [] },
    });
    stopAudio('vm:');
    onClose();
    onDone(id, libId);
  };
  const save = () => {
    if (!Array.isArray(takes)) return;
    const line = [text.trim(), PROPS.map((p) => value(p.key)).filter(Boolean).join(', ')].filter(Boolean).join(' · ');
    keep(takes[pick].src, line, values);
  };
  const clone = () => { if (sample) keep(sample.src, `Cloned from ${sample.name}`, {}); };

  /* ---- the sound a clone is made from: a file let go or chosen, a sound of the Library, or a recording ---- */
  const takeFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('audio/') && !f.type.startsWith('video/')) { toast('A voice is cloned from a sound'); return; }
    setSample({ name: f.name.replace(/\.[a-z0-9]+$/i, ''), src: URL.createObjectURL(f) });
    if (!name.trim()) setName(f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' '));
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setOver(false); takeFile(e.dataTransfer.files?.[0]); };
  const sounds = lib ? sel.library(s, 'voice', lib.workspaceId).filter((i) => i.audio) : [];
  const stopRec = () => {
    const sec = rec ?? 0;
    setRec(null);
    if (sec < 1) return;
    // DEMO ONLY: what was "recorded" plays as the sample read
    setSample({ name: 'Recording', src: voiceSampleFor('host'), dur: sec });
  };

  const head = (
    <div className="vm-h">
      <Segmented size="sm" label="How to make it" value={mode} onChange={(m) => setMode(m as Mode)} options={[{ value: 'generate', label: 'Generate' }, { value: 'clone', label: 'Clone' }]} />
      <span className="spacer" />
      <button type="button" className="ib sm" onClick={onClose} aria-label="Close" title="Close"><Icon name="close" size={16} /></button>
    </div>
  );

  return (
    <Sheet open onClose={onClose} label="New voice" className="vm" width={540}>
      {head}
      {mode === 'generate' ? (
        <form className="vm-b" onSubmit={(e) => { e.preventDefault(); generate(); }}>
          <div className="vm-box">
            <textarea
              ref={ta} rows={2} value={text} placeholder="Describe the voice…" aria-label="Describe the voice"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); generate(); } }}
            />
            <div className="vm-row">
              <div className="vm-chips">
                {PROPS.map((p) => {
                  const v = value(p.key);
                  const byHand = pinned[p.key] !== undefined;
                  return (
                    <Menu
                      key={p.key} width={190} placement="top"
                      items={[
                        { header: p.name },
                        ...p.options.map((o) => ({ label: o, checked: o === v, onSelect: () => setPinned((x) => ({ ...x, [p.key]: o })) })),
                        ...(byHand ? ['sep' as const, { label: 'Follow the description', onSelect: () => setPinned((x) => { const y = { ...x }; delete y[p.key]; return y; }) }] : v ? ['sep' as const, { label: 'None', onSelect: () => setPinned((x) => ({ ...x, [p.key]: '' })) }] : []),
                      ]}
                      trigger={(t) => (
                        <button type="button" className={`vm-chip${v ? ' is-on' : ''}${byHand ? ' is-set' : ''}`} {...t} data-prop={p.key} aria-label={`${p.name}: ${v || 'not set'}`} data-tip={v ? p.name : undefined}>
                          {v || p.name}
                        </button>
                      )}
                    />
                  );
                })}
              </div>
              <button type="submit" className={`ib vm-send${described ? ' pri' : ''}`} disabled={!described || takes === 'making'} aria-label={Array.isArray(takes) ? 'Generate again' : 'Generate'} title={Array.isArray(takes) ? 'Generate again' : 'Generate  Enter'}>
                <Icon name="arrowUp" size={17} />
              </button>
            </div>
          </div>
          {takes === 'making' ? (
            <div className="vm-takes" aria-busy="true" aria-label="Generating three takes">
              {[0, 1, 2].map((i) => <div key={i} className="vm-take is-making" style={{ animationDelay: `${i * 120}ms` }}><span className="vm-play" /><Bars seed={`making${i}`} live /></div>)}
            </div>
          ) : takes ? (
            <>
              <div className="vm-takes" role="radiogroup" aria-label="Takes">
                {takes.map((t, i) => <Take key={t.key} k={t.key} src={t.src} n={i + 1} on={i === pick} onPick={() => setPick(i)} />)}
              </div>
              <div className="vm-f">
                <input className="vm-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={suggested || 'Name'} aria-label="Name" maxLength={60} />
                <button type="button" className="btn pri" onClick={save}>Save voice</button>
              </div>
            </>
          ) : null}
        </form>
      ) : (
        <div className="vm-b">
          <div
            className={`vm-drop${over ? ' is-over' : ''}${sample ? ' is-full' : ''}`} data-slot="sample"
            onDragOver={(e) => { e.preventDefault(); if (!over) setOver(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
            onDrop={onDrop}
          >
            {sample ? (
              <>
                <PlayButton k="vm:clone" src={sample.src} label={sample.name} />
                <Bars seed={sample.name} n={52} progress={cloneProgress} />
                <span className="vm-len mono">{dur ? clock(dur) : ''}</span>
                {dur > 0 && dur < 10 ? <span className="vm-short" role="img" aria-label="Short sample" data-tip="Under 10 seconds. A longer sound clones closer." /> : null}
                <button type="button" className="ib sm" onClick={() => { stopAudio('vm:'); setSample(null); }} aria-label="Remove the sound" title="Remove"><Icon name="close" size={14} /></button>
              </>
            ) : rec !== null ? (
              <>
                <button type="button" className="vm-rec is-on" onClick={stopRec} aria-label="Stop recording" title="Stop"><i /></button>
                <Bars seed="rec" n={52} live />
                <span className="vm-len mono">{clock(rec)}</span>
              </>
            ) : (
              <div className="vm-src">
                <button type="button" className="vm-src-b" onClick={() => file.current?.click()} aria-label="Upload a sound" title="Upload a sound"><Icon name="upload" size={18} /></button>
                <Menu
                  width={240} placement="top"
                  items={sounds.length ? [{ header: 'Library' }, ...sounds.map((i) => ({ label: i.name, icon: 'voice' as const, onSelect: () => { setSample({ name: i.name, src: i.audio! }); if (!name.trim()) setName(`${i.name} clone`); } }))] : [{ header: 'No sounds in the Library yet' }]}
                  trigger={(t) => <button type="button" className="vm-src-b" {...t} aria-label="A sound from the Library" title="From the Library"><Icon name="library" size={18} /></button>}
                />
                <button type="button" className="vm-src-b" onClick={() => setRec(0)} aria-label="Record" title="Record"><Icon name="mic" size={18} /></button>
              </div>
            )}
            <input ref={file} type="file" accept="audio/*" hidden onChange={(e) => { takeFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="vm-f">
            <input className="vm-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" maxLength={60} />
            <button type="button" className="btn pri" onClick={clone} disabled={!sample}>Clone voice</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
