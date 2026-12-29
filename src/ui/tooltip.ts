/* One tooltip for the whole product. Anything with a `title` (or a `data-tip`) is named by it, never by the
   browser's own yellow slip: the words, then the key in its own cap ("Split  S" is written with two spaces).

   How it behaves, so every screen feels the same:
   - it waits for the pointer to rest, then the next ones come at once while you travel along a row of buttons;
   - it sits beside what it names without covering it: under the bars at the top, beside the tools of a canvas
     (`data-tip-side` on a toolbar says which side), above everything else, and it never leaves the window;
   - a press, a key, a scroll or the thing going away takes it down; touch never sees it; the keyboard does;
   - words already readable in full on the control are not repeated.

   The `title` stays in the page for assistive technology. It is only held back while the pointer is on the control. */
import './tooltip.css';

type Side = 'top' | 'bottom' | 'right' | 'left';

const REST = 380;   // ms the pointer rests before the first one
const WARM = 600;   // ms after one closes during which the next needs no rest
const GAP = 8;      // px between the control and the slip
const EDGE = 6;     // px kept from the window's edge
const MODS = '⌘⇧⌥⌃';

let slip: HTMLDivElement | null = null;
let anchor: HTMLElement | null = null;
let took = false;      // the anchor's title is held back (given back on leaving)
let named = false;     // the anchor borrowed its name from the tip while it is held
let byKeys = false;    // the anchor was reached with the keyboard
let shown = false;
let timer = 0;
let pulse = 0;
let warmUntil = 0;
let keyboard = false;  // the last thing the person used
let px = 0;
let py = 0;
let at: DOMRect | null = null;

const find = (t: EventTarget | null): HTMLElement | null => {
  if (!(t instanceof Element)) return null;
  const el = t.closest('[title], [data-tip]');
  return el instanceof HTMLElement && !el.closest('.tip') ? el : null;
};

/** the words and the keys of a tip; null when there is nothing worth saying */
function read(el: HTMLElement): { label: string; keys: string[] } | null {
  const raw = (el.getAttribute('data-tip') ?? '').trim();
  if (!raw) return null;
  const m = /^(.*?)\s{2,}(\S.*)$/.exec(raw);
  const label = (m ? m[1] : raw).trim();
  const combo = m ? m[2].trim() : '';
  if (!combo) {
    // the control already says this, in full view
    const own = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (own && own.toLowerCase() === label.toLowerCase() && !clipped(el)) return null;
  }
  const keys: string[] = [];
  let word = '';
  for (const ch of combo) {
    if (MODS.includes(ch)) { if (word) { keys.push(word); word = ''; } keys.push(ch); }
    else if (ch === ' ') { if (word) { keys.push(word); word = ''; } }
    else word += ch;
  }
  if (word.trim()) keys.push(word.trim());
  return label || keys.length ? { label, keys } : null;
}

const clipped = (el: HTMLElement) => {
  const cut = (n: HTMLElement) => n.scrollWidth > n.clientWidth + 1;
  if (cut(el)) return true;
  for (const n of el.querySelectorAll<HTMLElement>('.ellipsis, [data-clip]')) if (cut(n)) return true;
  return false;
};

function ensure(): HTMLDivElement {
  if (slip && slip.isConnected) return slip;
  slip = document.createElement('div');
  slip.className = 'tip';
  slip.setAttribute('role', 'tooltip');
  slip.setAttribute('aria-hidden', 'true');
  document.body.appendChild(slip);
  return slip;
}

function place(el: HTMLElement, tip: HTMLDivElement) {
  const r = el.getBoundingClientRect();
  at = r;
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const hint = el.closest<HTMLElement>('[data-tip-side]')?.dataset.tipSide as Side | undefined;
  let side: Side = hint ?? (r.top < 76 ? 'bottom' : 'top');
  // something large (a card, a whole row) is named where the pointer is, not at its far middle
  const large = !byKeys && !hint && (r.width > 300 || r.height > 120);
  let x: number;
  let y: number;
  if (large) {
    side = py + 22 + h > vh - EDGE ? 'top' : 'bottom';
    x = px - w / 2;
    y = side === 'bottom' ? py + 22 : py - 14 - h;
  } else {
    if (side === 'top' && r.top - GAP - h < EDGE) side = 'bottom';
    else if (side === 'bottom' && r.bottom + GAP + h > vh - EDGE) side = 'top';
    else if (side === 'right' && r.right + GAP + w > vw - EDGE) side = 'left';
    else if (side === 'left' && r.left - GAP - w < EDGE) side = 'right';
    if (side === 'top' || side === 'bottom') {
      x = r.left + r.width / 2 - w / 2;
      y = side === 'top' ? r.top - GAP - h : r.bottom + GAP;
    } else {
      x = side === 'right' ? r.right + GAP : r.left - GAP - w;
      y = r.top + r.height / 2 - h / 2;
    }
  }
  x = Math.max(EDGE, Math.min(x, vw - w - EDGE));
  y = Math.max(EDGE, Math.min(y, vh - h - EDGE));
  tip.style.left = `${Math.round(x)}px`;
  tip.style.top = `${Math.round(y)}px`;
  tip.dataset.side = side;
}

function show() {
  timer = 0;
  const el = anchor;
  if (!el || !el.isConnected) return;
  const spec = read(el);
  if (!spec) { hide(); return; }
  const tip = ensure();
  const nodes: Node[] = [];
  if (spec.label) {
    const l = document.createElement('span');
    l.className = 'tip-l';
    l.textContent = spec.label;
    nodes.push(l);
  }
  if (spec.keys.length) {
    const k = document.createElement('span');
    k.className = 'tip-k';
    for (const key of spec.keys) {
      const cap = document.createElement('kbd');
      cap.textContent = key;
      k.appendChild(cap);
    }
    nodes.push(k);
  }
  tip.replaceChildren(...nodes);
  tip.classList.toggle('has-k', spec.keys.length > 0);
  tip.classList.toggle('is-long', spec.label.length > 44);
  const warm = shown || performance.now() < warmUntil;
  tip.classList.toggle('is-warm', warm);
  place(el, tip);
  if (!warm) void tip.offsetWidth; // start the entrance from its resting place on this side
  tip.classList.add('is-on');
  shown = true;
  // the control can move or go away under a still pointer (a panel closing, a list reordering)
  if (!pulse) pulse = window.setInterval(() => {
    const a = anchor;
    if (!a || !a.isConnected || !at) { leave(); return; }
    const r = a.getBoundingClientRect();
    if (Math.abs(r.left - at.left) > 2 || Math.abs(r.top - at.top) > 2 || (r.width === 0 && r.height === 0)) hide();
  }, 240);
}

/** take the slip down; the control stays held, so it does not come back until the pointer has left and returned */
function hide() {
  if (timer) { window.clearTimeout(timer); timer = 0; }
  if (pulse) { window.clearInterval(pulse); pulse = 0; }
  if (!shown) return;
  shown = false;
  warmUntil = performance.now() + WARM;
  slip?.classList.remove('is-on', 'is-warm');
}

const watch = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
  // the app gave the held control a new title (Play became Pause): hold that one back too, and say it
  const el = anchor;
  if (!el) return;
  const t = el.getAttribute('title');
  if (t === null) return;
  el.removeAttribute('title');
  el.setAttribute('data-tip', t);
  took = true;
  if (shown) show();
});

function enter(el: HTMLElement, keys: boolean) {
  anchor = el;
  byKeys = keys;
  const t = el.getAttribute('title');
  if (t !== null) {
    el.removeAttribute('title');
    el.setAttribute('data-tip', t);
    took = true;
  }
  watch?.observe(el, { attributes: true, attributeFilter: ['title'] });
  const spec = read(el);
  if (!spec) return;
  if (spec.label && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && !(el.textContent ?? '').trim()) {
    el.setAttribute('aria-label', spec.label);
    named = true;
  }
  const rest = performance.now() < warmUntil ? 40 : keys ? 160 : REST;
  timer = window.setTimeout(show, rest);
}

function leave() {
  hide();
  const el = anchor;
  anchor = null;
  watch?.disconnect();
  watch?.takeRecords();
  if (el) {
    if (took) {
      const t = el.getAttribute('data-tip');
      if (el.isConnected && t !== null && !el.hasAttribute('title')) el.setAttribute('title', t);
      el.removeAttribute('data-tip');
    }
    if (named) el.removeAttribute('aria-label');
  }
  took = false;
  named = false;
}

let installed = false;

export function installTooltips() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const cap = { capture: true, passive: true } as const;

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    px = e.clientX; py = e.clientY;
    const el = find(e.target);
    if (el === anchor) return;
    leave();
    if (el) enter(el, false);
  }, cap);
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { px = e.clientX; py = e.clientY; } }, cap);
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && !e.relatedTarget) leave(); }, cap);
  document.addEventListener('pointerdown', () => { keyboard = false; hide(); }, cap);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Shift' || e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') return;
    keyboard = true;
    hide();
  }, cap);
  document.addEventListener('focusin', (e) => {
    if (!keyboard) return;
    const el = find(e.target);
    if (!el || el !== e.target || el === anchor) return;
    leave();
    enter(el, true);
  }, cap);
  document.addEventListener('focusout', () => { if (byKeys) leave(); }, cap);
  document.addEventListener('scroll', hide, cap);
  document.addEventListener('wheel', hide, cap);
  document.addEventListener('dragstart', leave, cap);
  window.addEventListener('blur', leave);
  window.addEventListener('resize', hide);
}
