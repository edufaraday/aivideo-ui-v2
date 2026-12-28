/* What the Library's front page and a folder share (prefix lf-): a grid of things, the panel a thing opens in, the
   sheet a new thing is made in, the four things a folder is filled with, and the words Personal and Team. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Library, LibraryItem, LibraryKind } from '@/data/types';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { openChat } from '@/shell/side';
import { Icon } from '@/ui/Icon';
import { Avatar, Menu, Sheet } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { waveBars } from './audio';
import { PHONE, useMedia } from './bits';
import { CreateSheet, draftHasContent, newDraft, oneWord, type Draft, type DraftPatch } from './Create';
import { InspectorBody } from './Inspector';
import { ItemViewer } from './Viewer';
import { arrived, carryThings, pick, pickClick, useCarry, useFresh, usePicked } from './dnd';
import { AdMark } from './ads';
import { fromFiles } from './intake';
import { kindsFor } from './model';
import { Tile } from './Tiles';
import { castThing, commitDraft, deleteThing, everyFolderIn, folderLabel, foldersIn, groupFor, moveThing, scopeOf, shareThing, useMaking, type Peek, type Scope } from './space';
import { navigate, routes } from '@/app/router';
import { openRender } from '@/screens/project/renders';

type MenuItems = Parameters<typeof Menu>[0]['items'];

/* ---------- Personal and Team ---------- */

/** what each space is, said once, wherever it is named */
export const SPACE: Record<Scope, { name: string; who: string; icon: string }> = {
  team: { name: 'Team', who: 'Everyone in the studio', icon: 'users' },
  mine: { name: 'Personal', who: 'Only you', icon: 'lock' },
};

/* ---------- a grid of things ---------- */

/** What can be done to a thing without opening it: file it somewhere else, hand it to the team, take it back. */
function thingMenu(item: LibraryItem, onOpen: (id: string) => void, opened = false, /** after it is deleted */ onGone?: () => void): MenuItems {
  const s = getState();
  const here = sel.libraryById(s, item.libraryId);
  const scope: Scope = here ? scopeOf(here) : 'team';
  const team = everyFolderIn(s, 'team').filter((l) => l.id !== here?.id);
  const mine = everyFolderIn(s, 'mine').filter((l) => l.id !== here?.id);
  const render = item.renderId ? sel.version(s, item.renderId) : undefined;
  // opened in the viewer already: no "Open", and its ID can be copied
  const out: MenuItems = opened ? [] : [{ label: render ? 'Open the render' : 'Open', icon: render ? 'render' : KIND_LABEL[item.kind].icon, onSelect: () => onOpen(item.id) }];
  // a render knows the project it came from
  if (render) out.push({ label: 'Open its project', icon: 'film', onSelect: () => navigate(routes.project(render.projectId, { tl: sel.timelines(s, render.projectId)[0]?.id === render.timelineId ? undefined : render.timelineId })) });
  // a plain picture or clip can become a character, a product or a style; a sound can become a voice
  const casts = item.kind === 'file' && !item.renderId ? kindsFor(item).filter((k) => k === 'character' || k === 'product' || k === 'style' || k === 'voice') : [];
  // each long list is one line that opens it, so the menu stays a handful of lines
  out.push('sep');
  if (casts.length) out.push({ label: 'Make it a', icon: 'sparkle', items: casts.map((k) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => castThing(item.id, k) })) });
  if (scope === 'mine') {
    if (team.length) out.push({ label: 'Share with the team', icon: 'users', items: team.map((l) => ({ label: folderLabel(s, l), icon: 'folder', onSelect: () => shareThing(item.id, l.id) })) });
    if (mine.length) out.push({ label: 'Move to', icon: 'folder', items: mine.map((l) => ({ label: folderLabel(s, l), icon: 'folder', onSelect: () => moveThing(item.id, l.id) })) });
  } else {
    if (team.length) out.push({ label: 'Move to', icon: 'folder', items: team.map((l) => ({ label: folderLabel(s, l), icon: 'folder', onSelect: () => moveThing(item.id, l.id) })) });
    out.push({ label: 'Keep a copy in Personal', icon: 'lock', onSelect: () => {
      const { id: _id, ...rest } = structuredClone(item);
      const lib = actions.myLibrary();
      const id = actions.addLibraryItem({ ...rest, usedIn: [], libraryId: lib, sectionId: groupFor(lib, item.kind) });
      toast(`A copy of ${item.name} is in Personal`, { action: { label: 'Undo', run: () => actions.deleteLibraryItem(id) } });
    } });
  }
  if (opened) out.push({ label: 'Copy ID', icon: 'copy', onSelect: () => void copyText(item.id, 'Copied the ID') });
  // a render taken out of a folder is still the project's: only its place here goes
  out.push('sep', { label: render ? 'Remove from this folder' : 'Delete', icon: 'trash', danger: true, onSelect: () => deleteThing(item, onGone) });
  // no rule at the top, and never two in a row
  return out.filter((it, i) => it !== 'sep' || (i > 0 && out[i - 1] !== 'sep'));
}

export function ThingGrid({ items, selectedId, showBy, onOpen, lead, dim }: {
  items: LibraryItem[];
  selectedId?: string;
  /** in the team's space every thing says who made it */
  showBy?: boolean;
  onOpen: (id: string) => void;
  /** a first cell (the "New …" tile) */
  lead?: ReactNode;
  /** search: what does not match steps back */
  dim?: Set<string> | null;
}) {
  const s = useAppState();
  const making = useMaking();
  const studio = s.viewer.role === 'studio';
  const picked = usePicked();
  const carry = useCarry();
  const fresh = useFresh();
  const carried = carry?.what === 'things' ? carry.ids : null;
  const live = useRef({ onOpen });
  live.current = { onOpen };
  /** a render opens as a render, with its notes: the same viewer the project uses */
  const open = useCallback((id: string) => { if (!openAsRender(id)) live.current.onOpen(id); }, []);
  return (
    <div className="lf-grid">
      {lead}
      {items.map((it) => (
        <div
          key={it.id} data-thing={it.id}
          className={`lf-thing${making.has(it.id) ? ' is-making' : ''}${dim && !dim.has(it.id) ? ' is-dim' : ''}${it.renderId ? ' is-render' : ''}${picked.has(it.id) ? ' is-picked' : ''}${carried?.includes(it.id) ? ' is-carried' : ''}${fresh.has(it.id) ? ' is-new' : ''}`}
          // a thing is picked up to be put somewhere else; with ⌘, Shift, or once something is picked, a click picks
          draggable={studio || undefined}
          onDragStart={studio ? (e) => carryThings(e, it.id) : undefined}
          onClickCapture={studio ? (e) => {
            if (!(e.target as HTMLElement).closest('.lb-it')) return;
            if (pickClick(e, it.id)) { e.preventDefault(); e.stopPropagation(); }
          } : undefined}
        >
          <Tile item={it} onOpen={open} selected={selectedId === it.id} />
          {studio ? <button type="button" className="lf-pick" role="checkbox" aria-checked={picked.has(it.id)} aria-label={`Select ${it.name}`} title="Select" onClick={() => pick.toggle(it.id)}><Icon name="check" size={12} /></button> : null}
          {it.renderId ? <RenderMark item={it} /> : <AdMark item={it} />}
          {making.has(it.id) ? <span className="lf-making" aria-live="polite">AVA is drawing it</span> : null}
          {showBy ? <span className="lf-by"><Avatar person={sel.person(s, it.by)} size="xs" title={`Made by ${sel.person(s, it.by).name}`} /></span> : null}
          {studio ? (
            <Menu
              align="end" width={236}
              items={thingMenu(it, open)}
              trigger={(t) => <button type="button" className="lf-more" aria-label={`More for ${it.name}`} title="More" {...t}><Icon name="more" size={15} /></button>}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** A thing that is a render opens in the render viewer (true), with the notes that belong to it. */
export function openAsRender(itemId: string): boolean {
  const s = getState();
  const it = sel.libraryItem(s, itemId);
  if (!it?.renderId || !sel.version(s, it.renderId)) return false;
  openRender(it.renderId);
  return true;
}

/** what marks a render among the files of a folder: that it is one, and the notes waiting on it */
export function RenderMark({ item }: { item: LibraryItem }) {
  const s = useAppState();
  const v = item.renderId ? sel.version(s, item.renderId) : undefined;
  if (!v) return null;
  const all = s.notes.filter((n) => n.versionId === v.id);
  const open = all.filter((n) => n.status === 'open' || n.status === 'claude').length;
  return (
    <span className="lf-render" title={`A render of ${sel.project(s, v.projectId)?.title ?? 'a project'}${all.length ? `, ${all.length} ${all.length === 1 ? 'comment' : 'comments'}` : ''}`}>
      <Icon name="render" size={13} />Render
      {all.length ? <b className={open ? 'is-open' : ''}><Icon name="note" size={12} />{open || all.length}</b> : null}
    </span>
  );
}

/** the dashed square that starts a new thing, first in a grid */
export function NewTile({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="place-newtile" onClick={onClick}>
      <span className="place-newtile-sq"><Icon name="plus" size={22} /></span>
      <span className="place-newtile-l">{label}</span>
    </button>
  );
}

/* ---------- what shows through a cover ---------- */

/** one sheet of a folder's contents: its picture, or a sign of what it is */
export function PeekSheet({ p, style }: { p: Peek; style?: CSSProperties }) {
  return (
    <span className={`lf-sheet k-${p.kind}${p.src ? '' : ' is-sign'}${p.src?.endsWith('.webp') ? ' is-cut' : ''}`} style={style}>
      {p.src ? <img src={p.src} alt="" loading="lazy" decoding="async" draggable={false} />
        : p.kind === 'voice' || p.kind === 'file' ? <Bars seed={p.id} n={14} />
        : <Icon name={KIND_LABEL[p.kind].icon} size={22} />}
    </span>
  );
}

export function Bars({ seed, n = 24 }: { seed: string; n?: number }) {
  return <span className="lf-bars" aria-hidden="true">{waveBars(seed, n).map((h, i) => <i key={i} style={{ height: `${Math.max(12, Math.round(h * 100))}%` }} />)}</span>;
}

/* ---------- the panel a thing opens in ---------- */

export function ItemPanel({ itemId, onClose, onOpen }: { itemId: string; onClose: () => void; /** open another thing in its place: left and right walk the page */ onOpen?: (id: string) => void }) {
  const s = useAppState();
  const phone = useMedia(PHONE);
  const item = sel.libraryItem(s, itemId);
  const here = !!item && item.workspaceId === s.workspaceId;
  const label = item ? `${item.name}, ${KIND_LABEL[item.kind].one.toLowerCase()}` : 'File';
  // Esc closes it, unless something of its own (a menu, a field) is taking the key
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('.menu[role="menu"], .dialog, .lb-make')) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  /* the things on the page behind, in the order they are shown there (a render opens as a render, so it is not one) */
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    const seen = [...new Set([...document.querySelectorAll<HTMLElement>('.lf-thing[data-thing]:not(.is-render)')].map((el) => el.dataset.thing ?? ''))].filter(Boolean);
    setOrder(seen.includes(itemId) ? seen : []);
  }, [itemId, s.library]);

  if (!item || !here) {
    return (
      <Sheet open onClose={onClose} label={label} className="lb-insp-sheet" width={phone ? undefined : 520}>
        <InspectorBody itemId={itemId} onClose={onClose} onMoveKind={castThing} onMoveTo={(id, lib, sec) => moveThing(id, lib, sec)} onDelete={(it) => deleteThing(it, onClose)} onAskAva={openChat} />
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} label={label} className="lv lb-insp-sheet">
      <ItemViewer item={item} siblings={order} onStep={onOpen} onClose={onClose} onAskAva={openChat} onMoveKind={castThing} menu={thingMenu(item, () => {}, true, onClose)} />
    </Sheet>
  );
}

/* ---------- making something new ---------- */

export type Making = { draft: Draft; libId: string; secId?: string };

/** start a draft of `kind` that will land in `libId` */
export const startMaking = (kind: LibraryKind, libId: string, secId?: string): Making => ({ draft: newDraft(kind, secId ?? ''), libId, secId });

/** One sheet for every kind, over the page. Where the thing will live is said on the sheet, and can be changed
    there: a folder of the team's, or one of your own. */
export function MakeSheet({ making, onChange, onDone }: {
  making: Making;
  onChange: (m: Making | null) => void;
  /** the new thing's id, and where it went */
  onDone: (id: string, libId: string) => void;
}) {
  const s = useAppState();
  const phone = useMedia(PHONE);
  const { draft, libId } = making;
  const lib = sel.libraryById(s, libId);
  const patch = (p: DraftPatch) => onChange({ ...making, draft: { ...draft, ...(typeof p === 'function' ? p(draft) : p) } });
  const cancel = () => {
    onChange(null);
    if (draftHasContent(draft)) toast(`Discarded the new ${oneWord(draft.kind)}`, { action: { label: 'Undo', run: () => onChange(making) } });
  };
  const add = () => {
    if (!draftHasContent(draft)) {
      toast(`Name the new ${oneWord(draft.kind)} first.`);
      document.querySelector<HTMLInputElement>('.lb-make-title')?.focus({ preventScroll: true });
      return;
    }
    const id = commitDraft(draft, libId, making.secId);
    if (!id) return;
    onChange(null);
    onDone(id, libId);
  };
  const scope: Scope = lib ? scopeOf(lib) : 'team';
  const dest = (l: Library) => ({ label: folderLabel(s, l), checked: l.id === libId, onSelect: () => onChange({ ...making, libId: l.id, secId: undefined }) });
  const team = everyFolderIn(s, 'team'), mine = everyFolderIn(s, 'mine');
  const where = (
    <Menu
      placement="top" width={260}
      items={[
        { header: 'The team sees it' }, ...team.map(dest),
        'sep', { header: 'Only you see it' }, ...mine.map(dest),
        ...(mine.length ? [] : [{ label: 'Sketchbook', onSelect: () => onChange({ ...making, libId: actions.myLibrary(), secId: undefined }) }]),
      ]}
      trigger={(t) => (
        <button type="button" className="lf-where" {...t} title="Where it will live">
          <Icon name={SPACE[scope].icon} size={14} />
          <span className="ellipsis">{lib?.name ?? 'Choose a folder'}</span>
          <Icon name="chevronDown" size={12} />
        </button>
      )}
    />
  );
  const sheet = <CreateSheet key={draft.key} draft={draft} patch={patch} onAdd={add} onCancel={cancel} docked={phone} where={where} />;
  if (phone) return <Sheet open onClose={cancel} label={`New ${oneWord(draft.kind)}`} className="lb-make-sheet">{sheet}</Sheet>;
  return (
    <div className="lb-make-veil lf-make-veil" onPointerDown={(e) => { if (e.target === e.currentTarget && !draftHasContent(draft)) cancel(); }}>
      {sheet}
    </div>
  );
}

/** What a folder (or the top of a space) is filled with, always the same four, in the same order:
    a section, a folder, files from the computer, renders from the projects. */
export function FolderActions({ onSection, onFolder, onFiles, onRender, children }: {
  onSection: () => void;
  onFolder: () => void;
  onFiles: (files: File[]) => void;
  onRender: () => void;
  /** at the end of the row, set apart: what is made here (characters, styles, voices…) */
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="lf-acts" role="toolbar" aria-label="Add">
      <button type="button" className="lf-act" onClick={onSection}><Icon name="divider" size={16} />New section</button>
      <button type="button" className="lf-act" onClick={onFolder}><Icon name="folder" size={16} />New folder</button>
      <button type="button" className="lf-act" onClick={() => input.current?.click()}><Icon name="upload" size={16} />Upload</button>
      <button type="button" className="lf-act" onClick={onRender}><Icon name="render" size={16} />From Project</button>
      <input ref={input} type="file" multiple hidden accept="image/*,video/*,audio/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      {children ? <><span className="spacer" />{children}</> : null}
    </div>
  );
}

/** "New": everything that can be put in a place, behind one button. A folder, files from the computer, a render
    from a project, a section to sort folders under; inside a folder, also the things that are made there. */
export function AddMenu({ onFolder, onFiles, onRender, onSection, onKind }: {
  onFolder: () => void;
  onFiles: (files: File[]) => void;
  onRender: () => void;
  onSection: () => void;
  onKind?: (k: LibraryKind) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const kind = (k: LibraryKind) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => onKind?.(k) });
  return (
    <>
      <Menu
        align="end" width={220}
        items={[
          { label: 'Folder', icon: 'folder', onSelect: onFolder },
          { label: 'Upload files', icon: 'upload', onSelect: () => input.current?.click() },
          { label: 'From Project', icon: 'render', onSelect: onRender },
          { label: 'Section', icon: 'divider', onSelect: onSection },
          ...(onKind ? ['sep' as const, { header: 'Make' }, kind('character'), kind('style'), kind('voice'), kind('product'), { label: 'Brand item', icon: KIND_LABEL.brand.icon, onSelect: () => onKind('brand') }, kind('skill')] : []),
        ]}
        trigger={(t) => <button type="button" className="btn ink sm place-new" {...t}><Icon name="plus" size={15} />New</button>}
      />
      <input ref={input} type="file" multiple hidden accept="image/*,video/*,audio/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
    </>
  );
}

/** "New": the four kinds people make most, then the rest, a folder, and files from the computer */
export function NewMenu({ onKind, onFolder, onFiles, label = 'New', quiet }: {
  onKind: (k: LibraryKind) => void;
  onFolder?: () => void;
  /** left out where Upload has its own button: the menu then makes resources only */
  onFiles?: (files: File[]) => void;
  label?: string;
  quiet?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const kind = (k: LibraryKind) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => onKind(k) });
  return (
    <>
      <Menu
        align="end" width={220}
        items={[
          { header: 'Make' }, kind('character'), kind('style'), kind('voice'), kind('product'),
          'sep', { label: 'Brand item', icon: KIND_LABEL.brand.icon, onSelect: () => onKind('brand') }, kind('skill'),
          ...(onFolder || onFiles ? ['sep' as const] : []),
          ...(onFolder ? [{ label: 'Folder', icon: 'folder', onSelect: onFolder }] : []),
          ...(onFiles ? [{ label: 'Upload files', icon: 'upload', onSelect: () => input.current?.click() }] : []),
        ]}
        trigger={(t) => <button type="button" className={quiet ? 'btn sm place-new' : 'btn ink sm place-new'} {...t}><Icon name="plus" size={15} />{label}</button>}
      />
      <input ref={input} type="file" multiple hidden accept="image/*,video/*,audio/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles?.(f); }} />
    </>
  );
}

/** Files nobody said where to put are kept all the same: the team's in "Unsorted", one's own in the sketchbook.
    Returns the folder they went to. */
export function keepFiles(files: File[], scope: Scope): string {
  const dest = scope === 'mine' ? actions.myLibrary()
    : foldersIn(getState(), 'team').find((l) => l.name === 'Unsorted')?.id ?? actions.createLibrary('Unsorted', 'Files nobody has put away yet.');
  void bringFiles(files, dest);
  return dest;
}

/** Files from the computer become plain files in a folder (pictures, clips and sound; the rest is skipped). */
export async function bringFiles(files: File[], libId: string, secId?: string): Promise<string[]> {
  const { list, skipped } = await fromFiles(files);
  const lib = sel.libraryById(getState(), libId);
  if (!lib) return [];
  const media = list.filter((i) => (i.media === 'image' || i.media === 'video' || i.media === 'audio') && i.src);
  if (skipped.length || media.length < list.length) toast('A folder takes pictures, clips and sound. The rest was skipped.');
  if (!media.length) return [];
  const sectionId = secId && lib.sections.some((x) => x.id === secId) ? secId : groupFor(libId, 'file');
  const ids = [...media].reverse().map((i) => actions.addLibraryItem({
    kind: 'file', name: i.name, description: '', libraryId: libId, sectionId,
    images: i.media === 'image' ? [i.src!] : i.poster ? [i.poster] : [],
    video: i.media === 'video' ? i.src : undefined,
    audio: i.media === 'audio' ? i.src : undefined,
    file: { type: i.media as 'image' | 'video' | 'audio', ext: i.media === 'image' ? 'png' : i.media === 'video' ? 'mp4' : 'mp3' },
  })).reverse();
  const sec = sel.libraryById(getState(), libId)?.sections.find((x) => x.id === sectionId);
  const where = secId && sec ? `${sec.title}, in ${lib.name}` : lib.name;
  toast(ids.length === 1 ? `${media[0].name} is in ${where}` : `${ids.length} files are in ${where}`, { action: { label: 'Undo', run: () => ids.forEach((id) => actions.deleteLibraryItem(id)) } });
  // on the page that shows them, they are seen to land
  arrived(ids);
  return ids;
}
