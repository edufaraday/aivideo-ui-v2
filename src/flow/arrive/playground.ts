/* The Playground's arrival (see MOTION.md, "Per view"). Shared code has already put the travelers on the clock:
   input → the console, chip → the Playground tab, the left edge off the screen, and the header. This file is the
   inside of that first one, and what the Playground does once the flow has settled.

   The pill and the console are the same object, so nothing inside the traveling shell is a crossfade of two
   pictures. Every piece is pinned to the corner it belongs to and the shell's own growth does the rest:

     top-left      the words. They are the console's own text (its font, its size, its wrapping), laid out where
                   they will rest and carried back to where the pill had them, so they start as the pill's words
                   glyph for glyph and end as the console's with no hand-over at all.
     bottom-left   the pill's + gives way, in place, to the console's first control (what is being made).
     bottom-right  the pink button never leaves: it is the console's generate button from the first frame, at the
                   pill's size, with AVA's mark in it giving way to the arrow.

   As the shell gets taller the words stay on its top edge and the controls on its bottom edge: the pill's one row
   opens into the console's two. The rest of the controls fade in along that bottom row as it reaches its height.

   The prompt is sent the way the console sends any prompt when the project mounts, undrawn: the first takes come
   up in the grid on the clock (from 760), so the room fills as the console lands. After settle the words leave
   the console, which is empty again with the caret in it. The empty state never shows. */
import { flushSync } from 'react-dom';
import type { ArriveCtx, MorphHandle, Rect } from '../flow';

/* ---------- what the first takes are ---------- */

const PICTURE = /\b(images?|pictures?|photos?|shots?)\b/i;

/** The takes a prompt from the dashboard starts with: stills when the words ask for them, otherwise clips. The
    console opens on these settings (Console.tsx), so its controls say what is about to be made. */
export function firstTakes(prompt: string): { kind: 'image' | 'video'; count: number } {
  return { kind: PICTURE.test(prompt) ? 'image' : 'video', count: 4 };
}

/* ---------- the Playground's own times on the clock (ms; MOTION.md has the table) ---------- */

const P = {
  /** the underlines that explained the decision leave the words */
  marks: { at: 520, duration: 200 },
  /** the words: from where the pill had them to where the console has them (both measured from the shell's top-left) */
  ride: { at: 520, duration: 600 },
  /** lines the console wraps differently: the pill's go early, the console's come once the shell is wide */
  tailOut: { at: 520, duration: 200 },
  tailIn: { at: 820, duration: 240 },
  /** + → the console's first control, concentric the whole way */
  plus: { at: 680, duration: 240 },
  /** the rest of the controls, left to right, then the ones beside the button */
  opts: { at: 820, duration: 240, stagger: 40 },
  side: { at: 880, duration: 240, stagger: 40 },
  /** the pink button: the pill's size → the console's; AVA's mark → the arrow */
  send: { at: 520, duration: 480 },
  spark: { at: 700, duration: 180 },
  arrow: { at: 780, duration: 220 },
  /** the room: toolbar, then its pieces */
  bar: { at: 580, duration: 340 },
  tools: { at: 620, duration: 240, stagger: 30 },
  /** the first takes: pending cards that come up in the wake of the input as it descends (the last is in at 1300) */
  takes: { at: 760, duration: 360, stagger: 60, rise: 10 },
  /** the generate button rests (the prompt is sent) before the real console takes over at 1240 */
  rest: { at: 1000, duration: 240 },
} as const;

/* after settle (real milliseconds, not on the clock) */
const A = {
  /** (only when the prompt could not be sent while the flow was running: then the takes start after it) */
  cards: { duration: 420, stagger: 60, rise: 10 },
  /** the words stay in the console for a beat while the takes start, then lift away */
  words: { delay: 120, duration: 240, lift: 6 },
  /** the console's placeholder (and the caret with it) */
  ready: { delay: 240, duration: 260 },
  /** a prompt of several lines: the console comes back to one line once the words have gone, then the placeholder */
  height: { delay: 320, duration: 280, ready: 480 },
} as const;

const px = (n: number) => `${Math.round(n * 1000) / 1000}px`;
const num = (v: string) => parseFloat(v) || 0;

export function arrive(ctx: ArriveCtx) {
  const { tl, T, E, dash } = ctx;

  // reduced motion and phones crossfade: the takes are already there when the Playground shows
  if (ctx.mode !== 'full') { send(ctx, false); return; }

  // the hero's dot field has no place here: it goes as the grid's room comes
  if (dash.bg) tl.to(dash.bg, { opacity: 0 }, { ...T.dots, easing: E.SOFT });

  // 580–1010: the toolbar, then what is on it, left to right
  const bar = ctx.q('.pg-bar');
  if (bar) {
    tl.from(bar, { opacity: 0 }, { ...P.bar, easing: E.SOFT });
    ctx.stagger([...bar.querySelectorAll<HTMLElement>(':scope > .pg-chips > *, :scope > .pg-tools > *')], { opacity: 0 }, { ...P.tools, easing: E.SOFT });
  }

  // the room the takes fill. Its empty state is never drawn: the takes are started below, in this same task.
  const body = ctx.q('.pg-body');
  if (body) tl.from(body, { opacity: 0 }, { at: T.stage.at + T.stage.stagger, duration: T.stage.fade, easing: E.SOFT });
  const empty = ctx.q('.pg-empty');
  if (empty) tl.step(empty, 'visibility', 'hidden', 'hidden', 0);

  // 520–1240: the inside of the input on its way to being the console
  const h = ctx.travelers.input;
  const con = ctx.dest.input;
  const field = ctx.dest.field;
  if (h && con && field) {
    try { carry(ctx, h, con, field); } catch (e) {
      // nothing shared has been touched yet when it fails: the plain transform stands in
      h.shell.querySelectorAll('[data-flow-pg]').forEach((el) => el.remove());
      console.error('[flow] playground: the plain transform stands in', e);
    }
  }

  /* ---------- the first takes start now, undrawn, and come up on the clock ----------
     The console sends the prompt the way it sends any prompt, while everything is still hidden (everything above
     was measured and copied with the words in the field). Its field is empty from here on, so the real field
     stays undrawn for the whole clock and a copy of the words (the echo) stands over it from the swap; after
     settle the echo lifts away and the placeholder returns. Made once: nothing is sent again after settle. */
  let echo: HTMLElement | null = null;
  let was: Rect | null = null;
  let sent = false;
  if (field && con) {
    was = ctx.rect(field);
    const copy = ctx.bake(field);
    copy.removeAttribute('data-flow-text');
    Object.assign(copy.style, { position: 'absolute', left: '0', top: '0', margin: '0', opacity: '1' });
    echo = document.createElement('div');
    echo.className = 'flow-echo';
    echo.setAttribute('aria-hidden', 'true');
    Object.assign(echo.style, { left: px(was.x), top: px(was.y), width: px(was.w), height: px(was.h) });
    echo.append(copy);

    const cards = submit(ctx);
    sent = cards.length > 0;
    if (sent) {
      // the real field: focusable, never drawn on the clock, and as tall as it was with the words in it (so the
      // console keeps the box the traveler lands on)
      tl.clear(field);
      tl.step(field, 'visibility', 'visible', 'visible', 0);
      tl.step(field, 'opacity', '0', '0', 0);
      if (Math.abs(ctx.rect(field).h - was.h) > 0.5) tl.step(field, 'height', px(was.h), px(was.h), 0);
      // what an empty console shows beside its field waits with the placeholder
      const surprise = con.querySelector<HTMLElement>('.pg-surprise');
      if (surprise) tl.step(surprise, 'opacity', '0', '0', 0);
      ctx.layer.append(echo);
      tl.show(echo, h?.swapAt ?? T.swap);
      // the button has done its work: in the traveler it comes to rest the way the real one now is (an empty
      // console's button is dimmed), so the swap changes nothing
      const rest = parseFloat(getComputedStyle(con.querySelector('.pg-con-row > .pg-go') ?? con).opacity);
      if (h && rest < 1) {
        h.shell.querySelectorAll<HTMLElement>('.pg-go').forEach((g) => tl.add(g, { opacity: [1, rest] }, { ...P.rest, easing: E.SOFT }));
      }
      // 760–1300: the pending takes, one after the other, in the wake of the input (opacity SOFT, the rise ENTER)
      cards.forEach((card, i) => {
        const at = P.takes.at + i * P.takes.stagger;
        tl.from(card, { opacity: 0 }, { at, duration: Math.min(P.takes.duration, T.end - at), easing: E.SOFT });
        tl.from(card, { transform: `translateY(${P.takes.rise}px)` }, { at, duration: Math.min(P.takes.duration, T.end - at), easing: E.ENTER });
      });
    }
  }

  ctx.after(() => {
    // nothing could be sent while the flow ran (no model to make it with a moment ago): the usual way, now
    if (!sent || !echo || !was) { send(ctx, true); return; }
    release(ctx, echo, was);
  });
}

/** The console's own submit (its model, its settings, its announcement). Returns the pending cards it made, in
    order; none when the console kept the prompt (nothing to make it with). */
function submit(ctx: ArriveCtx): HTMLElement[] {
  const form = ctx.dest.input as HTMLFormElement | null;
  const field = ctx.dest.field;
  if (!form?.isConnected || !field?.isConnected || !field.value.trim() || typeof form.requestSubmit !== 'function') return [];
  flushSync(() => form.requestSubmit());
  // what the console changes about itself when it is emptied (its button dims) is done now, not in a transition
  void getComputedStyle(form).opacity;
  form.getAnimations({ subtree: true }).forEach((t) => { if (t instanceof CSSTransition) { try { t.finish(); } catch { /* already gone */ } } });
  const cards = ctx.qa('.pg-grid > .pg-card.pending');
  if (!cards.length || field.value) return [];
  // the cards' own entrance is replaced by one that comes in order
  cards.forEach((card) => card.getAnimations().forEach((a) => { if (a instanceof CSSAnimation) { try { a.finish(); } catch { /* a loop */ } } }));
  return cards;
}

/** After settle, when the takes are already there: the words lift out of the console and it is ready for the next. */
function release(ctx: ArriveCtx, echo: HTMLElement, was: Rect) {
  const field = ctx.dest.field;
  const { E } = ctx;
  if (!field?.isConnected || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { echo.remove(); return; }
  // (the layer it stood in has just gone, in this same task: nothing is drawn in between)
  document.body.append(echo);
  const gone = () => echo.remove();
  echo.animate([{ opacity: 1, transform: 'translateY(0px)' }, { opacity: 0, transform: `translateY(${-A.words.lift}px)` }], {
    delay: A.words.delay, duration: A.words.duration, easing: E.SOFT, fill: 'both',
  }).finished.then(gone, gone);
  window.setTimeout(gone, A.words.delay + A.words.duration + 600);

  const now = ctx.rect(field);
  const tall = Math.abs(now.h - was.h) > 0.5;
  if (tall) field.animate({ height: [px(was.h), px(now.h)] }, { delay: A.height.delay, duration: A.height.duration, easing: E.SOFT, fill: 'backwards' });
  const ready = { delay: tall ? A.height.ready : A.ready.delay, duration: A.ready.duration, easing: E.SOFT, fill: 'backwards' } as const;
  field.animate([{ opacity: 0 }, { opacity: 1 }], ready);
  ctx.q('.pg-surprise')?.animate([{ opacity: 0 }, { opacity: 1 }], { ...ready, delay: ready.delay + 40 });
}

/* ====================================================================================================
   inside the shell
   ==================================================================================================== */

interface Glyph { x: number; y: number; h: number; line: number }
interface Seg { a: number; b: number; s: Glyph; d: Glyph }
type Pin = { left?: number; top?: number; right?: number; bottom?: number };

/** every character's box, measured from `origin`; null for line breaks */
function glyphsOf(box: Element, origin: Rect): (Glyph | null)[] {
  const out: (Glyph | null)[] = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let line = -1;
  let top = -Infinity;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = n.nodeValue ?? '';
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\n') { out.push(null); continue; }
      range.setStart(n, i);
      range.setEnd(n, i + 1);
      const r = range.getClientRects()[0];
      if (!r) { out.push(null); continue; }
      if (r.top > top + 2) { line++; top = r.top; }
      out.push({ x: r.left - origin.x, y: r.top - origin.y, h: r.height, line });
    }
  }
  return out;
}

/** characters a..b of a text mirror's content, with the underlined words still underlined */
function slice(inner: Element, a: number, b: number): DocumentFragment {
  const out = document.createDocumentFragment();
  let at = 0;
  inner.childNodes.forEach((n) => {
    const text = n.textContent ?? '';
    const c0 = at;
    at += text.length;
    const lo = Math.max(a, c0);
    const hi = Math.min(b, at);
    if (hi <= lo) return;
    const part = text.slice(lo - c0, hi - c0).replace(/\n/g, '');
    if (!part) return;
    if (n.nodeType === Node.TEXT_NODE) { out.append(part); return; }
    const mark = (n as Element).cloneNode(false) as HTMLElement;
    mark.textContent = part;
    mark.append(document.createElement('i'));
    out.append(mark);
  });
  return out;
}

/** take a baked copy out of the flow it was copied in and pin it inside the shell */
function pin(el: HTMLElement, at: Pin) {
  const s = el.style;
  s.setProperty('position', 'absolute');
  s.setProperty('margin', '0');
  s.setProperty('inset', 'auto');
  (Object.keys(at) as (keyof Pin)[]).forEach((k) => s.setProperty(k, px(at[k] ?? 0)));
}

function carry(ctx: ArriveCtx, h: MorphHandle, con: HTMLElement, field: HTMLTextAreaElement) {
  const { tl, E, dash } = ctx;
  const rect = ctx.rect;
  const pill = dash.pill;

  /* ---------- measure everything first: nothing is changed until all of it is known ---------- */
  const pr = rect(pill);
  const cr = rect(con);
  const ps = getComputedStyle(pill);
  const cs = getComputedStyle(con);
  // children of the shell are placed on its padding box
  const sb = { l: num(ps.borderLeftWidth), t: num(ps.borderTopWidth), r: num(ps.borderRightWidth), b: num(ps.borderBottomWidth) };
  const db = { l: num(cs.borderLeftWidth), t: num(cs.borderTopWidth), r: num(cs.borderRightWidth), b: num(cs.borderBottomWidth) };
  const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

  const srcText = h.src.querySelector<HTMLElement>('[data-flow-text="value"]');
  const dstText = h.dst.querySelector<HTMLElement>('[data-flow-text="value"]');
  const srcInner = srcText?.firstElementChild;
  const dstInner = dstText?.firstElementChild;
  const bakedRow = h.dst.querySelector<HTMLElement>('.pg-con-row');
  const realRow = con.querySelector<HTMLElement>('.pg-con-row');
  if (!srcText || !dstText || !srcInner || !dstInner || !bakedRow || !realRow) throw new Error('the copies are not what was expected');

  const sv = dash.field.value;
  const dv = field.value;
  const lead = sv.indexOf(dv);
  if (lead < 0 || !dv) throw new Error('the console does not hold the words of the pill');

  // where each character is in the pill and in the console, on the shell's padding box at the start and at the end
  const sBox = rect(dash.field);
  const dBox = rect(field);
  const so = { x: sBox.x - pr.x - sb.l, y: sBox.y - pr.y - sb.t };
  const d0 = { x: dBox.x - cr.x - db.l, y: dBox.y - cr.y - db.t };
  const SG = glyphsOf(srcInner, rect(srcText));
  const DG = glyphsOf(dstInner, rect(dstText));

  // runs of characters that share a line in the pill and a line in the console; each starts on ink
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  let key = '';
  for (let j = 0; j < dv.length; j++) {
    const s = SG[j + lead];
    const d = DG[j];
    if (!s || !d) { cur = null; continue; }
    const k = `${s.line}:${d.line}`;
    if (cur && k === key) { cur.b = j + 1; continue; }
    if (/\s/.test(dv[j])) { cur = null; continue; }
    cur = { a: j, b: j + 1, s, d };
    key = k;
    segs.push(cur);
  }
  segs.forEach((g) => { while (g.b > g.a + 1 && /\s/.test(dv[g.b - 1])) g.b--; });
  if (!segs.length) throw new Error('no words to carry');

  const z = (num(getComputedStyle(dash.field).fontSize) / num(getComputedStyle(field).fontSize)) || 1;
  const srcColor = getComputedStyle(dash.field).color;
  const dstColor = getComputedStyle(field).color;

  /* ---------- the row: the console's own, twice, each pinned to the corner its half belongs to ---------- */
  const rr = rect(realRow);
  const bottom = cr.y + cr.h - rr.y - rr.h - db.b;
  const rowL = bakedRow.cloneNode(true) as HTMLElement;
  const rowR = bakedRow.cloneNode(true) as HTMLElement;
  pin(rowL, { left: rr.x - cr.x - db.l, bottom });
  pin(rowR, { right: cr.x + cr.w - rr.x - rr.w - db.r, bottom });
  [...rowL.children].forEach((c) => { if (!c.classList.contains('pg-con-opts')) (c as HTMLElement).style.setProperty('visibility', 'hidden'); });
  rowR.querySelector<HTMLElement>(':scope > .pg-con-opts')?.style.setProperty('visibility', 'hidden');

  const opts = [...rowL.querySelectorAll<HTMLElement>(':scope > .pg-con-opts > *')];
  const first = opts[0] ?? null;
  const kindIcon = first?.querySelector<SVGElement>(':scope > .ic:not(.pg-opt-c)') ?? null;
  const realKindIcon = con.querySelector('.pg-con-opts > :first-child > .ic:not(.pg-opt-c)');
  const go = rowR.querySelector<HTMLElement>(':scope > .pg-go');
  const realGo = con.querySelector('.pg-con-row > .pg-go');

  /* ---------- + : pinned to the bottom-left, it becomes the console's first control where it stands ---------- */
  const realPlus = pill.querySelector('.hm-plus');
  const realPlusIcon = realPlus?.querySelector('.ic') ?? null;
  const bakedPlus = h.src.querySelector<HTMLElement>('.hm-plus');
  let plus: HTMLElement | null = null;
  let plusTo = '';
  let kindFrom = '';
  if (realPlus && realPlusIcon && bakedPlus && kindIcon && realKindIcon) {
    const pl = rect(realPlus);
    const pi = rect(realPlusIcon);
    const ki = rect(realKindIcon);
    plus = bakedPlus.cloneNode(true) as HTMLElement;
    pin(plus, { left: pl.x - pr.x - sb.l, bottom: pr.y + pr.h - pl.y - pl.h - sb.b });
    plus.style.removeProperty('visibility');
    // both icons measured from the bottom-left corner: the + drifts onto the other's centre and takes its size
    const dx = (mid(ki).x - cr.x) - (mid(pi).x - pr.x);
    const dy = (mid(ki).y - cr.y - cr.h) - (mid(pi).y - pr.y - pr.h);
    const k = ki.w / pi.w || 1;
    plusTo = `translate(${px(dx)}, ${px(dy)}) scale(${k})`;
    kindFrom = `translate(${px(-dx)}, ${px(-dy)}) scale(${1 / k})`;
  }

  /* ---------- the pink button: the console's, from the first frame, at the pill's size and place ---------- */
  const realSend = pill.querySelector('.hm-send');
  const bakedSend = h.src.querySelector<HTMLElement>('.hm-send');
  const bakedSpark = bakedSend?.querySelector<HTMLElement>('.hm-send-spark') ?? null;
  let goFrom = '';
  let spark: HTMLElement | null = null;
  let sparkScale = 1;
  if (realSend && bakedSend && go && realGo) {
    const sr = rect(realSend);
    const gr = rect(realGo);
    const k = sr.w / gr.w || 1;
    const dx = (sr.x + sr.w - pr.x - pr.w) - (gr.x + gr.w - cr.x - cr.w);
    const dy = (sr.y + sr.h - pr.y - pr.h) - (gr.y + gr.h - cr.y - cr.h);
    goFrom = `translate(${px(dx)}, ${px(dy)}) scale(${k})`;
    sparkScale = 1 / k;
    go.style.setProperty('transform-origin', '100% 100%');
    if (getComputedStyle(realGo).position === 'static') go.style.setProperty('position', 'relative');
    if (bakedSpark) {
      spark = bakedSpark.cloneNode(true) as HTMLElement;
      pin(spark, {});
      spark.style.setProperty('left', '50%');
      spark.style.setProperty('top', '50%');
      spark.style.setProperty('translate', '-50% -50%');
      spark.style.setProperty('opacity', '1');
      go.append(spark);
    }
  }

  /* ---------- the words ---------- */
  const text = document.createElement('div');
  text.setAttribute('data-flow-copy', 'words');
  text.setAttribute('data-flow-pg', '');
  Object.assign(text.style, { position: 'absolute', left: '0', top: '0', width: '0', height: '0' });
  // one line of the console's text, as a box of its own
  const lineOf = (content: Node | string): HTMLElement => {
    const el = dstText.cloneNode(false) as HTMLElement;
    el.removeAttribute('data-flow-text');
    const s = el.style;
    pin(el, { left: 0, top: 0 });
    ['padding', 'min-width', 'min-height'].forEach((p) => s.setProperty(p, '0'));
    ['max-width', 'max-height'].forEach((p) => s.setProperty(p, 'none'));
    s.setProperty('width', 'max-content');
    s.setProperty('height', 'auto');
    s.setProperty('flex', 'none');
    s.setProperty('overflow', 'visible');
    s.setProperty('white-space', 'pre');
    s.setProperty('transform-origin', '0 0');
    s.setProperty('opacity', '1');
    s.removeProperty('visibility');
    el.append(content);
    text.append(el);
    return el;
  };

  // the first one tells where the ink sits in such a box
  h.shell.append(text);
  const probe = lineOf(dv.slice(segs[0].a, segs[0].b));
  const probeInk = glyphsOf(probe, rect(probe))[0];
  probe.remove();
  if (!probeInk) throw new Error('the words cannot be measured');
  const off = { x: probeInk.x, y: probeInk.y };

  const sAt = (g: Seg) => ({ x: so.x + g.s.x, y: so.y + g.s.y });
  const dAt = (g: Seg) => ({ x: d0.x + g.d.x, y: d0.y + g.d.y });
  /** from where it rests to where the pill had it: a box whose ink rests at `d` shows it at `s`, `z` times the size */
  const back = (s: { x: number; y: number }, d: { x: number; y: number }) => ({ x: s.x - d.x + (1 - z) * off.x, y: s.y - d.y + (1 - z) * off.y });
  const tf = (t: { x: number; y: number }) => `translate(${px(t.x)}, ${px(t.y)}) scale(${z})`;

  // the block: the pill's text as a whole, lined up on the console's first character
  const O0 = { x: dAt(segs[0]).x - off.x, y: dAt(segs[0]).y - off.y };
  const t0 = back(sAt(segs[0]), dAt(segs[0]));
  const sH = sBox.h;
  const dH = dBox.h;
  const shows = (g: Glyph, H: number) => g.y + g.h > 0.5 && g.y < H - 0.5;
  const whole = (g: Glyph, H: number) => g.y > -0.5 && g.y + g.h < H + 0.5;
  let clipped = false;

  segs.forEach((g) => {
    const s = sAt(g);
    const d = dAt(g);
    const O = { x: d.x - off.x, y: d.y - off.y };
    const own = back(s, d);
    const block = { x: t0.x + (z - 1) * (O.x - O0.x), y: t0.y + (z - 1) * (O.y - O0.y) };
    // drawn in the pill / in the console (a long prompt scrolls in both, and a line can be cut by the field's edge)
    const inS = shows(g.s, sH);
    const inD = shows(g.d, dH);
    if (!whole(g.s, sH) || !whole(g.d, dH)) clipped = true;
    const same = Math.abs(own.x - block.x) <= 3 && Math.abs(own.y - block.y) <= 3;

    if (inS && inD && same) {
      // the same glyphs in the same place: one object the whole way
      const el = lineOf(slice(srcInner, g.a + lead, g.b + lead));
      el.style.setProperty('left', px(O.x));
      el.style.setProperty('top', px(O.y));
      tl.from(el, srcColor === dstColor ? { transform: tf(own) } : { transform: tf(own), color: srcColor }, { ...P.ride, easing: E.SOFT });
      return;
    }
    if (inS) {
      // the pill's version of a line the console breaks elsewhere: it travels with the block and is gone early
      const el = lineOf(slice(srcInner, g.a + lead, g.b + lead));
      const OL = { x: O0.x + (s.x - O0.x - t0.x) / z - off.x, y: O0.y + (s.y - O0.y - t0.y) / z - off.y };
      el.style.setProperty('left', px(OL.x));
      el.style.setProperty('top', px(OL.y));
      tl.add(el, { transform: [tf({ x: t0.x + (z - 1) * (OL.x - O0.x), y: t0.y + (z - 1) * (OL.y - O0.y) }), 'translate(0px, 0px) scale(1)'] }, { ...P.ride, easing: E.SOFT });
      tl.add(el, { opacity: [1, 0] }, { ...P.tailOut, easing: E.SOFT });
    }
    if (inD) {
      // the console's version: in only after the pill's has gone, in its own place in the block (so it keeps its
      // distance to the line that rode in while that line settles its last pixels)
      const el = lineOf(dv.slice(g.a, g.b));
      el.style.setProperty('left', px(O.x));
      el.style.setProperty('top', px(O.y));
      tl.add(el, { transform: [tf(block), 'translate(0px, 0px) scale(1)'] }, { ...P.ride, easing: E.SOFT });
      tl.from(el, { opacity: 0 }, { ...P.tailIn, easing: E.SOFT });
    }
  });

  // a prompt long enough to scroll: the words show only inside the field, as it goes from the pill's to the console's
  if (clipped) {
    const W = Math.max(pr.w, cr.w);
    const H = Math.max(pr.h, cr.h);
    text.style.width = px(W);
    text.style.height = px(H);
    const inset = (o: { x: number; y: number }, w: number, hh: number) => `inset(${px(o.y)} ${px(W - o.x - w)} ${px(H - o.y - hh)} ${px(o.x)})`;
    tl.add(text, { clipPath: [inset(so, sBox.w, sH), inset(d0, dBox.w, dH)] }, { ...P.ride, easing: E.SOFT });
  }

  // 520–720: the underlines have said what they had to
  text.querySelectorAll('[data-flow-mark] > i').forEach((i) => tl.to(i, { opacity: 0 }, { ...P.marks, easing: E.SOFT }));

  /* ---------- everything is known: the shared copies give way to the pieces ---------- */
  // the pill's copy keeps whatever else it holds (references, tools) and fades with it; these three are ours now
  if (plus) bakedPlus?.style.setProperty('visibility', 'hidden');
  if (goFrom) bakedSend?.style.setProperty('visibility', 'hidden');
  if (h.words) { tl.clear(h.words); h.words.style.setProperty('display', 'none'); }
  tl.clear(h.dst);
  h.dst.style.setProperty('display', 'none');
  if (!goFrom) rowR.querySelector<HTMLElement>(':scope > .pg-go')?.style.setProperty('visibility', 'hidden');
  h.shell.insertBefore(rowR, text);
  h.shell.insertBefore(rowL, text);
  if (plus) h.shell.insertBefore(plus, text);

  /* ---------- tracks ---------- */
  // + → what is being made: two icons on one centre, one size, trading places
  if (plus && kindIcon) {
    tl.add(plus, { opacity: [1, 0], transform: ['translate(0px, 0px) scale(1)', plusTo] }, { ...P.plus, easing: E.SOFT });
    tl.from(kindIcon, { opacity: 0, transform: kindFrom }, { ...P.plus, easing: E.SOFT });
  } else if (kindIcon) {
    tl.from(kindIcon, { opacity: 0 }, { ...P.opts, easing: E.SOFT });
  }
  // its label, then the other controls outward from it, as the row reaches its height
  if (first) [...first.children].filter((c) => c !== kindIcon).forEach((c) => tl.from(c, { opacity: 0 }, { ...P.opts, easing: E.SOFT }));
  ctx.stagger(opts.slice(1), { opacity: 0 }, { at: P.opts.at + P.opts.stagger, duration: P.opts.duration, stagger: P.opts.stagger, easing: E.SOFT });
  // beside the button: nearest first
  const side = [...rowR.children].filter((c) => c !== go && !c.classList.contains('pg-con-opts')).reverse();
  ctx.stagger(side, { opacity: 0 }, { ...P.side, easing: E.SOFT });

  // the button
  if (go && goFrom) {
    const bg = bakedSend?.style.backgroundColor;
    tl.from(go, bg && bg !== go.style.backgroundColor ? { transform: goFrom, backgroundColor: bg } : { transform: goFrom }, { ...P.send, easing: E.SOFT });
    const arrow = go.querySelector<SVGElement>(':scope > .ic');
    if (spark) {
      tl.add(spark, { opacity: [1, 0], transform: [`scale(${sparkScale})`, `scale(${sparkScale * 0.6})`] }, { ...P.spark, easing: E.EXIT });
      if (arrow) tl.from(arrow, { opacity: 0, transform: 'scale(.6)' }, { ...P.arrow, easing: E.ENTER });
    }
  }
}

/* ====================================================================================================
   after settle: the console sends the prompt
   ==================================================================================================== */

/** The simple variants (and the fallback when nothing could be sent on the clock): the prompt goes the way any
    prompt goes from the console. With `motion`, the takes fade up one after the other and the words lift out. */
function send(ctx: ArriveCtx, motion: boolean) {
  const form = ctx.dest.input as HTMLFormElement | null;
  const field = ctx.dest.field;
  if (!form?.isConnected || !field?.isConnected || !field.value.trim() || typeof form.requestSubmit !== 'function') return;
  const { E } = ctx;
  const move = motion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // the words as they are now, to stay a beat longer than the field keeps them
  const was = ctx.rect(field);
  let echo: HTMLElement | null = null;
  if (move) {
    const copy = ctx.bake(field);
    copy.removeAttribute('data-flow-text');
    Object.assign(copy.style, { position: 'absolute', left: '0', top: '0', margin: '0' });
    echo = document.createElement('div');
    echo.className = 'flow-echo';
    echo.setAttribute('aria-hidden', 'true');
    Object.assign(echo.style, { left: px(was.x), top: px(was.y), width: px(was.w), height: px(was.h) });
    echo.append(copy);
  }

  flushSync(() => form.requestSubmit());

  const cards = ctx.qa('.pg-grid > .pg-card.pending');
  // the console kept the prompt (nothing to make it with): it stays as it is, and so does the room
  if (!cards.length || field.value) return;

  // the cards' own entrance is replaced by one that comes in order
  cards.forEach((card) => card.getAnimations().forEach((a) => { if (a instanceof CSSAnimation) a.finish(); }));
  if (!move || !echo) return;

  cards.forEach((card, i) => {
    card.animate([{ opacity: 0, transform: `translateY(${A.cards.rise}px)` }, { opacity: 1, transform: 'translateY(0px)' }], {
      delay: i * A.cards.stagger, duration: A.cards.duration, easing: E.ENTER, fill: 'backwards',
    });
  });

  // the words lift out of the console as the takes that carry them arrive…
  document.body.append(echo);
  const gone = () => echo?.remove();
  echo.animate([{ opacity: 1, transform: 'translateY(0px)' }, { opacity: 0, transform: `translateY(${-A.words.lift}px)` }], {
    delay: A.words.delay, duration: A.words.duration, easing: E.EXIT, fill: 'both',
  }).finished.then(gone, gone);
  window.setTimeout(gone, A.words.delay + A.words.duration + 600);

  // …and the console is ready for the next: its placeholder (and the caret) come back, at one line's height
  const now = ctx.rect(field);
  const tall = Math.abs(now.h - was.h) > 0.5;
  if (tall) field.animate({ height: [px(was.h), px(now.h)] }, { delay: A.height.delay, duration: A.height.duration, easing: E.SOFT, fill: 'backwards' });
  const ready = { delay: tall ? A.height.ready : A.ready.delay, duration: A.ready.duration, easing: E.SOFT, fill: 'backwards' } as const;
  field.animate([{ opacity: 0 }, { opacity: 1 }], ready);
  ctx.q('.pg-surprise')?.animate([{ opacity: 0 }, { opacity: 1 }], { ...ready, delay: ready.delay + 40 });
}
