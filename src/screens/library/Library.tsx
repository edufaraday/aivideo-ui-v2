/* The Library: a workspace keeps as many libraries as it needs (a brand kit, holiday references…). Each one is a
   canvas, the same canvas as a project's (src/canvaskit: island, menus, zoom, comments, stamps, shapes, frames,
   layers), made of framed sections. A preset section (Characters, Voices, Products…) gives what lands in it its
   kind; a custom section holds anything. Every section adds things the same way: "+ Add <kind>" in its header opens
   one draft card. Drop things in, make things in place; the section an item sits in is what AVA and Claude read. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { LibraryItem, LibraryKind } from '@/data/types';
import { actions, getState, KIND_LABEL, LIBRARY_KINDS, sel, useAppState } from '@/data/store';
import { navigate, routes } from '@/app/router';
import { openChat } from '@/shell/side';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { stopAudio } from './audio';
import { kindWord, lsGet, lsSet, matches, PHONE, reducedMotion, things, useMedia, useToastShown } from './bits';
import { LibraryCanvas, type LibCanvasApi } from './Canvas';
import { LibrarySwitcher, SearchBox } from './Chrome';
import { ACCENTS, CreateSheet, draftHasContent, draftParts, newDraft, type Draft, type DraftPatch } from './Create';
import { DeleteLibraryDialog, KindDialog, NewLibraryDialog, RenameLibraryDialog, type Start } from './Dialogs';
import { InspectorBody } from './Inspector';
import {
  captureDrop, dragMedia, fits, fromFiles, intakeKey, intakesFrom, itemInput, kindPatch, kindSentence, revoke, suggestKind, summaryOf,
  voiceSampleFor, type DropPayload, type Intake, type IntakeMedia,
} from './intake';
import { belowAll, clamp, defaultSize, defaultTitle, storedRects, type SectionKind } from './layout';
import { BRAND_KIT, canHold, ensureSection, fileUnplaced, forgetLibrary, itemsOf, lastKey, oneWord, sectionOf, unplaced } from './model';
import { PhoneLibrary } from './Phone';
import type { SectionOps } from './SectionHead';
import './library.css';

type Row = { intake: Intake; kind: LibraryKind; suggested: LibraryKind };
type Batch = { key: string; rows: Row[]; at: { x: number; y: number } | null; target?: string };
type Veil = { sec: string | null; item: string | null; media: IntakeMedia | 'mixed' | null };
type Dlg = { t: 'new' } | { t: 'rename' } | { t: 'delete' } | { t: 'kind'; secId: string } | null;

export function Library({ kind, itemId, libraryId, lead, views }: {
  kind?: LibraryKind;
  itemId?: string;
  libraryId?: string;
  /** a folder shown as its board: where it is (in place of the switcher) and the Grid, List, Board switch */
  lead?: ReactNode;
  views?: ReactNode;
}) {
  const s = useAppState();
  const phone = useMedia(PHONE);
  const studio = s.viewer.role === 'studio';
  const ws = sel.workspace(s);
  const libs = useMemo(() => sel.libraries(s), [s.libraries, s.workspaceId, s.viewer.personId]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    s.library.forEach((i) => { if (i.libraryId) m.set(i.libraryId, (m.get(i.libraryId) ?? 0) + 1); });
    return m;
  }, [s.library]);

  /* ---------- which library is open ---------- */

  // someone else's own library is not a place this person can be
  const found = sel.libraryById(s, libraryId);
  const asked = found?.ownerId && found.ownerId !== s.viewer.personId ? undefined : found;
  const foreign = asked && asked.workspaceId !== s.workspaceId ? asked : undefined;
  const own = asked && !foreign ? asked : undefined;
  const fallback = libs.find((l) => l.id === lsGet(lastKey(s.workspaceId))) ?? libs[0];

  // the client changed while a library was open (not a link to another client's library): open this client's own
  const prevWs = useRef(s.workspaceId);
  const wsMoved = prevWs.current !== s.workspaceId;
  useEffect(() => { prevWs.current = s.workspaceId; }, [s.workspaceId]);

  /* things saved from projects, AVA or Claude without a place get filed (first library, section of their kind) */
  const orphans = useMemo(() => unplaced(s).length, [s.library, s.libraries, s.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (orphans) fileUnplaced(getState()); }, [orphans]);

  /* Links that need a canonical address are replaced. While the address changes, the library they land on is
     already shown (`via`), so the canvas stays mounted: no blank frame, and an open draft or search survives a
     link from AVA or ⌘K to something in the same library. */
  const pendingKind = useRef<LibraryKind | undefined>(undefined);
  let redirect: string | null = null;
  let via: typeof own;
  let filing = false;
  if (kind) {
    // an old link to a kind (/library/voice) lands on that section of the workspace's first library that has one:
    // the brand kit, for Greenlight
    via = libs.find((l) => l.sections.some((x) => x.kind === kind)) ?? fallback;
    if (via) redirect = routes.library(via.id);
    else if (orphans) filing = true;
  } else if (itemId && !libraryId) {
    // an old item link: open it in the library it sits in (it may be filed a moment from now)
    const it = sel.libraryItem(s, itemId);
    const ours = !!it && it.workspaceId === s.workspaceId;
    const at = ours ? sectionOf(s, it!) : undefined;
    if (at) { via = at.lib; redirect = routes.libraryItem(itemId, at.lib.id); }
    else if (ours && orphans) filing = true;
    else if (fallback) { via = fallback; redirect = routes.libraryItem(itemId, fallback.id); }
  } else if (!libraryId) {
    if (fallback) { via = fallback; redirect = routes.library(fallback.id); }
    else if (orphans) filing = true;
  } else if (!own && (!foreign || wsMoved)) {
    // a library that's gone, or another client's after switching: this client's own (or its empty Library)
    if (fallback) { via = fallback; redirect = itemId ? routes.libraryItem(itemId, fallback.id) : routes.library(fallback.id); }
    else redirect = routes.library();
  }
  const lib = own ?? via;
  useEffect(() => {
    if (!redirect) return;
    if (kind) pendingKind.current = kind;
    navigate(redirect, { replace: true });
  }, [redirect]); // eslint-disable-line react-hooks/exhaustive-deps

  // the canonical link for an item that lives in another library of this workspace (only when arriving)
  useEffect(() => {
    if (!itemId || !libraryId) return;
    const st = getState();
    const it = sel.libraryItem(st, itemId);
    const at = it && it.workspaceId === st.workspaceId ? sectionOf(st, it) : undefined;
    if (at && at.lib.id !== libraryId) navigate(routes.libraryItem(itemId, at.lib.id), { replace: true });
  }, [itemId, libraryId]);

  useEffect(() => { if (lib) lsSet(lastKey(lib.workspaceId), lib.id); }, [lib?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(() => (lib ? itemsOf(s, lib.id) : []), [s.library, lib?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- page state ---------- */

  const [q, setQ] = useState('');
  const hits = useMemo(() => (q.trim() ? new Set(items.filter((i) => matches(i, q)).map((i) => i.id)) : null), [items, q]);
  const elsewhere = useMemo(() => {
    if (!q.trim() || !lib) return null;
    const other = sel.library(s).filter((i) => i.libraryId && i.libraryId !== lib.id && matches(i, q));
    if (!other.length) return null;
    const byLib = new Map<string, number>();
    other.forEach((i) => byLib.set(i.libraryId!, (byLib.get(i.libraryId!) ?? 0) + 1));
    const [top, n] = [...byLib.entries()].sort((a, b) => b[1] - a[1])[0];
    return { lib: sel.libraryById(s, top), n, total: other.length };
  }, [q, s.library, s.libraries, lib?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [draft, setDraft] = useState<Draft | null>(null);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const [veil, setVeil] = useState<Veil | null>(null);
  const [focusSec, setFocusSec] = useState<{ id: string; n: number } | null>(null);
  // every "fly to this section" gets a new number, so the canvas and the phone list always see it as new
  const focusSeq = useRef(0);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  // the page's size: the floating chrome steps aside as it narrows
  const rootRef = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(1200);
  const searchRef = useRef<HTMLInputElement>(null);
  const api = useRef<LibCanvasApi | null>(null);
  const pushed = useRef(false);
  /** a drop is being delivered right now (set in the capture phase, before the canvas hands its files over) */
  const dropping = useRef<{ x: number; y: number; target: Element | null } | null>(null);
  const toastOn = useToastShown();
  const trayOn = s.tray.length > 0;
  const liveDraft = studio && lib && draft && lib.sections.some((x) => x.id === draft.secId) ? draft : null;

  /* another library: start clean (a search carried over from "Open …" stays). An old /library/:kind link then
     flies to that kind's section (the redirect effect above leaves the kind here, in the same commit). */
  const libRef = useRef(lib?.id);
  const carryQ = useRef<string | null>(null);
  useEffect(() => {
    if (libRef.current !== lib?.id) {
      libRef.current = lib?.id;
      setDraft(null);
      setBatch(null);
      setQ(lib ? carryQ.current ?? '' : '');
      if (lib) carryQ.current = null;
      setRenaming(null);
      setFocusSec(null);
    }
    if (lib && pendingKind.current) {
      const k = pendingKind.current;
      pendingKind.current = undefined;
      const sec = lib.sections.find((x) => x.kind === k);
      if (sec) setFocusSec({ id: sec.id, n: ++focusSeq.current });
    }
  }, [lib?.id, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  /* the page's width (desktop): measured, so the chrome can step aside */
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => { const w = el.clientWidth; setVw((cur) => (Math.abs(cur - w) > 4 ? w : cur)); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone, !!lib]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- small helpers ---------- */

  const timers = useRef<number[]>([]);
  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); stopAudio(); }, []);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const markFresh = (ids: string[]) => {
    setFresh(new Set(ids));
    later(() => setFresh((cur) => (ids.some((id) => cur.has(id)) ? new Set() : cur)), 2400);
  };

  /** bring things into view: the camera on desktop, the row on phones */
  const reveal = (ids: string[]) => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!L.current.phone) { if (ids.length === 1) api.current?.reveal(ids[0]); else api.current?.fitIds(ids); return; }
      document.querySelector<HTMLElement>(`.lb-m [data-tile][data-id="${CSS.escape(ids[0])}"]`)?.scrollIntoView({ block: 'center', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }));
  };

  /** where a new section goes: the middle of what's on screen (desktop), or below everything */
  const spot = (w: number, h: number) => (L.current.phone ? null : api.current?.spotFor(w, h) ?? null);

  const flyTo = (secId: string) => setFocusSec({ id: secId, n: ++focusSeq.current });

  /* ---------- the inspector follows the URL ---------- */

  const openItem = useCallback((id: string) => {
    const c = L.current;
    if (!c.lib || c.itemId === id) return;
    if (!c.itemId) pushed.current = true;
    navigate(routes.libraryItem(id, c.lib.id), { replace: !!c.itemId });
  }, []);

  const closeItem = useCallback(() => {
    const c = L.current;
    const id = c.itemId;
    if (pushed.current) { pushed.current = false; window.history.back(); }
    else navigate(c.lib ? routes.library(c.lib.id) : routes.library(), { replace: true });
    if (id && !c.phone) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`.lb-canvas [data-tile][data-id="${CSS.escape(id)}"] .lb-it-open`)?.focus({ preventScroll: true }));
    }
  }, []);

  useEffect(() => { if (!itemId) pushed.current = false; }, [itemId]);

  /* desktop: the camera brings the open item into view beside the inspector, and focus moves into the panel */
  useEffect(() => {
    if (!itemId || phone || !lib) return;
    const t = requestAnimationFrame(() => {
      api.current?.reveal(itemId);
      const panel = document.querySelector<HTMLElement>('.lb-insp');
      if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(t);
  }, [itemId, phone, lib?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* search: everything that doesn't match fades, and the camera frames what does */
  useEffect(() => {
    if (phone || !q.trim()) return;
    const t = window.setTimeout(() => {
      const h = L.current.hits;
      if (h?.size) api.current?.fitIds([...h]);
    }, 280);
    return () => window.clearTimeout(t);
  }, [q, phone]);

  /* ---------- moving things between sections ---------- */

  const moveItem = useCallback((id: string, toSec: string, toLib?: string) => {
    const st = getState();
    const it = sel.libraryItem(st, id);
    const libId = toLib ?? L.current.lib?.id;
    const dest = sel.libraryById(st, libId);
    const sec = dest?.sections.find((x) => x.id === toSec);
    if (!it || !dest || !sec || (it.libraryId === dest.id && it.sectionId === sec.id)) return;
    if (!canHold(sec.kind, it)) {
      toast(`${sec.title} holds ${kindWord(sec.kind as LibraryKind, 2)}. ${it.name} stays where it was.`);
      return;
    }
    const prev: Partial<LibraryItem> = { libraryId: it.libraryId, sectionId: it.sectionId, kind: it.kind };
    actions.placeItem(id, dest.id, sec.id);
    if (sec.kind !== 'custom' && sec.kind !== it.kind) {
      const extra = kindPatch(it, sec.kind);
      delete extra.kind;
      if (Object.keys(extra).length) actions.updateLibraryItem(id, extra);
    }
    const there = dest.id !== L.current.lib?.id ? ` in ${dest.name}` : '';
    toast(`Moved ${it.name} to ${sec.title}${there}`, { action: { label: 'Undo', run: () => actions.updateLibraryItem(id, prev) } });
    if (!there) L.current.reveal([id]);
  }, []);

  /** the inspector's kind picker: in a custom section the thing just changes kind; in a preset one it moves to
      the section of its new kind (made if there is none) */
  const changeItemKind = useCallback((id: string, to: LibraryKind) => {
    const st = getState();
    const it = sel.libraryItem(st, id);
    if (!it || it.kind === to) return;
    const at = sectionOf(st, it);
    if (at?.sec.kind === 'custom') {
      const was = it.kind;
      actions.updateLibraryItem(id, kindPatch(it, to));
      toast(`${it.name} is now ${to === 'brand' ? 'part of the brand' : `${/^[aeiou]/i.test(KIND_LABEL[to].one) ? 'an' : 'a'} ${KIND_LABEL[to].one.toLowerCase()}`}`, {
        action: { label: 'Undo', run: () => actions.updateLibraryItem(id, { kind: was }) },
      });
      return;
    }
    const libId = at?.lib.id ?? L.current.lib?.id;
    if (!libId) return;
    const { id: secId } = ensureSection(libId, to, spot);
    moveItem(id, secId, libId);
  }, [moveItem]); // eslint-disable-line react-hooks/exhaustive-deps

  /** the inspector's "Move to…": to another library, the panel closes and the canvas stays where it is */
  const moveTo = (id: string, libId: string, secId: string) => {
    const c = L.current;
    if (c.lib && libId !== c.lib.id) {
      pushed.current = false;
      navigate(routes.library(c.lib.id), { replace: true });
    }
    moveItem(id, secId, libId);
  };

  const deleteItem = (item: LibraryItem) => {
    const snapshot = structuredClone(item);
    const index = getState().library.findIndex((i) => i.id === item.id);
    stopAudio(item.id);
    actions.deleteLibraryItem(item.id);
    if (L.current.itemId === item.id) closeItem();
    toast(`Deleted ${item.name}`, { action: { label: 'Undo', run: () => { actions.restoreLibraryItem(snapshot, index); } } });
  };
  const deleteRef = useRef(deleteItem);
  deleteRef.current = deleteItem;
  const onDeleteItem = useCallback((item: LibraryItem) => deleteRef.current(item), []);

  /* AVA opens beside the inspector on desktop; on a phone AVA takes the screen, so the item sheet steps aside */
  const askAva = () => {
    if (L.current.phone && L.current.itemId) closeItem();
    openChat();
  };

  /* ---------- sections ---------- */

  const addSection = (k: SectionKind) => {
    const l = L.current.lib;
    if (!studio || !l) return;
    const size = defaultSize(k);
    const at = spot(size.w, size.h) ?? belowAll(storedRects(l));
    const id = actions.addSection(l.id, { kind: k, title: defaultTitle(k), x: at.x, y: at.y, w: size.w, h: size.h });
    setRenaming(id);
    flyTo(id);
    toast(`Added a ${k === 'custom' ? 'custom' : KIND_LABEL[k].many} section`, {
      action: { label: 'Undo', run: () => { actions.removeSection(l.id, id); setRenaming((r) => (r === id ? null : r)); } },
    });
  };
  const addSectionRef = useRef(addSection);
  addSectionRef.current = addSection;
  const onAddSection = useCallback((k: SectionKind) => addSectionRef.current(k), []);

  const opsRef = useRef<SectionOps>(null!);
  opsRef.current = {
    rename: (secId, title) => {
      setRenaming(null);
      const l = L.current.lib;
      const sec = l?.sections.find((x) => x.id === secId);
      if (!l || !sec || title === null) return;
      const t = title.trim();
      if (t && t !== sec.title) actions.updateSection(l.id, secId, { title: t });
    },
    changeKind: (secId) => setDlg({ t: 'kind', secId }),
    remove: (secId) => {
      const l = L.current.lib;
      const sec = l?.sections.find((x) => x.id === secId);
      if (!l || !sec) return;
      const d = L.current.draft;
      if (d?.secId === secId) { stopAudio(`${d.key}:`); setDraft(null); }
      const openHere = L.current.itemId && sel.libraryItem(getState(), L.current.itemId)?.sectionId === secId;
      const res = actions.removeSection(l.id, secId);
      res.items.forEach((i) => stopAudio(i.id));
      if (openHere) closeItem();
      setRenaming((r) => (r === secId ? null : r));
      toast(res.items.length ? `Deleted ${sec.title} and ${things(res.items.length)} in it` : `Deleted ${sec.title}`, {
        action: { label: 'Undo', run: () => { if (res.section) actions.restoreSection(l.id, res.section, res.items, res.index); } },
      });
    },
    create: (k, secId) => createDraft(k, secId),
  };
  const ops = useMemo<SectionOps>(() => ({
    rename: (a, b) => opsRef.current.rename(a, b),
    changeKind: (a) => opsRef.current.changeKind(a),
    remove: (a) => opsRef.current.remove(a),
    create: (a, b) => opsRef.current.create(a, b),
  }), []);

  const applyKind = (secId: string, to: SectionKind) => {
    const l = L.current.lib;
    const sec = l?.sections.find((x) => x.id === secId);
    if (!l || !sec) return;
    const inSec = sel.sectionItems(getState(), l.id, secId);
    const before = { kind: sec.kind, title: sec.title, items: inSec.map((i) => ({ id: i.id, kind: i.kind })) };
    const wasDefault = sec.title === defaultTitle(sec.kind);
    actions.updateSection(l.id, secId, { kind: to, title: wasDefault ? defaultTitle(to) : sec.title });
    if (to !== 'custom') inSec.forEach((i) => { if (i.kind !== to) actions.updateLibraryItem(i.id, kindPatch(i, to)); });
    // a draft of another kind can't stay in a section that no longer holds its kind
    const d = L.current.draft;
    if (d?.secId === secId && to !== 'custom' && d.kind !== to) { stopAudio(`${d.key}:`); setDraft(null); }
    setDlg(null);
    toast(to === 'custom' ? `${sec.title} now holds any kind` : `${wasDefault ? defaultTitle(to) : sec.title} now holds ${KIND_LABEL[to].many.toLowerCase()}`, {
      action: {
        label: 'Undo',
        run: () => {
          actions.updateSection(l.id, secId, { kind: before.kind, title: before.title });
          before.items.forEach((b) => { const cur = sel.libraryItem(getState(), b.id); if (cur && cur.kind !== b.kind) actions.updateLibraryItem(b.id, { kind: b.kind }); });
        },
      },
    });
  };

  /* ---------- libraries ---------- */

  const switchTo = (id: string) => {
    const d = L.current.draft;
    if (d && draftHasContent(d) && id !== L.current.lib?.id) {
      toast(`Add or discard the new ${oneWord(d.kind)} first.`);
      L.current.revealDraft();
      return;
    }
    navigate(routes.library(id));
  };

  /** the search found things in another library: open it with the same search */
  const openElsewhere = (id: string) => {
    carryQ.current = q;
    switchTo(id);
  };

  const createLibrary = (name: string, description: string, start: Start) => {
    const id = actions.createLibrary(name, description || undefined);
    if (start === 'kit') BRAND_KIT.forEach((b) => actions.addSection(id, { kind: b.kind, title: defaultTitle(b.kind), x: b.x, y: b.y, w: b.w, h: b.h }));
    setDlg(null);
    navigate(routes.library(id));
    toast(`Created ${name}`);
  };

  const deleteLibrary = () => {
    const l = L.current.lib;
    if (!l) return;
    const next = libs.find((x) => x.id !== l.id);
    setDlg(null);
    setDraft(null);
    actions.deleteLibrary(l.id);
    forgetLibrary(l.id);
    navigate(routes.library(), { replace: true });
    toast(`Deleted ${l.name}`);
  };

  /* ---------- adding what was dropped or uploaded ---------- */

  /** where a new thing of kind `k` goes: the target section if it takes that kind, else the first section of it */
  const destFor = (k: LibraryKind, target?: string) => {
    const l = sel.libraryById(getState(), L.current.lib?.id);
    const t = target ? l?.sections.find((x) => x.id === target) : undefined;
    if (t && (t.kind === 'custom' || t.kind === k)) return t.id;
    return l ? ensureSection(l.id, k, spot).id : undefined;
  };

  const addRows = (rows: { intake: Intake; kind: LibraryKind }[], target?: string) => {
    const l = L.current.lib;
    if (!l) return;
    // addLibraryItem puts new things first; add in reverse so they keep the order they came in
    const ids = [...rows].reverse().map((r) => actions.addLibraryItem({ ...itemInput(r.intake, r.kind), libraryId: l.id, sectionId: destFor(r.kind, target) })).reverse();
    markFresh(ids);
    const st = getState();
    const secIds = new Set(ids.map((id) => sel.libraryItem(st, id)?.sectionId));
    const one = secIds.size === 1 ? sel.libraryById(st, l.id)?.sections.find((x) => secIds.has(x.id)) : undefined;
    const where = one?.title ?? l.name;
    toast(rows.length === 1 ? `Added ${rows[0].intake.name} to ${where}` : `Added ${rows.length} things to ${where}`, {
      action: { label: 'Undo', run: () => ids.forEach((id) => actions.deleteLibraryItem(id)) },
    });
    reveal(ids);
  };

  const suggest = (list: Intake[], at: Batch['at'], target?: string) => {
    const rows = list.map((i) => { const k = suggestKind(i); return { intake: i, kind: k, suggested: k }; });
    setBatch((b) => ({ key: b?.key ?? intakeKey(), rows: [...(b && b.target === target ? b.rows : []), ...rows], at, target }));
  };

  /** A drop: onto an item (more images for it), onto a section (things of its kind go straight in), or anywhere
      else (AVA suggests each thing's kind). */
  const handleDrop = async (p: DropPayload, x: number, y: number, target: Element | null) => {
    const l = L.current.lib;
    if (!l) return;
    const itemTarget = target?.closest<HTMLElement>('[data-drop-item]')?.dataset.dropItem;
    const secId = target?.closest<HTMLElement>('[data-sec]')?.dataset.sec ?? null;
    const sec = secId ? l.sections.find((z) => z.id === secId) : undefined;
    const { list, skipped } = await intakesFrom(p);
    if (skipped.length) toast(`Skipped ${skipped.slice(0, 2).join(', ')}${skipped.length > 2 ? ` and ${skipped.length - 2} more` : ''}. A folder takes images, audio, video, .md and .txt.`);
    if (!list.length) return;
    if (itemTarget) {
      const it = sel.libraryItem(getState(), itemTarget);
      const imgs = list.map((i) => (i.media === 'image' ? i.src : i.media === 'video' ? i.poster : undefined)).filter((v): v is string => !!v);
      if (it && imgs.length === list.length) {
        const before = it.images;
        actions.updateLibraryItem(it.id, { images: [...before, ...imgs] });
        toast(`Added ${imgs.length === 1 ? 'an image' : `${imgs.length} images`} to ${it.name}`, { action: { label: 'Undo', run: () => actions.updateLibraryItem(it.id, { images: before }) } });
        return;
      }
    }
    // a section of one kind: what fits becomes that kind, straight away (the same as its Add, without the card)
    if (sec && sec.kind !== 'custom' && list.every((i) => fits(i.media, sec.kind as LibraryKind))) {
      addRows(list.map((i) => ({ intake: i, kind: sec.kind as LibraryKind })), sec.id);
      return;
    }
    // a custom section takes anything: AVA suggests each thing's kind, it lands in that section
    suggest(list, L.current.phone ? null : { x, y }, sec?.kind === 'custom' ? sec.id : undefined);
  };

  /** files chosen without a place (+ › Upload files…, the phone's +): AVA suggests where each goes */
  const onFiles = async (files: File[]) => {
    const { list, skipped } = await fromFiles(files);
    if (skipped.length) toast(`Skipped ${skipped.slice(0, 2).join(', ')}. A folder takes images, audio, video, .md and .txt.`);
    if (list.length) suggest(list, null);
  };

  /** the canvas hands over files: dropped on it (the capture listener below caught where), or picked in the + menu */
  const onCanvasFiles = useCallback((files: File[]) => {
    const d = dropping.current;
    if (d) void L.current.handleDrop({ files, uris: [], text: '', html: '' }, d.x, d.y, d.target);
    else void L.current.onFiles(files);
  }, []);

  const keepBatch = () => {
    const b = L.current.batch;
    if (!b) return;
    setBatch(null);
    addRows(b.rows, b.target);
  };
  const discardBatch = () => {
    const b = L.current.batch;
    b?.rows.forEach((r) => revoke(r.intake));
    setBatch(null);
  };

  /* ---------- making something new: one sheet for every kind, floating above the canvas ---------- */

  /** the open sheet is already in view; this just puts the cursor back in it */
  const revealDraft = () => {
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.lb-make-title')?.focus({ preventScroll: true }));
  };

  const createDraft = (k: LibraryKind, secId: string) => {
    const l = L.current.lib;
    if (!studio || !l || !l.sections.some((x) => x.id === secId)) return;
    const cur = L.current.draft;
    if (cur && cur.kind === k && cur.secId === secId) { revealDraft(); return; }
    if (cur && draftHasContent(cur)) {
      toast(`Add or discard the new ${oneWord(cur.kind)} first.`);
      revealDraft();
      return;
    }
    if (cur) stopAudio(`${cur.key}:`);
    if (L.current.itemId) closeItem();
    setDraft(newDraft(k, secId));
    setQ('');
  };

  const patchDraft = useCallback((p: DraftPatch) => {
    setDraft((d) => (d ? { ...d, ...(typeof p === 'function' ? p(d) : p) } : d));
  }, []);

  const discardDraft = () => {
    const d = L.current.draft;
    if (!d) return;
    stopAudio(`${d.key}:`);
    setDraft(null);
    if (draftHasContent(d)) toast(`Discarded the new ${oneWord(d.kind)}`, { action: { label: 'Undo', run: () => setDraft(d) } });
  };

  const addDraft = () => {
    const d = L.current.draft;
    const l = L.current.lib;
    if (!d || !l) return;
    if (!draftHasContent(d)) {
      toast(`Name the new ${oneWord(d.kind)} first.`);
      document.querySelector<HTMLInputElement>('.lb-make-title')?.focus({ preventScroll: true });
      return;
    }
    const parts = draftParts(d);
    const name = d.name.trim() || `New ${oneWord(d.kind)}`;
    const sectionId = destFor(d.kind, d.secId);
    const place = { libraryId: l.id, sectionId };
    const know = d.prompt.trim();
    let id: string;
    if (d.kind === 'voice') {
      id = actions.addLibraryItem({
        kind: 'voice', name, ...place,
        description: know,
        // DEMO ONLY: with no sample dropped, the voice "speaks" with the closest sample
        audio: parts.audio ?? voiceSampleFor(`${d.name} ${d.prompt}`),
        voice: { accent: ACCENTS[0], settings: { stability: 0.6, style: 0.3, speed: 1 }, takes: [] },
      });
    } else if (d.kind === 'skill') {
      const text = [d.prompt.trim(), ...parts.texts].filter(Boolean).join('\n\n');
      const body = text || `# ${name}\n`;
      id = actions.addLibraryItem({ kind: 'skill', name, description: summaryOf(body, ''), skill: { trigger: '', body }, ...place });
    } else {
      id = actions.addLibraryItem({ kind: d.kind, name, description: know, images: parts.images, video: d.kind === 'character' ? parts.video : undefined, ...place });
    }
    stopAudio(`${d.key}:`);
    setDraft(null);
    markFresh([id]);
    reveal([id]);
    const secTitle = sel.libraryById(getState(), l.id)?.sections.find((x) => x.id === sectionId)?.title ?? l.name;
    toast(`Added ${name} to ${secTitle}`, { action: { label: 'Undo', run: () => actions.deleteLibraryItem(id) } });
  };

  /* ---------- latest values for listeners that live outside render ---------- */

  const L = useRef({ itemId, phone, hits, batch, draft: liveDraft, q, studio, lib, reveal, revealDraft, discardBatch, discardDraft, closeItem, handleDrop, onFiles });
  L.current = { itemId, phone, hits, batch, draft: liveDraft, q, studio, lib, reveal, revealDraft, discardBatch, discardDraft, closeItem, handleDrop, onFiles };

  /* ---------- keys: / to search; Esc steps back one layer at a time (AVA's suggestion, the draft, the inspector,
     the search), then the canvas's own Esc (the tool, the selection) ---------- */

  const escStep = useCallback((e: KeyboardEvent): boolean => {
    if (e.key !== 'Escape' || e.defaultPrevented) return false;
    const c = L.current;
    if (c.batch) c.discardBatch();
    else if (c.draft) c.discardDraft();
    else if (c.itemId) c.closeItem();
    else if (c.q) setQ('');
    else return false;
    e.preventDefault();
    return true;
  }, []);

  useEffect(() => {
    const overlay = () => !!document.querySelector('.menu[role="menu"], .ck2-pop, .dialog, .sheet, [aria-modal="true"]');
    const k = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest?.('input, textarea, select, [contenteditable="true"]');
      const elsewhereFocus = !!t?.closest?.('.ava-dock, .side, .ctray, .sb');
      const mod = e.metaKey || e.ctrlKey || e.altKey;
      if (e.key === '/' && !typing && !mod) {
        if (overlay()) return;
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      // Esc inside AVA, the Claude tray or the sidebar belongs to them
      if (e.key !== 'Escape' || typing || overlay() || elsewhereFocus) return;
      escStep(e);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [escStep]);

  /* ---------- drop anything, anywhere on the page ---------- */

  useEffect(() => {
    let internal: Element | null = null;
    let hideT = 0;
    let raf = 0;
    let pos = { x: 0, y: 0 };
    let last = '';
    let media: Veil['media'] = null;

    const accept = (dt: DataTransfer) => {
      const types = Array.from(dt.types ?? []);
      if (internal) {
        // things dragged inside the Library itself (text, links) are not drops
        if (internal.closest('.lb, .lb-m')) return false;
        if (!types.includes('text/aivideo-asset') && !(internal instanceof HTMLImageElement) && !(internal instanceof HTMLVideoElement)) return false;
      }
      return types.includes('Files') || types.includes('text/aivideo-asset') || types.includes('text/uri-list') || types.includes('text/plain') || types.includes('text/html');
    };
    const hide = () => {
      window.clearTimeout(hideT);
      cancelAnimationFrame(raf);
      raf = 0;
      last = '';
      setVeil(null);
    };
    const look = () => {
      raf = 0;
      const el = document.elementFromPoint(pos.x, pos.y);
      const sec = el?.closest<HTMLElement>('[data-sec]')?.dataset.sec ?? null;
      const item = el?.closest<HTMLElement>('[data-drop-item]')?.dataset.dropItem ?? null;
      const key = `${sec}|${item}|${media}`;
      if (key === last) return;
      last = key;
      setVeil({ sec, item, media });
    };
    // any drag that starts in this window is internal; a text selection starts on a text node, so use its element
    const onStart = (e: DragEvent) => {
      const t = e.target;
      internal = t instanceof Element ? t : t instanceof Node ? t.parentElement ?? document.body : document.body;
    };
    const onEnd = () => { internal = null; hide(); };
    const onOver = (e: DragEvent) => {
      if (!e.dataTransfer || !accept(e.dataTransfer) || !L.current.lib) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = L.current.studio ? 'copy' : 'none';
      window.clearTimeout(hideT);
      hideT = window.setTimeout(hide, 180);
      pos = { x: e.clientX, y: e.clientY };
      media = dragMedia(e.dataTransfer);
      if (!raf) raf = requestAnimationFrame(look);
    };
    /* before anyone handles it: where it landed. The canvas hands its files over during this same event. */
    const onDropCapture = (e: DragEvent) => {
      dropping.current = { x: e.clientX, y: e.clientY, target: document.elementFromPoint(e.clientX, e.clientY) };
      window.setTimeout(() => { dropping.current = null; }, 0);
    };
    const onDrop = (e: DragEvent) => {
      dropping.current = null;
      // the canvas took the files, or the draft card took its media
      if (e.defaultPrevented || !e.dataTransfer || !accept(e.dataTransfer) || !L.current.lib) { internal = null; hide(); return; }
      e.preventDefault();
      const p = captureDrop(e.dataTransfer);
      const target = document.elementFromPoint(e.clientX, e.clientY);
      internal = null;
      hide();
      if (!L.current.studio) { toast('Only the studio adds to this folder.'); return; }
      void L.current.handleDrop(p, e.clientX, e.clientY, target);
    };
    window.addEventListener('dragstart', onStart, true);
    window.addEventListener('dragend', onEnd, true);
    window.addEventListener('dragenter', onOver);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDropCapture, true);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragstart', onStart, true);
      window.removeEventListener('dragend', onEnd, true);
      window.removeEventListener('dragenter', onOver);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDropCapture, true);
      window.removeEventListener('drop', onDrop);
      window.clearTimeout(hideT);
      cancelAnimationFrame(raf);
      dropping.current = null;
    };
  }, []);

  /* ---------- render ---------- */

  const dialogs = (
    <>
      <NewLibraryDialog open={dlg?.t === 'new'} onClose={() => setDlg(null)} onCreate={createLibrary} />
      {lib ? (
        <>
          <RenameLibraryDialog lib={lib} open={dlg?.t === 'rename'} onClose={() => setDlg(null)} onRename={(n) => { actions.renameLibrary(lib.id, n); setDlg(null); toast(`Renamed to ${n}`); }} />
          <DeleteLibraryDialog lib={lib} count={counts.get(lib.id) ?? 0} open={dlg?.t === 'delete'} onClose={() => setDlg(null)} onDelete={deleteLibrary} />
          {dlg?.t === 'kind' && lib.sections.some((x) => x.id === dlg.secId) ? (
            <KindDialog
              section={lib.sections.find((x) => x.id === dlg.secId)!}
              items={items.filter((i) => i.sectionId === dlg.secId)}
              open
              onClose={() => setDlg(null)}
              onApply={(k) => applyKind(dlg.secId, k)}
            />
          ) : null}
        </>
      ) : null}
    </>
  );

  if (!lib) {
    // on the way to the right library: nothing to show for a frame
    if (redirect || filing) return <div className={phone ? 'lb-m' : 'lb'} aria-busy="true" />;
    return (
      <>
        <NoLibrary
          wsName={ws.name}
          studio={studio}
          foreign={foreign ? { name: foreign.name, ws: sel.workspace(s, foreign.workspaceId) } : undefined}
          onNew={() => setDlg({ t: 'new' })}
        />
        {dialogs}
      </>
    );
  }

  const vSec = veil?.sec ? lib.sections.find((x) => x.id === veil.sec) : undefined;
  const overSec = vSec && studio && (vSec.kind === 'custom' || !veil?.media || veil.media === 'mixed' || fits(veil.media, vSec.kind as LibraryKind)) ? vSec.id : null;
  const noMatches = !!hits && hits.size === 0;
  const selected = itemId ? sel.libraryItem(s, itemId) : undefined;
  const switcherProps = {
    lib, libs, counts, studio,
    onSwitch: switchTo,
    onNew: () => setDlg({ t: 'new' }),
    onRename: () => setDlg({ t: 'rename' }),
    onDelete: () => setDlg({ t: 'delete' }),
  } as const;
  const search = <SearchBox q={q} onQ={setQ} inputRef={searchRef} scope={lib.name} />;

  const makeSheet = (docked: boolean) => (liveDraft ? (
    <CreateSheet key={liveDraft.key} draft={liveDraft} patch={patchDraft} onAdd={addDraft} onCancel={discardDraft} docked={docked} />
  ) : null);
  const batchTarget = batch?.target ? lib.sections.find((x) => x.id === batch.target)?.title : undefined;
  const suggestCard = batch ? (
    <SuggestCard
      batch={batch}
      target={batchTarget}
      docked={phone || !batch.at}
      toastOn={toastOn}
      trayOn={trayOn}
      phone={phone}
      onKind={(key, k) => setBatch((b) => (b ? { ...b, rows: b.rows.map((r) => (r.intake.key === key ? { ...r, kind: k } : r)) } : b))}
      onKeep={keepBatch}
      onDiscard={discardBatch}
    />
  ) : null;
  const inspector = itemId ? <InspectorBody itemId={itemId} onClose={closeItem} onMoveKind={changeItemKind} onMoveTo={moveTo} onDelete={deleteItem} onAskAva={askAva} /> : null;
  const veilNode = veil ? <DropVeil veil={veil} studio={studio} lib={lib} /> : null;

  if (phone) {
    return (
      <>
        <PhoneLibrary
          lib={lib}
          items={items}
          hits={hits}
          studio={studio}
          selectedId={itemId}
          fresh={fresh}
          focusSec={focusSec}
          overSec={overSec}
          switcher={<LibrarySwitcher {...switcherProps} variant="title" />}
          search={search}
          toastOn={toastOn}
          trayOn={trayOn}
          renaming={renaming}
          onRenaming={setRenaming}
          ops={ops}
          onOpen={openItem}
          onFiles={(f) => void onFiles(f)}
          onAddSection={addSection}
          elsewhere={elsewhere?.lib ? { name: elsewhere.lib.name, n: elsewhere.n, open: () => openElsewhere(elsewhere.lib!.id) } : null}
        />
        {itemId ? <Sheet open onClose={closeItem} label={selected ? `${selected.name}, ${KIND_LABEL[selected.kind].one.toLowerCase()}` : 'Library item'} className="lb-insp-sheet">{inspector}</Sheet> : null}
        {liveDraft ? <Sheet open onClose={discardDraft} label={`New ${oneWord(liveDraft.kind)}`} className="lb-make-sheet">{makeSheet(true)}</Sheet> : null}
        {suggestCard}
        {veilNode}
        {dialogs}
      </>
    );
  }

  // a narrow page (tablet, or AVA open beside it): the inspector takes the whole width
  const narrow = vw <= 640;
  const inspW = itemId ? (narrow ? vw - 24 : selected?.kind === 'skill' ? 520 : 380) : 0;
  const rightInset = inspW ? inspW + 24 : 0;
  // the floating chrome steps aside as the page narrows (classes, not container queries: a container would
  // become the containing block of the fixed drop veil and AVA card, and offset them by the sidebar)
  const widths = `${vw <= 1120 ? ' is-w1120' : ''}${vw <= 1000 ? ' is-w1000' : ''}${vw <= 820 ? ' is-w820' : ''}${narrow ? ' is-w640' : ''}`;

  const chrome = (
    <>
      <header className="lb-top">
        {lead ?? <LibrarySwitcher {...switcherProps} variant="pill" />}
        <span className="spacer" />
        {search}
        {views}
      </header>
      {noMatches ? (
        <div className="lb-nomatch glass" role="status">
          <span>{elsewhere?.lib ? `Nothing in ${lib.name} matches. ${elsewhere.n} in ${elsewhere.lib.name}.` : `Nothing matches “${q.trim()}”. Search looks at names, what AVA and Claude read, and tags.`}</span>
          {elsewhere?.lib ? <button type="button" className="btn xs" onClick={() => openElsewhere(elsewhere.lib!.id)}>Open {elsewhere.lib.name}</button> : null}
          <button type="button" className="btn xs ghost" onClick={() => setQ('')}>Clear</button>
        </div>
      ) : hits && elsewhere?.lib ? (
        <div className="lb-nomatch glass is-quiet" role="status">
          <span>Also {elsewhere.total} in other folders</span>
          <button type="button" className="btn xs" onClick={() => openElsewhere(elsewhere.lib!.id)}>Open {elsewhere.lib.name}</button>
        </div>
      ) : null}
    </>
  );

  return (
    <div
      ref={rootRef}
      className={`lb${itemId ? ' has-insp' : ''}${trayOn ? ' is-tray' : ''}${toastOn ? ' is-toast' : ''}${widths}`}
      style={{ '--lb-right': `${rightInset}px` } as CSSProperties}
    >
      <LibraryCanvas
        key={lib.id}
        lib={lib}
        wsName={ws.name}
        items={items}
        hits={hits}
        studio={studio}
        selectedId={itemId}
        fresh={fresh}
        overSec={overSec}
        focusSec={focusSec}
        renaming={renaming}
        onRenaming={setRenaming}
        ops={ops}
        rightInset={rightInset}
        zoomLift={trayOn ? 84 : 0}
        apiRef={api}
        onOpen={openItem}
        onMoveItem={moveItem}
        onDeleteItem={onDeleteItem}
        onAddSection={onAddSection}
        onFiles={onCanvasFiles}
        onKeyDown={escStep}
        chrome={chrome}
      />
      {itemId ? (
        <aside tabIndex={-1} className={`lb-insp glass${!narrow && selected?.kind === 'skill' ? ' wide' : ''}`} aria-label={selected ? `${selected.name}, ${KIND_LABEL[selected.kind].one.toLowerCase()}` : 'Library item'} key="insp">
          {inspector}
        </aside>
      ) : null}
      {liveDraft ? (
        <div className="lb-make-veil" data-ck-own="" onPointerDown={(e) => { if (e.target === e.currentTarget && !draftHasContent(liveDraft)) discardDraft(); }}>
          {makeSheet(false)}
        </div>
      ) : null}
      {suggestCard}
      {veilNode}
      {dialogs}
    </div>
  );
}


/* ====================================================================================================
   no library to show
   ==================================================================================================== */

function NoLibrary({ wsName, studio, foreign, onNew }: { wsName: string; studio: boolean; foreign?: { name: string; ws: { id: string; name: string } }; onNew: () => void }) {
  return (
    <div className="lb-none">
      <div className="lb-none-in">
        <span className="lb-none-ic" aria-hidden="true"><Icon name="library" size={26} /></span>
        {foreign ? (
          <>
            <h1 className="lb-none-h">{foreign.name} isn’t available here</h1>
            <p>It belongs to another team.</p>
            <div className="lb-none-a">
              {studio ? <button type="button" className="btn ink" onClick={() => actions.setWorkspace(foreign.ws.id)}>Switch to {foreign.ws.name}</button> : null}
              <button type="button" className="btn" onClick={() => navigate(routes.library(), { replace: true })}>Open the Library</button>
            </div>
          </>
        ) : (
          <>
            <h1 className="lb-none-h">No folders yet</h1>
            <p>{studio
              ? 'A folder holds characters, voices, products, styles, brand, skills and plain files, in sections. AVA and Claude use what’s in it.'
              : 'The studio sets one up as they make things for you.'}</p>
            {studio ? <div className="lb-none-a"><button type="button" className="btn ink" onClick={onNew}><Icon name="plus" />New folder</button></div> : null}
          </>
        )}
      </div>
    </div>
  );
}

/* ====================================================================================================
   dropping
   ==================================================================================================== */

function DropVeil({ veil, studio, lib }: { veil: Veil; studio: boolean; lib: { name: string; sections: { id: string; title: string; kind: SectionKind }[] } }) {
  const s = useAppState();
  let title = `Drop to add to ${lib.name}`;
  let sub = 'On a section to file it there. Anywhere else, AVA suggests where it goes.';
  const sec = veil.sec ? lib.sections.find((x) => x.id === veil.sec) : undefined;
  if (!studio) { title = 'Only the studio adds to this folder'; sub = ''; }
  else if (veil.item) { const it = sel.libraryItem(s, veil.item); title = `Drop to add images to ${it?.name ?? 'this item'}`; sub = ''; }
  else if (sec && sec.kind === 'custom') { title = `Drop into ${sec.title}`; sub = 'AVA suggests what kind each thing is.'; }
  else if (sec) {
    const k = sec.kind as LibraryKind;
    const ok = !veil.media || veil.media === 'mixed' || fits(veil.media, k);
    title = ok ? `Drop into ${sec.title}` : veil.media === 'audio' ? 'Audio goes in a Voices section' : veil.media === 'text' || veil.media === 'link' ? 'Text and links become skills' : `${sec.title} takes ${KIND_LABEL[k].many.toLowerCase()}, not this`;
    sub = ok ? '' : 'Drop it anyway and AVA files it in the right section.';
  }
  return (
    <div className={`lb-veil${sec || veil.item ? ' is-target' : ''}`} aria-hidden="true">
      <div className="lb-veil-msg glass">
        <Icon name="upload" size={18} />
        <span><b>{title}</b>{sub ? <small>{sub}</small> : null}</span>
      </div>
    </div>
  );
}

function SuggestCard({ batch, target, docked, toastOn, trayOn, phone, onKind, onKeep, onDiscard }: {
  batch: Batch;
  target?: string;
  docked: boolean;
  toastOn: boolean;
  trayOn: boolean;
  phone: boolean;
  onKind: (key: string, k: LibraryKind) => void;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => { keepRef.current?.focus({ preventScroll: true }); }, [batch.key, batch.rows.length]);
  useLayoutEffect(() => {
    if (docked || !batch.at || !ref.current) { setPos(null); return; }
    // stay inside the Library's own area (not over the sidebar or the AVA dock)
    const r = ref.current.getBoundingClientRect();
    const box = ref.current.parentElement?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    setPos({
      left: clamp(batch.at.x - 28, box.left + 12, Math.max(box.left + 12, box.right - r.width - 12)),
      top: clamp(batch.at.y - 28, box.top + 12, Math.max(box.top + 12, box.bottom - r.height - 12)),
    });
  }, [docked, batch.at?.x, batch.at?.y, batch.rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const session = batch.rows.some((r) => r.intake.session);
  const one = batch.rows.length === 1 ? batch.rows[0] : null;
  const style: CSSProperties | undefined = !docked && batch.at ? (pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }) : undefined;

  return (
    <div
      ref={ref}
      className={`lb-suggest glass${docked ? ' docked' : ''}${phone ? ' phone' : ''}${phone && toastOn ? ' is-toast' : ''}${phone && trayOn ? ' is-tray' : ''}`}
      role="dialog"
      aria-label="AVA suggests where this goes"
      style={style}
    >
      <header className="lb-sg-h">
        <AvaGlyph size={16} />
        <span className="lb-sg-ava">AVA</span>
        <span className="spacer" />
        <button type="button" className="ib sm" onClick={onDiscard} aria-label="Don’t add" title="Don’t add  Esc"><Icon name="close" /></button>
      </header>
      {one ? (
        <div className="lb-sg-one">
          <Thumb i={one.intake} />
          <div className="lb-sg-t">
            <p className="lb-sg-q">{kindSentence(one.suggested)} Keep it{target ? ` in ${target}` : ''} as {article(one.kind)} {KIND_LABEL[one.kind].one.toLowerCase()}?</p>
            <span className="lb-sg-name ellipsis">{one.intake.name}</span>
            <div className="lb-sg-row">
              <KindSelect row={one} onKind={onKind} />
              <button ref={keepRef} type="button" className="btn sm lb-ava-btn" onClick={onKeep}>Keep</button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <p className="lb-sg-q lb-sg-lead">AVA sorted {batch.rows.length} things{target ? ` for ${target}` : ''}. Change any kind, then keep them.</p>
          <ul className="lb-sg-list" data-wheel="">
            {batch.rows.map((r) => (
              <li key={r.intake.key}>
                <Thumb i={r.intake} />
                <span className="lb-sg-name ellipsis">{r.intake.name}</span>
                <KindSelect row={r} onKind={onKind} />
              </li>
            ))}
          </ul>
          <div className="lb-sg-f">
            <button type="button" className="btn ghost sm" onClick={onDiscard}>Don’t add</button>
            <button ref={keepRef} type="button" className="btn sm lb-ava-btn" onClick={onKeep}>Keep all</button>
          </div>
        </>
      )}
      {session ? <p className="lb-note">Audio, clips and large files stay in this browser tab only.</p> : null}
    </div>
  );
}

const article = (k: LibraryKind) => (k === 'brand' ? 'part of the' : /^[aeiou]/i.test(KIND_LABEL[k].one) ? 'an' : 'a');

function KindSelect({ row, onKind }: { row: Row; onKind: (key: string, k: LibraryKind) => void }) {
  const options = LIBRARY_KINDS.filter((k) => fits(row.intake.media, k));
  if (options.length < 2) return <span className="lb-sg-only">{KIND_LABEL[row.kind].one}</span>;
  return (
    <span className="lb-sg-sel">
      <select value={row.kind} onChange={(e) => onKind(row.intake.key, e.target.value as LibraryKind)} aria-label={`Kind for ${row.intake.name}`}>
        {options.map((k) => <option key={k} value={k}>{KIND_LABEL[k].one}</option>)}
      </select>
      <Icon name="chevronDown" size={14} />
    </span>
  );
}

function Thumb({ i }: { i: Intake }) {
  const src = i.media === 'image' ? i.src : i.poster;
  return (
    <span className="lb-sg-th">
      {src ? <img src={src} alt="" draggable={false} /> : <Icon name={i.media === 'audio' ? 'wave' : i.media === 'video' ? 'film' : 'skill'} size={18} />}
    </span>
  );
}
