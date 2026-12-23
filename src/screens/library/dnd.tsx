/* The Library's hands (classes lf-pick*, lf-drop*, lf-marquee). What makes it feel like a file manager:

   - Carrying. A thing, several things, or a folder is picked up and put down somewhere else: on a section, on a
     folder, on a folder of the path at the top. Files from the computer are put down the same way, on the same
     places. Wherever something can land, that place lights up and one line at the foot of the page says what will
     happen ("Move 4 things to Logos"). Every move says what it did and can be undone.
   - Picking several. ⌘ or Ctrl click adds one, Shift click takes the run in between, the round mark in a thing's
     corner does the same without a key, and a drag over empty space draws a box round what it touches. Once
     something is picked, a click picks; Escape lets go. The picked things move together, from the bar at the foot
     of the page or by dragging any one of them.

   What is carried, where it may land and what is picked live in drops.tsx (light, so the navigation can use it);
   this file holds what a drop does, the selection bar and the keys. */
import { useEffect, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { LibraryItem } from '@/data/types';
import { actions, getState, sel, useAppState, withChildren } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { isConnected } from '@/data/integrations';
import { askBeside } from '@/ava/ask';
import { toast } from '@/ui/toast';
import { stopAudio } from './audio';
import { things } from './bits';
import { land, order, pick, pickedNow, useCarry, usePicked } from './drops';
import { testable } from './ads';
import { everyFolderIn, folderLabel, groupFor } from './space';

export { arrived, carryFolder, carryThings, DropHint, pick, pickClick, useCarry, useFresh, useOver, usePicked, zone, type Carry, type Zone } from './drops';

/* ---------- what a drop does: each says it, and can be undone ---------- */

/** file things in a folder, under a section of it or the one their kind goes to */
export function moveThings(ids: string[], libId: string, secId?: string) {
  const dest = sel.libraryById(getState(), libId);
  if (!dest) return;
  const moved: { id: string; name: string; prev: Partial<LibraryItem> }[] = [];
  ids.forEach((id) => {
    const it = sel.libraryItem(getState(), id);
    if (!it) return;
    const sectionId = secId && dest.sections.some((x) => x.id === secId) ? secId : groupFor(libId, it.kind);
    if (!sectionId || (it.libraryId === libId && it.sectionId === sectionId)) return;
    moved.push({ id, name: it.name, prev: { libraryId: it.libraryId, sectionId: it.sectionId } });
    actions.placeItem(id, libId, sectionId);
  });
  if (!moved.length) return;
  const sec = secId ? sel.libraryById(getState(), libId)?.sections.find((x) => x.id === secId) : undefined;
  const sameFolder = moved.every((m) => m.prev.libraryId === libId);
  pick.clear();
  land(moved.map((m) => m.id));
  toast(`Moved ${moved.length === 1 ? moved[0].name : things(moved.length)} to ${sec && sameFolder ? sec.title : sec ? `${sec.title}, in ${dest.name}` : dest.name}`, {
    action: { label: 'Undo', run: () => moved.forEach((m) => actions.updateLibraryItem(m.id, m.prev)) },
  });
}

/** a folder goes into another one (or, with no parent, to the top of a space) */
export function nestFolder(id: string, parentId: string | undefined, at: { sectionId?: string; ownerId?: string | null; say?: string } = {}) {
  const s = getState();
  const lib = sel.libraryById(s, id);
  if (!lib) return;
  const prev = { parentId: lib.parentId, sectionId: lib.sectionId, ownerId: lib.ownerId ?? null };
  if (prev.parentId === parentId && prev.sectionId === at.sectionId && (parentId || at.ownerId === undefined || at.ownerId === prev.ownerId)) return;
  if (!actions.nestLibrary(id, parentId, at)) { toast('A folder cannot go inside itself.'); return; }
  const parent = parentId ? sel.libraryById(getState(), parentId) : undefined;
  toast(at.say ?? `Moved ${lib.name} to ${parent ? parent.name : 'the top of the Library'}`, {
    action: { label: 'Undo', run: () => { actions.nestLibrary(id, prev.parentId, { sectionId: prev.sectionId, ownerId: prev.ownerId }); } },
  });
}

/** a folder goes under a section of where it already is, or out of its section */
export function sectionFolder(id: string, sectionId: string | undefined, title?: string) {
  const lib = sel.libraryById(getState(), id);
  if (!lib || lib.sectionId === sectionId) return;
  const prev = lib.sectionId;
  actions.moveLibrary(id, sectionId);
  toast(sectionId ? `${lib.name} is under ${title ?? 'the section'}` : `${lib.name} is out of its section`, { action: { label: 'Undo', run: () => actions.moveLibrary(id, prev) } });
}

/** is this folder that one, or somewhere inside it? */
export const isInside = (id: string, maybeParent: string): boolean => withChildren(getState(), maybeParent).includes(id);

/** the picked things go: a render only leaves its folder, the rest is deleted */
export function deletePicked() {
  const s = getState();
  const gone = [...pickedNow()].map((id) => ({ item: sel.libraryItem(s, id), index: s.library.findIndex((i) => i.id === id) })).filter((x): x is { item: LibraryItem; index: number } => !!x.item);
  if (!gone.length) return;
  const kept = gone.map((x) => ({ item: structuredClone(x.item), index: x.index })).sort((a, b) => a.index - b.index);
  gone.forEach((x) => { stopAudio(x.item.id); actions.deleteLibraryItem(x.item.id); });
  pick.clear();
  toast(`Deleted ${kept.length === 1 ? kept[0].item.name : things(kept.length)}`, { action: { label: 'Undo', run: () => kept.forEach((x) => actions.restoreLibraryItem(x.item, x.index)) } });
}

/** The bar that follows a selection: how many, where to move them, delete, let go. */
export function PickBar() {
  const s = useAppState();
  const ids = usePicked();
  const carrying = useCarry();
  const items = [...ids].map((id) => sel.libraryItem(s, id)).filter((x): x is LibraryItem => !!x);
  useEffect(() => { if (ids.size && items.length !== ids.size) pick.set(items.map((i) => i.id)); }, [ids, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length || carrying) return null;
  const here = items.every((i) => i.libraryId === items[0].libraryId) ? items[0].libraryId : undefined;
  const list = (scope: 'team' | 'mine') => everyFolderIn(s, scope).filter((l) => l.id !== here).map((l) => ({ label: folderLabel(s, l), icon: scope === 'team' ? 'folder' : 'lock', onSelect: () => moveThings(items.map((i) => i.id), l.id) }));
  const team = list('team');
  const mine = list('mine');
  const renders = items.every((i) => i.renderId);
  // videos of one folder can become the ads of a campaign: AVA prepares it beside the folder
  const ads = s.viewer.role === 'studio' && isConnected(s, 'meta') ? testable(items) : null;
  return createPortal(
    <div className="lf-pickbar" role="toolbar" aria-label="Selection">
      <button type="button" className="ib sm" onClick={() => pick.clear()} aria-label="Clear the selection" title="Clear selection (Esc)"><Icon name="close" /></button>
      <b>{items.length} selected</b>
      <span className="lf-pickbar-sep" aria-hidden="true" />
      {team.length || mine.length ? (
        <Menu
          placement="top" width={260}
          items={[...(team.length ? [{ header: 'Team' }, ...team] : []), ...(team.length && mine.length ? ['sep' as const] : []), ...(mine.length ? [{ header: 'Personal' }, ...mine] : [])]}
          trigger={(t) => <button type="button" className="btn sm ghost" {...t}><Icon name="folder" size={15} />Move to</button>}
        />
      ) : null}
      {ads ? <button type="button" className="btn sm ghost" onClick={() => askBeside(`Launch ${items.length === 1 ? 'the selected creative' : `the ${items.length} selected creatives`} on Meta using the same configuration as our best campaign from last month.`, { kind: 'library', id: ads })}><IntegrationMark id="meta" size={16} />Launch on Meta</button> : null}
      <button type="button" className="btn sm ghost" onClick={deletePicked}><Icon name="trash" size={15} />{renders ? 'Remove' : 'Delete'}</button>
    </div>,
    document.body,
  );
}

/** Keys for a page of things: Escape lets go, ⌘A picks everything shown, Delete removes what is picked. And a drag
    over empty space draws a box that picks what it touches. */
export function usePicking(page: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => () => pick.clear(), []);
  useEffect(() => {
    const el = page.current;
    if (!el || !on) return;
    const typing = () => { const a = document.activeElement as HTMLElement | null; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
    const busy = () => !!document.querySelector('.menu, .dialog, .sheet, .cmdk, .lb-make');
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing() || busy()) return;
      if (e.key === 'Escape' && pickedNow().size) { e.preventDefault(); pick.clear(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && order().length) { e.preventDefault(); pick.all(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && pickedNow().size) { e.preventDefault(); deletePicked(); }
    };
    let start: { x: number; y: number; base: Set<string> } | null = null;
    let box: HTMLDivElement | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType !== 'mouse') return;
      const t = e.target as HTMLElement;
      if (t.closest('a, button, input, textarea, select, label, [contenteditable="true"], [draggable="true"], [data-tile], .menu')) return;
      const keep = e.shiftKey || e.metaKey || e.ctrlKey;
      start = { x: e.clientX, y: e.clientY, base: keep ? new Set(pickedNow()) : new Set() };
      // a click on empty space lets go of what was picked
      if (!keep && pickedNow().size) pick.clear();
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const l = Math.min(e.clientX, start.x), t = Math.min(e.clientY, start.y), w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
      if (!box) {
        if (w < 6 && h < 6) return;
        box = document.createElement('div');
        box.className = 'lf-marquee';
        document.body.appendChild(box);
        el.classList.add('is-marquee');
        window.getSelection()?.removeAllRanges();
      }
      box.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${h}px`;
      const hit = new Set(start.base);
      el.querySelectorAll<HTMLElement>('[data-thing]').forEach((x) => { const r = x.getBoundingClientRect(); if (r.left < l + w && r.right > l && r.top < t + h && r.bottom > t) hit.add(x.dataset.thing!); });
      pick.set(hit);
    };
    const up = () => { start = null; box?.remove(); box = null; el.classList.remove('is-marquee'); };
    window.addEventListener('keydown', key);
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      up();
      window.removeEventListener('keydown', key);
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
}
