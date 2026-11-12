/* Container transform between two elements, on a FlowTimeline.

   A fixed "shell" starts as the source's box (same place, size, radius, border, background, shadow) and ends as the
   destination's. Inside it, a static copy of the source's content is pinned to the top-left and fades out, and a
   static copy of the destination's content is pinned to the corner it will end in and fades in. Left/width and
   top/height run on separate easings, so the box travels on an arc instead of a straight line.

   The real source hides the instant the shell takes its place, and the real destination stays visibility:hidden
   until the swap instant, when the shell goes. Both swaps are steps on the clock, so they scrub like everything else,
   and both are pixel-identical: the shell's first and last frames are the two elements' own computed styles.

   The copies are "baked": every element carries its computed style inline, so they look right outside the DOM they
   came from and never reflow while the shell changes size. */
import type { FlowTimeline } from './timeline';
import { EASE } from './timing';

export interface Rect { x: number; y: number; w: number; h: number }

export const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

const px = (n: number) => `${Math.round(n * 1000) / 1000}px`;

/* ====================================================================================================
   baking: a static, self-contained copy of a subtree
   ==================================================================================================== */

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'INPUT', 'NOSCRIPT']);

function inlineStyle(from: Element, to: HTMLElement | SVGElement) {
  const cs = getComputedStyle(from);
  let css = '';
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i];
    css += `${p}:${cs.getPropertyValue(p)};`;
  }
  to.style.cssText = css;
  // a copy never moves on its own, and never takes part in the page
  to.style.setProperty('transition', 'none');
  to.style.setProperty('animation', 'none');
  to.style.setProperty('pointer-events', 'none');
  to.style.setProperty('view-transition-name', 'none');
  // visibility is inherited from whatever holds the copy (a traveler is hidden until its moment); only something the
  // design itself hides stays hidden
  const hiddenByDesign = cs.visibility !== 'visible' && (!from.parentElement || getComputedStyle(from.parentElement).visibility === 'visible');
  if (hiddenByDesign) to.style.setProperty('visibility', 'hidden');
  else to.style.removeProperty('visibility');
}

/** the text of a textarea as plain layout: same box, same type, same wrapping. Each of `ranges` is underlined:
    word by word (<span data-flow-mark="range index">word <i/></span>), so every line is one unbroken box whose
    underline can be swept in with a transform. */
function fillText(el: HTMLElement, text: string, ranges: Array<[number, number]> = []) {
  el.textContent = '';
  let at = 0;
  ranges.forEach(([a, b], n) => {
    if (a < at || b <= a) return;
    if (a > at) el.append(text.slice(at, a));
    (text.slice(a, b).match(/\s*\S+\s*|\s+/g) ?? []).forEach((chunk) => {
      const mark = document.createElement('span');
      mark.setAttribute('data-flow-mark', String(n));
      mark.textContent = chunk;
      mark.append(document.createElement('i'));
      el.append(mark);
    });
    at = b;
  });
  if (at < text.length) el.append(text.slice(at));
  // a trailing newline needs something after it to take a line, as it does in a textarea
  if (text.endsWith('\n')) el.append('\u200b');
}

/** A textarea drawn as a div: what it shows (its value, or its placeholder in the placeholder's colour). */
export function textMirror(ta: HTMLTextAreaElement, o: { ranges?: Array<[number, number]> } = {}): HTMLElement {
  const div = document.createElement('div');
  inlineStyle(ta, div);
  const value = ta.value;
  div.setAttribute('data-flow-text', value ? 'value' : 'placeholder');
  div.style.setProperty('overflow', 'hidden');
  div.style.setProperty('white-space', 'pre-wrap');
  div.style.setProperty('overflow-wrap', 'break-word');
  div.style.setProperty('user-select', 'none');
  div.style.setProperty('resize', 'none');
  div.style.setProperty('cursor', 'default');
  if (value) {
    const inner = document.createElement('div');
    fillText(inner, value, o.ranges);
    if (ta.scrollTop) inner.style.transform = `translateY(${-ta.scrollTop}px)`;
    div.append(inner);
  } else {
    const ph = getComputedStyle(ta, '::placeholder');
    div.style.setProperty('color', ph.color);
    div.style.setProperty('-webkit-text-fill-color', ph.color);
    if (ph.opacity && ph.opacity !== '1') div.style.setProperty('opacity', String(Number(ph.opacity) * Number(getComputedStyle(ta).opacity || 1)));
    fillText(div, ta.placeholder);
  }
  return div;
}

/** A static copy of `node` and everything in it, with computed styles inline. Things that are not displayed are
    left out; a textarea becomes a `textMirror`. Call it while the original looks the way the copy should. */
export function bake(node: Element, o: { ranges?: Array<[number, number]> } = {}): HTMLElement {
  const walk = (src: Element): Element | null => {
    if (SKIP.has(src.tagName)) return null;
    if (getComputedStyle(src).display === 'none') return null;
    if (src instanceof HTMLTextAreaElement) return textMirror(src, o);
    const copy = src.cloneNode(false) as HTMLElement | SVGElement;
    copy.removeAttribute('id');
    copy.removeAttribute('data-flow-dest');
    copy.removeAttribute('data-flow-focus');
    inlineStyle(src, copy);
    src.childNodes.forEach((c) => {
      if (c.nodeType === Node.TEXT_NODE) copy.append(c.cloneNode());
      else if (c.nodeType === Node.ELEMENT_NODE) {
        const k = walk(c as Element);
        if (k) copy.append(k);
      }
    });
    return copy;
  };
  const out = walk(node) as HTMLElement;
  out.setAttribute('aria-hidden', 'true');
  out.setAttribute('inert', '');
  return out;
}

/* ====================================================================================================
   the transform
   ==================================================================================================== */

export type Corner = 'tl' | 'tr' | 'bl' | 'br';

export interface MorphOpts {
  /** when the shell takes the source's place and starts to travel */
  at: number;
  duration: number;
  /** when the real destination shows and the shell goes; default at + duration */
  swapAt?: number;
  /** easing for left + width, and how long they take (default: the whole duration) */
  easeX?: string;
  xDuration?: number;
  /** easing for top + height, and how long they take (default: the whole duration) */
  easeY?: string;
  yDuration?: number;
  /** easing for radius, border, background, shadow */
  easeLook?: string;
  /** the source's content: when it fades, and how soft it gets on the way out */
  srcOut?: { at: number; duration: number; blur?: number };
  /** the destination's content: when it fades in */
  dstIn?: { at: number; duration: number };
  /** the corner the destination's content is pinned to (the corner the shell reaches last). Default 'br'. */
  anchor?: Corner;
  /** 'fade': the source's words fade with the rest of its content. 'ride': they stay readable and move to where the
      destination's text sits, then hand over to it (use when the destination shows the same words). */
  text?: 'fade' | 'ride';
  /** character ranges of the source text to underline (the words that decided the view) */
  ranges?: Array<[number, number]>;
}

export interface MorphHandle {
  shell: HTMLElement;
  /** the baked copies inside the shell */
  src: HTMLElement;
  dst: HTMLElement;
  /** the riding words, when text is 'ride' */
  words: HTMLElement | null;
  from: Rect;
  to: Rect;
  swapAt: number;
  remove(): void;
}

const LOOK = ['borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius', 'backgroundColor', 'boxShadow', 'backdropFilter'] as const;

/** the copy keeps its layout (padding, border widths) but the shell draws the box */
function unbox(el: HTMLElement) {
  const s = el.style;
  s.setProperty('border-color', 'transparent');
  s.setProperty('background', 'none');
  s.setProperty('box-shadow', 'none');
  s.setProperty('backdrop-filter', 'none');
  s.setProperty('-webkit-backdrop-filter', 'none');
  s.setProperty('position', 'absolute');
  s.setProperty('margin', '0');
  s.setProperty('translate', 'none');
  s.setProperty('transform', 'none');
  s.setProperty('inset', 'auto');
  s.removeProperty('visibility');
  s.setProperty('opacity', '1');
  s.setProperty('z-index', 'auto');
}

/** Two box-shadow lists matched by role, so a focus ring never blurs into a drop shadow on the way (a glow):
    rings pair with rings and drops with drops, and a layer with no partner fades where it is, against a transparent
    twin of itself. The first and last frames look exactly like the two lists. */
function pairShadows(a: string, b: string): [string, string] {
  const split = (v: string) => (!v || v === 'none' ? [] : v.split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean));
  const COLOR = /^[a-z-]+\((?:[^()]|\([^()]*\))*\)|^#[0-9a-f]+|^[a-z]+(?=\s)/i;
  const clear = (l: string) => (COLOR.test(l) ? l.replace(COLOR, 'rgba(0, 0, 0, 0)') : `rgba(0, 0, 0, 0) ${l}`);
  const role = (l: string) => {
    const n = (l.replace(COLOR, '').match(/-?[\d.]+px/g) ?? []).map(parseFloat);
    return `${/\binset\b/.test(l) ? 'i' : ''}${n.length >= 3 && n[0] === 0 && n[1] === 0 && n[2] === 0 ? 'r' : 'd'}`;
  };
  const A = split(a);
  const B = split(b);
  const outA: string[] = [];
  const outB: string[] = [];
  ['r', 'ir', 'd', 'id'].forEach((k) => {
    const x = A.filter((l) => role(l) === k);
    const y = B.filter((l) => role(l) === k);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      outA.push(x[i] ?? clear(y[i]));
      outB.push(y[i] ?? clear(x[i]));
    }
  });
  return outA.length ? [outA.join(', '), outB.join(', ')] : [a, b];
}

export function morph(tl: FlowTimeline, layer: HTMLElement, src: HTMLElement, dst: HTMLElement, o: MorphOpts): MorphHandle {
  const from = rectOf(src);
  const to = rectOf(dst);
  const ss = getComputedStyle(src);
  const ds = getComputedStyle(dst);
  const swapAt = o.swapAt ?? o.at + o.duration;
  const anchor = o.anchor ?? 'br';

  /* ---------- the shell ---------- */
  const shell = document.createElement('div');
  shell.className = 'flow-shell';
  shell.setAttribute('data-flow-traveler', 'input');
  const st = shell.style;
  st.left = px(from.x); st.top = px(from.y); st.width = px(from.w); st.height = px(from.h);
  st.borderStyle = 'solid';
  const a: Record<string, string> = {};
  const b: Record<string, string> = {};
  LOOK.forEach((p) => {
    a[p] = ss[p]; b[p] = ds[p];
    (st as unknown as Record<string, string>)[p] = ss[p];
  });
  // Safari's name for it
  st.setProperty('-webkit-backdrop-filter', ss.backdropFilter);

  /* ---------- content ---------- */
  const srcCopy = bake(src, { ranges: o.ranges });
  const dstCopy = bake(dst);
  unbox(srcCopy);
  unbox(dstCopy);
  // copies sit on the shell's border box, so their own (transparent) borders land where the shell's are
  srcCopy.style.left = `-${ss.borderLeftWidth}`;
  srcCopy.style.top = `-${ss.borderTopWidth}`;
  const side = (k: 'Left' | 'Right' | 'Top' | 'Bottom') => `-${ds[`border${k}Width`]}`;
  if (anchor.includes('r')) dstCopy.style.right = side('Right'); else dstCopy.style.left = side('Left');
  if (anchor.includes('b')) dstCopy.style.bottom = side('Bottom'); else dstCopy.style.top = side('Top');
  dstCopy.style.opacity = '0';
  srcCopy.setAttribute('data-flow-copy', 'src');
  dstCopy.setAttribute('data-flow-copy', 'dst');
  shell.append(srcCopy, dstCopy);

  /* ---------- the words that ride (same words in both boxes) ---------- */
  let words: HTMLElement | null = null;
  const srcText = srcCopy.querySelector<HTMLElement>('[data-flow-text="value"]');
  const dstText = dstCopy.querySelector<HTMLElement>('[data-flow-text="value"]');
  const srcTa = src.querySelector('textarea');
  const dstTa = dst.querySelector('textarea');
  if (o.text === 'ride' && srcText && dstText && srcTa && dstTa) {
    const sr = rectOf(srcTa);
    const dr = rectOf(dstTa);
    words = srcText.cloneNode(true) as HTMLElement;
    words.setAttribute('data-flow-copy', 'words');
    const ws = words.style;
    ws.setProperty('position', 'absolute');
    ws.setProperty('margin', '0');
    ws.setProperty('left', px(sr.x - from.x - parseFloat(ss.borderLeftWidth)));
    ws.setProperty('top', px(sr.y - from.y - parseFloat(ss.borderTopWidth)));
    ws.setProperty('transform-origin', '0 0');
    ws.setProperty('flex', 'none');
    srcText.style.setProperty('visibility', 'hidden');
    shell.append(words);
    // from the source's text box to the destination's, both measured from the shell's top-left corner
    const scale = parseFloat(getComputedStyle(dstTa).fontSize) / parseFloat(getComputedStyle(srcTa).fontSize) || 1;
    // the first line's ink starts at the padding edge: line them up there
    const sp = getComputedStyle(srcTa);
    const dp = getComputedStyle(dstTa);
    const dx = (dr.x - to.x + parseFloat(dp.paddingLeft)) - (sr.x - from.x + parseFloat(sp.paddingLeft) * scale);
    const dy = (dr.y - to.y + parseFloat(dp.paddingTop) + (parseFloat(dp.lineHeight) - parseFloat(sp.lineHeight) * scale) / 2) - (sr.y - from.y + parseFloat(sp.paddingTop) * scale);
    const rideEnd = o.dstIn?.at ?? o.at + o.duration * 0.6;
    tl.add(words, { transform: ['translate(0px, 0px) scale(1)', `translate(${px(dx)}, ${px(dy)}) scale(${scale})`] }, { at: o.at, duration: Math.max(1, rideEnd - o.at), easing: o.easeX ?? EASE.TRAVEL });
    // hand over to the destination's own text while the two sit on top of each other
    const hand = o.dstIn ?? { at: o.at + o.duration * 0.6, duration: o.duration * 0.3 };
    tl.add(words, { opacity: [1, 0] }, { at: hand.at + hand.duration * 0.4, duration: hand.duration * 0.6, easing: EASE.SOFT });
  }

  layer.append(shell);

  /* ---------- tracks ---------- */
  // the real source gives way to the shell, the shell gives way to the real destination
  tl.hide(src, o.at);
  tl.between(shell, o.at, swapAt);
  tl.show(dst, swapAt);

  tl.add(shell, { left: [px(from.x), px(to.x)], width: [px(from.w), px(to.w)] }, { at: o.at, duration: o.xDuration ?? o.duration, easing: o.easeX ?? EASE.TRAVEL });
  tl.add(shell, { top: [px(from.y), px(to.y)], height: [px(from.h), px(to.h)] }, { at: o.at, duration: o.yDuration ?? o.duration, easing: o.easeY ?? EASE.FOLLOW });
  const look: PropertyIndexedKeyframes = {};
  LOOK.forEach((p) => { if (a[p] !== b[p]) look[p] = p === 'boxShadow' ? pairShadows(a[p], b[p]) : [a[p], b[p]]; });
  if (Object.keys(look).length) tl.add(shell, look, { at: o.at, duration: o.duration, easing: o.easeLook ?? EASE.SOFT });

  const out = o.srcOut ?? { at: o.at, duration: o.duration * 0.25, blur: 4 };
  tl.add(srcCopy, out.blur ? { opacity: [1, 0], filter: ['blur(0px)', `blur(${out.blur}px)`] } : { opacity: [1, 0] }, { at: out.at, duration: out.duration, easing: EASE.SOFT });
  const inn = o.dstIn ?? { at: o.at + o.duration * 0.6, duration: o.duration * 0.3 };
  tl.add(dstCopy, { opacity: [0, 1] }, { at: inn.at, duration: inn.duration, easing: EASE.SOFT });

  return { shell, src: srcCopy, dst: dstCopy, words, from, to, swapAt, remove: () => shell.remove() };
}
