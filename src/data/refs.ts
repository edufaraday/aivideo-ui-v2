/* Things a sentence can point at.

   A project, a board, something in Storage, a conversation, a folder: each exists already, has a name people
   use and knows something. "/" in a field reaches all of them the same way (ui/RefPicker), and what is picked
   rides along as context: the new project knows it from its first moment (ProjectContext.refs). This file turns
   a pointer into what a person recognises (a name, a picture, where it lives, what it carries) and finds
   pointers by name. */
import { docHtml, fmtAgo, KIND_LABEL, sel } from './store';
import type { Aspect, IntegrationId, LibraryItem, Ref, RefKind, State } from './types';
import { ADS, feed, INTEGRATIONS, integration, isAds, isConnected, isMessages, placesOf, sourceId, sourceOf } from './integrations';

export interface RefInfo {
  ref: Ref;
  key: string;
  name: string;
  /** what it is, in a word: Project, Board, Footage, Character… */
  kind: string;
  icon: string;
  image?: string;
  /** it moves, or it sounds: the picker plays it (a clip, a project's latest render, a voice) */
  video?: string;
  audio?: string;
  /** one quiet line that its row in a list does not already say */
  note?: string;
  aspect?: Aspect;
  /** where it lives or stands */
  where?: string;
  /** what it carries, as a few short facts */
  facts: string[];
  updatedAt?: string;
  href: string;
  /** a place of something the organization connected (a channel, an ad account): read where it is used */
  source?: { id: IntegrationId; place: string };
}

export const refKey = (r: Ref) => `${r.kind}:${r.id}`;
export const REF_KINDS: { kind: RefKind; many: string; icon: string }[] = [
  { kind: 'project', many: 'Projects', icon: 'projects' },
  { kind: 'board', many: 'Boards', icon: 'board' },
  { kind: 'thing', many: 'Storage', icon: 'library' },
  { kind: 'talk', many: 'Chats', icon: 'chat' },
  { kind: 'folder', many: 'Folders', icon: 'folder' },
  { kind: 'source', many: 'Sources', icon: 'link' },
];

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const FILE_WORD: Record<string, string> = { video: 'Footage', image: 'Picture', audio: 'Sound', code: 'Code', other: 'Document' };
const FILE_ICON: Record<string, string> = { video: 'film', image: 'image', audio: 'wave', code: 'code', other: 'doc' };

export const thingWord = (it: LibraryItem) => (it.renderId ? 'Render' : it.kind === 'file' ? FILE_WORD[it.file?.type ?? 'other'] : KIND_LABEL[it.kind].one);
export const thingIcon = (it: LibraryItem) => (it.kind === 'file' ? FILE_ICON[it.file?.type ?? 'other'] : KIND_LABEL[it.kind].icon);

export function refInfo(s: State, ref: Ref): RefInfo | null {
  const key = refKey(ref);
  if (ref.kind === 'source') {
    const at = sourceOf(ref.id);
    if (!at || !isConnected(s, at.id)) return null;
    const i = integration(at.id);
    const said = isMessages(at.id) ? feed(at.id, at.place) : [];
    const newest = said[0];
    return {
      ref, key, name: at.place, kind: i.name, icon: 'link', source: at,
      where: isAds(at.id) ? `${ADS.length} ads running` : newest ? `${sel.person(s, newest.who).short}, ${newest.minutesAgo < 60 ? `${newest.minutesAgo} min ago` : `${Math.round(newest.minutesAgo / 60)} h ago`}` : i.account,
      facts: isAds(at.id) ? ['Spend and results per ad', 'What the best ones share'] : [count(said.length, 'new message')],
      href: `/context?tab=sources&at=${at.id}`,
    };
  }
  if (ref.kind === 'project') {
    const p = sel.project(s, ref.id);
    if (!p) return null;
    const board = p.task ? sel.board(s, p.task.boardId) : undefined;
    const col = board?.columns.find((c) => c.id === p.task?.col);
    const open = sel.openNotes(s, p.id).length;
    const renders = p.versionIds.length;
    const last = sel.versions(s, p.id).reduce<{ n: number; src: string } | undefined>((a, v) => (!a || v.n > a.n ? v : a), undefined);
    return {
      ref, key, name: p.title, kind: 'Project', icon: 'projects', image: p.poster || undefined, aspect: p.aspect,
      video: last?.src || undefined,
      note: [last ? `Render ${last.n}` : '', open ? count(open, 'open comment') : ''].filter(Boolean).join(' · ') || undefined,
      where: board && col ? `${col.name} · ${board.name}` : sel.folder(s, p.folderId)?.name ?? sel.statusLabel(s, p),
      facts: [renders ? count(renders, 'render') : 'No render yet', ...(open ? [count(open, 'open comment')] : []), p.aspect],
      updatedAt: p.updatedAt, href: `/p/${p.id}`,
    };
  }
  if (ref.kind === 'board') {
    const b = sel.board(s, ref.id);
    if (!b) return null;
    const cards = sel.cards(s, b.id);
    const done = new Set(b.columns.filter((c) => c.done).map((c) => c.id));
    const open = cards.filter((c) => !done.has(c.task?.col ?? '')).length;
    return {
      ref, key, name: b.name, kind: 'Board', icon: 'board',
      where: count(b.columns.length, 'stage'),
      facts: [count(cards.length, 'task'), `${open} open`],
      updatedAt: cards.map((c) => c.updatedAt).sort().pop() ?? b.createdAt, href: `/tasks/${b.id}`,
    };
  }
  if (ref.kind === 'thing') {
    const it = sel.libraryItem(s, ref.id);
    if (!it) return null;
    const lib = sel.libraryById(s, it.libraryId);
    // where it sits in Storage, from the top down
    const path: string[] = [];
    for (let l = lib, n = 0; l && n < 8; l = sel.libraryById(s, l.parentId), n++) path.unshift(l.name);
    const dur = it.file?.duration;
    return {
      ref, key, name: it.name, kind: thingWord(it), icon: thingIcon(it), image: it.images[0],
      video: it.video || undefined, audio: it.audio ?? it.voice?.takes[0]?.src,
      note: it.usedIn.length ? `Used in ${count(it.usedIn.length, 'project')}` : undefined,
      where: path.length ? path.join(' / ') : 'Storage',
      facts: [
        ...(dur ? [`${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, '0')}`] : []),
        ...(it.usedIn.length ? [`Used in ${count(it.usedIn.length, 'project')}`] : []),
        ...(it.description ? [it.description] : []),
      ],
      updatedAt: it.updatedAt, href: `/library/item/${it.id}`,
    };
  }
  if (ref.kind === 'talk') {
    const t = sel.talk(s, ref.id);
    if (!t) return null;
    const lines = sel.avaThread(s, t.id);
    const said = lines.filter((m) => m.role === 'user').length;
    return {
      ref, key, name: t.title, kind: 'Chat', icon: 'chat',
      where: fmtAgo(t.updatedAt),
      facts: [count(lines.length, 'message'), ...(said ? [`${said} from you`] : [])],
      updatedAt: t.updatedAt, href: `/c/${t.id}`,
    };
  }
  const f = sel.folder(s, ref.id);
  if (!f) return null;
  const inside = sel.projects(s).filter((p) => p.folderId === f.id);
  const ctx = s.context?.[f.id];
  const knows = (ctx?.entries.length ?? 0) + (ctx?.instructions.trim() ? 1 : 0);
  return {
    ref, key, name: f.name, kind: 'Folder', icon: 'folder', image: inside.find((p) => p.poster)?.poster,
    where: count(inside.length, 'project'),
    facts: knows ? [`${count(knows, 'thing')} in its context`] : [],
    updatedAt: inside.map((p) => p.updatedAt).sort().pop() ?? f.createdAt, href: `/projects?folder=${f.id}`,
  };
}

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** how well a name answers what was typed: every typed word has to be found; a start of a word counts for more */
function score(query: string, ...names: string[]): number {
  const q = fold(query).split(/\s+/).filter(Boolean);
  if (!q.length) return 1;
  const hay = names.map(fold);
  let total = 0;
  for (const w of q) {
    let best = 0;
    for (const h of hay) {
      if (h.startsWith(w)) best = Math.max(best, 4);
      else if (h.split(/[\s,.:;()/-]+/).some((x) => x.startsWith(w))) best = Math.max(best, 3);
      else if (w.length > 2 && h.includes(w)) best = Math.max(best, 1);
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** every pointer of the organization that a person may see, newest first within its kind */
function all(s: State, kinds: RefKind[]): Ref[] {
  const out: Ref[] = [];
  const recent = new Map(s.recent.map((id, i) => [id, i]));
  if (kinds.includes('project')) {
    out.push(...sel.projects(s).filter((p) => sel.canSee(s, p))
      .sort((a, b) => (recent.get(a.id) ?? 99) - (recent.get(b.id) ?? 99) || b.updatedAt.localeCompare(a.updatedAt))
      .map((p): Ref => ({ kind: 'project', id: p.id })));
  }
  if (kinds.includes('board')) out.push(...sel.boards(s).map((b): Ref => ({ kind: 'board', id: b.id })));
  if (kinds.includes('thing')) {
    out.push(...sel.library(s).sort((a, b) => b.usedIn.length - a.usedIn.length || b.updatedAt.localeCompare(a.updatedAt)).map((i): Ref => ({ kind: 'thing', id: i.id })));
  }
  if (kinds.includes('talk')) out.push(...sel.talks(s).map((t): Ref => ({ kind: 'talk', id: t.id })));
  if (kinds.includes('folder')) out.push(...sel.folders(s).map((f): Ref => ({ kind: 'folder', id: f.id })));
  if (kinds.includes('source')) INTEGRATIONS.filter((i) => isConnected(s, i.id)).forEach((i) => out.push(...placesOf(s, i.id).map((place): Ref => ({ kind: 'source', id: sourceId(i.id, place) }))));
  return out;
}

export interface RefSearch { items: RefInfo[]; counts: Record<RefKind | 'all', number> }

/** What "/" lists. With nothing typed: a little of everything, what was touched last first. With something typed:
    whatever answers it, best first. `scope` narrows to one kind; the counts are for every kind either way. */
export function searchRefs(s: State, query: string, scope: RefKind | 'all', o: { kinds?: RefKind[]; max?: number } = {}): RefSearch {
  const kinds = o.kinds ?? REF_KINDS.map((k) => k.kind);
  const q = query.trim();
  const found = all(s, kinds)
    .map((r) => refInfo(s, r))
    .filter((i): i is RefInfo => !!i)
    .map((info, order) => ({ info, order, sc: score(q, info.name, info.kind, info.where ?? '') }))
    .filter((x) => x.sc > 0);
  const counts = { all: found.length, project: 0, board: 0, thing: 0, talk: 0, folder: 0, source: 0 } as Record<RefKind | 'all', number>;
  found.forEach((x) => { counts[x.info.ref.kind]++; });
  let list = scope === 'all' ? found : found.filter((x) => x.info.ref.kind === scope);
  if (q) list = [...list].sort((a, b) => b.sc - a.sc || a.order - b.order);
  else if (scope === 'all') {
    // nothing typed: a few of each kind, so the list shows its range
    const take: Record<RefKind, number> = { project: 4, board: 2, thing: 4, talk: 2, folder: 2, source: 3 };
    list = list.filter((x) => take[x.info.ref.kind]-- > 0);
  }
  return { items: list.slice(0, o.max ?? 60).map((x) => x.info), counts };
}

/** the pointers whose names stand in a sentence, with where: the field lights them up, the page links them */
export function namesIn(text: string, infos: RefInfo[]): { start: number; end: number; info: RefInfo }[] {
  const hay = fold(text);
  const out: { start: number; end: number; info: RefInfo }[] = [];
  [...infos].sort((a, b) => b.name.length - a.name.length).forEach((info) => {
    const n = fold(info.name);
    if (n.length < 2 || n.length !== info.name.length) return;
    let from = 0;
    for (;;) {
      const at = hay.indexOf(n, from);
      if (at < 0) break;
      const end = at + n.length;
      const edge = (c: string | undefined) => !c || !/[\p{L}\p{N}]/u.test(c);
      if (edge(hay[at - 1]) && edge(hay[end]) && !out.some((x) => at < x.end && end > x.start)) out.push({ start: at, end, info });
      from = end;
    }
  });
  return out.sort((a, b) => a.start - b.start);
}

/** a pointer as a link in a page's words */
export const refLink = (info: RefInfo) => `<a href="${info.href}">${docHtml(info.name)}</a>`;
