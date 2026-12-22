/* What each model of the console takes and makes: which frames and references, how long, how sharp, in which shapes,
   and what a second costs. The console reads this table, so a slot or a control is only offered where the chosen
   model has it. H3 Max is as the product's catalog has it; the other three carry the catalog's slots and limits and
   this prototype's prices. */
import type { Aspect } from '@/data/types';
import { MODELS, VOICE_COST, type ConKind } from '../playground/model';

export type RefType = 'image' | 'video' | 'audio';
export type Expansion = 'off' | 'balanced' | 'quality';
export const EXPANSIONS: { value: Expansion; label: string }[] = [{ value: 'off', label: 'Off' }, { value: 'balanced', label: 'Balanced' }, { value: 'quality', label: 'Quality' }];

export type VideoCaps = {
  first: boolean;
  last: boolean;
  /** how many references of each type it follows, and how many in all */
  refs: Record<RefType, number> & { all: number };
  /** it can continue a clip, which then stands alone: no frames, no references */
  extend?: { perSecond: number };
  shapes: Aspect[];
  /** seconds: from and to, or the lengths it makes */
  length: { min: number; max: number } | number[];
  res: { name: string; perSecond: number }[];
  /** it can rewrite the prompt before making */
  expansion: boolean;
  dflt: { length: number; res: string };
};

const ALL_SHAPES: Aspect[] = ['9:16', '3:4', '1:1', '4:3', '16:9', '21:9'];
export const VIDEO_CAPS: Record<string, VideoCaps> = {
  'H3 Max': {
    first: true, last: true, refs: { image: 6, video: 3, audio: 3, all: 12 }, extend: { perSecond: 30 }, shapes: ALL_SHAPES,
    length: { min: 2, max: 15 }, res: [{ name: '480P', perSecond: 7 }, { name: '768P', perSecond: 10 }, { name: '1080P', perSecond: 20 }],
    expansion: true, dflt: { length: 5, res: '768P' },
  },
  'Kling 4.0': {
    first: true, last: true, refs: { image: 10, video: 5, audio: 0, all: 15 }, shapes: ['9:16', '1:1', '16:9'],
    length: [5, 10], res: [{ name: '720P', perSecond: 8 }, { name: '1080P', perSecond: 12 }],
    expansion: false, dflt: { length: 5, res: '720P' },
  },
  'Veo 3.1': {
    first: true, last: true, refs: { image: 0, video: 0, audio: 0, all: 0 }, shapes: ['9:16', '16:9'],
    length: [4, 6, 8], res: [{ name: '720P', perSecond: 16 }, { name: '1080P', perSecond: 24 }],
    expansion: false, dflt: { length: 8, res: '720P' },
  },
  'Seedance 2.5': {
    first: true, last: true, refs: { image: 30, video: 10, audio: 10, all: 50 }, shapes: ALL_SHAPES,
    length: { min: 4, max: 15 }, res: [{ name: '480P', perSecond: 4 }, { name: '720P', perSecond: 6 }, { name: '1080P', perSecond: 9 }],
    expansion: false, dflt: { length: 5, res: '720P' },
  },
};
export const capsOf = (model: string): VideoCaps => VIDEO_CAPS[model] ?? VIDEO_CAPS['H3 Max'];
/** pictures an image model follows */
export const IMAGE_REFS = 16;
export const MAX_TAKES = 4;

export const SHAPE_WORD: Record<Aspect, string> = { '9:16': 'Vertical', '3:4': 'Tall', '4:5': 'Portrait', '1:1': 'Square', '4:3': 'Classic', '16:9': 'Wide', '21:9': 'Cinema' };
const sides = (a: Aspect) => { const [w, h] = a.split(':').map(Number); return w / h; };
/** the shape a model makes that is nearest to the one wanted */
export function shapeFor(caps: VideoCaps, want: Aspect): Aspect {
  if (caps.shapes.includes(want)) return want;
  const r = Math.log(sides(want));
  return [...caps.shapes].sort((a, b) => Math.abs(Math.log(sides(a)) - r) - Math.abs(Math.log(sides(b)) - r))[0];
}
/** a length the model makes, nearest to the one wanted */
export function lengthFor(caps: VideoCaps, want: number): number {
  const l = caps.length;
  if (Array.isArray(l)) return [...l].sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
  return Math.max(l.min, Math.min(l.max, Math.round(want)));
}
export const resFor = (caps: VideoCaps, want: string): string => (caps.res.some((r) => r.name === want) ? want : caps.dflt.res);

export function creditsFor(kind: ConKind, model: string, o: { length: number; res: string; takes: number; extend: boolean }): number {
  if (kind === 'voice') return VOICE_COST * o.takes;
  if (kind === 'image') return (MODELS.image.find((m) => m.name === model) ?? MODELS.image[0]).cost * o.takes;
  const caps = capsOf(model);
  const per = o.extend && caps.extend ? caps.extend.perSecond : (caps.res.find((r) => r.name === o.res) ?? caps.res[0]).perSecond;
  return Math.round(per * o.length) * o.takes;
}

/** what a model follows, said in one line (for a slot it does not have, or a slot's tooltip) */
export function followsLine(caps: VideoCaps): string {
  const parts = [
    caps.refs.image ? `${caps.refs.image} pictures` : '',
    caps.refs.video ? `${caps.refs.video} clips` : '',
    caps.refs.audio ? `${caps.refs.audio} sounds` : '',
  ].filter(Boolean);
  return parts.length ? `Up to ${parts.join(', ')}${parts.length > 1 ? `, ${caps.refs.all} in all` : ''}` : '';
}
