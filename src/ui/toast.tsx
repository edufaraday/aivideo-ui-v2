/* Pill toasts at the bottom centre, like the Brain. toast('Copied') or toast('Note added', { action: { label: 'Undo', run } }). */
import { useSyncExternalStore } from 'react';

type T = { id: number; text: string; action?: { label: string; run: () => void }; ms: number };
let list: T[] = [];
const subs = new Set<() => void>();
let seq = 0;
const emit = () => subs.forEach((f) => f());

export function toast(text: string, opts: { action?: { label: string; run: () => void }; ms?: number } = {}) {
  const t: T = { id: ++seq, text, action: opts.action, ms: opts.ms ?? 3600 };
  list = [...list.slice(-2), t];
  emit();
  window.setTimeout(() => { list = list.filter((x) => x.id !== t.id); emit(); }, t.ms);
}

export function Toasts() {
  const items = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => list, () => list);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action ? <button onClick={() => { t.action!.run(); list = list.filter((x) => x.id !== t.id); emit(); }}>{t.action.label}</button> : null}
        </div>
      ))}
    </div>
  );
}

export async function copyText(text: string, label = 'Copied'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast(label);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    toast(ok ? label : 'Couldn’t copy. Select the text and copy it yourself.');
    return ok;
  }
}
