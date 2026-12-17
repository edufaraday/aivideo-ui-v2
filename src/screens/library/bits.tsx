/* Small pieces the Library shares: copy, search, waveform, safe markdown, fields that save on blur. */
import {
  Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ChangeEvent, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes,
} from 'react';
import type { LibraryItem, LibraryKind } from '@/data/types';
import { fmtAgo, KIND_LABEL } from '@/data/store';
import { waveBars } from './audio';

/* ---------- copy ---------- */
export const usedInText = (n: number) => (n ? `Used in ${n} ${n === 1 ? 'project' : 'projects'}` : '');

/** what an empty section says, to the studio (who can fill it) and to clients (who can't). The studio's copy
    points at the header's Add, which is the same on every section. */
export function emptyCopy(kind: LibraryKind | 'custom', studio = true, phone = false): string {
  if (!studio) return 'Nothing here yet. The studio adds to it as they make things for you.';
  switch (kind) {
    case 'brand': return phone ? 'Use Add to brand for a logo or a page from the brand guide.' : 'Drop a logo or a page from the brand guide, or use Add to brand.';
    case 'character': return phone ? 'Use Add character for someone who appears in the videos.' : 'Drop a photo or a clip of someone in the videos, or use Add character.';
    case 'product': return phone ? 'Use Add product for a product shot.' : 'Drop product shots, or use Add product.';
    case 'style': return phone ? 'Use Add style for images that share a look.' : 'Drop a few images that share a look, or use Add style.';
    case 'voice': return phone ? 'Use Add voice to bring a sample or design a voice.' : 'Drop an audio sample, or design a voice with Add voice.';
    case 'skill': return phone ? 'Use Add skill to write one.' : 'Drop a .md or .txt file, or write one with Add skill.';
    case 'file':
    case 'custom': return phone ? 'Use Add to make something here.' : 'Drop anything here and AVA suggests its kind, or use Add.';
  }
}

/** "1 voice", "3 voices", "3 brand items" (Brand has no plural of its own) */
export const kindWord = (kind: LibraryKind, n: number) =>
  kind === 'brand' ? (n === 1 ? 'brand item' : 'brand items') : (n === 1 ? KIND_LABEL[kind].one : KIND_LABEL[kind].many).toLowerCase();

/** "Updated 2d ago", "Updated just now", "Updated Nov 2" */
export function updatedShort(iso: string): string {
  const a = fmtAgo(iso);
  if (a === 'now') return 'Updated just now';
  return /^\d/.test(a) ? `Updated ${a} ago` : `Updated ${a}`;
}

/** the shortcut people press with Enter to send: ⌘ on Apple keyboards, Ctrl elsewhere */
export const modKey = (): string =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl+';

/** search across name, description and tags */
export function matches(item: LibraryItem, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return item.name.toLowerCase().includes(t) || item.description.toLowerCase().includes(t) || item.tags.some((x) => x.toLowerCase().includes(t));
}

/** "1 thing", "24 things" */
export const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

/* ---------- environment ---------- */
export const PHONE = '(max-width: 760px)';

export function useMedia(query: string): boolean {
  const sub = useCallback((f: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return useSyncExternalStore(sub, () => window.matchMedia(query).matches, () => false);
}

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** true while a toast is on screen, so floating controls at the bottom can step out of its way */
export function useToastShown(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = document.querySelector('.toasts');
    if (!el) return;
    const check = () => setOn(el.childElementCount > 0);
    check();
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true });
    return () => mo.disconnect();
  }, []);
  return on;
}

export const uidLocal = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;

/* ---------- local storage, always optional ---------- */
export function lsGet(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
export function lsSet(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* private mode: fine */ }
}
export function lsDel(key: string) {
  try { window.localStorage.removeItem(key); } catch { /* private mode: fine */ }
}

/* ---------- waveform ---------- */
export function Waveform({ seed, bars = 56, progress = 0, onSeek, className, busy }: {
  seed: string; bars?: number; progress?: number; onSeek?: (fraction: number) => void; className?: string; busy?: boolean;
}) {
  const hs = useMemo(() => waveBars(seed, bars), [seed, bars]);
  const row = hs.map((h, i) => <i key={i} style={{ height: `${Math.max(10, h * 100)}%`, ['--i' as string]: i }} />);
  const p = Math.max(0, Math.min(1, progress));
  return (
    <div
      className={`lb-wave${busy ? ' busy' : ''}${onSeek ? ' seek' : ''}${className ? ' ' + className : ''}`}
      aria-hidden="true"
      onClick={onSeek ? (e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); } : undefined}
    >
      <div className="lb-wave-row">{row}</div>
      {p > 0 ? <div className="lb-wave-row lb-wave-fill" style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>{row}</div> : null}
    </div>
  );
}

/* ---------- minimal markdown, built as React elements (never raw HTML) ---------- */
type MdBlock = { t: 'h1' | 'h2' | 'h3' | 'p' | 'ul' | 'ol'; lines: string[] };

function parseMd(src: string, skipTitle?: string): MdBlock[] {
  const out: MdBlock[] = [];
  let cur: MdBlock | null = null;
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { if (cur) out.push(cur); cur = null; continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      if (cur) out.push(cur);
      cur = null;
      out.push({ t: h[1].length === 1 ? 'h1' : h[1].length === 2 ? 'h2' : 'h3', lines: [h[2]] });
      continue;
    }
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    if (ul) {
      if (!cur || cur.t !== 'ul') { if (cur) out.push(cur); cur = { t: 'ul', lines: [] }; }
      cur.lines.push(ul[1]);
      continue;
    }
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ol) {
      if (!cur || cur.t !== 'ol') { if (cur) out.push(cur); cur = { t: 'ol', lines: [] }; }
      cur.lines.push(ol[1]);
      continue;
    }
    if (cur && (cur.t === 'ul' || cur.t === 'ol') && /^\s{2,}\S/.test(raw)) {
      cur.lines[cur.lines.length - 1] += ' ' + line.trim();
      continue;
    }
    if (!cur || cur.t !== 'p') { if (cur) out.push(cur); cur = { t: 'p', lines: [] }; }
    cur.lines.push(line.trim());
  }
  if (cur) out.push(cur);
  if (skipTitle && out[0]?.t === 'h1' && out[0].lines[0].trim().toLowerCase() === skipTitle.trim().toLowerCase()) out.shift();
  return out;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (!part) return null;
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function Markdown({ text, compact, skipTitle }: { text: string; compact?: boolean; skipTitle?: string }) {
  const blocks = useMemo(() => parseMd(text, skipTitle), [text, skipTitle]);
  return (
    <div className={`lb-md${compact ? ' compact' : ''}`}>
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h1': return <h3 key={i} className="lb-md-h1">{inline(b.lines[0])}</h3>;
          case 'h2': return <h4 key={i} className="lb-md-h2">{inline(b.lines[0])}</h4>;
          case 'h3': return <h5 key={i} className="lb-md-h3">{inline(b.lines[0])}</h5>;
          case 'ul': return <ul key={i}>{b.lines.map((l, k) => <li key={k}>{inline(l)}</li>)}</ul>;
          case 'ol': return <ol key={i}>{b.lines.map((l, k) => <li key={k}>{inline(l)}</li>)}</ol>;
          default: return <p key={i}>{inline(b.lines.join(' '))}</p>;
        }
      })}
    </div>
  );
}

/* ---------- a value that edits locally and saves on blur (and on unmount, so nothing is lost) ---------- */
export function useDraft(value: string, commit: (v: string) => void, opts: { normalize?: (v: string) => string | null } = {}) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(false);
  const editing = useRef(false);
  const cancelled = useRef(false);
  const timer = useRef(0);
  const latest = useRef({ draft, value, commit, normalize: opts.normalize });
  latest.current = { draft, value, commit, normalize: opts.normalize };

  useEffect(() => { if (!editing.current) setDraft(value); }, [value]);
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    const l = latest.current;
    if (l.draft === l.value) return;
    const v = l.normalize ? l.normalize(l.draft) : l.draft;
    if (v !== null && v !== l.value) l.commit(v);
  }, []);

  const save = () => {
    const l = latest.current;
    const v = l.normalize ? l.normalize(l.draft) : l.draft;
    if (v === null) { setDraft(l.value); return; }
    if (v !== l.draft) setDraft(v);
    if (v === l.value) return;
    l.commit(v);
    setSaved(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaved(false), 1600);
  };

  return {
    draft,
    saved,
    /** throw away the edit; the blur that follows does not save */
    revert: () => { cancelled.current = true; latest.current.draft = latest.current.value; setDraft(latest.current.value); },
    bind: {
      value: draft,
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
      onFocus: () => { editing.current = true; cancelled.current = false; },
      onBlur: () => { editing.current = false; if (cancelled.current) { cancelled.current = false; return; } save(); },
    },
  };
}

const fieldSizing = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');

/** A .textarea that grows with its content (CSS field-sizing where supported, measured otherwise). Esc leaves the field. */
export function AutoTextarea({ className, onKeyDown, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || fieldSizing) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [rest.value]);
  return (
    <textarea
      ref={ref}
      className={`textarea${className ? ' ' + className : ''}`}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
        onKeyDown?.(e);
        if (!e.defaultPrevented && e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); }
      }}
      {...rest}
    />
  );
}

/** A name edited in place: Enter or leaving the field keeps it, Esc throws the edit away (onDone(null)). */
export function InlineTitle({ value, label, className, onDone }: { value: string; label: string; className?: string; onDone: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // after the camera starts its flight, so the browser doesn't scroll the board to the field
    const t = window.setTimeout(() => { el.focus({ preventScroll: true }); el.select(); }, 30);
    return () => window.clearTimeout(t);
  }, []);
  const finish = (v: string | null) => { if (done.current) return; done.current = true; onDone(v); };
  return (
    <input
      ref={ref}
      className={className}
      defaultValue={value}
      maxLength={60}
      aria-label={label}
      spellCheck={false}
      data-nodrag=""
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(e.currentTarget.value); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

export function Saved({ on }: { on: boolean }) {
  return <span className="lb-saved t-micro" role="status" aria-live="polite">{on ? 'Saved' : ''}</span>;
}
