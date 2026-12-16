/* The Library's index: every file a workspace keeps, wherever it was made. Nobody files anything by hand: an asset
   knows its type, its project, who added it and when, and that is what the Library sorts, groups and searches by.

   What is real comes from the store: the cuts of every project, what was generated or uploaded into them, and what
   sits on the Library's canvases. Around it this prototype lays out a year of earlier work (about 1,200 files, the
   same every time) from the pictures and clips it ships with, so the Library can be tried at the size it is for.
   Nothing here is saved; files dropped on the page live for the session. */
import { useMemo, useSyncExternalStore } from 'react';
import type { Project, State } from '@/data/types';
import { KIND_LABEL, sel, useAppState } from '@/data/store';
import { media } from '@/data/seed';
import { routes } from '@/app/router';

export type AssetType = 'video' | 'image' | 'audio' | 'code' | 'other';

export const TYPES: { key: AssetType; one: string; many: string; icon: string }[] = [
  { key: 'video', one: 'Video', many: 'Videos', icon: 'film' },
  { key: 'image', one: 'Image', many: 'Images', icon: 'image' },
  { key: 'audio', one: 'Audio', many: 'Audio', icon: 'audio' },
  { key: 'code', one: 'Code', many: 'Code', icon: 'terminal' },
  { key: 'other', one: 'File', many: 'Other', icon: 'doc' },
];

export interface Asset {
  id: string;
  type: AssetType;
  /** the name without its extension */
  name: string;
  ext: string;
  /** a project of this workspace that still exists */
  projectId?: string;
  project: string;
  by: string;
  at: string;
  thumb?: string;
  src?: string;
  /** width / height of the picture */
  ar: number;
  /** where the crop sits in a tile, so two files cut from one picture do not look the same */
  pos?: string;
  duration?: number;
  size: number;
  /** videos it was used in */
  usedIn: number;
  made: 'Uploaded' | 'Generated' | 'Rendered' | 'Saved';
  prompt?: string;
  /** the body of a code file, or what a reference says */
  text?: string;
  /** its own place: a cut in the Editor, a thing on a Library canvas */
  href?: string;
  /** everything search looks at, lower case */
  hay: string;
  /** 2026-12 */
  month: string;
}

/* ---------- numbers and words ---------- */

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthKey = (iso: string) => iso.slice(0, 7);
/** "December", or "November 2025" for a month of another year */
export function monthLabel(key: string, now = new Date()): string {
  const [y, m] = key.split('-').map(Number);
  return y === now.getFullYear() ? MONTHS[m - 1] : `${MONTHS[m - 1]} ${y}`;
}
export function fmtSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
export function fmtDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/* ---------- what the prototype ships with, named ---------- */

type Pic = { src: string; name: string; ar: number; tags?: string };
const img = (f: string, name: string, w: number, h: number, tags?: string): Pic => ({ src: media.img(f), name, ar: w / h, tags });

const PICS: Pic[] = [
  img('ai_collage1.jpg', 'Paper collage, kitchen table', 420, 560, 'collage holiday'), img('ai_collage2.jpg', 'Paper collage, trees and houses', 420, 560, 'collage holiday'),
  img('ai_glossy1.jpg', 'Glossy frame, gift ribbon', 420, 560, 'glossy holiday'), img('ai_glossy2.jpg', 'Glossy frame, snow outside', 420, 560, 'glossy holiday snow'),
  img('ai_hub1.jpg', 'Family at the Hub', 420, 560, 'family hub kitchen'), img('ai_hub2.jpg', 'Hub in late light', 420, 560, 'family hub'),
  img('card_1.jpg', 'Greenlight Card in hand', 880, 658, 'card product'), img('card_2.jpg', 'Card in its gift sleeve', 880, 658, 'card gift'), img('card_3.jpg', 'Card and wallet', 880, 665, 'card product'),
  img('chores_1.jpg', 'Chores, app screen', 1028, 612, 'chores app ui'), img('chores_2.jpg', 'Chores, allowance list', 961, 650, 'chores app ui'), img('chores_3.jpg', 'Chores, done state', 987, 650, 'chores app ui'),
  img('gl_2.jpg', 'Key art, glossy frame A', 420, 560, 'key art static'), img('gl_3.jpg', 'Key art, glossy frame B', 420, 560, 'key art static'), img('gl_7.jpg', 'Key art, price badge', 420, 560, 'key art static price'),
  img('gl_8.jpg', 'Key art, family portrait', 420, 560, 'key art static'), img('gl_10.jpg', 'Snow at the window', 420, 560, 'mood snow'), img('gl_11.jpg', 'Cut-paper calendar', 420, 560, 'collage calendar'),
  img('hub_1.jpg', 'Family Hub on the counter', 531, 635, 'hub product'), img('hub_2.jpg', 'Family Hub, hands close', 571, 635, 'hub product hands'), img('hub_3.jpg', 'Family Hub, wrapped', 598, 665, 'hub gift'),
  img('invest_1.jpg', 'Invest, portfolio screen', 1102, 681, 'invest app ui'), img('invest_2.jpg', 'Invest, parent approval', 927, 643, 'invest app ui'), img('invest_3.jpg', 'Invest, first stock', 927, 665, 'invest app ui'),
  img('levelup_1.jpg', 'Level Up, game board', 880, 665, 'level up game'), img('levelup_2.jpg', 'Level Up, lesson card', 880, 665, 'level up lesson'), img('levelup_3.jpg', 'Level Up, reward', 880, 665, 'level up'),
  img('p16.jpg', 'Storyboard frame 16', 480, 270, 'storyboard'), img('p17.jpg', 'Storyboard frame 17', 480, 270, 'storyboard'), img('p18.jpg', 'Storyboard frame 18', 480, 270, 'storyboard'), img('p19.jpg', 'Storyboard frame 19', 480, 270, 'storyboard'),
  img('p21.jpg', 'Storyboard frame 21', 480, 270, 'storyboard'), img('p23.jpg', 'Storyboard frame 23', 480, 270, 'storyboard'), img('p25.jpg', 'Storyboard frame 25', 480, 270, 'storyboard'), img('p34.jpg', 'Logo on teal', 480, 270, 'logo brand'),
  img('p36.jpg', 'Colour palette', 480, 270, 'colours brand'), img('p37.jpg', 'Lesson palette', 480, 270, 'colours brand lesson'), img('p53.jpg', 'Type specimen', 480, 270, 'type brand font'), img('p54.jpg', 'Caption styles', 480, 270, 'captions brand'),
  img('p84.jpg', 'End card layout', 480, 270, 'end card brand'),
  img('prop_alarm.webp', 'Isometric alarm clock', 266, 360, 'prop isometric'), img('prop_banknotes.webp', 'Fan of banknotes', 360, 267, 'prop isometric money'), img('prop_calendar.webp', 'Wall calendar, ring on the 1st', 351, 360, 'prop isometric'),
  img('prop_coins_1.webp', 'Stack of gold coins', 360, 245, 'prop isometric money'), img('prop_envelope.webp', 'Envelope with banknotes', 284, 360, 'prop isometric money'), img('prop_giftboxes.webp', 'Gift boxes', 334, 360, 'prop isometric holiday'),
  img('prop_goalflag.webp', 'Goal flag', 278, 360, 'prop isometric'), img('prop_hourglass_1.webp', 'Hourglass, sand half run', 188, 360, 'prop isometric time'), img('prop_magnifier.webp', 'Magnifier', 360, 307, 'prop isometric'),
  img('prop_padlock_1.webp', 'Padlock on a ledger', 259, 360, 'prop isometric safety'), img('prop_phone_apps.webp', 'Phone with subscription apps', 173, 360, 'prop isometric phone'), img('prop_receipts.webp', 'Pile of receipts', 351, 360, 'prop isometric'),
  img('prop_stopwatch.webp', 'Stopwatch', 283, 360, 'prop isometric time'), img('prop_suitcase.webp', 'Suitcase', 191, 360, 'prop isometric'),
  img('safekids_1.jpg', 'Safe Kids, map view', 1311, 521, 'safe kids app'), img('safekids_2.jpg', 'Safe Kids, arrival alert', 1311, 499, 'safe kids app'), img('safekids_3.jpg', 'Safe Kids, device', 927, 665, 'safe kids product'),
  img('safety_1.jpg', 'Safety, crash detection', 1021, 628, 'safety app'), img('safety_2.jpg', 'Safety, SOS screen', 1311, 695, 'safety app'), img('safety_3.jpg', 'Safety, driving report', 1263, 666, 'safety app'),
];

type Clip = { src: string; poster: string; name: string; dur: number; tags?: string };
const clip = (n: string, name: string, dur: number, tags?: string): Clip => ({ src: media.video(n), poster: media.poster(n), name, dur, tags });
const fx = (n: string, name: string): Clip => ({ src: media.fx(`${n}.mp4`), poster: media.fx(`${n}.jpg`), name, dur: 3.8, tags: 'effect hook' });
const CLIPS: Clip[] = [
  clip('clip_canvas', 'Price card slides in', 5.17, 'scene price'), clip('clip_charts', 'Bar chart grows', 5.17, 'scene chart'), clip('clip_flow', 'Money flows to bills', 5.17, 'scene flow'),
  clip('clip_misc', 'Props settle on the desk', 5.17, 'scene props'), clip('clip_numbers', 'Numbers tick up', 5.17, 'scene numbers'), clip('clip_speed', 'Calendar pages flip', 5.17, 'scene calendar'),
  clip('clip_to3d', 'Card folds into 3D', 5.17, 'scene 3d'), clip('clip_ui', 'App screen, subscriptions', 5.17, 'scene ui app'),
  clip('creator', 'Jordan, kitchen interview', 15.04, 'ugc creator talking head footage'), clip('host', 'Dana, desk walkthrough', 15.04, 'host explainer talking head footage'), clip('teen', 'Mia on the family calendar', 15.04, 'teen hook footage'),
  fx('before_after', 'Before and after split'), fx('checklist', 'Checklist hook'), fx('clone_chorus', 'Clone chorus'), fx('comic_panel', 'Comic panel'), fx('headline_match_ugc', 'Headline match'), fx('kinetic_captions', 'Kinetic captions'),
  fx('light_painting', 'Light painting'), fx('living_painting', 'Living painting'), fx('orbit', 'Orbit'), fx('paper_cut', 'Paper cut reveal'), fx('phone_mockup', 'Phone mock-up'), fx('photo_collage', 'Photo collage'),
];

const SOUNDS: { src: string; name: string; dur: number; tags: string }[] = [
  { src: media.audio('narrator'), name: 'Narrator', dur: 3.4, tags: 'voice vo narrator' }, { src: media.audio('voice_creator'), name: 'Jordan VO', dur: 6.2, tags: 'voice vo creator' },
  { src: media.audio('voice_host'), name: 'Dana VO', dur: 7.1, tags: 'voice vo host' }, { src: media.audio('voice_teen'), name: 'Mia VO', dur: 5.4, tags: 'voice vo teen' },
  { src: media.audio('music'), name: 'Pizzicato bed, 92 bpm', dur: 30, tags: 'music bed' },
];
const SOUND_NAMES = ['line', 'pickup', 'alt read', 'slow read', 'whisper take', 'room tone', 'intro sting', 'tick', 'whoosh', 'cash register', 'page flip', 'soft pop', 'riser', 'outro bed', 'underscore'];

const CODE: { name: string; ext: string; text: string; tags: string }[] = [
  { name: 'PriceCard', ext: 'tsx', tags: 'remotion component price', text: `export const PriceCard = ({ price, note }: Props) => {\n  const frame = useCurrentFrame();\n  const x = spring({ frame, fps: 30, config: { damping: 18 } });\n  return (\n    <Card style={{ transform: \`translateX(\${(1 - x) * 120}px) rotate(-3deg)\` }}>\n      <Price>{price}</Price>\n      <Note>{note}</Note>\n    </Card>\n  );\n};` },
  { name: 'kinetic-captions', ext: 'json', tags: 'captions lottie style', text: `{\n  "font": "Poppins",\n  "weight": 700,\n  "fill": "#00D9B4",\n  "stroke": "#003835",\n  "pop": { "scale": 1.12, "ms": 90 },\n  "wordsPerLine": 3\n}` },
  { name: 'pie-build', ext: 'glsl', tags: 'shader chart pie', text: `uniform float u_t;\nuniform vec3 u_a, u_b, u_c;\nvoid main() {\n  vec2 p = vUv - .5;\n  float a = atan(p.y, p.x) / 6.2831 + .5;\n  float m = step(a, u_t);\n  vec3 col = a < .5 ? u_a : a < .8 ? u_b : u_c;\n  gl_FragColor = vec4(col, m * step(length(p), .42));\n}` },
  { name: 'hook-timing', ext: 'py', tags: 'script timing transcript', text: `def first_word_frame(words, fps=30):\n    """Frame where the hook's first word lands."""\n    w = next(w for w in words if w.text.strip())\n    return round(w.start * fps)\n\nfor clip in clips:\n    clip.trim(start=first_word_frame(clip.words) / 30)` },
  { name: 'lower-third', ext: 'html', tags: 'overlay lower third', text: `<div class="l3">\n  <span class="l3-name">{{ name }}</span>\n  <span class="l3-role">{{ role }}</span>\n</div>\n<style>\n  .l3 { translate: 0 24px; opacity: 0; animation: in .4s .1s forwards; }\n</style>` },
  { name: 'captions-style', ext: 'css', tags: 'captions style brand', text: `.cap {\n  font: 700 54px/1.1 Poppins;\n  color: #00d9b4;\n  -webkit-text-stroke: 6px #003835;\n  paint-order: stroke fill;\n}\n.cap .now { color: #fff; }` },
  { name: 'export-presets', ext: 'json', tags: 'export render preset', text: `{\n  "reels": { "w": 1080, "h": 1920, "fps": 30, "bitrate": "12M" },\n  "feed":  { "w": 1080, "h": 1350, "fps": 30, "bitrate": "10M" },\n  "wide":  { "w": 1920, "h": 1080, "fps": 30, "bitrate": "16M" }\n}` },
  { name: 'strike-through', ext: 'ts', tags: 'animation price effect', text: `export function strike(rows: Row[], at: number) {\n  return rows.map((r, i) => ({\n    ...r,\n    strike: clamp((at - i * 0.4) / 0.25, 0, 1),\n    tick: at > i * 0.4 + 0.25,\n  }));\n}` },
  { name: 'brand-rules', ext: 'md', tags: 'skill brand rules', text: `# Greenlight brand rules\n\n- Colours: GL Teal 400 and GL Teal 1000. Never pink.\n- Poppins 700 for headlines.\n- Say "Family Hub", never "the Hub".\n- Every price shows the guarantee.` },
];

const FILES: { name: string; ext: string; tags: string; size: number }[] = [
  { name: 'Brief', ext: 'pdf', tags: 'brief document', size: 2.4e6 }, { name: 'Shot list', ext: 'xlsx', tags: 'shot list sheet', size: 4.1e4 }, { name: 'Script', ext: 'docx', tags: 'script document', size: 3.2e4 },
  { name: 'Captions EN', ext: 'srt', tags: 'captions subtitles', size: 6.0e3 }, { name: 'Captions ES', ext: 'srt', tags: 'captions subtitles spanish', size: 6.4e3 }, { name: 'Lesson look', ext: 'cube', tags: 'lut grade colour', size: 9.8e5 },
  { name: 'Greenlight Sans Bold', ext: 'otf', tags: 'font type brand', size: 1.1e5 }, { name: 'Poppins', ext: 'zip', tags: 'font type', size: 5.6e6 }, { name: 'Storyboard', ext: 'fig', tags: 'storyboard design', size: 1.8e7 },
  { name: 'Legal lines', ext: 'docx', tags: 'legal disclaimer', size: 2.6e4 }, { name: 'Music licence', ext: 'pdf', tags: 'licence music legal', size: 3.1e5 }, { name: 'Release form', ext: 'pdf', tags: 'release talent legal', size: 2.2e5 },
  { name: 'Edit', ext: 'prproj', tags: 'premiere project edit', size: 4.4e6 }, { name: 'Titles', ext: 'aep', tags: 'after effects titles', size: 2.9e7 }, { name: 'Survey data', ext: 'csv', tags: 'data survey numbers', size: 8.8e4 },
];

/** projects that are finished and put away: their files stay in the Library */
const PAST = [
  'Back to school: allowance', 'Summer jobs explainer', 'Chores app launch', 'Invest for teens', 'Level Up, season 2', 'Father’s Day UGC', 'Tax season tips',
  'Spring savings challenge', 'New Year money goals', 'Safety pack teaser', 'Black-and-white card film', 'Creator round-up, autumn',
];
const TAKES = ['', '', '', 'take 2', 'take 3', 'alt', 'v2', 'v3', 'wide', 'close', 'no text', 'warm grade', 'slow', 'loop', 'clean plate', 'with captions', 'square crop', 'final'];
const CROPS = ['50% 50%', '50% 20%', '50% 80%', '20% 50%', '80% 50%', '30% 30%', '70% 70%'];
const VIDEO_EXT = ['mp4', 'mp4', 'mp4', 'mov'];
const IMAGE_EXT = ['png', 'jpg', 'jpg', 'webp'];

const withTake = (name: string, take: string) => (take ? `${name}, ${take}` : name);

/* ---------- the index ---------- */

function finish(a: Omit<Asset, 'hay' | 'month'>, s: State, extra = ''): Asset {
  const d = new Date(a.at);
  const who = sel.person(s, a.by);
  const label = TYPES.find((t) => t.key === a.type)!;
  const hay = `${a.name} ${a.ext} ${label.one} ${label.many} ${a.project} ${who.name} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${a.made} ${a.prompt ?? ''} ${extra}`.toLowerCase();
  return { ...a, hay, month: monthKey(a.at) };
}

/** A year of earlier work, the same every time for one workspace. */
function archive(s: State, projects: Project[], total: number): Asset[] {
  const r = rng(hash(s.workspaceId) ^ 0x5eed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const people = s.people.filter((p) => p.org === 'studio' && p.id !== 'claude' && p.id !== 'ava').map((p) => p.id);
  const makers = [...people, ...people, 'ava', 'claude'];
  const now = Date.now();
  const DAY = 86_400_000;
  const out: Asset[] = [];
  const live = projects.map((p) => ({ id: p.id as string | undefined, title: p.title }));
  const past = PAST.map((title) => ({ id: undefined as string | undefined, title }));
  for (let i = 0; i < total; i++) {
    // more of it is recent: half within three months, the rest thinning out over fourteen
    const age = Math.pow(r(), 1.9) * 420 * DAY + r() * DAY;
    const at = new Date(now - age - 2 * 3600_000).toISOString();
    // work older than a few weeks mostly belongs to projects that are put away
    const recent = age < 45 * DAY && live.length > 0;
    const proj = recent && r() < 0.8 ? pick(live) : pick(past.length ? past : live);
    const by = pick(makers.length ? makers : [s.viewer.personId]);
    const roll = r();
    const id = `as_${s.workspaceId}_${i}`;
    const usedIn = r() < 0.45 ? 0 : 1 + Math.floor(r() * r() * 6);
    const base = { id, projectId: proj.id, project: proj.title, by, at, usedIn };
    if (roll < 0.36) {
      const c = pick(CLIPS);
      const gen = by === 'ava' || by === 'claude' || r() < 0.35;
      out.push(finish({ ...base, type: 'video', name: withTake(c.name, pick(TAKES)), ext: pick(VIDEO_EXT), thumb: c.poster, src: c.src, ar: 9 / 16, pos: pick(CROPS), duration: c.dur, size: Math.round(c.dur * (1.4e6 + r() * 2.2e6)), made: gen ? 'Generated' : 'Uploaded', prompt: gen ? `${c.name}. Isometric lesson style, ${Math.round(c.dur)} s.` : undefined }, s, c.tags));
    } else if (roll < 0.78) {
      const p = pick(PICS);
      const gen = by === 'ava' || by === 'claude' || r() < 0.5;
      out.push(finish({ ...base, type: 'image', name: withTake(p.name, pick(TAKES)), ext: p.src.endsWith('.webp') ? 'webp' : pick(IMAGE_EXT), thumb: p.src, src: p.src, ar: p.ar, pos: pick(CROPS), size: Math.round(2.2e5 + r() * 4.8e6), made: gen ? 'Generated' : 'Uploaded', prompt: gen ? `${p.name}. Pastel, Outline ink stroke, on Lesson blue.` : undefined }, s, p.tags));
    } else if (roll < 0.9) {
      const a = pick(SOUNDS);
      const voice = a.tags.includes('voice');
      const sfx = pick(SOUND_NAMES.slice(5));
      const name = voice ? `${a.name}, ${pick(SOUND_NAMES.slice(0, 5))} ${1 + Math.floor(r() * 9)}` : r() < 0.5 ? a.name : `${sfx[0].toUpperCase()}${sfx.slice(1)}`;
      const dur = voice ? a.dur + r() * 6 : name === a.name ? a.dur : 1 + r() * 4;
      out.push(finish({ ...base, type: 'audio', name, ext: r() < 0.6 ? 'wav' : 'mp3', src: a.src, ar: 1.6, duration: dur, size: Math.round(dur * (1.2e5 + r() * 9e4)), made: voice && (by === 'ava' || r() < 0.5) ? 'Generated' : 'Uploaded' }, s, a.tags));
    } else if (roll < 0.94) {
      const c = pick(CODE);
      out.push(finish({ ...base, type: 'code', name: c.name, ext: c.ext, ar: 1.35, text: c.text, size: c.text.length * (3 + Math.floor(r() * 30)), made: by === 'ava' || by === 'claude' ? 'Generated' : 'Uploaded' }, s, c.tags));
    } else {
      const f = pick(FILES);
      out.push(finish({ ...base, type: 'other', name: r() < 0.5 ? `${f.name}, ${proj.title.split(/[:,]/)[0]}` : f.name, ext: f.ext, ar: 1, size: Math.round(f.size * (0.6 + r())), made: 'Uploaded' }, s, f.tags));
    }
  }
  return out;
}

/** What the store holds: cuts, what was made or brought into a project, and what sits on the Library's canvases. */
function real(s: State, projects: Project[]): Asset[] {
  const out: Asset[] = [];
  const title = new Map(projects.map((p) => [p.id, p.title]));
  projects.forEach((p) => {
    const tls = sel.timelines(s, p.id);
    sel.versions(s, p.id).forEach((v) => {
      if (!v.src) return;
      const tl = tls.find((t) => t.id === v.timelineId);
      const name = `${p.title}${tls.length > 1 && tl ? `, ${tl.name}` : ''}, v${v.n}`;
      out.push(finish({ id: `as_${v.id}`, type: 'video', name, ext: 'mp4', projectId: p.id, project: p.title, by: v.by, at: v.createdAt, thumb: v.poster, src: v.src, ar: 9 / 16, duration: v.duration, size: Math.round(v.duration * 1.6e6), usedIn: 0, made: 'Rendered', href: routes.project(p.id, { tl: tls.length > 1 ? v.timelineId : undefined, v: v.n }) }, s, 'render cut version final'));
    });
  });
  s.generations.forEach((g) => {
    const t = title.get(g.projectId);
    if (!t || g.status !== 'ready' || !g.src) return;
    const dur = g.duration;
    out.push(finish({
      id: `as_${g.id}`, type: g.kind, name: g.upload ? g.prompt : g.prompt.split('.')[0], ext: g.kind === 'video' ? 'mp4' : g.kind === 'audio' ? 'mp3' : g.src.endsWith('.webp') ? 'webp' : 'jpg',
      projectId: g.projectId, project: t, by: g.by, at: g.createdAt, thumb: g.kind === 'audio' ? undefined : g.poster ?? g.src, src: g.src, ar: g.kind === 'audio' ? 1.6 : g.kind === 'video' ? 9 / 16 : 1,
      duration: dur, size: Math.round(g.kind === 'image' ? 9e5 : (dur ?? 4) * (g.kind === 'video' ? 1.8e6 : 1.4e5)), usedIn: g.kind === 'audio' ? 1 : 0, made: g.upload ? 'Uploaded' : 'Generated', prompt: g.upload ? undefined : g.prompt,
    }, s, `${g.folder ?? ''} ${g.model}`));
  });
  sel.library(s).forEach((i) => {
    const kind = KIND_LABEL[i.kind].one;
    const href = routes.libraryItem(i.id, i.libraryId);
    const base = { projectId: undefined, project: sel.libraryById(s, i.libraryId)?.name ?? 'Library', by: i.by ?? 'eduardo', at: i.createdAt, usedIn: i.usedIn.length, made: 'Saved' as const, href, text: i.description };
    if (i.audio) out.push(finish({ ...base, id: `as_${i.id}`, type: 'audio', name: `${i.name}, ${kind.toLowerCase()}`, ext: 'mp3', src: i.audio, ar: 1.6, duration: i.voice?.takes[0]?.duration ?? 4, size: 6.4e5 }, s, `${kind} ${i.tags.join(' ')}`));
    else if (i.skill) out.push(finish({ ...base, id: `as_${i.id}`, type: 'code', name: i.name, ext: 'md', ar: 1.35, text: i.skill.body, size: i.skill.body.length * 2 }, s, `${kind} skill ${i.tags.join(' ')}`));
    else if (i.images[0]) out.push(finish({ ...base, id: `as_${i.id}`, type: i.video ? 'video' : 'image', name: `${i.name}, ${kind.toLowerCase()}`, ext: i.video ? 'mp4' : 'jpg', thumb: i.images[0], src: i.video ?? i.images[0], ar: i.video ? 9 / 16 : 1, duration: i.video ? 15 : undefined, size: i.video ? 2.4e7 : 1.1e6 }, s, `${kind} ${i.tags.join(' ')}`));
  });
  return out;
}

/* ---------- files dropped on the page: kept for the session ---------- */

let dropped: Asset[] = [];
let stamp = 0;
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
const snapshot = () => stamp;
const emit = () => { stamp += 1; subs.forEach((fn) => fn()); };

const CODE_EXT = new Set(['js', 'jsx', 'ts', 'tsx', 'json', 'css', 'html', 'py', 'glsl', 'md', 'yml', 'yaml', 'sh', 'xml', 'svg']);
export function typeOf(file: { name: string; type: string }): AssetType {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/') && ext !== 'svg') return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  if (CODE_EXT.has(ext)) return 'code';
  return 'other';
}

/** Files brought into the Library: typed by what they are, dated now, findable at once. Returns their ids. */
export function addFiles(files: File[], s: State): string[] {
  const now = new Date().toISOString();
  const added = files.map((f, i): Asset => {
    const type = typeOf(f);
    const dot = f.name.lastIndexOf('.');
    const name = dot > 0 ? f.name.slice(0, dot) : f.name;
    const ext = dot > 0 ? f.name.slice(dot + 1).toLowerCase() : '';
    const url = type === 'video' || type === 'image' || type === 'audio' ? URL.createObjectURL(f) : undefined;
    const a = finish({ id: `as_up_${Date.now()}_${i}`, type, name, ext, project: 'No project', by: s.viewer.personId, at: now, thumb: type === 'image' ? url : undefined, src: url, ar: type === 'audio' ? 1.6 : type === 'code' ? 1.35 : 1, size: f.size, usedIn: 0, made: 'Uploaded' }, s, 'new');
    if (type === 'code') void f.text().then((t) => { a.text = t.slice(0, 4000); emit(); }).catch(() => undefined);
    return a;
  });
  dropped = [...added, ...dropped];
  emit();
  return added.map((a) => a.id);
}
/** Take files out of the Library for this session; the undo is `restoreAssets` with what this returns. */
let hidden = new Set<string>();
export function removeAssets(ids: string[]): string[] { hidden = new Set([...hidden, ...ids]); emit(); return ids; }
export function restoreAssets(ids: string[]) { hidden = new Set([...hidden].filter((id) => !ids.includes(id))); emit(); }

/** Every asset of the open workspace, newest first. */
export function useAssets(): Asset[] {
  const s = useAppState();
  const tick = useSyncExternalStore(subscribe, snapshot);
  // the archive depends on the workspace alone; what the store holds follows the store
  const old = useMemo(
    () => archive(s, sel.projects(s), s.workspaceId === 'greenlight' ? 1180 : 320 + (hash(s.workspaceId) % 5) * 90),
    [s.workspaceId], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const live = useMemo(() => real(s, sel.projects(s)), [s.versions, s.generations, s.library, s.projects, s.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(
    () => [...dropped, ...live, ...old].filter((a) => !hidden.has(a.id)).sort((a, b) => b.at.localeCompare(a.at)),
    [live, old, tick], // eslint-disable-line react-hooks/exhaustive-deps
  );
}

/* ---------- finding ---------- */

export type When = 'any' | 'week' | 'month' | 'half' | `y${number}` | `m${string}`;
export type Query = { q: string; type: AssetType | 'all'; project: string; when: When };

const DAY = 86_400_000;
function inWhen(a: Asset, when: When, now: number): boolean {
  if (when === 'any') return true;
  if (when === 'week') return now - new Date(a.at).getTime() <= 7 * DAY;
  if (when === 'month') return now - new Date(a.at).getTime() <= 30 * DAY;
  if (when === 'half') return now - new Date(a.at).getTime() <= 183 * DAY;
  if (when[0] === 'y') return a.at.startsWith(when.slice(1));
  return a.month === when.slice(1);
}

/** Everything that matches every word typed and every filter, newest first (the order `all` is already in). */
export function find(all: Asset[], query: Query, skip?: 'type'): Asset[] {
  const terms = query.q.toLowerCase().split(/\s+/).filter(Boolean);
  const now = Date.now();
  return all.filter((a) => (skip === 'type' || query.type === 'all' || a.type === query.type)
    && (!query.project || a.project === query.project)
    && inWhen(a, query.when, now)
    && terms.every((t) => a.hay.includes(t)));
}

/** A waveform for a sound, the same every time: 0..1 heights. */
export function bars(id: string, n = 36): number[] {
  const r = rng(hash(id));
  let v = 0.5;
  return Array.from({ length: n }, (_, i) => {
    v = Math.max(0.12, Math.min(1, v + (r() - 0.5) * 0.7));
    const env = Math.sin(((i + 0.5) / n) * Math.PI) * 0.5 + 0.5;
    return Math.max(0.1, v * env);
  });
}
