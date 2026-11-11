/* The scene behind each question. Every scene is composed from the workspace's own work: Library items,
   directions, the versions a viewer may see and, for the studio, Playground generations. Nothing is random, so a
   scene stays put while the store changes underneath it.

   Positions are data. stage.css turns them into places that never cross the question or the composer:
   - a: 'l' | 'r'  sits in a side band; slides outward (and off the edge) rather than into the text column
   - a: 't' | 'b'  sits above or below the text block; slides up/down (and off the edge) rather than onto it
   - a: 'fill'     covers the stage (the ad wall)
   x: fraction of stage width from the anchored edge · y: fraction of stage height (from the bottom for 'b')
   w: fraction of stage height · ar: height / width · r: tilt in degrees · z: 0 near, 1 mid, 2 far
   tier: 2 hides under 1000px of stage, 3 under 1240px · lift: sits above the stage's bottom fade
   m: the narrow placement (phones, or a stage squeezed by the AVA dock). Only elements with one show there, 3 at
      most per scene, all in the band above the question: x and w are fractions of stage width, y of stage height
      (negative bleeds off the top), and the element shrinks so it always ends above the text. */
import { fmtTime, sel } from '@/data/store';
import { POOLS } from '@/data/seed';
import type { LibraryKind, Person, Project, State } from '@/data/types';
import type { IntentId } from './intents';

export type Anchor = 'l' | 'r' | 't' | 'b' | 'fill';
export type Depth = 0 | 1 | 2;
export interface PhonePlace { x: number; y: number; w: number; r?: number }
export interface Place {
  a: Anchor;
  x: number;
  y: number;
  w: number;
  ar: number;
  r?: number;
  z?: Depth;
  tier?: 1 | 2 | 3;
  m?: PhonePlace;
  /** sits above the stage's bottom fade */
  lift?: boolean;
}

export interface Who { name: string; bg: string; ink: string }
export interface SubLine { lang: string; text: string }

export type Visual =
  | { kind: 'polaroid'; src: string; caption: string }
  | { kind: 'sticky'; tone: 'pink' | 'yellow'; text: string }
  | { kind: 'cursor'; who: Who; path: number }
  | { kind: 'phone'; src: string; handle: string; caption: string; cta?: string; meta?: string }
  | { kind: 'metric'; value: string; label: string; spark: number[] }
  | { kind: 'board'; src: string; code: string; title: string; chosen?: boolean; like?: string; cursor?: Who }
  | { kind: 'frame'; src: string; ratio: '9:16' | '16:9'; tone: 'plain' | 'winner' | 'variant'; tag?: string; label?: string; meta?: string }
  | { kind: 'group'; items: { src: string; caption: string }[]; label: string }
  | { kind: 'wall'; srcs: string[] }
  /** one cut, three languages: the same frame stacked and offset, each with its subtitle (back to front) */
  | { kind: 'subs'; src: string; lines: SubLine[] }
  | { kind: 'voice'; name: string; detail: string; langs: string[] };

export interface SceneEl extends Place { key: string; hook?: string; v: Visual }
/** a line between two elements, drawn from their measured boxes: an 'arrow' (dashed, hand-drawn) or a 'thread' */
export interface SceneLink { from: string; to: string; kind: 'arrow' | 'thread'; label?: string }
export interface Scene { id: IntentId; els: SceneEl[]; links: SceneLink[] }

/* ====================================================================================================
   media: what this workspace has, as pictures with a name
   ==================================================================================================== */

interface Pic { src: string; name: string }

const base = (src: string) => src.slice(src.lastIndexOf('/') + 1);
const isTall = (p: Project) => p.aspect === '9:16';

function workspaceMedia(s: State) {
  const studio = s.viewer.role === 'studio';
  const projects = sel.projects(s);
  const pics = (items: { images: string[]; name: string }[]): Pic[] => items.flatMap((i) => i.images.filter(Boolean).map((src) => ({ src, name: i.name })));
  const lib = (k: LibraryKind) => pics(sel.library(s, k));
  const dirs = projects.flatMap((p) => sel.directions(s, p.id));
  const dirPics = pics(dirs.map((d) => ({ images: d.images, name: d.title })));
  const cut = (p: Project) => {
    const vs = sel.visibleVersions(s, p.id);
    return vs[vs.length - 1];
  };
  const poster = (p: Project): Pic | undefined => {
    const src = cut(p)?.poster || p.poster;
    return src ? { src, name: p.title } : undefined;
  };
  const posters = (f: (p: Project) => boolean = () => true) => projects.filter(f).map(poster).filter((x): x is Pic => !!x);
  // generations are studio work in progress; clients never see them, not even as a backdrop
  const gens = studio ? projects.flatMap((p) => sel.generations(s, p.id)).filter((g) => g.status === 'ready' && !!(g.poster || g.src)) : [];
  const genPics = (kind?: 'video' | 'image', projectId?: string): Pic[] =>
    gens.filter((g) => g.kind !== 'audio' && (!kind || g.kind === kind) && (!projectId || g.projectId === projectId)).map((g) => ({ src: g.poster || g.src, name: g.prompt }));
  // last resort for a workspace with almost nothing yet: the studio's own effects reference
  const studioRef: Pic[] = POOLS.video.filter((v) => v.poster.includes('/fx/')).map((v) => ({ src: v.poster, name: base(v.poster).replace(/\.\w+$/, '').replace(/_/g, ' ') }));
  const everything = [...dirPics, ...lib('style'), ...lib('character'), ...posters(), ...lib('product'), ...genPics('video'), ...lib('brand'), ...studioRef];
  return { projects, lib, dirs, dirPics, cut, poster, posters, genPics, studioRef, everything };
}
type Media = ReturnType<typeof workspaceMedia>;

/** Picks without repeating a picture inside one scene. */
function chooser() {
  const used = new Set<string>();
  const take = (n: number, ...lists: Pic[][]): Pic[] => {
    const out: Pic[] = [];
    for (const list of lists) {
      for (const p of list) {
        if (out.length >= n) return out;
        if (!p.src || used.has(p.src)) continue;
        used.add(p.src);
        out.push(p);
      }
    }
    return out;
  };
  return { take, one: (...lists: Pic[][]): Pic | undefined => take(1, ...lists)[0] };
}

/** The pictures this workspace actually has with these file names, in this order (curated picks for known work). */
const named = (all: Pic[], names: string[]): Pic[] => names.map((n) => all.find((p) => base(p.src) === n)).filter((p): p is Pic => !!p);

/* ====================================================================================================
   words: handwritten captions and the copy on mock ads, per workspace, with plain fallbacks
   ==================================================================================================== */

const CAPTION: Record<string, string> = {
  'creator.jpg': 'dad. 7am. tired.',
  'teen.jpg': 'mia, 13. no phone.',
  'host.jpg': 'dana explains it',
  'ai_collage1.jpg': 'the backpack narrates',
  'ai_collage2.jpg': 'the bike rack',
  'gl_7.jpg': 'love & connection',
  'gl_8.jpg': 'dinner, phones down',
  'gl_2.jpg': 'the calendar',
  'gl_3.jpg': 'one parent’s head',
  'gl_10.jpg': 'first walk alone',
  'gl_11.jpg': 'sunday dinner',
  'ai_hub1.jpg': 'grandma gets it',
  'ai_hub2.jpg': 'same page',
  'ai_glossy1.jpg': 'game day',
  'ai_glossy2.jpg': 'walk home',
  'hub_1.jpg': 'on the fridge',
  'hub_2.jpg': 'the kitchen wall',
  'money_v2.jpg': 'where it all goes',
  'money_v3.jpg': 'where it all goes',
};

/** a few lowercase words, like someone wrote them under a photo */
function scrawl(text: string, max = 22): string {
  const words = text.toLowerCase().replace(/^hook test:\s*/, '').replace(/[“”"‘’.,:;!?]/g, '').split(/\s+/).filter(Boolean);
  let out = '';
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out || text.slice(0, max).toLowerCase();
}
const caption = (p: Pic) => CAPTION[base(p.src)] ?? scrawl(p.name);

/** "Hook test: kinetic captions on Jordan’s first line." → "Kinetic captions" */
function effectName(prompt: string): string {
  const t = prompt.replace(/^hook test:\s*/i, '').split(/\s+on\s+|[.,]/)[0].trim();
  const short = t.length > 22 ? t.slice(0, 22).replace(/\s+\S*$/, '') : t;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

interface Copy {
  pink: string;
  yellow: string;
  arrow: string;
  group: string;
  hook1: string;
  hook2: string;
  handle: string;
  subs: [string, string, string];
}

const COPY: Record<string, Partial<Copy>> = {
  greenlight: {
    pink: 'Open on the backpack. No faces for 5 s.',
    yellow: 'calendar = the villain. every shot.',
    arrow: 'same backpack',
    group: 'The kitchen',
    hook1: 'Independence shouldn’t come with a screen attached',
    hook2: 'Everyone on the same page.',
    subs: ['Fixed costs stay the same every month.', 'Los gastos fijos no cambian de un mes a otro.', 'Os custos fixos não mudam de um mês para o outro.'],
  },
};

function copyFor(s: State, m: Media): Copy {
  const product = sel.library(s, 'product')[0]?.name;
  const ads = m.projects.filter((p) => p.kind === 'ad' || p.kind === 'ugc');
  return {
    pink: `Open on ${product ?? 'the product'}. Faces later.`,
    yellow: 'one idea. every shot.',
    arrow: 'same shot',
    group: 'Opening',
    hook1: ads[0]?.title ?? 'Made for the feed',
    hook2: ads[1]?.title ?? 'Fresh drop, 12s',
    handle: 'Sponsored',
    subs: ['Same story, every language.', 'La misma historia, en cada idioma.', 'A mesma história, em cada idioma.'],
    ...COPY[s.workspaceId],
  };
}

/* ====================================================================================================
   people: the studio and client people on this workspace's projects, never the viewer
   ==================================================================================================== */

const who = (p: Person): Who => ({ name: p.short, bg: p.color, ink: p.ink });

function crowd(s: State): Person[] {
  const me = s.viewer.personId;
  const ids = [...new Set(sel.projects(s).flatMap((p) => p.members))].filter((id) => id !== me && id !== 'claude');
  const people = ids.map((id) => sel.person(s, id)).filter((p) => p.org !== 'unknown' && p.org !== 'guest');
  const clients = people.filter((p) => p.org !== 'studio');
  const studio = people.filter((p) => p.org === 'studio');
  const out: Person[] = [];
  for (let i = 0; i < Math.max(clients.length, studio.length); i++) {
    if (clients[i]) out.push(clients[i]);
    if (studio[i]) out.push(studio[i]);
  }
  return out;
}

/* ====================================================================================================
   the five scenes
   ==================================================================================================== */

type Ctx = { s: State; m: Media; c: ReturnType<typeof chooser>; copy: Copy };

/** Polaroids on a table, two stickies, an arrow someone drew, AVA's grouping and the people working on it. */
function story({ s, m, c, copy }: Ctx): Scene {
  const all = m.everything;
  const A = c.one(named(all, ['creator.jpg']), m.lib('character'), m.posters(isTall), all);
  const B = c.one(named(all, ['ai_collage1.jpg']), m.lib('style'), m.dirPics, all);
  const group = c.take(3, named(all, ['gl_7.jpg', 'ai_hub2.jpg', 'gl_2.jpg']), m.dirPics, m.lib('style'), m.lib('product'), all);
  const F = c.one(named(all, ['teen.jpg']), m.lib('character'), m.posters(), all);
  const R = c.one(named(all, ['hub_2.jpg']), m.lib('product'), m.lib('style'), all);
  const far = c.take(2, named(all, ['clip_canvas.jpg', 'money_v2.jpg']), m.genPics('video'), m.posters(), all);
  const [p0, p1, p2] = crowd(s);

  const els: SceneEl[] = [];
  if (A) els.push({ key: 'a', a: 'l', x: 0.03, y: 0.07, w: 0.29, ar: 1.16, r: -6, m: { x: -0.04, y: -0.04, w: 0.36, r: -7 }, v: { kind: 'polaroid', src: A.src, caption: caption(A) } });
  els.push({ key: 's1', hook: 's1', a: 't', x: 0.2, y: 0.04, w: 0.2, ar: 1, r: -3, m: { x: 0.33, y: 0.05, w: 0.29, r: 3 }, v: { kind: 'sticky', tone: 'pink', text: copy.pink } });
  if (B) els.push({ key: 'b', hook: 'b', a: 't', x: 0.6, y: 0, w: 0.22, ar: 1.16, r: 4, m: { x: 0.66, y: -0.08, w: 0.38, r: 6 }, v: { kind: 'polaroid', src: B.src, caption: caption(B) } });
  els.push({ key: 's2', a: 'l', x: 0.1, y: 0.5, w: 0.17, ar: 1, r: 4, tier: 2, v: { kind: 'sticky', tone: 'yellow', text: copy.yellow } });
  if (group.length >= 2) els.push({ key: 'g', a: 'r', x: 0.02, y: 0.12, w: 0.4, ar: 1.08, tier: 2, v: { kind: 'group', items: group.map((p) => ({ src: p.src, caption: caption(p) })), label: copy.group } });
  if (F) els.push({ key: 'f', a: 'l', x: 0.01, y: 0.72, w: 0.22, ar: 1.16, r: 7, z: 2, v: { kind: 'polaroid', src: F.src, caption: caption(F) } });
  if (R) els.push({ key: 'rr', a: 'r', x: 0.03, y: 0.7, w: 0.2, ar: 1.16, r: -5, z: 2, tier: 2, v: { kind: 'polaroid', src: R.src, caption: caption(R) } });
  if (far[0]) els.push({ key: 'w1', a: 'b', x: 0.3, y: -0.03, w: 0.34, ar: 0.5625, z: 2, v: { kind: 'frame', src: far[0].src, ratio: '16:9', tone: 'plain' } });
  if (far[1]) els.push({ key: 'w2', a: 'b', x: 0.58, y: 0.01, w: 0.26, ar: 0.5625, z: 2, tier: 3, v: { kind: 'frame', src: far[1].src, ratio: '16:9', tone: 'plain' } });
  if (p1) els.push({ key: 'c1', a: 't', x: 0.56, y: 0.16, w: 0.2, ar: 0.5, v: { kind: 'cursor', who: who(p1), path: 0 } });
  if (p0) els.push({ key: 'c2', a: 'l', x: 0.2, y: 0.4, w: 0.2, ar: 0.5, v: { kind: 'cursor', who: who(p0), path: 1 } });
  if (p2) els.push({ key: 'c3', a: 'r', x: 0.14, y: 0.62, w: 0.2, ar: 0.5, tier: 2, v: { kind: 'cursor', who: who(p2), path: 2 } });
  return { id: 'story', els, links: B ? [{ from: 's1', to: 'b', kind: 'arrow', label: copy.arrow }] : [] };
}

/** A wall of the workspace's ads, two of them up front as phones, and how they're doing. */
function ad({ m, c, copy }: Ctx): Scene {
  const rank = (p: Project) => (p.approvedVersionId ? 2 : p.reviewVersionId ? 1 : 0);
  const ads = m.projects.filter((p) => (p.kind === 'ad' || p.kind === 'ugc') && isTall(p)).sort((a, b) => rank(b) - rank(a));
  const adPics = ads.map(m.poster).filter((x): x is Pic => !!x);
  const one = c.one(adPics, m.lib('character'), m.posters(isTall), m.studioRef);
  const two = c.one(adPics, m.posters(isTall), m.lib('character'), m.studioRef);
  const twoProject = ads.find((p) => m.poster(p)?.src === two?.src);
  const twoCut = twoProject ? m.cut(twoProject) : undefined;
  // tall work first: the wall should read as a feed of ads
  const wallPics = [...m.posters(isTall), ...m.genPics('video'), ...m.lib('style'), ...m.dirPics, ...m.lib('character'), ...m.studioRef];
  const uniq = [...new Set(wallPics.map((p) => p.src))].slice(0, 18);
  const wall = uniq.length ? Array.from({ length: 40 }, (_, i) => uniq[(i * 7) % uniq.length]) : [];

  const els: SceneEl[] = [];
  if (wall.length) els.push({ key: 'wall', a: 'fill', x: 0, y: 0, w: 1, ar: 1, z: 2, v: { kind: 'wall', srcs: wall } });
  if (one) els.push({ key: 'p1', a: 'l', x: 0.06, y: 0.1, w: 0.27, ar: 1.78, r: -8, m: { x: -0.04, y: -0.14, w: 0.34, r: -8 }, v: { kind: 'phone', src: one.src, handle: copy.handle, caption: copy.hook1, cta: 'Shop now' } });
  if (two) els.push({ key: 'p2', a: 'r', x: 0.07, y: 0.05, w: 0.27, ar: 1.78, r: 7, m: { x: 0.7, y: -0.18, w: 0.34, r: 7 }, v: { kind: 'phone', src: two.src, handle: copy.handle, caption: copy.hook2, meta: twoCut ? fmtTime(twoCut.duration) : undefined } });
  els.push({ key: 'm1', a: 'l', x: 0.03, y: 0.66, w: 0.25, ar: 0.4, lift: true, m: { x: 0.33, y: 0.1, w: 0.36 }, v: { kind: 'metric', value: '41%', label: 'Hook rate', spark: [4, 6, 5, 8, 7, 10, 9, 13] } });
  els.push({ key: 'm2', a: 'r', x: 0.04, y: 0.6, w: 0.23, ar: 0.4, lift: true, tier: 2, v: { kind: 'metric', value: '4.2×', label: 'ROAS', spark: [3, 4, 4, 6, 5, 7, 9, 10] } });
  return { id: 'ad', els, links: [] };
}

/** The concept's directions as boards, and the client's reaction on one of them. */
function pitch({ s, m, c }: Ctx): Scene {
  const me = s.viewer.personId;
  const undecided = (p: Project) => !sel.directions(s, p.id).some((d) => d.status === 'chosen');
  const concepts = m.projects.filter((p) => sel.directions(s, p.id).length >= 2).sort((a, b) => Number(undecided(b)) - Number(undecided(a)));
  const dirs = concepts[0] ? sel.directions(s, concepts[0].id).filter((d) => d.images[0]).slice(0, 4) : [];
  type Board = { src: string; code: string; title: string; chosen?: boolean; likes: string[] };
  let boards: Board[] = dirs.map((d) => ({ src: d.images[0], code: d.code, title: d.title, chosen: d.status === 'chosen', likes: d.likes }));
  if (boards.length < 2) {
    const styles = sel.library(s, 'style').filter((i) => i.images[0]);
    boards = styles.length >= 2
      ? styles.slice(0, 4).map((i, n) => ({ src: i.images[0], code: `V${n + 1}`, title: i.name, likes: [] }))
      : c.take(4, m.everything).map((p, n) => ({ src: p.src, code: `V${n + 1}`, title: scrawl(p.name, 18), likes: [] }));
  }
  const likedAt = boards.findIndex((b) => b.likes.some((id) => id !== me));
  const liker = likedAt >= 0 ? sel.person(s, boards[likedAt].likes.find((id) => id !== me)!) : undefined;

  const PLACES: Place[] = [
    { a: 'l', x: 0.04, y: 0.07, w: 0.27, ar: 1.45, r: -4, m: { x: -0.04, y: -0.06, w: 0.38, r: -5 } },
    { a: 'r', x: 0.05, y: 0.12, w: 0.26, ar: 1.45, r: 5, m: { x: 0.66, y: -0.1, w: 0.38, r: 4 } },
    { a: 'l', x: 0.12, y: 0.6, w: 0.2, ar: 1.45, r: 3, z: 1, tier: 2, m: { x: 0.33, y: -0.02, w: 0.32, r: 2 } },
    { a: 'r', x: 0.14, y: 0.62, w: 0.19, ar: 1.45, r: -4, z: 2, tier: 3 },
  ];
  const els: SceneEl[] = boards.slice(0, 4).map((b, i) => ({
    key: `d${i}`,
    ...PLACES[i],
    v: {
      kind: 'board', src: b.src, code: b.code, title: b.title, chosen: b.chosen,
      like: i === likedAt && liker ? `${liker.short} likes ${b.code}` : undefined,
      cursor: i === likedAt && liker ? who(liker) : undefined,
    },
  }));
  return { id: 'pitch', els, links: [] };
}

/** The approved cut with a Winner tag, and three variants of it, threaded back to it. */
function remix({ s, m, c }: Ctx): Scene {
  const approved = m.projects.filter((p) => sel.status(s, p) === 'approved');
  const winnerP = approved.find(isTall) ?? approved[0] ?? m.projects.find((p) => p.reviewVersionId) ?? m.projects.find((p) => p.versionIds.length) ?? m.projects[0];
  const v = winnerP ? sel.version(s, winnerP.approvedVersionId) ?? m.cut(winnerP) : undefined;
  const winSrc = v?.poster || winnerP?.poster;
  const W = winSrc ? c.one([{ src: winSrc, name: winnerP!.title }]) : undefined;
  const gens = m.genPics('video');
  const variants = c.take(3, named(gens, ['kinetic_captions.jpg', 'photo_collage.jpg', 'headline_match_ugc.jpg']), winnerP ? m.genPics('video', winnerP.id) : [], gens, m.posters(isTall), m.lib('character'), m.studioRef);
  const isGen = (p: Pic) => gens.some((g) => g.src === p.src);
  const far = c.one(m.posters(), m.lib('style'), m.everything);

  const VP: Place[] = [
    { a: 't', x: 0.56, y: 0.02, w: 0.15, ar: 1.78, r: 6, m: { x: 0.37, y: -0.06, w: 0.27, r: 5 } },
    { a: 'r', x: 0.08, y: 0.07, w: 0.18, ar: 1.78, r: -5, m: { x: 0.7, y: -0.12, w: 0.3, r: -6 } },
    { a: 'r', x: 0.02, y: 0.5, w: 0.17, ar: 1.78, r: 4, z: 1, tier: 2 },
  ];
  const els: SceneEl[] = [];
  if (W) els.push({ key: 'win', hook: 'win', a: 'l', x: 0.05, y: 0.08, w: 0.28, ar: 1.78, r: -3, m: { x: -0.03, y: -0.12, w: 0.34, r: -4 }, v: { kind: 'frame', src: W.src, ratio: '9:16', tone: 'winner', tag: 'Winner', meta: v ? `v${v.n} approved` : undefined } });
  variants.forEach((p, i) => {
    const letter = 'ABC'[i];
    els.push({ key: `v${i}`, hook: `v${i}`, ...VP[i], v: { kind: 'frame', src: p.src, ratio: '9:16', tone: 'variant', label: isGen(p) ? `${letter} · ${effectName(p.name)}` : `${letter} · ${scrawl(p.name, 16)}` } });
  });
  if (far) els.push({ key: 'far', a: 'b', x: 0.22, y: -0.05, w: 0.3, ar: 0.5625, z: 2, tier: 3, v: { kind: 'frame', src: far.src, ratio: '16:9', tone: 'plain' } });
  return { id: 'remix', els, links: W ? variants.map((_, i) => ({ from: 'win', to: `v${i}`, kind: 'thread' as const })) : [] };
}

/** One cut, three languages: the frame stacked with its subtitles, and the voice that dubs it. */
function localize({ s, m, c, copy }: Ctx): Scene {
  const p = m.projects.find((x) => x.reviewVersionId || x.approvedVersionId) ?? m.projects.find((x) => x.versionIds.length) ?? m.projects[0];
  const src = (p && (m.cut(p)?.poster || p.poster)) || m.studioRef[0]?.src;
  const voice = sel.library(s, 'voice')[0];
  const far = src ? c.take(2, [{ src, name: '' }], m.posters(isTall), m.everything).slice(1) : [];
  const els: SceneEl[] = [];
  if (src) {
    els.push({
      key: 'subs', a: 'l', x: 0.03, y: 0.06, w: 0.3, ar: 1.75, r: -3, m: { x: -0.04, y: -0.26, w: 0.44, r: -3 },
      v: { kind: 'subs', src, lines: [{ lang: 'PT', text: copy.subs[2] }, { lang: 'ES', text: copy.subs[1] }, { lang: 'EN', text: copy.subs[0] }] },
    });
  }
  if (voice) els.push({ key: 'voice', a: 'r', x: 0.05, y: 0.14, w: 0.3, ar: 0.62, r: 3, m: { x: 0.52, y: 0.05, w: 0.46, r: 2 }, v: { kind: 'voice', name: voice.name, detail: 'Dubbing ES · PT', langs: ['EN', 'ES', 'PT'] } });
  if (far[0]) els.push({ key: 'f1', a: 'r', x: 0.06, y: 0.56, w: 0.2, ar: 1.78, r: -4, z: 2, tier: 2, v: { kind: 'frame', src: far[0].src, ratio: '9:16', tone: 'plain' } });
  if (src) els.push({ key: 'f2', a: 'b', x: 0.36, y: -0.04, w: 0.3, ar: 0.5625, z: 2, tier: 3, v: { kind: 'frame', src, ratio: '16:9', tone: 'plain' } });
  return { id: 'localize', els, links: [] };
}

const BUILD: Record<IntentId, (ctx: Ctx) => Scene> = { story, ad, pitch, remix, localize };

export function buildScene(s: State, id: IntentId): Scene {
  const m = workspaceMedia(s);
  return BUILD[id]({ s, m, c: chooser(), copy: copyFor(s, m) });
}

/** Every picture a scene shows; narrow = only what the narrow composition shows. Used to warm the next scene. */
export function sceneSources(scene: Scene, narrow: boolean): string[] {
  const out = new Set<string>();
  scene.els.forEach((e) => {
    if (narrow && !e.m) return;
    const v = e.v;
    if ('src' in v && v.src) out.add(v.src);
    if (v.kind === 'group') v.items.forEach((i) => out.add(i.src));
    if (v.kind === 'wall') v.srcs.slice(0, 18).forEach((x) => out.add(x));
  });
  return [...out];
}
