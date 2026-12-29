/* Editing one line of text in a contentEditable: what the caret is doing, and keeping the markup to what a brief
   needs (bold, italic, underline, strikethrough, code, links). */

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Whatever the browser put in the line → text with <b>, <i>, <u>, <s>, <code> and <a> only. */
export function clean(html: string): string {
  if (!/[<& ]/.test(html)) return html;
  const t = document.createElement('template');
  t.innerHTML = html;
  const walk = (node: Node): string => {
    if (node.nodeType === 3) return esc(node.textContent ?? '');
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement;
    const inner = [...el.childNodes].map(walk).join('');
    const tag = el.tagName;
    const style = el.getAttribute('style') ?? '';
    if (tag === 'BR') return '';
    if (tag === 'B' || tag === 'STRONG' || /font-weight:\s*(bold|[6-9]00)/.test(style)) return inner ? `<b>${inner}</b>` : '';
    if (tag === 'I' || tag === 'EM' || /font-style:\s*italic/.test(style)) return inner ? `<i>${inner}</i>` : '';
    if (tag === 'U' || /text-decoration[^;]*underline/.test(style)) return inner ? `<u>${inner}</u>` : '';
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || /text-decoration[^;]*line-through/.test(style)) return inner ? `<s>${inner}</s>` : '';
    if (tag === 'CODE') return inner ? `<code>${inner}</code>` : '';
    if (tag === 'A') {
      const href = el.getAttribute('href') ?? '';
      return /^(https?:|mailto:|\/)/.test(href) && inner ? `<a href="${href.replace(/"/g, '&quot;')}">${inner}</a>` : inner;
    }
    return inner;
  };
  return [...t.content.childNodes].map(walk).join('').replace(/ /g, ' ');
}

export interface Caret { off: number; len: number; collapsed: boolean; first: boolean; last: boolean }

/** Where the caret is in a line: characters before it, and whether it sits on the first or the last row. */
export function caretAt(el: HTMLElement): Caret {
  const len = (el.textContent ?? '').length;
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return { off: 0, len, collapsed: false, first: true, last: true };
  const r = sel.getRangeAt(0);
  const pre = r.cloneRange();
  pre.selectNodeContents(el);
  pre.setEnd(r.startContainer, r.startOffset);
  const off = pre.toString().length;
  const box = el.getBoundingClientRect();
  const cr = r.getClientRects()[0] ?? r.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  const known = !!cr && cr.height > 0;
  return {
    off, len, collapsed: sel.isCollapsed,
    first: !known || cr.top - box.top < lh * 0.8,
    last: !known || box.bottom - cr.bottom < lh * 0.8,
  };
}

/** Put the caret at a character offset, or at the end. */
export function setCaret(el: HTMLElement, at: number | 'end') {
  el.focus({ preventScroll: false });
  const sel = window.getSelection();
  if (!sel) return;
  const r = document.createRange();
  if (at === 'end') { r.selectNodeContents(el); r.collapse(false); }
  else {
    let left = at;
    let placed = false;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n = walker.nextNode();
    while (n) {
      const l = (n.textContent ?? '').length;
      if (left <= l) { r.setStart(n, left); r.collapse(true); placed = true; break; }
      left -= l;
      n = walker.nextNode();
    }
    if (!placed) { r.selectNodeContents(el); r.collapse(at === 0); }
  }
  sel.removeAllRanges();
  sel.addRange(r);
}

/** Enter: what was selected goes, what stood after the caret leaves the line and is returned (clean). */
export function splitAtCaret(el: HTMLElement): string {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return '';
  const r = sel.getRangeAt(0);
  r.deleteContents();
  const tail = document.createRange();
  tail.selectNodeContents(el);
  tail.setStart(r.endContainer, r.endOffset);
  const hold = document.createElement('div');
  hold.append(tail.extractContents());
  return clean(hold.innerHTML);
}

/** Where to hang a menu: under the caret (or under the line when the caret has no box yet). */
export function caretRect(el: HTMLElement): DOMRect {
  const sel = window.getSelection();
  const r = sel && sel.rangeCount ? sel.getRangeAt(0).getClientRects()[0] : undefined;
  if (r && r.height) return r;
  const b = el.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return new DOMRect(b.left, b.top, 0, Math.min(b.height, lh));
}

const AT = /(^|\s)@([\p{L}]*)$/u;
function beforeCaret(el: HTMLElement): { node: Text; offset: number; text: string } | null {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || !sel.anchorNode || sel.anchorNode.nodeType !== 3 || !el.contains(sel.anchorNode)) return null;
  const node = sel.anchorNode as Text;
  return { node, offset: sel.anchorOffset, text: (node.textContent ?? '').slice(0, sel.anchorOffset) };
}
/** "@ma" right before the caret → "ma" (an empty string right after the @); null when no name is being typed */
export function mentionQuery(el: HTMLElement): string | null {
  const b = beforeCaret(el);
  const m = b ? AT.exec(b.text.replace(/ /g, ' ')) : null;
  return m ? m[2] : null;
}
/** A line that opens with a name written out in full, the space after it just typed ("@marco ") → "marco".
    Only at the start of the line: there it addresses someone, while a name inside a sentence is a mention and
    stays in it unless it is picked from the list. */
const AT_DONE = /(^|\s)@([\p{L}]+)[ \u00a0]$/u;
export function mentionTyped(el: HTMLElement): string | null {
  const b = beforeCaret(el);
  const m = b ? AT_DONE.exec(b.text) : null;
  if (!b || !m) return null;
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(b.node, b.offset);
  return /^\s*@[\p{L}]+[ \u00a0]$/u.test(r.toString()) ? m[2] : null;
}
/** Take that finished "@name " out of the line, with its space. */
export function dropTyped(el: HTMLElement) {
  const b = beforeCaret(el);
  const m = b ? AT_DONE.exec(b.text) : null;
  if (!b || !m) return;
  const r = document.createRange();
  r.setStart(b.node, Math.max(0, b.offset - m[2].length - 2));
  r.setEnd(b.node, b.offset);
  r.deleteContents();
}
/** Take the "@name" being typed out of the line. */
export function dropMention(el: HTMLElement) {
  const b = beforeCaret(el);
  const m = b ? AT.exec(b.text.replace(/ /g, ' ')) : null;
  if (!b || !m) return;
  const start = b.offset - m[2].length - 1;
  const r = document.createRange();
  r.setStart(b.node, Math.max(0, start));
  r.setEnd(b.node, b.offset);
  r.deleteContents();
}
