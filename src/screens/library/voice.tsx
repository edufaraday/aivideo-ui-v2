/* What only a voice needs, inside the one creation window (Create.tsx). A voice is made in the same window as a
   character or a style: its name, what it is made from, what is known about it, Cancel and Add. Three things are
   its own, and each sits inside that structure:
     the sound      the references it is made from are sounds: one that is let go, chosen, recorded here or taken
                    from the Library. A voice with a sound is cloned from it; one without is generated.
     properties     six words under the description. They follow the sentence while it is typed ("a warm British
                    woman in her forties, unhurried" reads Female, 40s, English, British, Warm, Slow); a press sets
                    one by hand, and it then stays as set.
     takes          three reads to hear before it is added; the one chosen is the voice.
   DEMO ONLY: takes and recordings play the prototype's sample reads. */
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toggleAudio, useAudioPlaying, useAudioProgress } from './audio';

export type VoiceProp = 'gender' | 'age' | 'language' | 'accent' | 'tone' | 'pace';
export type VoiceValues = Partial<Record<VoiceProp, string>>;
export const VOICE_PROPS: { key: VoiceProp; name: string; options: string[] }[] = [
  { key: 'gender', name: 'Gender', options: ['Female', 'Male', 'Neutral'] },
  { key: 'age', name: 'Age', options: ['Child', 'Teen', '20s', '30s', '40s', '50s', '60s+'] },
  { key: 'language', name: 'Language', options: ['English', 'Spanish', 'Portuguese', 'French', 'German', 'Italian', 'Japanese'] },
  { key: 'accent', name: 'Accent', options: ['American', 'British', 'Australian', 'Irish', 'Indian', 'Latin American', 'Castilian'] },
  { key: 'tone', name: 'Tone', options: ['Warm', 'Calm', 'Bright', 'Deep', 'Confident', 'Playful', 'Serious'] },
  { key: 'pace', name: 'Pace', options: ['Slow', 'Measured', 'Fast'] },
];
/* what a sentence says about a voice: the first that matches, per property */
const READ: Record<VoiceProp, [RegExp, string][]> = {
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
export function readVoice(text: string): VoiceValues {
  const t = text.toLowerCase();
  const out: VoiceValues = {};
  for (const p of VOICE_PROPS) { const hit = READ[p.key].find(([re]) => re.test(t)); if (hit) out[p.key] = hit[1]; }
  // an accent says the language it is of
  if (!out.language && out.accent) out.language = out.accent === 'Latin American' || out.accent === 'Castilian' ? 'Spanish' : 'English';
  return out;
}
/** the voice as it stands: what was set by hand, over what the description says */
export function voiceValues(prompt: string, set: VoiceValues = {}): VoiceValues {
  const read = readVoice(prompt);
  const out: VoiceValues = {};
  for (const p of VOICE_PROPS) { const v = set[p.key] !== undefined ? set[p.key] : read[p.key]; if (v) out[p.key] = v; }
  return out;
}
/** a name for it while it has none: "Warm British woman" */
export function voiceName(v: VoiceValues): string {
  const who = v.gender === 'Female' ? 'woman' : v.gender === 'Male' ? 'man' : 'voice';
  const words = [v.tone, v.accent, who].filter(Boolean).join(' ');
  return words === 'voice' ? '' : words.charAt(0).toUpperCase() + words.slice(1).toLowerCase().replace(/\b(british|american|australian|irish|indian|latin|castilian)\b/g, (m) => m.charAt(0).toUpperCase() + m.slice(1));
}
/** what the Library keeps of it */
export const voiceMeta = (v: VoiceValues) => ({
  accent: [v.language, v.accent].filter(Boolean).join(', ') || 'English',
  speed: v.pace === 'Slow' ? 0.9 : v.pace === 'Fast' ? 1.1 : 1,
  line: VOICE_PROPS.map((p) => v[p.key]).filter(Boolean).join(', '),
});

export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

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
export function Bars({ seed, n = 36, progress = 0, live }: { seed: string; n?: number; progress?: number; live?: boolean }) {
  const bars = useMemo(() => {
    let h = 7;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    return Array.from({ length: n }, (_, i) => { h = (h * 1664525 + 1013904223) >>> 0; const swell = 0.55 + 0.45 * Math.sin((i / n) * Math.PI * 3 + (h % 7)); return Math.max(0.14, Math.min(1, swell * (0.35 + ((h >>> 9) % 100) / 150))); });
  }, [seed, n]);
  return (
    <span className={`lb-vbars${live ? ' is-live' : ''}`} aria-hidden="true">
      {bars.map((b, i) => <i key={i} className={i / n < progress ? 'on' : undefined} style={{ height: `${Math.round(b * 100)}%`, animationDelay: live ? `${(i % 9) * 70}ms` : undefined }} />)}
    </span>
  );
}

/** a sound the voice is made from: it plays where it lies */
export function VoiceSound({ k, src, name }: { k: string; src: string; name: string }) {
  const progress = useAudioProgress(k);
  const playing = useAudioPlaying(k);
  const d = useDuration(src);
  return (
    <span className="lb-vsound">
      <button type="button" className="lb-vplay" onClick={() => toggleAudio(k, src)} aria-label={`${playing ? 'Pause' : 'Play'} ${name}`}><Icon name={playing ? 'pause' : 'play'} size={13} /></button>
      <b className="ellipsis">{name}</b>
      <Bars seed={k} n={40} progress={progress} />
      <span className="lb-vlen mono">{d ? clock(d) : ''}</span>
    </span>
  );
}

/* ---------- the properties: six words under the description ---------- */

export function VoiceProps({ prompt, set, onSet }: { prompt: string; set: VoiceValues; onSet: (next: VoiceValues) => void }) {
  const values = voiceValues(prompt, set);
  return (
    <div className="lb-vprops" role="group" aria-label="Voice properties">
      {VOICE_PROPS.map((p) => {
        const v = values[p.key] ?? '';
        const byHand = set[p.key] !== undefined;
        const without = () => { const y = { ...set }; delete y[p.key]; return y; };
        return (
          <Menu
            key={p.key} width={190} placement="top"
            items={[
              { header: p.name },
              ...p.options.map((o) => ({ label: o, checked: o === v, onSelect: () => onSet({ ...set, [p.key]: o }) })),
              ...(byHand ? ['sep' as const, { label: 'Follow the description', onSelect: () => onSet(without()) }] : v ? ['sep' as const, { label: 'None', onSelect: () => onSet({ ...set, [p.key]: '' }) }] : []),
            ]}
            trigger={(t) => (
              <button type="button" className="lb-vprop" {...t} data-on={v ? '' : undefined} data-set={byHand && v ? '' : undefined} aria-label={`${p.name}: ${v || 'not set'}`} data-tip={v ? p.name : undefined}>
                {v || p.name}
              </button>
            )}
          />
        );
      })}
    </div>
  );
}

/* ---------- the takes: three reads, one chosen ---------- */

export type VoiceTake = { key: string; src: string };

function Take({ take, n, on, onPick }: { take: VoiceTake; n: number; on: boolean; onPick: () => void }) {
  const progress = useAudioProgress(take.key);
  const playing = useAudioPlaying(take.key);
  const d = useDuration(take.src);
  return (
    <div className="lb-vtake" role="radio" aria-checked={on} aria-label={`Take ${n}`} tabIndex={0} onClick={onPick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } }}>
      <button type="button" className="lb-vplay" onClick={(e) => { e.stopPropagation(); onPick(); toggleAudio(take.key, take.src); }} aria-label={`${playing ? 'Pause' : 'Play'} take ${n}`}>
        <Icon name={playing ? 'pause' : 'play'} size={13} />
      </button>
      <Bars seed={take.key} n={22} progress={progress} />
      <span className="lb-vlen mono">{d ? clock(d) : ''}</span>
    </div>
  );
}

export function VoiceTakes({ takes, pick, onPick }: { takes: 'making' | VoiceTake[]; pick: number; onPick: (i: number) => void }) {
  if (takes === 'making') {
    return (
      <div className="lb-vtakes" aria-busy="true" aria-label="Making three takes">
        {[0, 1, 2].map((i) => <div key={i} className="lb-vtake is-making" style={{ animationDelay: `${i * 120}ms` }}><span className="lb-vplay" /><Bars seed={`making${i}`} n={22} live /></div>)}
      </div>
    );
  }
  return (
    <div className="lb-vtakes" role="radiogroup" aria-label="Takes">
      {takes.map((t, i) => <Take key={t.key} take={t} n={i + 1} on={i === pick} onPick={() => onPick(i)} />)}
    </div>
  );
}
