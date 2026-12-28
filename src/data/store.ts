/* One store for the whole prototype. Components read with useAppState() and derive with the selectors below;
   they change things only through the actions exported here, so every mutation has a name Claude could call. */
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { MEM_V, POOLS, STATE_VERSION, media, memoryLines, seed, seedFolders } from './seed';
import { withAds } from '@/ads/seed';
import type {
  AvaMessage, AvaStep, GenKind, Generation, Timeline, Folder, Format, Library, LibrarySection,
  Activity, ClaudeTarget, Direction, Doc, DocBlock, LibraryItem, LibraryKind, Note, NoteStatus, Permissions, Person, Project,
  ProjectKind, ProjectStatus, Role, State, Stroke, TrayItem, Version, Workspace, Aspect, Composition, ContextEntry, ContextFile, ContextSource, ContextChange, ProjectContext, Ref, Connection, IntegrationId, SpaceSection, Talk, Place, Board, TaskPlace, Widget, HomeSetup, MaterialKind, LibraryFile, ShareRole,
} from './types';
import { accessOf, type ShareTarget } from './share';
import { isTextBlock } from './types';

const KEY = 'aivideo.state';
const VERSION = STATE_VERSION;

/** Everything the demo keeps in this browser lives under one prefix: the state, and beside it small things each
    screen remembers (where a board was left, which project was in Edit, a draft on Home). A build of another
    version starts whole: those go with the old state, so a new build is seen the way it ships. */
const STAMP = 'aivideo.v';
function forgetAll() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('aivideo.')).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(STAMP, String(VERSION));
  } catch { /* private mode: nothing was kept anyway */ }
}

function load(): State {
  try {
    if (localStorage.getItem(STAMP) !== String(VERSION)) forgetAll();
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s && s.v === VERSION) return withMemory(withoutClientNames(withAds(withFolders(withMoneyCuts(withFirstTimelines({ ...s, talks: s.talks ?? [], boards: s.boards ?? [], home: s.home ?? {}, connections: s.connections ?? [], avaOpen: false })))))); // panels open when asked, not because they were open last time
    }
  } catch { /* private mode or bad JSON: start fresh */ }
  return fresh();
}

/** the demo as it ships */
function fresh(): State { return withoutClientNames(withAds(withMoneyCuts(seed()))); }

/** The Money lesson is seven videos in three folders (the lesson, its hooks, its cut-downs), so the link to all of
    them has something to browse. One cut-down is not in the link yet. Added in place, so saved demos keep everything
    else (including who you're viewing as). */
function withMoneyCuts(s: State): State {
  const pid = 'prj_money_lesson';
  const p = s.projects.find((x) => x.id === pid);
  if (!p || s.timelines.some((t) => t.id === 'tl_money_hook')) return s;
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const order = s.timelines.filter((t) => t.projectId === pid).length;
  const via = 'Marco’s Claude Code';
  const one = (id: string, tl: string, src: string, poster: string, duration: number, min: number, text: string): Version =>
    ({ id, projectId: pid, timelineId: tl, n: 1, src, poster, duration, createdAt: ago(min), by: 'claude', via, changes: [{ text }] });
  const versions: Version[] = [
    { id: 'ver_money_ill_1', projectId: pid, timelineId: 'tl_money_illustrated', n: 1, src: media.video('money_v1'), poster: media.poster('money_v1'), strip: media.poster('money_v1_strip'), duration: 91.9, createdAt: ago(20 * 60), by: 'claude', via, changes: [{ text: 'The same lesson in the full-bleed illustrated style, for the parents’ newsletter.' }] },
    { id: 'ver_money_hook_1', projectId: pid, timelineId: 'tl_money_hook', n: 1, src: media.fx('checklist.mp4'), poster: media.fx('checklist.jpg'), duration: 3.83, createdAt: ago(9 * 60), by: 'claude', via, changes: [{ text: 'A 4-second hook: the three fixed costs as a checklist.' }] },
    { id: 'ver_money_hook_2', projectId: pid, timelineId: 'tl_money_hook', n: 2, src: media.fx('checklist.mp4'), poster: media.fx('checklist.jpg'), duration: 3.83, createdAt: ago(6 * 60), by: 'claude', via, changes: [{ text: 'Ticks land on the beat, with Lesson yellow behind the list.' }] },
    one('ver_money_rule_1', 'tl_money_rule', media.fx('kinetic_captions.mp4'), media.fx('kinetic_captions.jpg'), 3.8, 8 * 60, 'A host hook: “One rule that fixes your month.”'),
    one('ver_money_where_1', 'tl_money_where', media.fx('phone_mockup.mp4'), media.fx('phone_mockup.jpg'), 3.8, 7 * 60, 'A host hook with the app on screen: “This is where money goes.”'),
    one('ver_money_three_1', 'tl_money_three', media.video('clip_numbers'), media.poster('clip_numbers'), 5.17, 4 * 60, 'A 5-second cut-down: the three fixed costs.'),
    one('ver_money_subs_1', 'tl_money_subs', media.video('clip_ui'), media.poster('clip_ui'), 5.17, 50, 'A 5-second cut-down: subscriptions.'),
  ];
  const video = (id: string, name: string, n: number, days: number, shared?: string): Timeline =>
    ({ id, projectId: pid, name, aspect: '9:16', order: order + n, createdAt: ago(days * 24 * 60), reviewVersionId: shared });
  return {
    ...s,
    projects: s.projects.map((x) => (x.id === pid ? { ...x, versionIds: [...x.versionIds, ...versions.map((v) => v.id)] } : x)),
    timelines: [
      ...s.timelines.map((t) => (t.projectId === pid && t.order === 0 && t.name === 'Main' ? { ...t, name: 'Main lesson' } : t)),
      video('tl_money_illustrated', 'Illustrated cut', 0, 3, 'ver_money_ill_1'),
      video('tl_money_hook', 'Hook · Checklist', 1, 2, 'ver_money_hook_2'),
      video('tl_money_rule', 'Hook · One rule', 2, 2, 'ver_money_rule_1'),
      video('tl_money_where', 'Hook · Where money goes', 3, 2, 'ver_money_where_1'),
      video('tl_money_three', 'Three fixed costs · 5 s', 4, 1, 'ver_money_three_1'),
      video('tl_money_subs', 'Subscriptions · 5 s', 5, 1),
    ],
    versions: [...s.versions, ...versions],
    notes: [...s.notes, {
      id: 'nte_m_hook1', projectId: pid, versionId: 'ver_money_hook_2', t: 3.0, authorId: 'maya', createdAt: ago(2 * 60),
      body: 'Love this. Could the last tick land on the Family Hub logo?', visibility: 'everyone', status: 'open', replies: [],
    }, {
      id: 'nte_m_rule1', projectId: pid, versionId: 'ver_money_rule_1', t: 1.2, authorId: 'laura', createdAt: ago(95),
      body: 'The caption covers his chin on a phone. Can it sit a line lower?', visibility: 'everyone', status: 'open', replies: [],
    }],
  };
}

/** v2 shows no client or workspace names. AVA replies saved before that (and the seeded ones) still name the client
    ("five from Greenlight", "**Greenlight**"), so rewrite them in place. Names of Library items, products and fonts
    ("Greenlight brand rules", "Greenlight Card") are the client's content and stay. */
function withoutClientNames(s: State): State {
  const names = s.workspaces.map((w) => w.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!names.length) return s;
  const W = `(?:${names.join('|')})`;
  const keep = '(?!\\w|\\s+(?:brand|Card|Sans|wordmark|user|logo|library|Library))';
  const rules: [RegExp, string][] = [
    [new RegExp(`(^|[.!?:]\\s+|\\n)${W}[’']s\\b${keep}`, 'g'), '$1The reviewers’'],
    [new RegExp(`\\b${W}[’']s\\b${keep}`, 'g'), 'the reviewers’'],
    [new RegExp(`\\b${W}\\s+(?=brand rules)`, 'g'), ''],
    [new RegExp(`\\*\\*${W}\\*\\*`, 'g'), '**Reviewers**'],
    [new RegExp(`\\s+(?:in|for|at) ${W}${keep}`, 'g'), ''],
    [new RegExp(`(^|[.!?:]\\s+|\\n)${W}${keep}`, 'g'), '$1Reviewers'],
    [new RegExp(`\\b${W}${keep}`, 'g'), 'reviewers'],
  ];
  const scrub = (text: string) => rules.reduce((acc, [re, to]) => acc.replace(re, to), text);
  let changed = false;
  const ava: State['ava'] = {};
  for (const [k, msgs] of Object.entries(s.ava ?? {})) {
    ava[k] = msgs.map((m) => {
      if (m.role !== 'ava') return m;
      const text = scrub(m.text);
      if (text === m.text) return m;
      changed = true;
      return { ...m, text };
    });
  }
  return changed ? { ...s, ava } : s;
}

/** Memory's first page leads each area with its strongest line. Demos saved before it lack two of the organization's
    (how the brand sounds, what the ad account has shown): added once, in place, without a version bump. */
function withMemory(s: State): State {
  if ((s.memV ?? 0) >= MEM_V) return s;
  const key = `org:${s.workspaceId}`;
  const c = s.context?.[key];
  if (!c || key !== 'org:greenlight') return { ...s, memV: MEM_V };
  const day = 86_400_000;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const add = memoryLines(ago(20 * day), ago(5 * day)).filter((e) => !c.entries.some((x) => x.id === e.id) && (!e.fileId || (c.files ?? []).some((f) => f.id === e.fileId)));
  return { ...s, memV: MEM_V, context: { ...s.context, [key]: { ...c, entries: [...c.entries, ...add] } } };
}

/** Folders arrived after some demos were saved: give those the seed folders, in place, without a version bump. */
function withFolders(s: State): State {
  if (Array.isArray(s.folders)) return s;
  const { folders, assign } = seedFolders();
  return { ...s, folders, projects: s.projects.map((p) => (assign[p.id] && !p.folderId ? { ...p, folderId: assign[p.id] } : p)) };
}

/** Every project has a first timeline, rendered or not, so nobody has to make one before working. */
function withFirstTimelines(s: State): State {
  const missing = s.projects.filter((p) => !s.timelines.some((t) => t.projectId === p.id));
  if (!missing.length) return s;
  return {
    ...s,
    timelines: [...s.timelines, ...missing.map((p) => ({ id: `tl_${p.id.replace(/^prj_/, '')}`, projectId: p.id, name: 'Main', aspect: p.aspect, order: 0, createdAt: p.createdAt }))],
  };
}

let state: State = load();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function emit() {
  listeners.forEach((l) => l());
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  }, 250);
}

export function getState() { return state; }

/** Mutate a draft copy; listeners fire once. */
export function update(fn: (draft: State) => void) {
  const draft = structuredClone(state);
  fn(draft);
  state = draft;
  emit();
}

function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** The Flow (src/flow): the dashboard, while it is the outgoing layer of a transition, keeps drawing the state it
    had when the transition began (the new project must not pop into its lists while it fades). */
export const FrozenState = createContext<State | null>(null);

/** The whole state. Stable reference until something changes. */
export function useAppState(): State {
  const live = useSyncExternalStore(subscribe, getState, getState);
  return useContext(FrozenState) ?? live;
}

/** Derive something from state; recomputes when state or deps change. */
export function useSel<T>(fn: (s: State) => T, deps: unknown[] = []): T {
  const s = useAppState();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fn(s), [s, ...deps]);
}

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();
/** a task on a board went to someone: it is in their notifications (never one's own doing) */
function tellAssigned(s: State, p: Project, personId: string) {
  if (personId === s.viewer.personId) return;
  s.activity = s.activity.filter((a) => !(a.verb === 'assigned' && a.projectId === p.id));
  s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId: p.id, actorId: s.viewer.personId, verb: 'assigned', text: p.title, toId: personId, createdAt: nowIso(), thumb: p.poster });
}

/* ====================================================================================================
   selectors
   ==================================================================================================== */

export const sel = {
  me: (s: State): Person => s.people.find((p) => p.id === s.viewer.personId) ?? guestPerson(s),
  person: (s: State, id: string): Person => s.people.find((p) => p.id === id) ?? (id === 'guest' ? guestPerson(s) : unknownPerson(id)),
  workspace: (s: State, id = s.workspaceId): Workspace => s.workspaces.find((w) => w.id === id) ?? s.workspaces[0],
  /** workspaces this viewer may switch between */
  myWorkspaces: (s: State): Workspace[] => (s.viewer.role === 'studio' ? s.workspaces : s.workspaces.filter((w) => w.id === sel.me(s).org)),
  project: (s: State, id: string): Project | undefined => s.projects.find((p) => p.id === id),
  projectByShare: (s: State, shareId: string): Project | undefined => s.projects.find((p) => p.shareId === shareId),
  /** A project someone started alone is theirs until a second person is on it (a name on a task, a share).
      From then on the studio sees it, as it sees every client's work. */
  canSee: (s: State, p: Project): boolean => {
    if (s.viewer.role !== 'studio') return true;
    // a private folder: only the person who made it sees what is in it
    const f = p.folderId ? (s.folders ?? []).find((x) => x.id === p.folderId) : undefined;
    if (f && f.access === 'private' && f.by && f.by !== s.viewer.personId) return false;
    const people = p.members.filter((m) => m !== 'claude');
    return people.length !== 1 || people[0] === s.viewer.personId;
  },
  projects: (s: State, workspaceId = s.workspaceId): Project[] =>
    s.projects.filter((p) => p.workspaceId === workspaceId && sel.canSee(s, p)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  version: (s: State, id?: string): Version | undefined => (id ? s.versions.find((v) => v.id === id) : undefined),
  /* --- timelines: a project can hold several videos; everything defaults to the main (first) one --- */
  timelines: (s: State, projectId: string): Timeline[] => s.timelines.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order),
  timeline: (s: State, id?: string | null): Timeline | undefined => (id ? s.timelines.find((t) => t.id === id) : undefined),
  mainTimeline: (s: State, projectId: string): Timeline | undefined => sel.timelines(s, projectId)[0],
  /** the videos in the link to all videos (and so the ones a client or guest may see) */
  sharedTimelines: (s: State, projectId: string): Timeline[] => sel.timelines(s, projectId).filter((t) => !!t.reviewVersionId),
  versions: (s: State, projectId: string, timelineId?: string): Version[] => {
    const tl = timelineId ?? sel.mainTimeline(s, projectId)?.id;
    return s.versions.filter((v) => v.projectId === projectId && v.timelineId === tl).sort((a, b) => a.n - b.n);
  },
  latest: (s: State, projectId: string, timelineId?: string): Version | undefined => {
    const v = sel.versions(s, projectId, timelineId);
    return v[v.length - 1];
  },
  /** what the current viewer may see: clients and guests only see versions sent for review */
  visibleVersions: (s: State, projectId: string, timelineId?: string): Version[] => {
    const all = sel.versions(s, projectId, timelineId);
    if (s.viewer.role === 'studio') return all;
    const tl = sel.timeline(s, timelineId) ?? sel.mainTimeline(s, projectId);
    const reviewN = sel.version(s, tl?.reviewVersionId)?.n ?? 0;
    return all.filter((v) => v.n <= reviewN);
  },
  /** comments made in the Editor on a cut that is not rendered yet: they wait on the timeline for its next render */
  cutNotes: (s: State, timelineId: string): Note[] => s.notes.filter((n) => !n.versionId && n.tlId === timelineId).sort((a, b) => a.t - b.t),
  /** notes on a project the viewer may see; studio-only notes are hidden from clients and guests */
  notes: (s: State, projectId: string, versionId?: string): Note[] =>
    s.notes
      .filter((n) => n.projectId === projectId && !n.blockId && !n.tlId && (!versionId || n.versionId === versionId))
      .filter((n) => s.viewer.role === 'studio' || n.visibility === 'everyone')
      .sort((a, b) => a.t - b.t),
  /* --- the Doc: one page per project; a task is a line of it --- */
  doc: (s: State, projectId: string): Doc | undefined => s.docs.find((d) => d.projectId === projectId),
  tasks: (s: State, projectId: string): DocBlock[] => (sel.doc(s, projectId)?.blocks ?? []).filter((b) => b.type === 'task'),
  /** notes on the lines of a project's Doc (or on one line), oldest first */
  docNotes: (s: State, projectId: string, blockId?: string): Note[] =>
    s.notes
      .filter((n) => n.projectId === projectId && !!n.blockId && (!blockId || n.blockId === blockId))
      .filter((n) => s.viewer.role === 'studio' || n.visibility === 'everyone')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  /** the view a project opens on: the work itself. A video once there is one, else the board if it has directions, else the page. */
  landing: (s: State, p: Project): 'doc' | 'canvas' | 'editor' => {
    if (s.viewer.role !== 'studio') return 'editor';
    if (p.versionIds.length) return 'editor';
    if (sel.directions(s, p.id).length) return 'canvas';
    return 'editor';
  },
  /** who answers for a project in the studio: the first studio person on it */
  lead: (s: State, p: Project): string | undefined => p.members.find((id) => { const x = s.people.find((q) => q.id === id); return !!x && x.org === 'studio'; }),
  /** What needs the person looking at Home, most pressing first: their tasks, then notes waiting on their videos.
      For a client: what was sent to them. */
  needs: (s: State, workspaceId = s.workspaceId): Need[] => {
    const me = s.viewer.personId;
    const out: Need[] = [];
    const projects = sel.projects(s, workspaceId);
    if (s.viewer.role !== 'studio') {
      projects.forEach((p) => {
        if (!p.members.includes(me) && s.viewer.role === 'client') return;
        sel.sharedTimelines(s, p.id).forEach((t) => {
          const st = sel.timelineStatus(s, t);
          const v = sel.version(s, t.reviewVersionId);
          if (v && st === 'review') out.push({ kind: 'review', key: `rv_${t.id}`, project: p, timeline: t, version: v });
        });
        const dirs = sel.directions(s, p.id);
        if (dirs.length && !dirs.some((d) => d.status === 'chosen') && !p.versionIds.length) out.push({ kind: 'choose', key: `ch_${p.id}`, project: p });
      });
      return out;
    }
    const tasks: Need[] = [];
    projects.forEach((p) => sel.tasks(s, p.id).forEach((b) => {
      if (b.assigneeId === me && !b.done) tasks.push({ kind: 'task', key: b.id, project: p, block: b });
    }));
    tasks.sort((a, b) => (a.kind === 'task' && b.kind === 'task' ? (a.block.due ?? '9999').localeCompare(b.block.due ?? '9999') : 0));
    out.push(...tasks);
    projects.forEach((p) => {
      if (sel.lead(s, p) !== me) return;
      // a note on a line of the brief is a question to whoever leads the work
      const lines = new Set((sel.doc(s, p.id)?.blocks ?? []).map((b) => b.id));
      const onPage = s.notes.filter((n) => n.projectId === p.id && !!n.blockId && lines.has(n.blockId) && n.status === 'open' && n.authorId !== me)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (onPage.length) out.push({ kind: 'brief', key: `bn_${p.id}`, project: p, notes: onPage });
      sel.timelines(s, p.id).forEach((t) => {
        if (sel.timelineStatus(s, t) !== 'changes') return;
        const v = sel.latest(s, p.id, t.id);
        if (!v) return;
        const notes = s.notes.filter((n) => n.versionId === v.id && (n.status === 'open' || n.status === 'claude') && sel.isClientAuthor(s, n.authorId));
        if (notes.length) out.push({ kind: 'notes', key: `nt_${t.id}`, project: p, timeline: t, version: v, notes });
      });
    });
    return out;
  },
  directions: (s: State, projectId: string): Direction[] => s.directions.filter((d) => d.projectId === projectId),
  library: (s: State, kind?: LibraryKind, workspaceId = s.workspaceId): LibraryItem[] => {
    // what sits in someone else's own library is theirs alone
    const hidden = new Set(s.libraries.filter((l) => l.ownerId && l.ownerId !== s.viewer.personId).map((l) => l.id));
    return s.library.filter((i) => i.workspaceId === workspaceId && (!kind || i.kind === kind) && !(i.libraryId && hidden.has(i.libraryId)));
  },
  libraryItem: (s: State, id: string) => s.library.find((i) => i.id === id),
  activity: (s: State, workspaceId = s.workspaceId): Activity[] =>
    s.activity.filter((a) => a.workspaceId === workspaceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  isClientAuthor: (s: State, personId: string) => {
    const p = sel.person(s, personId);
    return p.role === 'client' || p.role === 'guest';
  },

  /** Status of one timeline (one video), derived from what happened. */
  timelineStatus: (s: State, t: Timeline): ProjectStatus => {
    const latest = sel.latest(s, t.projectId, t.id);
    if (!latest) return 'progress';
    if (t.approvedVersionId === latest.id) return 'approved';
    if (t.changesVersionId === latest.id) return 'changes';
    if (t.reviewSetVersionId === latest.id) return 'review';
    if (t.reviewVersionId === latest.id) {
      const clientOpen = s.notes.some((n) => n.versionId === latest.id && (n.status === 'open' || n.status === 'claude') && sel.isClientAuthor(s, n.authorId));
      return clientOpen ? 'changes' : 'review';
    }
    return 'progress';
  },
  /** A project's status is its most urgent timeline's. Never picked from a dropdown. */
  status: (s: State, p: Project): ProjectStatus => {
    const tls = sel.timelines(s, p.id);
    if (!tls.length || !p.versionIds.length) return p.hasCanvas ? 'concept' : 'progress';
    const order: ProjectStatus[] = ['changes', 'review', 'progress', 'approved'];
    const sts = tls.map((t) => sel.timelineStatus(s, t));
    return order.find((o) => sts.includes(o)) ?? 'progress';
  },
  /** A status in a word or two. Who it waits on, counts and versions live in the views, not in the label. */
  statusLabel: (s: State, p: Project): string => {
    switch (sel.status(s, p)) {
      case 'concept': return sel.directions(s, p.id).some((d) => d.status === 'chosen') ? 'Direction chosen' : 'Concept';
      case 'progress': return 'In progress';
      case 'review': return 'In review';
      case 'changes': return 'Changes requested';
      case 'approved': return 'Approved';
    }
  },
  /** open notes on the latest visible version of one timeline, or of every timeline when none is given */
  openNotes: (s: State, projectId: string, timelineId?: string): Note[] => {
    const tls = timelineId ? [timelineId] : sel.timelines(s, projectId).map((t) => t.id);
    return tls.flatMap((tl) => {
      const vs = sel.visibleVersions(s, projectId, tl);
      const latest = vs[vs.length - 1];
      if (!latest) return [];
      return sel.notes(s, projectId, latest.id).filter((n) => n.status === 'open' || n.status === 'claude');
    });
  },
  /** a version's change list as an audience may read it: changes made for studio-only notes stay internal */
  versionChanges: (s: State, v: Version, audience: 'studio' | 'client' = s.viewer.role === 'studio' ? 'studio' : 'client') =>
    audience === 'studio' ? v.changes : v.changes.filter((c) => !c.noteId || s.notes.find((n) => n.id === c.noteId)?.visibility !== 'studio'),
  /** what Claude may do in a workspace (each client can differ) */
  permissions: (s: State, workspaceId = s.workspaceId): Permissions => s.permissionsBy?.[workspaceId] ?? s.permissions,
  /** projects that need the current viewer to do something */
  needsMe: (s: State, workspaceId = s.workspaceId): Project[] => {
    const client = s.viewer.role !== 'studio';
    return sel.projects(s, workspaceId).filter((p) => {
      const st = sel.status(s, p);
      if (client) return st === 'review' || (st === 'concept' && sel.directions(s, p.id).length > 0 && !sel.directions(s, p.id).some((d) => d.status === 'chosen'));
      return st === 'changes';
    });
  },
  /** one client's folders, A to Z */
  folders: (s: State, workspaceId = s.workspaceId): Folder[] =>
    (s.folders ?? []).filter((f) => f.workspaceId === workspaceId && (f.access !== 'private' || !f.by || f.by === s.viewer.personId)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })),
  folder: (s: State, id?: string | null): Folder | undefined => (id ? (s.folders ?? []).find((f) => f.id === id && (f.access !== 'private' || !f.by || f.by === s.viewer.personId)) : undefined),
  /** who a project belongs to: the person who started it */
  owner: (s: State, p: Project): string => p.by ?? p.members.find((m) => m !== 'claude' && m !== 'ava') ?? s.viewer.personId,
  formats: (s: State, workspaceId = s.workspaceId): Format[] =>
    s.formats.filter((f) => f.workspaceId === workspaceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  /** the libraries this person can open for a client: the shared ones, then their own */
  libraries: (s: State, workspaceId = s.workspaceId): Library[] =>
    s.libraries.filter((l) => l.workspaceId === workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId))
      .sort((a, b) => Number(!!a.ownerId) - Number(!!b.ownerId) || a.createdAt.localeCompare(b.createdAt)),
  libraryById: (s: State, id?: string | null): Library | undefined => (id ? s.libraries.find((l) => l.id === id) : undefined),
  /** items placed in one section of one library */
  sectionItems: (s: State, libraryId: string, sectionId: string): LibraryItem[] =>
    s.library.filter((i) => i.libraryId === libraryId && i.sectionId === sectionId),
  generations: (s: State, projectId: string): Generation[] =>
    s.generations.filter((g) => g.projectId === projectId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  /** AVA keeps one conversation per project, and one for everything else */
  avaThread: (s: State, key: string): AvaMessage[] => s.ava[key] ?? [],
  /** the boards of a workspace, oldest first */
  boards: (s: State, workspaceId = s.workspaceId): Board[] => (s.boards ?? []).filter((b) => b.workspaceId === workspaceId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  board: (s: State, id?: string | null): Board | undefined => (id ? (s.boards ?? []).find((b) => b.id === id) : undefined),
  /** the cards of a board: the projects placed on it, in the order they sit in their columns */
  cards: (s: State, boardId: string): Project[] =>
    s.projects.filter((p) => p.task?.boardId === boardId && sel.canSee(s, p)).sort((a, b) => (a.task!.order - b.task!.order) || a.createdAt.localeCompare(b.createdAt)),
  /** the to-dos on a project's page, as "done of all" */
  todo: (s: State, projectId: string): { done: number; all: number } => {
    const t = sel.tasks(s, projectId);
    return { done: t.filter((b) => b.done).length, all: t.length };
  },
  /** a person's Home: their widgets and how they arranged the page */
  /** What is this person's to do, in one list: the tasks they hold on any board that are not done, then the to-do
      lines given to them on pages that are not already one of those tasks. Soonest day first. */
  mine: (s: State): { cards: Project[]; lines: { project: Project; block: DocBlock }[] } => {
    const me = s.viewer.personId;
    const boards = sel.boards(s);
    const done = new Set(boards.flatMap((b) => b.columns.filter((c) => c.done).map((c) => c.id)));
    const cards = s.projects
      .filter((p) => p.task && p.task.assigneeId === me && !done.has(p.task.col) && boards.some((b) => b.id === p.task!.boardId) && sel.canSee(s, p))
      .sort((a, b) => (a.task!.due ?? '9999').localeCompare(b.task!.due ?? '9999'));
    const lines = sel.needs(s).flatMap((n) => (n.kind === 'task' && !cards.some((p) => p.id === n.project.id) ? [{ project: n.project, block: n.block }] : []));
    return { cards, lines };
  },
  /** the organization's own context is kept under this key, beside the folders' and the projects' */
  orgKey: (s: State, workspaceId = s.workspaceId): string => `org:${workspaceId}`,
  connection: (s: State, id: IntegrationId): Connection | undefined => (s.connections ?? []).find((c) => c.id === id),
  home: (s: State, personId = s.viewer.personId): HomeSetup => s.home?.[personId] ?? { widgets: [], order: [], hidden: [], learned: [] },
  /** this person's conversations with AVA, the one touched last first */
  talks: (s: State, workspaceId = s.workspaceId): Talk[] =>
    (s.talks ?? []).filter((t) => t.workspaceId === workspaceId && t.by === s.viewer.personId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  talk: (s: State, id?: string | null): Talk | undefined => (id ? (s.talks ?? []).find((t) => t.id === id) : undefined),
  /** what this person pinned, projects and conversations, in the order they pinned them: a pin is personal, also in
      a folder the whole team shares */
  pins: (s: State): string[] => s.pins?.[s.viewer.personId] ?? [],
  isPinned: (s: State, id: string) => sel.pins(s).includes(id),
  /** a conversation is pinned the same way a project is */
  isTalkPinned: (s: State, id: string) => sel.pins(s).includes(id),
  isFavorite: (s: State, id: string) => s.favorites.includes(id),
};

function guestPerson(s: State): Person {
  return { id: 'guest', name: s.guestName || 'Guest', short: s.guestName || 'Guest', initials: (s.guestName || 'G').slice(0, 1).toUpperCase(), org: 'guest', role: 'guest', title: 'Reviewer with a link', color: '#3A3A3C', ink: '#F7F7F7' };
}
function unknownPerson(id: string): Person {
  return { id, name: 'Someone', short: 'Someone', initials: '?', org: 'unknown', role: 'guest', title: '', color: '#3A3A3C', ink: '#F7F7F7' };
}

/* ====================================================================================================
   actions
   ==================================================================================================== */

const VIEW_AS: Record<Role, string> = { studio: 'eduardo', client: 'laura', guest: 'guest' };
/** the people the demo can be seen as: the team. Everyone gets the same interface; what differs is what is theirs
    (pins, private folders, tasks, chats). People outside the team meet the work through a review link. */
export const VIEWERS = ['eduardo', 'sofia', 'ana', 'marco'] as const;

/** one thing on Home that waits for the person looking */
export type Need =
  | { kind: 'task'; key: string; project: Project; block: DocBlock }
  | { kind: 'notes'; key: string; project: Project; timeline: Timeline; version: Version; notes: Note[] }
  /** open notes other people left on the lines of the page */
  | { kind: 'brief'; key: string; project: Project; notes: Note[] }
  | { kind: 'review'; key: string; project: Project; timeline: Timeline; version: Version }
  | { kind: 'choose'; key: string; project: Project };

const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
export const docText = plain;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const docHtml = esc;
/** a Library thing named in a sentence: its name, as a link to itself */
export const libraryLink = (i: { id: string; name: string }) => `<a href="/library/item/${i.id}">${esc(i.name)}</a>`;
/** the Library things a page names */
export const libraryIdsIn = (blocks: { html: string }[]): string[] => [...new Set(blocks.flatMap((b) => [...b.html.matchAll(/href="\/library\/item\/([\w-]+)"/g)].map((m) => m[1])))];

/** Before a page changes: if someone else left it, or it was left a while ago, what it said is kept in its history. */
function touchDoc(s: State, d: Doc) {
  const me = s.viewer.personId;
  const stale = Date.now() - new Date(d.updatedAt).getTime() > 30 * 60_000;
  const has = d.blocks.some((b) => plain(b.html) || !isTextBlock(b.type));
  if (has && (d.updatedBy !== me || stale)) {
    const p = s.projects.find((x) => x.id === d.projectId);
    d.history.push({ id: uid('snap'), at: d.updatedAt, by: d.updatedBy, title: p?.title ?? '', blocks: structuredClone(d.blocks) });
    if (d.history.length > 20) d.history.shift();
  }
  d.updatedAt = nowIso();
  d.updatedBy = me;
}
/** after a page changed: the board's title block and AVA read the brief, which is the page's first paragraph */
function touchBrief(s: State, d: Doc) {
  const p = s.projects.find((x) => x.id === d.projectId);
  if (!p) return;
  p.updatedAt = d.updatedAt;
  const first = d.blocks.find((b) => b.type === 'p' && plain(b.html));
  p.brief = first ? plain(first.html) : '';
}
function docOf(s: State, projectId: string): Doc {
  let d = s.docs.find((x) => x.projectId === projectId);
  if (!d) { d = { projectId, blocks: [], updatedAt: nowIso(), updatedBy: s.viewer.personId, history: [] }; s.docs.push(d); }
  return d;
}

export type DeletedTimeline = { timeline: Timeline; versions: Version[]; notes: Note[]; comp?: Composition };
/** a folder and every folder inside it */
export function withChildren(s: State, id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) s.libraries.forEach((l) => { if (l.parentId === out[i] && !out.includes(l.id)) out.push(l.id); });
  return out;
}
const splitSentences = (t: string) => t.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
/** write a change to what a level knows down: who, when, what it said before */
function logCtx(s: State, c: Omit<ContextChange, 'id' | 'at' | 'by'> & { by?: string }) {
  (s.ctxLog ??= []).unshift({ ...c, id: uid('chg'), at: nowIso(), by: c.by ?? s.viewer.personId });
}
/** an Undo leaves no trace: the change it takes back, when it is the newest one, comes off the record instead */
function unlog(s: State, kind: ContextChange['kind'], entryId: string): boolean {
  const top = s.ctxLog?.[0];
  if (top && top.kind === kind && top.entryId === entryId && Date.now() - Date.parse(top.at) < 20_000) { s.ctxLog!.shift(); return true; }
  return false;
}
/** a project's context, made the first time something is kept in it */
function ctxOf(s: State, projectId: string): ProjectContext {
  return ((s.context ??= {})[projectId] ??= { instructions: '', entries: [], fromNotes: true, ads: false });
}
/** A render as the Library keeps it: a file that points at its version, so its notes are the render's own. */
export function renderItem(s: State, v: Version, libraryId: string, sectionId?: string): LibraryItem {
  const p = s.projects.find((x) => x.id === v.projectId);
  const tl = s.timelines.find((t) => t.id === v.timelineId);
  const many = s.timelines.filter((t) => t.projectId === v.projectId).length > 1;
  const name = `${p?.title ?? 'Render'}${many && tl ? ` · ${tl.name}` : ''} v${v.n}`;
  return {
    id: uid('lib'), workspaceId: p?.workspaceId ?? s.workspaceId, libraryId, sectionId, kind: 'file', name, description: '', images: v.poster ? [v.poster] : [], video: v.src || undefined,
    tags: [], usedIn: p ? [p.id] : [], createdAt: nowIso(), updatedAt: nowIso(), by: s.viewer.personId, file: { type: 'video', ext: 'mp4', duration: v.duration }, renderId: v.id,
  };
}
/** What a synced folder takes of a project (none said: its renders, as it always did). */
export const syncKindsOf = (l: Library, projectId: string): MaterialKind[] => l.syncKinds?.[projectId] ?? ['render'];
/** the section a kind of material is kept under in a folder */
export const MATERIAL_SECTION: Record<MaterialKind, string> = { render: 'Renders', generated: 'Generated', uploaded: 'Uploads', code: 'Code', other: 'Files' };
/** Where a material that is not a render goes in a folder when nobody said: the section named for its kind (made
    when there is none). */
function materialHome(s: State, libraryId: string, kind: MaterialKind): string | undefined {
  if (kind === 'render') return renderHome(s, libraryId);
  const l = s.libraries.find((x) => x.id === libraryId);
  if (!l) return undefined;
  const title = MATERIAL_SECTION[kind];
  const have = l.sections.find((x) => x.title.toLowerCase() === title.toLowerCase());
  if (have) return have.id;
  const id = uid('sec');
  const y = l.sections.reduce((m, x) => Math.max(m, x.y + x.h + 80), 0);
  l.sections.push({ id, kind: 'custom', title, x: 0, y, w: 1000, h: 460 });
  return id;
}
/** A generation or an upload of a project as a folder keeps it: a plain file that remembers where it came from. */
function genItem(s: State, g: Generation, libraryId: string, sectionId?: string): LibraryItem {
  return {
    id: uid('lib'), workspaceId: s.workspaceId, libraryId, sectionId, kind: 'file', name: g.upload ? g.prompt : g.prompt.split('.')[0], description: '',
    images: g.kind === 'audio' ? [] : [g.poster ?? g.src], video: g.kind === 'video' ? g.src : undefined, audio: g.kind === 'audio' ? g.src : undefined,
    tags: [], usedIn: [g.projectId], createdAt: nowIso(), updatedAt: nowIso(), by: g.by === 'ava' || g.by === 'claude' ? s.viewer.personId : g.by,
    file: { type: g.kind, ext: g.kind === 'video' ? 'mp4' : g.kind === 'audio' ? 'mp3' : 'jpg', duration: g.duration }, fromId: g.id,
  };
}
/** a take that is ready, or footage brought in: every folder that follows that kind of the project takes it */
function syncGeneration(s: State, g: Generation) {
  const kind: MaterialKind = g.upload ? 'uploaded' : 'generated';
  (s.libraries ?? []).forEach((l) => {
    if (!l.syncProjectIds?.includes(g.projectId) || !syncKindsOf(l, g.projectId).includes(kind)) return;
    if (s.library.some((i) => i.libraryId === l.id && i.fromId === g.id)) return;
    s.library.unshift(genItem(s, g, l.id, materialHome(s, l.id, kind)));
    l.updatedAt = nowIso();
  });
}
/** Where a render goes in a folder when nobody said: the section that already holds renders of the same project,
    else one that holds renders, else a section called Renders (made when there is none). */
function renderHome(s: State, libraryId: string): string | undefined {
  const l = s.libraries.find((x) => x.id === libraryId);
  if (!l) return undefined;
  const inFolder = s.library.filter((i) => i.libraryId === libraryId && i.renderId && l.sections.some((x) => x.id === i.sectionId));
  if (inFolder[0]?.sectionId) return inFolder[0].sectionId;
  const named = l.sections.find((x) => /render/i.test(x.title));
  if (named) return named.id;
  const id = uid('sec');
  const y = l.sections.reduce((m, x) => Math.max(m, x.y + x.h + 80), 0);
  l.sections.push({ id, kind: 'custom', title: 'Renders', x: 0, y, w: 1000, h: 460 });
  return id;
}
export type DeletedProject = { project: Project; index: number; timelines: Timeline[]; versions: Version[]; notes: Note[]; pinned: boolean; favorite: boolean; recent: number; doc?: Doc };

export const actions = {
  /* --- session --- */
  /** see the demo as a role (its first person) or as one person */
  viewAs(who: Role | string) {
    update((s) => {
      const id = who in VIEW_AS ? VIEW_AS[who as Role] : who;
      const person = s.people.find((x) => x.id === id);
      const role: Role = id === 'guest' ? 'guest' : person?.role ?? 'studio';
      s.viewer = { role, personId: id };
      if (role !== 'studio') s.workspaceId = 'greenlight';
      s.tray = [];
      s.avaOpen = false;
    });
  },
  setWorkspace(id: string) { update((s) => { s.workspaceId = id; }); },
  setTheme(theme: State['theme']) { update((s) => { s.theme = theme; }); },
  setSidebarCollapsed(v: boolean) { update((s) => { s.sidebarCollapsed = v; }); },
  setTimelineOpen(v: boolean) { update((s) => { s.timelineOpen = v; }); },
  /** A project with nothing cut yet takes the shape of the footage it starts from. */
  shapeProject(id: string, aspect: Aspect) {
    const p = state.projects.find((x) => x.id === id);
    if (!p || p.versionIds.length || p.aspect === aspect) return;
    update((s) => {
      const q = s.projects.find((x) => x.id === id);
      if (q) q.aspect = aspect;
      s.timelines.forEach((t) => { if (t.projectId === id) t.aspect = aspect; });
    });
  },
  setGuestName(name: string) { update((s) => { s.guestName = name.trim() || undefined; }); },
  resetDemo() {
    forgetAll();
    state = fresh();
    emit();
  },

  /* --- projects --- */
  /** pin or unpin a project for the person looking: nobody else's pins change */
  togglePin(id: string) {
    update((s) => {
      const me = s.viewer.personId;
      const mine = (s.pins ??= {})[me] ?? [];
      s.pins[me] = mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id];
    });
  },
  /** pin or unpin a conversation for the person looking: it joins the pinned projects, last in the list */
  toggleTalkPin(id: string) {
    update((s) => {
      const me = s.viewer.personId;
      const mine = (s.pins ??= {})[me] ?? [];
      s.pins[me] = mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id];
    });
  },
  /** put a pinned thing where another one is (the list is each person's own to order) */
  movePin(id: string, before: string | null) {
    update((s) => {
      const me = s.viewer.personId;
      const mine = ((s.pins ??= {})[me] ?? []).filter((x) => x !== id);
      const at = before ? mine.indexOf(before) : -1;
      if (at < 0) mine.push(id); else mine.splice(at, 0, id);
      s.pins[me] = mine;
    });
  },
  toggleFavorite(id: string) { update((s) => { s.favorites = s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id]; }); },
  touchRecent(id: string) {
    if (state.recent[0] === id) return;
    update((s) => { s.recent = [id, ...s.recent.filter((x) => x !== id)].slice(0, 12); });
  },
  /* --- folders (Projects page) --- */
  /** a folder is the team's, or private: then only the person who made it sees it and what is in it */
  createFolder(name: string, access: 'private' | 'team' = 'team'): string {
    const id = uid('fld');
    update((s) => { (s.folders ??= []).push({ id, workspaceId: s.workspaceId, name: name.trim() || 'Untitled folder', createdAt: nowIso(), by: s.viewer.personId, access }); });
    return id;
  },
  setFolderAccess(id: string, access: 'private' | 'team') {
    update((s) => { const f = s.folders.find((x) => x.id === id); if (f) { f.access = access; f.by ??= s.viewer.personId; } });
  },
  renameFolder(id: string, name: string) {
    if (!name.trim()) return;
    update((s) => { const f = s.folders.find((x) => x.id === id); if (f) f.name = name.trim(); });
  },
  /** its projects go back to loose and what the folder knew goes with it; what comes back puts all of it where it was */
  deleteFolder(id: string): { folder: Folder; index: number; projectIds: string[]; context?: ProjectContext } | null {
    let out: { folder: Folder; index: number; projectIds: string[]; context?: ProjectContext } | null = null;
    update((s) => {
      const index = s.folders.findIndex((f) => f.id === id);
      if (index < 0) return;
      const projectIds = s.projects.filter((p) => p.folderId === id).map((p) => p.id);
      out = structuredClone({ folder: s.folders[index], index, projectIds, context: s.context?.[id] });
      s.folders.splice(index, 1);
      s.projects.forEach((p) => { if (p.folderId === id) delete p.folderId; });
      if (s.context) delete s.context[id];
    });
    return out;
  },
  restoreFolder(d: { folder: Folder; index: number; projectIds: string[]; context?: ProjectContext }) {
    update((s) => {
      if (s.folders.some((f) => f.id === d.folder.id)) return;
      s.folders.splice(Math.min(d.index, s.folders.length), 0, d.folder);
      // only the projects that have not been filed somewhere else since
      s.projects.forEach((p) => { if (d.projectIds.includes(p.id) && !p.folderId) p.folderId = d.folder.id; });
      if (d.context) (s.context ??= {})[d.folder.id] = d.context;
    });
  },
  moveToFolder(projectId: string, folderId: string | null) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId);
      if (!p) return;
      const was = p.folderId ?? null;
      if (folderId && s.folders.some((f) => f.id === folderId)) p.folderId = folderId;
      else delete p.folderId;
      // a section belongs to the place it is in: in another folder the project stands loose
      if ((p.folderId ?? null) !== was) delete p.sectionId;
    });
  },
  /* --- notifications: what each person has read (screens/notifications/rows.tsx reads it) --- */
  /** one or more were opened; `at` is the row's own time, so one read by hand stays read */
  markSeen(keys: string[], _at?: string) {
    update((s) => {
      const m = ((s.seen ??= {})[s.viewer.personId] ??= { ids: [] });
      keys.forEach((k) => { if (!m.ids.includes(k)) m.ids.push(k); });
      if (m.unread) m.unread = m.unread.filter((k) => !keys.includes(k));
    });
  },
  /** put back to unread, by hand */
  markUnseen(key: string) {
    update((s) => {
      const m = ((s.seen ??= {})[s.viewer.personId] ??= { ids: [] });
      m.ids = m.ids.filter((k) => k !== key);
      if (!(m.unread ??= []).includes(key)) m.unread.push(key);
    });
  },
  /** everything up to now is read; returns what it was, for Undo */
  markAllSeen(): { at?: string; ids: string[]; unread?: string[] } | null {
    const was = state.seen?.[state.viewer.personId];
    const keep = was ? { ...was, ids: [...was.ids], unread: was.unread ? [...was.unread] : undefined } : null;
    update((s) => { (s.seen ??= {})[s.viewer.personId] = { at: nowIso(), ids: [] }; });
    return keep;
  },
  restoreSeen(was: { at?: string; ids: string[]; unread?: string[] } | null) {
    update((s) => { if (was) (s.seen ??= {})[s.viewer.personId] = was; else if (s.seen) delete s.seen[s.viewer.personId]; });
  },
  /* --- sharing with people: a project, a folder of projects and a folder of Storage keep it the same way
     (data/share.ts reads it). Adding someone tells them: it is in their notifications. --- */
  shareWith(t: ShareTarget, personId: string, role: ShareRole) {
    update((s) => {
      const a = accessOf(s, t); if (!a || personId === a.ownerId) return;
      const isNew = !a.people.some((x) => x.id === personId);
      if (t.kind === 'project') {
        const p = s.projects.find((x) => x.id === t.id)!;
        if (!p.members.includes(personId)) p.members.push(personId);
        (p.roles ??= {})[personId] = role;
      } else if (t.kind === 'folder') {
        (s.folders.find((x) => x.id === t.id)!.shared ??= {})[personId] = role;
      } else {
        (s.libraries.find((x) => x.id === t.id)!.shared ??= {})[personId] = role;
      }
      if (isNew && personId !== s.viewer.personId) {
        s.activity.unshift({ id: uid('act'), workspaceId: s.workspaceId, projectId: t.kind === 'project' ? t.id : undefined, actorId: s.viewer.personId, verb: 'invited', text: a.name, toId: personId, href: a.path, createdAt: nowIso() });
      }
    });
  },
  /** someone leaves; what they could do comes back, for Undo */
  unshareWith(t: ShareTarget, personId: string): ShareRole | null {
    let was: ShareRole | null = null;
    update((s) => {
      const a = accessOf(s, t); if (!a) return;
      was = a.people.find((x) => x.id === personId)?.role ?? null;
      if (t.kind === 'project') {
        const p = s.projects.find((x) => x.id === t.id)!;
        p.members = p.members.filter((m) => m !== personId);
        if (p.roles) delete p.roles[personId];
      } else if (t.kind === 'folder') {
        const f = s.folders.find((x) => x.id === t.id)!; if (f.shared) delete f.shared[personId];
      } else {
        const l = s.libraries.find((x) => x.id === t.id)!; if (l.shared) delete l.shared[personId];
      }
    });
    return was;
  },
  /** someone who is not here yet, asked by email (role null: the invitation is taken back) */
  invite(t: ShareTarget, email: string, role: ShareRole | null) {
    update((s) => {
      const rec = t.kind === 'project' ? s.projects.find((x) => x.id === t.id) : t.kind === 'folder' ? s.folders.find((x) => x.id === t.id) : s.libraries.find((x) => x.id === t.id);
      if (!rec) return;
      const mail = email.trim().toLowerCase();
      const list = (rec.invited ??= []);
      const at = list.findIndex((x) => x.email === mail);
      if (role === null) { if (at >= 0) list.splice(at, 1); return; }
      if (at >= 0) list[at].role = role; else list.push({ email: mail, role, at: nowIso() });
    });
  },
  /** what everyone on the team may do; null: private, only the people added. A folder of Storage that stops being
      the team's becomes its owner's own, as "Make it personal" does. */
  setTeamRole(t: ShareTarget, role: ShareRole | null) {
    if (t.kind === 'library') {
      const l = getState().libraries.find((x) => x.id === t.id); if (!l) return;
      if (role === null) { if (!l.ownerId) actions.setLibraryOwner(t.id, getState().viewer.personId); return; }
      if (l.ownerId) actions.setLibraryOwner(t.id, undefined);
      update((s) => { const x = s.libraries.find((y) => y.id === t.id); if (x) x.teamRole = role; });
      return;
    }
    update((s) => {
      if (t.kind === 'project') { const p = s.projects.find((x) => x.id === t.id); if (p) p.teamRole = role; return; }
      const f = s.folders.find((x) => x.id === t.id); if (!f) return;
      f.by ??= s.viewer.personId;
      if (role === null) { f.access = 'private'; return; }
      f.access = 'team'; f.teamRole = role;
    });
  },
  /* --- sections on the Projects page and inside a folder of projects: Storage's lists (spaceSections) under the
     keys `<workspace>:projects` and `<workspace>:projects:<folder>`; add and rename are Storage's own actions --- */
  setProjectSection(projectId: string, sectionId: string | undefined) {
    update((s) => { const p = s.projects.find((x) => x.id === projectId); if (!p) return; if (sectionId) p.sectionId = sectionId; else delete p.sectionId; });
  },
  setFolderSection(folderId: string, sectionId: string | undefined) {
    update((s) => { const f = s.folders.find((x) => x.id === folderId); if (!f) return; if (sectionId) f.sectionId = sectionId; else delete f.sectionId; });
  },
  /** a section goes; what sat under it stays, loose */
  removeProjectsSection(key: string, id: string): { section: SpaceSection; index: number; projects: string[]; folders: string[] } | null {
    let out: { section: SpaceSection; index: number; projects: string[]; folders: string[] } | null = null;
    update((s) => {
      const list = s.spaceSections?.[key]; if (!list) return;
      const index = list.findIndex((q) => q.id === id); if (index < 0) return;
      const projects = s.projects.filter((p) => p.sectionId === id).map((p) => p.id);
      const folders = s.folders.filter((f) => f.sectionId === id).map((f) => f.id);
      out = { section: { ...list[index] }, index, projects, folders };
      list.splice(index, 1);
      s.projects.forEach((p) => { if (p.sectionId === id) delete p.sectionId; });
      s.folders.forEach((f) => { if (f.sectionId === id) delete f.sectionId; });
    });
    return out;
  },
  restoreProjectsSection(key: string, d: { section: SpaceSection; index: number; projects: string[]; folders: string[] }) {
    update((s) => {
      const list = ((s.spaceSections ??= {})[key] ??= []);
      if (!list.some((q) => q.id === d.section.id)) list.splice(Math.min(d.index, list.length), 0, d.section);
      s.projects.forEach((p) => { if (d.projects.includes(p.id)) p.sectionId = d.section.id; });
      s.folders.forEach((f) => { if (d.folders.includes(f.id)) f.sectionId = d.section.id; });
    });
  },
  createProject(input: { title: string; kind: ProjectKind; aspect?: Aspect; brief: string; canvas?: boolean; poster?: string; blocks?: Omit<DocBlock, 'id'>[]; members?: string[]; /** what it was pointed at when it was asked for */ refs?: Ref[] }): string {
    const id = uid('prj');
    update((s) => {
      const p: Project = {
        id, workspaceId: s.workspaceId, title: input.title, kind: input.kind, aspect: input.aspect ?? '9:16',
        poster: input.poster ?? '', brief: input.brief, createdAt: nowIso(), updatedAt: nowIso(),
        members: [...new Set([s.viewer.personId, ...(input.members ?? []), 'claude'])], by: s.viewer.personId, versionIds: [], hasCanvas: input.canvas ?? true,
        shareId: `${s.workspaceId.slice(0, 2)}-${id.slice(4)}`,
      };
      s.projects.unshift(p);
      // its page: what was said to start it, then a line to keep writing on
      const blocks: DocBlock[] = (input.blocks ?? (input.brief.trim() ? input.brief.trim().split(/\n{2,}/).map((t) => ({ type: 'p' as const, html: esc(t) })) : []))
        .map((b) => ({ ...b, id: uid('blk') }));
      if (!blocks.length || blocks[blocks.length - 1].type !== 'p' || plain(blocks[blocks.length - 1].html)) blocks.push({ id: uid('blk'), type: 'p', html: '' });
      s.docs.push({ projectId: id, blocks, updatedAt: nowIso(), updatedBy: s.viewer.personId, history: [] });
      // Library things named on the page know they are used here
      libraryIdsIn(blocks).forEach((lid) => { const it = s.library.find((x) => x.id === lid); if (it && !it.usedIn.includes(id)) it.usedIn.push(id); });
      // every project starts with one timeline, ready for its first cut
      s.timelines.push({ id: `tl_${id.slice(4)}`, projectId: id, name: 'Main', aspect: p.aspect, order: 0, createdAt: nowIso() });
      s.recent = [id, ...s.recent.filter((x) => x !== id)].slice(0, 12);
      // what the sentence pointed at is the first thing the project knows
      if (input.refs?.length) ctxOf(s, id).refs = input.refs.map((r) => ({ kind: r.kind, id: r.id }));
    });
    return id;
  },
  /** A copy to take somewhere else: its page and its timelines as they stand now. Renders and their notes stay
      with the original, because they are what was made and said there. `comps`: each timeline's composition. */
  duplicateProject(id: string, comps: Record<string, Composition>): string | null {
    const nid = uid('prj');
    let ok = false;
    update((s) => {
      const src = s.projects.find((x) => x.id === id);
      if (!src) return;
      const me = s.viewer.personId;
      const copy: Project = {
        ...structuredClone(src), id: nid, title: `${src.title} copy`, createdAt: nowIso(), updatedAt: nowIso(), by: me,
        members: [...new Set([me, ...src.members])], versionIds: [], shareId: `${s.workspaceId.slice(0, 2)}-${nid.slice(4)}`,
      };
      delete copy.reviewVersionId; delete copy.approvedVersionId; delete copy.working;
      s.projects.splice(s.projects.indexOf(src), 0, copy);
      const doc = s.docs.find((d) => d.projectId === id);
      s.docs.push({ projectId: nid, blocks: (doc?.blocks ?? [{ id: '', type: 'p' as const, html: '' }]).map((b) => ({ ...structuredClone(b), id: uid('blk') })), updatedAt: nowIso(), updatedBy: me, history: [] });
      s.timelines.filter((t) => t.projectId === id).forEach((t) => {
        const tid = uid('tl');
        s.timelines.push({ ...structuredClone(t), id: tid, projectId: nid, createdAt: nowIso() });
        if (comps[t.id]) (s.comps ??= {})[tid] = structuredClone(comps[t.id]);
      });
      const ctx = s.context?.[id];
      if (ctx) s.context[nid] = structuredClone(ctx);
      s.recent = [nid, ...s.recent.filter((x) => x !== nid)].slice(0, 12);
      ok = true;
    });
    return ok ? nid : null;
  },
  /** Delete a project with everything in it (timelines, versions, notes). Returns what Undo needs to put it back. */
  deleteProject(id: string): DeletedProject | null {
    let out: DeletedProject | null = null;
    update((s) => {
      const index = s.projects.findIndex((x) => x.id === id);
      if (index < 0) return;
      const project = s.projects[index];
      out = {
        project, index,
        timelines: s.timelines.filter((t) => t.projectId === id),
        versions: s.versions.filter((v) => v.projectId === id),
        notes: s.notes.filter((n) => n.projectId === id),
        pinned: sel.pins(s).includes(id), favorite: s.favorites.includes(id), recent: s.recent.indexOf(id),
        doc: s.docs.find((d) => d.projectId === id),
      };
      s.projects.splice(index, 1);
      s.docs = s.docs.filter((d) => d.projectId !== id);
      s.timelines = s.timelines.filter((t) => t.projectId !== id);
      s.versions = s.versions.filter((v) => v.projectId !== id);
      s.notes = s.notes.filter((n) => n.projectId !== id);
      Object.keys(s.pins ?? {}).forEach((k) => { s.pins[k] = s.pins[k].filter((x) => x !== id); });
      s.favorites = s.favorites.filter((x) => x !== id);
      s.recent = s.recent.filter((x) => x !== id);
    });
    return out ? structuredClone(out) : null;
  },
  restoreProject(d: DeletedProject) {
    update((s) => {
      if (s.projects.some((x) => x.id === d.project.id)) return;
      s.projects.splice(Math.min(d.index, s.projects.length), 0, d.project);
      s.timelines.push(...d.timelines);
      s.versions.push(...d.versions);
      s.notes.push(...d.notes);
      if (d.doc && !s.docs.some((x) => x.projectId === d.project.id)) s.docs.push(d.doc);
      if (d.pinned) ((s.pins ??= {})[s.viewer.personId] ??= []).push(d.project.id);
      if (d.favorite) s.favorites.push(d.project.id);
      if (d.recent >= 0) s.recent.splice(Math.min(d.recent, s.recent.length), 0, d.project.id);
    });
  },
  renameProject(id: string, title: string) { update((s) => { const p = s.projects.find((x) => x.id === id); if (p && title.trim()) { p.title = title.trim(); p.updatedAt = nowIso(); } }); },
  /** put this version of a video in the link to all videos (it replaces the version that was there) */
  requestReview(projectId: string, versionId: string) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const v = s.versions.find((x) => x.id === versionId);
      const tls = s.timelines.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order);
      const tl = tls.find((t) => t.id === v?.timelineId);
      if (tl) tl.reviewVersionId = versionId;
      if (!tl || tl === tls[0]) p.reviewVersionId = versionId; // the main timeline mirrors onto the project
      p.updatedAt = nowIso();
      const name = tl && tls.length > 1 ? `${p.title} · ${tl.name}` : p.title;
      s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId, actorId: s.viewer.personId, verb: 'shared', text: `${name} v${v?.n ?? ''} for review`, versionId, createdAt: nowIso(), thumb: v?.poster });
    });
  },
  approve(projectId: string, versionId: string) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const v = s.versions.find((x) => x.id === versionId);
      const tls = s.timelines.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order);
      const tl = tls.find((t) => t.id === v?.timelineId);
      if (tl) tl.approvedVersionId = versionId;
      if (!tl || tl === tls[0]) p.approvedVersionId = versionId;
      p.updatedAt = nowIso();
      const name = tl && tls.length > 1 ? `${p.title} · ${tl.name}` : p.title;
      s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId, actorId: s.viewer.personId, verb: 'approved', text: `v${v?.n ?? ''} of ${name}`, versionId, createdAt: nowIso(), thumb: v?.poster });
    });
  },
  /** Either side sets a video's status by hand: studio or client, any direction (un-approve included). */
  setTimelineStatus(projectId: string, timelineId: string, status: 'progress' | 'review' | 'changes' | 'approved') {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const tls = s.timelines.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order);
      const tl = tls.find((t) => t.id === timelineId); if (!tl) return;
      const v = s.versions.filter((x) => x.timelineId === tl.id).sort((a, b) => b.n - a.n)[0];
      if (!v) return;
      tl.reviewVersionId = status === 'progress' ? undefined : v.id;
      tl.approvedVersionId = status === 'approved' ? v.id : undefined;
      tl.changesVersionId = status === 'changes' ? v.id : undefined;
      tl.reviewSetVersionId = status === 'review' ? v.id : undefined;
      if (tl === tls[0]) { p.reviewVersionId = tl.reviewVersionId; p.approvedVersionId = tl.approvedVersionId; }
      p.updatedAt = nowIso();
      const name = tls.length > 1 ? `${p.title} · ${tl.name}` : p.title;
      if (status === 'progress') return; // back to work: nothing to tell anyone
      const verb = status === 'approved' ? 'approved' : status === 'changes' ? 'requested' : 'shared';
      const text = status === 'approved' ? `v${v.n} of ${name}` : status === 'changes' ? `${name} v${v.n}` : `${name} v${v.n} for review`;
      s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId, actorId: s.viewer.personId, verb, text, versionId: v.id, createdAt: nowIso(), thumb: v.poster });
    });
  },
  /** Footage brought to a timeline that holds nothing yet becomes its first clip, so the Editor shows it at once.
      (Nothing is rendered: a render is made when someone asks for one.) */
  firstCut(projectId: string, timelineId: string, m: { src: string; poster?: string; duration: number; label: string }): string | null {
    let made: string | null = null;
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      if (s.versions.some((v) => v.timelineId === timelineId) || s.comps?.[timelineId]?.tracks.length) return; // only the first one
      const id = uid('c');
      (s.comps ??= {})[timelineId] = { tracks: [{ id: uid('tr'), kind: 'media', clips: [{ id, kind: 'video', label: m.label, start: 0, dur: m.duration, src: m.src, poster: m.poster, max: m.duration }] }] };
      if (!p.poster && m.poster) p.poster = m.poster;
      p.updatedAt = nowIso();
      made = id;
    });
    return made;
  },
  /** a new timeline in the project: blank, a copy of a composition, or starting from another timeline's latest render */
  createTimeline(projectId: string, input: { name: string; aspect?: Aspect; from?: string; comp?: Composition }): string {
    const id = uid('tl');
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const tls = s.timelines.filter((t) => t.projectId === projectId);
      s.timelines.push({ id, projectId, name: input.name.trim() || `Timeline ${tls.length + 1}`, aspect: input.aspect ?? p.aspect, order: tls.length, createdAt: nowIso() });
      if (input.comp) (s.comps ??= {})[id] = structuredClone(input.comp);
      const src = input.from ? s.versions.filter((v) => v.timelineId === input.from).sort((a, b) => b.n - a.n)[0] : undefined;
      if (src) {
        const vid = uid('ver');
        const from = tls.find((t) => t.id === input.from);
        s.versions.push({ ...src, id: vid, timelineId: id, n: 1, createdAt: nowIso(), by: s.viewer.personId, via: undefined, changes: [{ text: `Started from ${from?.name ?? 'another timeline'} v${src.n}.` }] });
        p.versionIds.push(vid);
      }
      p.updatedAt = nowIso();
    });
    return id;
  },
  renameTimeline(id: string, name: string) { update((s) => { const t = s.timelines.find((x) => x.id === id); if (t && name.trim()) t.name = name.trim(); }); },
  /** the shape of a timeline's frame (a variation of a 9:16 video can be 16:9) */
  /** The timeline's dimensions. What was already rendered keeps the dimensions it was rendered at. */
  setTimelineAspect(id: string, aspect: Aspect) {
    update((s) => {
      const t = s.timelines.find((x) => x.id === id); if (!t || t.aspect === aspect) return;
      s.versions.forEach((v) => { if (v.timelineId === id && !v.aspect) v.aspect = t.aspect; });
      t.aspect = aspect;
    });
  },
  setTimelineFill(id: string, fill: boolean) { update((s) => { const t = s.timelines.find((x) => x.id === id); if (t) t.fill = fill || undefined; }); },
  /** Take a timeline out of its project, with its renders and their notes. Returns what was taken, for Undo. */
  deleteTimeline(id: string): DeletedTimeline | null {
    let out: DeletedTimeline | null = null;
    update((s) => {
      const timeline = s.timelines.find((t) => t.id === id); if (!timeline) return;
      const p = s.projects.find((x) => x.id === timeline.projectId);
      if (!p || s.timelines.filter((t) => t.projectId === p.id).length < 2) return; // a project keeps one
      const versions = s.versions.filter((v) => v.timelineId === id);
      const vids = new Set(versions.map((v) => v.id));
      out = { timeline, versions, notes: s.notes.filter((n) => vids.has(n.versionId)), comp: s.comps?.[id] };
      s.timelines = s.timelines.filter((t) => t.id !== id);
      s.versions = s.versions.filter((v) => !vids.has(v.id));
      s.notes = s.notes.filter((n) => !vids.has(n.versionId));
      p.versionIds = p.versionIds.filter((x) => !vids.has(x));
      if (s.comps) delete s.comps[id];
      s.timelines.filter((t) => t.projectId === p.id).sort((a, b) => a.order - b.order).forEach((t, i) => { t.order = i; });
    });
    return out ? structuredClone(out) : null;
  },
  restoreTimeline(d: DeletedTimeline) {
    update((s) => {
      const p = s.projects.find((x) => x.id === d.timeline.projectId);
      if (!p || s.timelines.some((t) => t.id === d.timeline.id)) return;
      s.timelines.push({ ...d.timeline, order: s.timelines.filter((t) => t.projectId === p.id).length });
      s.versions.push(...d.versions);
      s.notes.push(...d.notes);
      p.versionIds.push(...d.versions.map((v) => v.id));
      if (d.comp) (s.comps ??= {})[d.timeline.id] = d.comp;
    });
  },

  /* --- the Editor: a timeline's composition, and its renders --- */
  /** keep what the Editor made of a timeline */
  setComp(timelineId: string, comp: Composition) {
    update((s) => {
      (s.comps ??= {})[timelineId] = comp;
      const tl = s.timelines.find((t) => t.id === timelineId);
      const p = tl ? s.projects.find((x) => x.id === tl.projectId) : undefined;
      if (p) p.updatedAt = nowIso();
    });
  },
  /** Keep renders in a folder of the Library. A render that is already there is not added twice. */
  addRendersToLibrary(libraryId: string, versionIds: string[], sectionId?: string): number {
    let n = 0;
    update((s) => {
      versionIds.forEach((id) => {
        const v = s.versions.find((x) => x.id === id);
        if (!v || s.library.some((i) => i.libraryId === libraryId && i.renderId === id)) return;
        s.library.unshift(renderItem(s, v, libraryId, sectionId ?? renderHome(s, libraryId)));
        n += 1;
      });
      const l = s.libraries.find((x) => x.id === libraryId);
      if (l && n) l.updatedAt = nowIso();
    });
    return n;
  },
  /** A folder follows a project (or stops): what the project makes from now on arrives there by itself. `kinds`
      says what of it (renders, generated assets, uploaded files, code, other); left out, it keeps what it had. */
  syncFolder(libraryId: string, projectId: string, on: boolean, kinds?: MaterialKind[]) {
    update((s) => {
      const l = s.libraries.find((x) => x.id === libraryId); if (!l) return;
      const cur = l.syncProjectIds ?? [];
      l.syncProjectIds = on ? [...new Set([...cur, projectId])] : cur.filter((x) => x !== projectId);
      const k = { ...(l.syncKinds ?? {}) };
      if (on && kinds) k[projectId] = kinds; else if (!on) delete k[projectId];
      l.syncKinds = k;
      l.updatedAt = nowIso();
    });
  },
  /** put a folder's link to a project back exactly as it was (the undo of a sync) */
  restoreSync(libraryId: string, projectId: string, was: { on: boolean; kinds?: MaterialKind[] }) {
    update((s) => {
      const l = s.libraries.find((x) => x.id === libraryId); if (!l) return;
      const cur = (l.syncProjectIds ?? []).filter((x) => x !== projectId);
      l.syncProjectIds = was.on ? [...cur, projectId] : cur;
      const k = { ...(l.syncKinds ?? {}) };
      if (was.on && was.kinds) k[projectId] = was.kinds; else delete k[projectId];
      l.syncKinds = k;
    });
  },
  /** Bring materials of a project into a folder: each becomes a plain file that knows where it came from, under
      the section of its kind. One that is already there is not brought twice. Returns the ids it made. */
  bringToFolder(libraryId: string, files: { fromId: string; kind: MaterialKind; name: string; images?: string[]; video?: string; audio?: string; file: LibraryFile; by?: string; projectId?: string }[], sectionId?: string): string[] {
    const ids: string[] = [];
    update((s) => {
      const l = s.libraries.find((x) => x.id === libraryId); if (!l) return;
      files.forEach((f) => {
        if (s.library.some((i) => i.libraryId === libraryId && i.fromId === f.fromId)) return;
        const id = uid('lib');
        ids.push(id);
        s.library.unshift({
          id, workspaceId: l.workspaceId, libraryId, sectionId: sectionId ?? materialHome(s, libraryId, f.kind), kind: 'file', name: f.name, description: '', images: f.images ?? [], video: f.video, audio: f.audio,
          tags: [], usedIn: f.projectId ? [f.projectId] : [], createdAt: nowIso(), updatedAt: nowIso(), by: f.by && s.people.some((p) => p.id === f.by && p.id !== 'ava' && p.id !== 'claude') ? f.by : s.viewer.personId, file: f.file, fromId: f.fromId,
        });
      });
      if (ids.length) l.updatedAt = nowIso();
    });
    return ids;
  },
  /** Render a timeline: the next version of it, a frozen copy of the composition as it stands. The render belongs
      to the project; folders of the Library that follow the project take it too. */
  renderTimeline(projectId: string, timelineId: string, comp: Composition, length: number): string | null {
    let made: string | null = null;
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId);
      const tl = s.timelines.find((t) => t.id === timelineId);
      if (!p || !tl) return;
      const vs = s.versions.filter((v) => v.timelineId === timelineId).sort((a, b) => a.n - b.n);
      const last = vs[vs.length - 1];
      const media = comp.tracks.filter((t) => t.kind === 'media').flatMap((t) => t.clips).sort((a, b) => a.start - b.start);
      const first = media[0];
      const poster = first?.poster ?? (first?.kind === 'image' ? first.src : undefined) ?? last?.poster ?? '';
      const clips = comp.tracks.reduce((n, t) => n + t.clips.length, 0);
      const d = last ? Math.round(length - last.duration) : 0;
      const what = !last ? `First render: ${clips} ${clips === 1 ? 'clip' : 'clips'}, ${fmtTime(length)}.`
        : (last.aspect ?? tl.aspect) !== tl.aspect ? `Rendered from the timeline at ${tl.aspect}: ${fmtTime(length)}.`
        : d ? `Rendered from the timeline: ${fmtTime(length)}, ${Math.abs(d)} s ${d > 0 ? 'longer' : 'shorter'} than v${last.n}.` : `Rendered from the timeline: ${fmtTime(length)}.`;
      const id = uid('ver');
      const v: Version = { id, projectId, timelineId, n: (last?.n ?? 0) + 1, src: media.find((c) => c.kind === 'video' && c.src)?.src ?? last?.src ?? '', poster, duration: length, createdAt: nowIso(), by: s.viewer.personId, changes: [{ text: what }], comp: structuredClone(comp), aspect: tl.aspect, ...(tl.fill ? { fill: true } : null) };
      s.versions.push(v);
      p.versionIds.push(id);
      // comments made on this cut before it was rendered belong to this render from now on
      s.notes.forEach((n) => { if (!n.versionId && n.tlId === timelineId) { n.versionId = id; delete n.tlId; } });
      if (!p.poster && poster) p.poster = poster;
      p.updatedAt = nowIso();
      const many = s.timelines.filter((t) => t.projectId === projectId).length > 1;
      s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId, actorId: s.viewer.personId, verb: 'delivered', text: `v${v.n} of ${many ? `${p.title} · ${tl.name}` : p.title}`, versionId: id, createdAt: nowIso(), thumb: poster });
      (s.libraries ?? []).forEach((l) => { if (l.syncProjectIds?.includes(projectId) && syncKindsOf(l, projectId).includes('render')) { s.library.unshift(renderItem(s, v, l.id, renderHome(s, l.id))); l.updatedAt = nowIso(); } });
      made = id;
    });
    return made;
  },
  /* --- what a project knows: its context --- */
  setContextInstructions(projectId: string, text: string) {
    update((s) => {
      const c = ctxOf(s, projectId);
      const was = splitSentences(c.instructions), now = splitSentences(text);
      c.instructions = text;
      if (was.join('\n') === now.join('\n')) return;
      if (was.length === now.length) { const i = was.findIndex((x, j) => x !== now[j]); if (i >= 0) logCtx(s, { kind: 'changed', key: projectId, text: now[i], before: was[i] }); }
      else if (now.length > was.length) now.filter((x) => !was.includes(x)).forEach((x) => logCtx(s, { kind: 'added', key: projectId, text: x }));
      else was.filter((x) => !now.includes(x)).forEach((x) => logCtx(s, { kind: 'removed', key: projectId, text: x }));
    });
  },
  /** remember something; a note is remembered once */
  addContext(projectId: string, e: { text: string; source: ContextSource; versionId?: string; noteId?: string; by?: string; /** for a folder: the project it was learned in */ projectId?: string; /** read out of a document */ fileId?: string; /** part of a larger change that is written down as one */ quiet?: boolean; /** said in a conversation: its key */ chatKey?: string }): string | null {
    const text = e.text.trim();
    if (!text) return null;
    let id: string | null = null;
    update((s) => {
      const c = ctxOf(s, projectId);
      if (e.noteId && c.entries.some((x) => x.noteId === e.noteId)) return;
      id = uid('ctx');
      c.entries.unshift({ id, text, source: e.source, at: nowIso(), by: e.by ?? s.viewer.personId, versionId: e.versionId, noteId: e.noteId, ...(e.projectId ? { projectId: e.projectId } : {}), ...(e.fileId ? { fileId: e.fileId } : {}), ...(e.chatKey ? { chatKey: e.chatKey } : {}) });
      if (!e.quiet) logCtx(s, { kind: 'added', key: projectId, text, entryId: id, by: e.by });
    });
    return id;
  },
  editContext(projectId: string, id: string, text: string) {
    update((s) => {
      const e = ctxOf(s, projectId).entries.find((x) => x.id === id);
      if (!e || !text.trim() || e.text === text.trim()) return;
      logCtx(s, { kind: 'changed', key: projectId, text: text.trim(), before: e.text, entryId: id });
      e.text = text.trim();
    });
  },
  removeContext(projectId: string, id: string): { entry: ContextEntry; index: number } | null {
    let out: { entry: ContextEntry; index: number } | null = null;
    update((s) => {
      const c = ctxOf(s, projectId);
      const index = c.entries.findIndex((x) => x.id === id);
      if (index < 0) return;
      out = { entry: structuredClone(c.entries[index]), index };
      c.entries.splice(index, 1);
      if (!unlog(s, 'added', id)) logCtx(s, { kind: 'removed', key: projectId, text: out.entry.text, entryId: id });
    });
    return out;
  },
  restoreContext(projectId: string, d: { entry: ContextEntry; index: number }) {
    update((s) => {
      const c = ctxOf(s, projectId);
      if (c.entries.some((x) => x.id === d.entry.id)) return;
      c.entries.splice(Math.min(d.index, c.entries.length), 0, d.entry);
      if (!unlog(s, 'removed', d.entry.id)) logCtx(s, { kind: 'restored', key: projectId, text: d.entry.text, entryId: d.entry.id });
    });
  },
  /** put a line back that the record says was changed or removed (History) */
  restoreLine(key: string, text: string): string | null {
    let id: string | null = null;
    update((s) => {
      id = uid('ctx');
      ctxOf(s, key).entries.unshift({ id, text, source: 'you', at: nowIso(), by: s.viewer.personId });
      logCtx(s, { kind: 'restored', key, text, entryId: id });
    });
    return id;
  },
  setContextSource(projectId: string, key: 'fromNotes' | 'ads', on: boolean) {
    update((s) => { ctxOf(s, projectId)[key] = on; });
  },
  /** point a context at something that exists (another project, a board, a Library thing, a conversation) */
  addContextRef(key: string, ref: Ref) {
    update((s) => { const c = ctxOf(s, key); if (!(c.refs ??= []).some((r) => r.kind === ref.kind && r.id === ref.id)) c.refs.push(ref); });
  },
  removeContextRef(key: string, ref: Ref) {
    update((s) => { const c = ctxOf(s, key); c.refs = (c.refs ?? []).filter((r) => !(r.kind === ref.kind && r.id === ref.id)); });
  },
  /** hand a context a document to read; what it takes from it arrives as lines it remembers */
  addContextFile(key: string, f: { name: string; size: string; pages?: number }): string {
    const id = uid('cxf');
    update((s) => {
      const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name)?.[1] ?? 'file').toLowerCase();
      (ctxOf(s, key).files ??= []).unshift({ id, name: f.name, ext, size: f.size, pages: f.pages, at: nowIso(), by: s.viewer.personId, about: 'Being read', learned: [] });
    });
    return id;
  },
  /** the document has been read: what it is about is known now, and what was taken from it stands as lines */
  readContextFile(key: string, id: string, about: string, lines: string[] = []) {
    update((s) => {
      const c = ctxOf(s, key);
      const f = c.files?.find((x) => x.id === id);
      if (!f) return;
      f.about = about;
      lines.forEach((text) => c.entries.unshift({ id: uid('ctx'), text, source: 'file', at: nowIso(), by: f.by, fileId: id }));
      logCtx(s, { kind: 'document', key, name: f.name, n: lines.length, entryId: id });
    });
  },
  removeContextFile(key: string, id: string): { file: ContextFile; entries: ContextEntry[] } | null {
    let out: { file: ContextFile; entries: ContextEntry[] } | null = null;
    update((s) => {
      const c = ctxOf(s, key);
      const file = (c.files ?? []).find((x) => x.id === id);
      if (!file) return;
      out = structuredClone({ file, entries: c.entries.filter((e) => e.fileId === id) });
      c.files = (c.files ?? []).filter((x) => x.id !== id);
      c.entries = c.entries.filter((e) => e.fileId !== id);
      if (!unlog(s, 'document', id)) logCtx(s, { kind: 'forgot', key, name: file.name, n: out.entries.length, entryId: id });
    });
    return out;
  },
  restoreContextFile(key: string, d: { file: ContextFile; entries: ContextEntry[] }) {
    update((s) => {
      const c = ctxOf(s, key);
      if ((c.files ?? []).some((x) => x.id === d.file.id)) return;
      (c.files ??= []).unshift(d.file);
      c.entries.unshift(...d.entries);
      unlog(s, 'forgot', d.file.id);
    });
  },
  /** a source or an integration, switched off (or back on) at one level */
  toggleContextOff(key: string, what: string, off: boolean) {
    update((s) => { const c = ctxOf(s, key); const cur = new Set(c.off ?? []); if (off) cur.add(what); else cur.delete(what); c.off = [...cur]; });
  },
  /* --- what the organization has connected --- */
  connect(id: IntegrationId, account: string) {
    update((s) => {
      const was = (s.connections ?? []).find((c) => c.id === id);
      s.connections = [...(s.connections ?? []).filter((c) => c.id !== id), { ...was, id, account, at: was?.at ?? nowIso(), by: was?.by ?? s.viewer.personId }];
      if (!was && !unlog(s, 'disconnected', id)) logCtx(s, { kind: 'connected', key: `org:${s.workspaceId}`, name: id, entryId: id });
    });
  },
  /** put a connection back exactly as it was (Undo of a disconnect) */
  /** a skill was run: it counts, and it comes first the next time */
  ranSkill(id: string) {
    update((s) => {
      const was = s.skillRuns?.[id];
      s.skillRuns = { ...(s.skillRuns ?? {}), [id]: { n: (was?.n ?? 0) + 1, at: nowIso(), by: s.viewer.personId } };
    });
  },
  reconnect(c: Connection) {
    update((s) => { s.connections = [...(s.connections ?? []).filter((x) => x.id !== c.id), c]; unlog(s, 'disconnected', c.id); });
  },
  disconnect(id: IntegrationId): Connection | null {
    let out: Connection | null = null;
    update((s) => {
      out = (s.connections ?? []).find((c) => c.id === id) ?? null;
      s.connections = (s.connections ?? []).filter((c) => c.id !== id);
      if (out && !unlog(s, 'connected', id)) logCtx(s, { kind: 'disconnected', key: `org:${s.workspaceId}`, name: id, entryId: id });
    });
    return out;
  },
  /** write a change down that was made of several steps (a derived line rewritten, a document of before taken out) */
  noteContext(c: Omit<ContextChange, 'id' | 'at' | 'by'>) {
    update((s) => { logCtx(s, c); });
  },
  /** take the newest such record off again (its Undo) */
  unnoteContext(kind: ContextChange['kind'], entryId: string) {
    update((s) => { unlog(s, kind, entryId); });
  },
  /** say where what a place says belongs: a folder, a project, or (null) the whole organization */
  mapPlace(id: IntegrationId, place: string, key: string | null) {
    update((s) => {
      const c = (s.connections ?? []).find((x) => x.id === id);
      if (!c) return;
      const map = { ...(c.map ?? {}) };
      if (key) map[place] = key; else delete map[place];
      c.map = map;
    });
  },
  /** Something one project remembers becomes the whole folder's: it moves to the folder's memory and keeps saying
      where it was learned. Returns where it was, for Undo. */
  shareContext(projectId: string, id: string, folderId: string): { entry: ContextEntry; index: number } | null {
    let out: { entry: ContextEntry; index: number } | null = null;
    update((s) => {
      const from = ctxOf(s, projectId);
      const index = from.entries.findIndex((x) => x.id === id);
      if (index < 0 || !s.folders.some((f) => f.id === folderId)) return;
      const [entry] = from.entries.splice(index, 1);
      out = { entry: structuredClone(entry), index };
      ctxOf(s, folderId).entries.unshift({ ...entry, projectId });
    });
    return out;
  },
  unshareContext(folderId: string, projectId: string, d: { entry: ContextEntry; index: number }) {
    update((s) => {
      const f = ctxOf(s, folderId);
      f.entries = f.entries.filter((x) => x.id !== d.entry.id);
      const c = ctxOf(s, projectId);
      if (!c.entries.some((x) => x.id === d.entry.id)) c.entries.splice(Math.min(d.index, c.entries.length), 0, d.entry);
    });
  },
  /** take a video out of the link to all videos (the links to its drafts keep working) */
  unshare(projectId: string, timelineId: string) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const tls = s.timelines.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order);
      const tl = tls.find((t) => t.id === timelineId); if (!tl) return;
      tl.reviewVersionId = undefined; tl.changesVersionId = undefined; tl.reviewSetVersionId = undefined;
      if (tl === tls[0]) p.reviewVersionId = undefined;
    });
  },
  /** every project can be shared: one that never was gets the id its links carry the first time Share is opened */
  ensureShare(projectId: string) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p || p.shareId) return;
      const base = `${p.workspaceId.slice(0, 2)}-${projectId.replace(/^prj_/, '').replace(/_/g, '-')}`;
      let id = base;
      for (let i = 2; s.projects.some((x) => x.shareId === id); i++) id = `${base}-${i}`;
      p.shareId = id;
    });
  },
  setLinkAccess(projectId: string, access: 'anyone' | 'members') { update((s) => { const p = s.projects.find((x) => x.id === projectId); if (p) p.linkAccess = access; }); },

  /* --- the Doc --- */
  /** the person typed in a line (the line on screen is already right, so it does not redraw) */
  docType(projectId: string, blockId: string, html: string) {
    update((s) => {
      const d = docOf(s, projectId);
      const b = d.blocks.find((x) => x.id === blockId);
      if (!b || b.html === html) return;
      touchDoc(s, d);
      b.html = html;
      touchBrief(s, d);
    });
  },
  /** the page as it stood a moment ago (Undo, Redo): every line is drawn again */
  docSet(projectId: string, blocks: DocBlock[]) {
    update((s) => {
      const d = docOf(s, projectId);
      touchDoc(s, d);
      const rev = Math.max(0, ...d.blocks.map((b) => b.rev ?? 0), ...blocks.map((b) => b.rev ?? 0)) + 1;
      d.blocks = structuredClone(blocks).map((b) => ({ ...b, rev }));
      touchBrief(s, d);
    });
  },
  /** change a line from outside it: its kind, who it is for, when it is due, its text */
  docPatch(projectId: string, blockId: string, patch: Partial<Omit<DocBlock, 'id'>>) {
    update((s) => {
      const d = docOf(s, projectId);
      const b = d.blocks.find((x) => x.id === blockId);
      if (!b) return;
      touchDoc(s, d);
      const redraw = patch.html !== undefined || (patch.type !== undefined && patch.type !== b.type);
      Object.assign(b, patch);
      if (patch.assigneeId && !b.by) b.by = s.viewer.personId;
      if (b.type !== 'task') { delete b.done; delete b.assigneeId; delete b.due; delete b.by; delete b.target; }
      if (redraw) b.rev = (b.rev ?? 0) + 1;
      // whoever a task is for is on the project
      const p = s.projects.find((x) => x.id === projectId);
      if (p && b.assigneeId && !p.members.includes(b.assigneeId)) p.members.push(b.assigneeId);
      touchBrief(s, d);
    });
  },
  /** a new line after another (or first when afterId is null); returns its id */
  docInsert(projectId: string, afterId: string | null, block: Partial<Omit<DocBlock, 'id'>> & { type: DocBlock['type'] }): string {
    const id = uid('blk');
    update((s) => {
      const d = docOf(s, projectId);
      touchDoc(s, d);
      const i = afterId ? d.blocks.findIndex((x) => x.id === afterId) : -1;
      const nb: DocBlock = { html: '', ...block, id };
      if (nb.type === 'task' && nb.assigneeId && !nb.by) nb.by = s.viewer.personId;
      d.blocks.splice(i + 1, 0, nb);
      const p = s.projects.find((x) => x.id === projectId);
      if (p && nb.assigneeId && !p.members.includes(nb.assigneeId)) p.members.push(nb.assigneeId);
      touchBrief(s, d);
    });
    return id;
  },
  docRemove(projectId: string, blockId: string) {
    update((s) => {
      const d = docOf(s, projectId);
      if (!d.blocks.some((x) => x.id === blockId)) return;
      touchDoc(s, d);
      d.blocks = d.blocks.filter((x) => x.id !== blockId);
      if (!d.blocks.length) d.blocks.push({ id: uid('blk'), type: 'p', html: '' });
      touchBrief(s, d);
    });
  },
  /** Backspace at the start of a line: its text joins the line above */
  docJoin(projectId: string, blockId: string, html: string): string | null {
    let into: string | null = null;
    update((s) => {
      const d = docOf(s, projectId);
      const i = d.blocks.findIndex((x) => x.id === blockId);
      let j = i - 1;
      while (j >= 0 && !isTextBlock(d.blocks[j].type)) j--;
      if (i < 0 || j < 0) return;
      touchDoc(s, d);
      const prev = d.blocks[j];
      prev.html += html;
      prev.rev = (prev.rev ?? 0) + 1;
      d.blocks.splice(i, 1);
      into = prev.id;
      touchBrief(s, d);
    });
    return into;
  },
  docMove(projectId: string, blockId: string, toIndex: number) {
    update((s) => {
      const d = docOf(s, projectId);
      const i = d.blocks.findIndex((x) => x.id === blockId);
      if (i < 0) return;
      touchDoc(s, d);
      const [b] = d.blocks.splice(i, 1);
      d.blocks.splice(Math.max(0, Math.min(toIndex > i ? toIndex - 1 : toIndex, d.blocks.length)), 0, b);
      touchBrief(s, d);
    });
  },
  /** tick a task, from the page or from Home */
  toggleTask(projectId: string, blockId: string, done?: boolean) {
    update((s) => {
      const d = docOf(s, projectId);
      const b = d.blocks.find((x) => x.id === blockId);
      if (!b || b.type !== 'task') return;
      b.done = done ?? !b.done;
      const p = s.projects.find((x) => x.id === projectId);
      if (p) p.updatedAt = nowIso();
    });
  },
  /** put the page back the way it was at one point of its history (what it says now is kept first) */
  docRestore(projectId: string, snapshotId: string) {
    update((s) => {
      const d = docOf(s, projectId);
      const snap = d.history.find((h) => h.id === snapshotId);
      if (!snap) return;
      const p = s.projects.find((x) => x.id === projectId);
      d.history.push({ id: uid('snap'), at: d.updatedAt, by: d.updatedBy, title: p?.title ?? '', blocks: structuredClone(d.blocks) });
      d.blocks = structuredClone(snap.blocks).map((b) => ({ ...b, rev: (b.rev ?? 0) + 1 }));
      d.updatedAt = nowIso();
      d.updatedBy = s.viewer.personId;
      touchBrief(s, d);
    });
  },
  /** a note on a line of the Doc */
  docNote(projectId: string, blockId: string, body: string, visibility: 'everyone' | 'studio' = 'everyone'): string {
    const id = uid('nte');
    update((s) => {
      if (!body.trim()) return;
      s.notes.push({ id, projectId, versionId: '', t: 0, blockId, authorId: s.viewer.personId, body: body.trim(), createdAt: nowIso(), visibility, status: 'open', replies: [] });
      const p = s.projects.find((x) => x.id === projectId);
      if (p) p.updatedAt = nowIso();
    });
    return id;
  },

  /* --- notes --- */
  addNote(input: { projectId: string; versionId: string; tlId?: string; t: number; tEnd?: number; body: string; drawing?: Stroke[]; visibility?: 'everyone' | 'studio'; /** written down for someone: what they said elsewhere (a channel) */ by?: string }): string {
    const id = uid('nte');
    update((s) => {
      const author = input.by ?? s.viewer.personId;
      const n: Note = { id, projectId: input.projectId, versionId: input.versionId, t: input.t, tEnd: input.tEnd, authorId: author, body: input.body.trim(), createdAt: nowIso(), drawing: input.drawing?.length ? input.drawing : undefined, visibility: input.visibility ?? 'everyone', status: 'open', replies: [] };
      if (!input.versionId && input.tlId) n.tlId = input.tlId;
      s.notes.push(n);
      const p = s.projects.find((x) => x.id === input.projectId);
      if (p) {
        p.updatedAt = nowIso();
        if (n.visibility === 'everyone') {
          const v = s.versions.find((x) => x.id === input.versionId);
          s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId: p.id, actorId: author, verb: 'commented', text: p.title, quote: n.body, t: n.t, noteId: id, versionId: input.versionId, createdAt: nowIso(), thumb: v?.poster });
        }
      }
    });
    return id;
  },
  reply(noteId: string, body: string, authorId?: string) {
    update((s) => {
      const n = s.notes.find((x) => x.id === noteId); if (!n || !body.trim()) return;
      n.replies.push({ id: uid('rep'), authorId: authorId ?? s.viewer.personId, body: body.trim(), createdAt: nowIso() });
    });
  },
  setNoteStatus(noteId: string, status: NoteStatus) {
    update((s) => {
      const n = s.notes.find((x) => x.id === noteId); if (!n) return;
      const was = n.status;
      n.status = status;
      // reopening (or undoing) a resolve takes its line back out of the feed
      if (was === 'resolved' && status !== 'resolved') {
        const i = s.activity.findIndex((a) => a.verb === 'resolved' && a.noteId === noteId);
        if (i >= 0) s.activity.splice(i, 1);
      }
      if (status === 'resolved') {
        const p = s.projects.find((x) => x.id === n.projectId);
        if (p) s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId: p.id, actorId: s.viewer.personId, verb: 'resolved', text: p.title, quote: n.body, t: n.t, noteId: n.id, createdAt: nowIso() });
      }
    });
  },
  editNote(noteId: string, body: string) { update((s) => { const n = s.notes.find((x) => x.id === noteId); if (n && body.trim()) n.body = body.trim(); }); },
  deleteNote(noteId: string) { update((s) => { s.notes = s.notes.filter((x) => x.id !== noteId); s.tray = s.tray.filter((t) => !(t.kind === 'note' && t.id === noteId)); }); },

  /* --- the Claude tray --- */
  trayToggle(item: TrayItem) {
    update((s) => {
      const has = s.tray.some((t) => t.kind === item.kind && t.id === item.id);
      s.tray = has ? s.tray.filter((t) => !(t.kind === item.kind && t.id === item.id)) : [...s.tray, item];
    });
  },
  trayAdd(items: TrayItem[]) {
    update((s) => { items.forEach((it) => { if (!s.tray.some((t) => t.kind === it.kind && t.id === it.id)) s.tray.push(it); }); });
  },
  trayRemove(item: TrayItem) { update((s) => { s.tray = s.tray.filter((t) => !(t.kind === item.kind && t.id === item.id)); }); },
  trayClear() { update((s) => { s.tray = []; }); },
  setClaudeTarget(t: ClaudeTarget) { update((s) => { s.claudeTarget = t; }); },
  /** applies to the current client only */
  setPermissions(patch: Partial<Permissions>, workspaceId?: string) {
    update((s) => {
      const ws = workspaceId ?? s.workspaceId;
      s.permissionsBy = { ...(s.permissionsBy ?? {}), [ws]: { ...(s.permissionsBy?.[ws] ?? s.permissions), ...patch } };
    });
  },
  /** someone handed a project to Claude (from Home or a project); cleared when a version lands */
  setWorking(projectId: string, working: Project['working']) {
    update((s) => { const p = s.projects.find((x) => x.id === projectId); if (p) { p.working = working; p.updatedAt = nowIso(); } });
  },

  /** Hand the tray to Claude: notes go "With Claude", the project shows Claude working. */
  handedOff(items: TrayItem[], via: string) {
    update((s) => {
      const noteIds = items.filter((i) => i.kind === 'note').map((i) => i.id);
      const projectIds = new Set<string>();
      s.notes.forEach((n) => { if (noteIds.includes(n.id)) { n.status = 'claude'; projectIds.add(n.projectId); } });
      projectIds.forEach((pid) => {
        const p = s.projects.find((x) => x.id === pid);
        if (p) p.working = { by: 'claude', via, what: `Working on ${noteIds.filter((id) => s.notes.find((n) => n.id === id)?.projectId === pid).length} comments for the next version`, since: nowIso() };
      });
      s.tray = [];
    });
  },

  /** DEMO ONLY: what Claude does through the MCP when it finishes (render_project_video + reply_to_comment).
      Creates the next version, links the changes to the notes, marks those notes fixed. */
  simulateDelivery(projectId: string, via = 'Eduardo’s Claude Code', timelineId?: string): string | undefined {
    let newId: string | undefined;
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const allWorking = s.notes.filter((n) => n.projectId === projectId && n.status === 'claude');
      const tlOf = (versionId: string) => s.versions.find((v) => v.id === versionId)?.timelineId;
      const mainTl = s.timelines.filter((t) => t.projectId === projectId).sort((a, b) => a.order - b.order)[0]?.id;
      const tl = timelineId ?? (allWorking[0] ? tlOf(allWorking[0].versionId) : undefined) ?? mainTl;
      const vs = s.versions.filter((v) => v.projectId === projectId && v.timelineId === tl).sort((a, b) => a.n - b.n);
      const last = vs[vs.length - 1]; if (!last) return;
      const working = allWorking.filter((n) => tlOf(n.versionId) === tl);
      // AVA works inside AIVideo; Claude works from someone's computer. Each signs its own work.
      const actor = via === 'AVA' ? 'ava' : 'claude';
      newId = `ver_${(tl ?? projectId).replace(/^(prj|tl)_/, '')}_${last.n + 1}_${Math.random().toString(36).slice(2, 5)}`;
      const v: Version = {
        ...last, id: newId, n: last.n + 1, createdAt: nowIso(), by: actor, via: actor === 'ava' ? undefined : via,
        changes: working.length ? working.map((n) => ({ text: claudeSummary(n), noteId: n.id })) : [{ text: 'Re-rendered with what Library holds now.' }],
      };
      s.versions.push(v);
      p.versionIds.push(newId);
      p.updatedAt = nowIso();
      if (!s.notes.some((n) => n.projectId === projectId && n.status === 'claude' && !working.includes(n))) p.working = undefined;
      working.forEach((n) => {
        n.status = 'fixed'; n.fixedInVersionId = newId;
        n.replies.push({ id: uid('rep'), authorId: actor, body: `${claudeSummary(n)} Fixed in v${v.n}.`, createdAt: nowIso() });
      });
      // the feed is read by the client too, so it only quotes changes made for notes everyone can see
      const publicChanges = v.changes.filter((c) => !c.noteId || working.find((n) => n.id === c.noteId)?.visibility !== 'studio');
      s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId, actorId: actor, verb: 'delivered', text: `v${v.n} of ${p.title}`, quote: publicChanges.map((c) => c.text).join(' '), versionId: newId, createdAt: nowIso(), thumb: v.poster });
    });
    return newId;
  },

  /* --- formats --- */
  /** keep a project as a format the team can make again */
  saveAsFormat(projectId: string, input: { name: string; category: string; description: string; timelineId?: string }): string | undefined {
    const p = state.projects.find((x) => x.id === projectId); if (!p) return undefined;
    const v = sel.latest(state, projectId, input.timelineId);
    const id = uid('fmt');
    const dur = v?.duration;
    const scenes = dur ? Math.max(2, Math.min(9, Math.round(dur / 10) + 2)) : Math.max(1, sel.directions(state, projectId).length);
    const kindName: Record<string, string> = { ugc: 'UGC review', explainer: 'Explainer', ad: 'Ad', concept: 'Key art', music: 'Music video', podcast: 'Podcast clip' };
    update((s) => {
      s.formats.unshift({
        id, workspaceId: p.workspaceId, name: input.name.trim() || p.title, category: input.category, description: input.description.trim() || p.brief,
        summary: `${kindName[p.kind] ?? 'Video'}, ${scenes} ${scenes === 1 ? 'scene' : 'scenes'}${dur ? `, ${Math.round(dur)} s` : ''}`,
        sourceProjectId: p.id, poster: v?.poster ?? p.poster, video: v?.src, aspect: p.aspect, scenes, duration: dur, by: s.viewer.personId, createdAt: nowIso(), uses: 0,
      });
      s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId: p.id, actorId: s.viewer.personId, verb: 'added', text: `${input.name.trim() || p.title} to the templates`, createdAt: nowIso(), thumb: v?.poster ?? p.poster });
    });
    return id;
  },
  /** start a new project from a format */
  useFormat(formatId: string): string | undefined {
    const f = state.formats.find((x) => x.id === formatId); if (!f) return undefined;
    const src = f.sourceProjectId ? state.projects.find((p) => p.id === f.sourceProjectId) : undefined;
    const id = actions.createProject({ title: `${f.name}: new`, kind: src?.kind ?? 'ad', aspect: f.aspect, brief: `Made from the “${f.name}” template. ${f.description}`, canvas: true, poster: f.poster });
    update((s) => { const x = s.formats.find((q) => q.id === formatId); if (x) x.uses += 1; });
    return id;
  },
  deleteFormat(id: string) { update((s) => { s.formats = s.formats.filter((f) => f.id !== id); }); },
  restoreFormat(format: Format, index = 0) {
    update((s) => { if (!s.formats.some((f) => f.id === format.id)) s.formats.splice(Math.max(0, Math.min(index, s.formats.length)), 0, format); });
  },

  /* --- libraries (canvases of sections) --- */
  /** A new folder: at the top of a space, or inside another folder (it is then seen by whoever sees that one). */
  createLibrary(name: string, description?: string, at?: { parentId?: string; sectionId?: string }): string {
    const id = uid('lbr');
    update((s) => {
      const parent = at?.parentId ? s.libraries.find((l) => l.id === at.parentId) : undefined;
      s.libraries.push({
        id, workspaceId: parent?.workspaceId ?? s.workspaceId, ...(parent?.ownerId ? { ownerId: parent.ownerId } : null), name: name.trim() || 'Untitled folder', description,
        createdAt: nowIso(), updatedAt: nowIso(), by: s.viewer.personId, sections: [], ...(parent ? { parentId: parent.id } : null), ...(at?.sectionId ? { sectionId: at.sectionId } : null),
      });
      if (parent) parent.updatedAt = nowIso();
    });
    return id;
  },
  /** put a folder under a section (of the space, or of the folder it is in), or take it out of one */
  moveLibrary(id: string, sectionId: string | undefined) {
    update((s) => { const l = s.libraries.find((x) => x.id === id); if (!l) return; if (sectionId) l.sectionId = sectionId; else delete l.sectionId; l.updatedAt = nowIso(); });
  },
  /** A folder goes into another folder, or back to the top of a space, with everything inside it. It becomes its
      parent's: the team's or one person's. `ownerId` says whose at the top of a space (null: the team's; left out:
      whose it was). False when it cannot be done: a folder does not go into itself or into a folder inside it. */
  nestLibrary(id: string, parentId: string | undefined, at: { sectionId?: string; ownerId?: string | null } = {}): boolean {
    if (parentId && withChildren(state, id).includes(parentId)) return false;
    if (!state.libraries.some((l) => l.id === id) || (parentId && !state.libraries.some((l) => l.id === parentId))) return false;
    update((s) => {
      const l = s.libraries.find((x) => x.id === id)!;
      const parent = parentId ? s.libraries.find((x) => x.id === parentId) : undefined;
      if (parent) l.parentId = parent.id; else delete l.parentId;
      if (at.sectionId) l.sectionId = at.sectionId; else delete l.sectionId;
      const owner = parent ? parent.ownerId : at.ownerId === undefined ? l.ownerId : at.ownerId ?? undefined;
      const all = new Set(withChildren(s, id));
      s.libraries.forEach((x) => { if (!all.has(x.id)) return; if (owner) x.ownerId = owner; else delete x.ownerId; });
      l.updatedAt = nowIso();
      if (parent) parent.updatedAt = nowIso();
    });
    return true;
  },
  /* --- the sections at the top of a space --- */
  addSpaceSection(key: string, title: string): string {
    const id = uid('ssc');
    update((s) => { ((s.spaceSections ??= {})[key] ??= []).push({ id, title: title.trim() || 'New section' }); });
    return id;
  },
  renameSpaceSection(key: string, id: string, title: string) {
    update((s) => { const x = s.spaceSections?.[key]?.find((q) => q.id === id); if (x && title.trim()) x.title = title.trim(); });
  },
  /** a section goes; the folders that sat under it stay, loose */
  removeSpaceSection(key: string, id: string): { section: SpaceSection; index: number; folders: string[] } | null {
    let out: { section: SpaceSection; index: number; folders: string[] } | null = null;
    update((s) => {
      const list = s.spaceSections?.[key]; if (!list) return;
      const index = list.findIndex((q) => q.id === id); if (index < 0) return;
      const folders = s.libraries.filter((l) => !l.parentId && l.sectionId === id).map((l) => l.id);
      out = { section: { ...list[index] }, index, folders };
      list.splice(index, 1);
      s.libraries.forEach((l) => { if (folders.includes(l.id)) delete l.sectionId; });
    });
    return out;
  },
  restoreSpaceSection(key: string, d: { section: SpaceSection; index: number; folders: string[] }) {
    update((s) => {
      const list = ((s.spaceSections ??= {})[key] ??= []);
      if (!list.some((q) => q.id === d.section.id)) list.splice(Math.min(d.index, list.length), 0, d.section);
      s.libraries.forEach((l) => { if (d.folders.includes(l.id)) l.sectionId = d.section.id; });
    });
  },
  /** this person's own library for a client (made the first time they keep something for themselves) */
  myLibrary(workspaceId = state.workspaceId): string {
    const me = state.viewer.personId;
    const have = state.libraries.find((l) => l.workspaceId === workspaceId && l.ownerId === me);
    if (have) return have.id;
    const id = uid('lbr');
    update((s) => {
      s.libraries.push({
        id, workspaceId, ownerId: me, name: 'Sketchbook', description: 'Only you see this. Share a thing when the team should have it.',
        createdAt: nowIso(), updatedAt: nowIso(), by: me, sections: [{ id: uid('sec'), kind: 'custom', title: 'Keeps', x: 0, y: 0, w: 1000, h: 520 }],
      });
    });
    return id;
  },
  /** a Library thing was used in a project (cast, placed, applied, mentioned): it knows where it works */
  useLibraryItem(itemId: string, projectId: string) {
    const i = state.library.find((x) => x.id === itemId);
    if (!i || i.usedIn.includes(projectId)) return;
    update((s) => { const x = s.library.find((q) => q.id === itemId); if (x) { x.usedIn.push(projectId); x.updatedAt = nowIso(); } });
  },
  updateLibrary(id: string, patch: { name?: string; description?: string }) {
    update((s) => {
      const l = s.libraries.find((x) => x.id === id); if (!l) return;
      if (patch.name?.trim()) l.name = patch.name.trim();
      if (patch.description !== undefined) l.description = patch.description.trim() || undefined;
      l.updatedAt = nowIso();
    });
  },
  /** a folder of one's own becomes the team's (or the other way): everything in it goes with it */
  setLibraryOwner(id: string, ownerId: string | undefined) {
    update((s) => {
      const l = s.libraries.find((x) => x.id === id); if (!l) return;
      // the folders inside it go with it; the section of the space it sat under does not exist on the other side
      const all = new Set(withChildren(s, id));
      s.libraries.forEach((x) => { if (!all.has(x.id)) return; if (ownerId) x.ownerId = ownerId; else delete x.ownerId; });
      if (!l.parentId) delete l.sectionId;
      l.updatedAt = nowIso();
    });
  },
  renameLibrary(id: string, name: string) { update((s) => { const l = s.libraries.find((x) => x.id === id); if (l && name.trim()) { l.name = name.trim(); l.updatedAt = nowIso(); } }); },
  /** a folder goes with the folders inside it and everything they hold */
  deleteLibrary(id: string) {
    update((s) => {
      const all = new Set(withChildren(s, id));
      s.libraries = s.libraries.filter((l) => !all.has(l.id));
      s.library = s.library.filter((i) => !(i.libraryId && all.has(i.libraryId)));
    });
  },
  addSection(libraryId: string, input: { kind: LibrarySection['kind']; title?: string; x: number; y: number; w?: number; h?: number }): string {
    const id = uid('sec');
    update((s) => {
      const l = s.libraries.find((x) => x.id === libraryId); if (!l) return;
      l.sections.push({ id, kind: input.kind, title: input.title?.trim() || (input.kind === 'custom' ? 'New section' : KIND_LABEL[input.kind].many), x: input.x, y: input.y, w: input.w ?? 720, h: input.h ?? 420 });
      l.updatedAt = nowIso();
    });
    return id;
  },
  updateSection(libraryId: string, sectionId: string, patch: Partial<Omit<LibrarySection, 'id'>>) {
    update((s) => { const sec = s.libraries.find((x) => x.id === libraryId)?.sections.find((q) => q.id === sectionId); if (sec) Object.assign(sec, patch); });
  },
  /** removes the section and what's in it; returns what's needed to undo */
  removeSection(libraryId: string, sectionId: string): { section?: LibrarySection; items: LibraryItem[]; index: number } {
    const l = state.libraries.find((x) => x.id === libraryId);
    const index = l?.sections.findIndex((q) => q.id === sectionId) ?? -1;
    const out = { section: l?.sections[index], items: state.library.filter((i) => i.libraryId === libraryId && i.sectionId === sectionId), index };
    update((s) => {
      const lib = s.libraries.find((x) => x.id === libraryId); if (!lib) return;
      lib.sections = lib.sections.filter((q) => q.id !== sectionId);
      s.library = s.library.filter((i) => !(i.libraryId === libraryId && i.sectionId === sectionId));
      s.tray = s.tray.filter((t) => !(t.kind === 'library' && out.items.some((i) => i.id === t.id)));
    });
    return out;
  },
  restoreSection(libraryId: string, section: LibrarySection, items: LibraryItem[], index: number) {
    update((s) => {
      const lib = s.libraries.find((x) => x.id === libraryId); if (!lib || lib.sections.some((q) => q.id === section.id)) return;
      lib.sections.splice(Math.max(0, Math.min(index, lib.sections.length)), 0, section);
      items.forEach((i) => { if (!s.library.some((x) => x.id === i.id)) s.library.push(i); });
    });
  },
  /** move an item to another section (and library); it stays the kind of thing it is */
  placeItem(itemId: string, libraryId: string, sectionId: string) {
    update((s) => {
      const i = s.library.find((x) => x.id === itemId); if (!i) return;
      i.libraryId = libraryId; i.sectionId = sectionId;
      i.updatedAt = nowIso();
    });
  },

  /* --- Playground --- */
  /** Start generations. In this prototype each one resolves to existing media after a few seconds. */
  generate(input: { projectId: string; kind: GenKind; prompt: string; model: string; aspect?: Aspect; count?: number; folder?: string; by?: string; want?: Generation['want'] }): string[] {
    const ids: string[] = [];
    update((s) => {
      for (let i = 0; i < (input.count ?? 1); i++) {
        const id = uid('gen');
        ids.push(id);
        s.generations.unshift({ id, projectId: input.projectId, kind: input.kind, prompt: input.prompt.trim(), model: input.model, src: '', aspect: input.aspect ?? '9:16', status: 'generating', createdAt: nowIso(), by: input.by ?? s.viewer.personId, folder: input.folder, ...(input.want ? { want: input.want } : {}) });
      }
    });
    ids.forEach((id, i) => window.setTimeout(() => resolveGeneration(id), 3200 + i * 900 + Math.random() * 1600));
    return ids;
  },
  toggleGenFavorite(id: string) { update((s) => { const g = s.generations.find((x) => x.id === id); if (g) g.favorite = !g.favorite; }); },
  setGenFolder(id: string, folder?: string) { update((s) => { const g = s.generations.find((x) => x.id === id); if (g) g.folder = folder; }); },
  deleteGeneration(id: string) { update((s) => { s.generations = s.generations.filter((g) => g.id !== id); }); },
  /** take footage out of a project; the undo is restoreGenerations with what this returns */
  removeGenerations(ids: string[]): { at: number; g: Generation }[] {
    const gone = state.generations.map((g, at) => ({ at, g })).filter((x) => ids.includes(x.g.id));
    if (gone.length) update((s) => { s.generations = s.generations.filter((g) => !ids.includes(g.id)); });
    return gone;
  },
  restoreGenerations(items: { at: number; g: Generation }[]) {
    update((s) => { [...items].sort((a, b) => a.at - b.at).forEach(({ at, g }) => { if (!s.generations.some((x) => x.id === g.id)) s.generations.splice(Math.min(at, s.generations.length), 0, g); }); });
  },
  /** bring finished media from the Library into a project: it lands in the project's media as footage someone brought */
  bringIn(projectId: string, items: { kind: GenKind; name: string; src: string; poster?: string; duration?: number; aspect?: Aspect }[]): string[] {
    const ids: string[] = [];
    update((s) => {
      items.forEach((x) => {
        const id = uid('gen');
        ids.push(id);
        s.generations.unshift({ id, projectId, kind: x.kind, prompt: x.name, model: 'Storage', src: x.src, poster: x.poster, duration: x.duration, aspect: x.aspect ?? '9:16', status: 'ready', createdAt: nowIso(), by: s.viewer.personId, folder: 'From the Library', upload: true });
      });
    });
    return ids;
  },
  /** a take that was kept in the Library knows where it went */
  markGenerationKept(id: string, libraryId: string) { update((s) => { const g = s.generations.find((x) => x.id === id); if (g) g.libraryId = libraryId; }); },
  /** keep a generation in the Library as a typed item */
  saveGenerationToLibrary(id: string, kind: LibraryKind, name: string): string | undefined {
    const g = state.generations.find((x) => x.id === id);
    if (!g || g.status !== 'ready') return undefined;
    const libId = actions.addLibraryItem({
      kind, name, description: g.prompt,
      images: g.kind === 'audio' ? [] : [g.poster ?? g.src],
      video: g.kind === 'video' ? g.src : undefined,
      audio: g.kind === 'audio' ? g.src : undefined,
      voice: kind === 'voice' ? { accent: 'US', settings: { stability: 0.6, style: 0.3, speed: 1 }, takes: [] } : undefined,
      usedIn: [g.projectId],
    });
    update((s) => { const x = s.generations.find((q) => q.id === id); if (x) x.libraryId = libId; });
    return libId;
  },

  /* --- AVA, the in-app copilot --- */
  /* --- tasks: a board is columns of cards, and a card is a project (Project.task) --- */
  createBoard(name: string, columns: string[] = ['To do', 'Doing', 'Done']): string {
    const id = uid('brd');
    update((s) => {
      s.boards.push({ id, workspaceId: s.workspaceId, name: name.trim() || 'New board', by: s.viewer.personId, createdAt: nowIso(), columns: columns.map((n, i) => ({ id: uid('col'), name: n, ...(i === columns.length - 1 && columns.length > 1 ? { done: true } : null) })) });
    });
    return id;
  },
  renameBoard(id: string, name: string) { update((s) => { const b = s.boards.find((x) => x.id === id); if (b && name.trim()) b.name = name.trim(); }); },
  /** a board goes; its cards stay projects, off any board */
  deleteBoard(id: string): { board: Board; index: number; cards: Record<string, TaskPlace> } | null {
    const index = state.boards.findIndex((x) => x.id === id);
    if (index < 0) return null;
    const cards: Record<string, TaskPlace> = {};
    state.projects.forEach((p) => { if (p.task?.boardId === id) cards[p.id] = { ...p.task }; });
    const out = { board: structuredClone(state.boards[index]), index, cards };
    update((s) => { s.boards.splice(index, 1); s.projects.forEach((p) => { if (p.task?.boardId === id) delete p.task; }); });
    return out;
  },
  restoreBoard(d: { board: Board; index: number; cards: Record<string, TaskPlace> }) {
    update((s) => {
      if (!s.boards.some((x) => x.id === d.board.id)) s.boards.splice(Math.min(d.index, s.boards.length), 0, d.board);
      s.projects.forEach((p) => { if (d.cards[p.id] && !p.task) p.task = d.cards[p.id]; });
    });
  },
  addColumn(boardId: string, name: string): string {
    const id = uid('col');
    update((s) => { const b = s.boards.find((x) => x.id === boardId); if (b) b.columns.push({ id, name: name.trim() || 'New column' }); });
    return id;
  },
  renameColumn(boardId: string, colId: string, name: string) {
    update((s) => { const c = s.boards.find((x) => x.id === boardId)?.columns.find((q) => q.id === colId); if (c && name.trim()) c.name = name.trim(); });
  },
  /** a column goes; its cards move to the column before it (a board keeps at least one column) */
  removeColumn(boardId: string, colId: string) {
    update((s) => {
      const b = s.boards.find((x) => x.id === boardId);
      if (!b || b.columns.length < 2) return;
      const i = b.columns.findIndex((q) => q.id === colId);
      if (i < 0) return;
      const to = b.columns[i > 0 ? i - 1 : 1].id;
      let n = s.projects.filter((p) => p.task?.boardId === boardId && p.task.col === to).length;
      s.projects.forEach((p) => { if (p.task?.boardId === boardId && p.task.col === colId) { p.task.col = to; p.task.order = n++; } });
      b.columns.splice(i, 1);
    });
  },
  /** put a project on a board (or move its card): into `col`, at `index` among that column's cards (the end when missing) */
  moveTask(projectId: string, boardId: string, col: string, index?: number) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId);
      const b = s.boards.find((x) => x.id === boardId);
      if (!p || !b || !b.columns.some((q) => q.id === col)) return;
      const others = s.projects.filter((x) => x.id !== projectId && x.task?.boardId === boardId && x.task.col === col).sort((a, c) => a.task!.order - c.task!.order);
      const at = Math.max(0, Math.min(index ?? others.length, others.length));
      p.task = { ...(p.task ?? {}), boardId, col, order: at };
      others.splice(at, 0, p);
      others.forEach((x, i) => { x.task!.order = i; });
      p.updatedAt = nowIso();
    });
  },
  setTask(projectId: string, patch: Partial<Pick<TaskPlace, 'assigneeId' | 'due'>>) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId);
      if (!p?.task) return;
      const had = p.task.assigneeId;
      (Object.keys(patch) as (keyof typeof patch)[]).forEach((k) => { if (patch[k] === undefined) delete p.task![k]; else p.task![k] = patch[k]!; });
      // whoever has the task is on the project
      if (patch.assigneeId && !p.members.includes(patch.assigneeId)) p.members.push(patch.assigneeId);
      // and is told: it is in their notifications
      if (patch.assigneeId && patch.assigneeId !== had) tellAssigned(s, p, patch.assigneeId);
    });
  },
  /** the card leaves the board; the project stays where it is */
  removeTask(projectId: string): TaskPlace | null {
    const was = state.projects.find((x) => x.id === projectId)?.task;
    if (!was) return null;
    update((s) => { const p = s.projects.find((x) => x.id === projectId); if (p) delete p.task; });
    return { ...was };
  },
  /** A new task is a new project, placed on the board: its page is where the brief goes, and its Canvas and Editor
      are where the work happens. Nothing else is made. */
  createTask(boardId: string, col: string, input: { title: string; brief?: string; assigneeId?: string; due?: string; kind?: ProjectKind; aspect?: Aspect; blocks?: Omit<DocBlock, 'id'>[] }): string | null {
    const b = state.boards.find((x) => x.id === boardId);
    if (!b || !input.title.trim()) return null;
    const recent = [...state.recent];
    const me = state.viewer.personId;
    const brief = (input.brief ?? '').trim();
    // the page a task starts with: the brief (or the line that waits for it), then the way from the page to the cut
    const blocks: Omit<DocBlock, 'id'>[] = input.blocks ?? [
      ...(brief ? brief.split(/\n{2,}/).map((t) => ({ type: 'p' as const, html: esc(t) })) : [{ type: 'p' as const, html: '' }]),
      { type: 'h', html: 'To do' },
      { type: 'task', html: brief ? 'Agree on the brief' : 'Write the brief', by: me },
      { type: 'task', html: 'Find the look on the Canvas', by: me, target: { view: 'canvas' } },
      { type: 'task', html: 'Make the first cut in the Editor', by: me, target: { view: 'editor' } },
    ];
    const id = actions.createProject({ title: input.title.trim(), kind: input.kind ?? 'ad', aspect: input.aspect, brief, blocks, members: input.assigneeId ? [input.assigneeId] : undefined, canvas: true });
    update((s) => {
      const p = s.projects.find((x) => x.id === id);
      if (!p) return;
      const n = s.projects.filter((x) => x.task?.boardId === boardId && x.task.col === col).length;
      p.task = { boardId, col: b.columns.some((q) => q.id === col) ? col : b.columns[0].id, order: n, ...(input.assigneeId ? { assigneeId: input.assigneeId } : null), ...(input.due ? { due: input.due } : null) };
      if (input.assigneeId) tellAssigned(s, p, input.assigneeId);
      // a card added to a board was not opened: it does not jump the queue of what was
      s.recent = recent;
    });
    return id;
  },

  /* --- Home, each person's own: widgets, the order of its parts, lessons done --- */
  addWidget(w: Omit<Widget, 'id'>, at?: number): string {
    const id = uid('wdg');
    update((s) => {
      const h = (s.home[s.viewer.personId] ??= { widgets: [], order: [], hidden: [], learned: [] });
      h.widgets.splice(at ?? h.widgets.length, 0, { ...w, id });
      // a widget added from anywhere (AVA, the pop-up) is seen: the part comes back if it was hidden
      h.hidden = h.hidden.filter((x) => x !== 'widgets');
    });
    return id;
  },
  updateWidget(id: string, patch: Partial<Omit<Widget, 'id'>>) {
    update((s) => { const w = s.home[s.viewer.personId]?.widgets.find((x) => x.id === id); if (w) Object.assign(w, patch); });
  },
  removeWidget(id: string): { widget: Widget; index: number } | null {
    const list = state.home[state.viewer.personId]?.widgets ?? [];
    const index = list.findIndex((x) => x.id === id);
    if (index < 0) return null;
    const out = { widget: { ...list[index] }, index };
    update((s) => { s.home[s.viewer.personId].widgets.splice(index, 1); });
    return out;
  },
  moveWidget(id: string, to: number) {
    update((s) => {
      const list = s.home[s.viewer.personId]?.widgets; if (!list) return;
      const from = list.findIndex((x) => x.id === id); if (from < 0) return;
      const [w] = list.splice(from, 1);
      list.splice(Math.max(0, Math.min(to, list.length)), 0, w);
    });
  },
  setHomeLayout(patch: Partial<Pick<HomeSetup, 'order' | 'hidden'>>) {
    update((s) => { Object.assign((s.home[s.viewer.personId] ??= { widgets: [], order: [], hidden: [], learned: [] }), patch); });
  },
  setLearned(id: string, done = true) {
    update((s) => {
      const h = (s.home[s.viewer.personId] ??= { widgets: [], order: [], hidden: [], learned: [] });
      h.learned = done ? [...new Set([...h.learned, id])] : h.learned.filter((x) => x !== id);
    });
  },

  /* --- conversations with AVA that are not projects (yet) --- */
  createTalk(input: { title: string; place?: Place }): string {
    const id = uid('c');
    update((s) => {
      (s.talks ??= []).unshift({ id, workspaceId: s.workspaceId, by: s.viewer.personId, title: input.title.trim() || 'New chat', createdAt: nowIso(), updatedAt: nowIso(), ...(input.place ? { place: input.place } : null) });
    });
    return id;
  },
  /** a project, a board, a folder, something from the Library, another conversation or a connected source is added to the chat's context */
  talkConnect(id: string, ref: Ref) {
    update((s) => {
      const t = s.talks.find((x) => x.id === id);
      if (!t || (t.context ?? []).some((r) => r.kind === ref.kind && r.id === ref.id)) return;
      t.context = [...(t.context ?? []), ref];
    });
  },
  talkDisconnect(id: string, ref: Ref) {
    update((s) => { const t = s.talks.find((x) => x.id === id); if (t) t.context = (t.context ?? []).filter((r) => !(r.kind === ref.kind && r.id === ref.id)); });
  },
  renameTalk(id: string, title: string) { update((s) => { const t = s.talks.find((x) => x.id === id); if (t && title.trim()) t.title = title.trim(); }); },
  setTalkDraft(id: string, draft: Talk['draft']) { update((s) => { const t = s.talks.find((x) => x.id === id); if (t) t.draft = draft; }); },
  deleteTalk(id: string): { talk: Talk; index: number; msgs: AvaMessage[] } | null {
    const index = state.talks.findIndex((x) => x.id === id);
    if (index < 0) return null;
    const out = { talk: structuredClone(state.talks[index]), index, msgs: structuredClone(state.ava[id] ?? []) };
    update((s) => {
      s.talks.splice(index, 1); delete s.ava[id];
      // a pin on it goes with it
      Object.keys(s.pins).forEach((k) => { if (s.pins[k].includes(id)) s.pins[k] = s.pins[k].filter((x) => x !== id); });
    });
    return out;
  },
  restoreTalk(d: { talk: Talk; index: number; msgs: AvaMessage[] }) {
    update((s) => {
      if (s.talks.some((x) => x.id === d.talk.id)) return;
      s.talks.splice(Math.min(d.index, s.talks.length), 0, d.talk);
      if (d.msgs.length) s.ava[d.talk.id] = d.msgs;
    });
  },
  /** A conversation grows a workspace: it becomes a project. What was said moves into the project's chat, and the
      page is written from it. Nothing is copied: the conversation IS the project from here on. */
  talkToProject(id: string, input: { title?: string; kind?: ProjectKind; aspect?: Aspect; blocks: Omit<DocBlock, 'id'>[]; brief: string }): string | null {
    const t = state.talks.find((x) => x.id === id);
    if (!t) return null;
    if (t.projectId && state.projects.some((p) => p.id === t.projectId)) return t.projectId;
    const pid = actions.createProject({ title: input.title?.trim() || t.title, kind: input.kind ?? 'ad', aspect: input.aspect, brief: input.brief, blocks: input.blocks, canvas: true });
    update((s) => {
      const talk = s.talks.find((x) => x.id === id);
      const msgs = s.ava[id];
      if (msgs?.length) { s.ava[pid] = [...msgs, ...(s.ava[pid] ?? [])]; delete s.ava[id]; }
      if (talk) { talk.projectId = pid; talk.updatedAt = nowIso(); }
    });
    return pid;
  },

  avaToggle(open?: boolean) { update((s) => { s.avaOpen = open ?? !s.avaOpen; }); },
  avaPush(thread: string, msg: Omit<AvaMessage, 'id' | 'createdAt'> & { id?: string }): string {
    const id = msg.id ?? uid('am');
    update((s) => {
      (s.ava[thread] ??= []).push({ ...msg, id, createdAt: nowIso() });
      // a conversation that was spoken in comes to the top of the list
      if (msg.role === 'user') { const t = s.talks?.find((x) => x.id === thread); if (t) t.updatedAt = nowIso(); }
    });
    return id;
  },
  avaPatch(thread: string, id: string, patch: Partial<AvaMessage>) {
    update((s) => { const m = s.ava[thread]?.find((x) => x.id === id); if (m) Object.assign(m, patch); });
  },
  avaStep(thread: string, msgId: string, step: AvaStep) {
    update((s) => {
      const m = s.ava[thread]?.find((x) => x.id === msgId); if (!m) return;
      m.steps ??= [];
      const i = m.steps.findIndex((x) => x.id === step.id);
      if (i >= 0) m.steps[i] = step; else m.steps.push(step);
    });
  },
  avaClear(thread: string) { update((s) => { delete s.ava[thread]; }); },
  /** In a project: go to one of its conversations ('' is the first). One that nobody spoke in is not kept. */
  openChat(projectId: string, chatId: string) {
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      const at = (s.chatAt ??= {});
      const was = at[projectId];
      if (was && was !== chatId && !(s.ava[`${projectId}/${was}`]?.length)) p.chats = (p.chats ?? []).filter((c) => c.id !== was);
      if (chatId && p.chats?.some((c) => c.id === chatId)) at[projectId] = chatId; else delete at[projectId];
    });
  },
  /** In a project: a new conversation, open at once. Asked for twice, it is still one. */
  newChat(projectId: string): string {
    const s0 = state;
    const p0 = s0.projects.find((x) => x.id === projectId);
    const cur = s0.chatAt?.[projectId];
    if (!p0) return '';
    if (cur && p0.chats?.some((c) => c.id === cur) && !(s0.ava[`${projectId}/${cur}`]?.length)) return cur;
    const id = uid('ch');
    update((s) => {
      const p = s.projects.find((x) => x.id === projectId); if (!p) return;
      (p.chats ??= []).push({ id, createdAt: nowIso() });
      (s.chatAt ??= {})[projectId] = id;
    });
    return id;
  },

  /* --- directions (concepts on the canvas) --- */
  chooseDirection(id: string) {
    update((s) => {
      const d = s.directions.find((x) => x.id === id); if (!d) return;
      s.directions.forEach((x) => {
        if (x.projectId !== d.projectId) return;
        if (x.id === id) { x.status = 'chosen'; x.chosenBy = s.viewer.personId; x.chosenAt = nowIso(); }
        else if (x.status === 'chosen') { x.status = 'proposed'; x.chosenBy = undefined; x.chosenAt = undefined; }
      });
      const p = s.projects.find((x) => x.id === d.projectId);
      if (p) { p.updatedAt = nowIso(); s.activity.unshift({ id: uid('act'), workspaceId: p.workspaceId, projectId: p.id, actorId: s.viewer.personId, verb: 'chose', text: `${d.code} ${d.title} for ${p.title}`, createdAt: nowIso(), thumb: d.images[0] }); }
    });
  },
  /** undo a choice; its line leaves the feed too */
  unchooseDirection(id: string) {
    update((s) => {
      const d = s.directions.find((x) => x.id === id); if (!d) return;
      d.status = 'proposed'; d.chosenBy = undefined; d.chosenAt = undefined;
      const i = s.activity.findIndex((a) => a.verb === 'chose' && a.projectId === d.projectId && a.text.startsWith(`${d.code} ${d.title}`));
      if (i >= 0) s.activity.splice(i, 1);
    });
  },
  setDirectionStatus(id: string, status: Direction['status']) { update((s) => { const d = s.directions.find((x) => x.id === id); if (d) d.status = status; }); },
  toggleLike(id: string) {
    update((s) => {
      const d = s.directions.find((x) => x.id === id); if (!d) return;
      const me = s.viewer.personId;
      d.likes = d.likes.includes(me) ? d.likes.filter((x) => x !== me) : [...d.likes, me];
    });
  },
  commentDirection(id: string, body: string) {
    update((s) => { const d = s.directions.find((x) => x.id === id); if (d && body.trim()) d.comments.push({ id: uid('dc'), authorId: s.viewer.personId, body: body.trim(), createdAt: nowIso() }); });
  },
  moveDirection(id: string, x: number, y: number) { update((s) => { const d = s.directions.find((q) => q.id === id); if (d) { d.frame.x = x; d.frame.y = y; } }); },

  /* --- library --- */
  addLibraryItem(input: Pick<LibraryItem, 'kind' | 'name' | 'description'> & Partial<LibraryItem>): string {
    const id = uid('lib');
    update((s) => {
      // things made elsewhere (Playground, AVA) are filed into the workspace's first library with a fitting section
      let placed: { libraryId?: string; sectionId?: string } = {};
      if (input.libraryId && !input.sectionId) {
        // a library was named but not a section: the section of its kind, else the first that holds anything
        const l = s.libraries.find((x) => x.id === input.libraryId);
        const sec = l?.sections.find((q) => q.kind === input.kind) ?? l?.sections.find((q) => q.kind === 'custom');
        if (sec) placed = { sectionId: sec.id };
      }
      if (!input.libraryId) {
        const libs = s.libraries.filter((l) => l.workspaceId === s.workspaceId && !l.ownerId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        for (const l of libs) {
          const sec = l.sections.find((q) => q.kind === input.kind) ?? l.sections.find((q) => q.kind === 'custom');
          if (sec) { placed = { libraryId: l.id, sectionId: sec.id }; break; }
        }
      }
      s.library.unshift({ id, workspaceId: s.workspaceId, images: [], tags: [], usedIn: [], createdAt: nowIso(), updatedAt: nowIso(), by: s.viewer.personId, ...placed, ...input });
      s.activity.unshift({ id: uid('act'), workspaceId: s.workspaceId, actorId: s.viewer.personId, verb: 'added', text: `${input.name} to ${input.kind === 'file' ? 'Storage' : 'Library'}`, createdAt: nowIso(), thumb: input.images?.[0] });
    });
    return id;
  },
  /** undo for deleteLibraryItem: puts the item back where it was, without a new feed line */
  restoreLibraryItem(item: LibraryItem, index = 0) {
    update((s) => { if (!s.library.some((i) => i.id === item.id)) s.library.splice(Math.max(0, Math.min(index, s.library.length)), 0, item); });
  },
  deleteLibraryItem(id: string) {
    update((s) => {
      s.library = s.library.filter((i) => i.id !== id);
      s.tray = s.tray.filter((t) => !(t.kind === 'library' && t.id === id));
    });
  },
  updateLibraryItem(id: string, patch: Partial<LibraryItem>) {
    update((s) => { const i = s.library.find((x) => x.id === id); if (i) Object.assign(i, patch, { updatedAt: nowIso() }); });
  },
  moveOnBoard(id: string, x: number, y: number) {
    update((s) => { const i = s.library.find((q) => q.id === id); if (i) i.board = { w: i.board?.w ?? 240, x, y }; });
  },
  /** DEMO ONLY: a generated take reuses the voice's sample audio. */
  addVoiceTake(id: string, text: string) {
    update((s) => {
      const i = s.library.find((x) => x.id === id); if (!i || !i.voice || !text.trim()) return;
      i.voice.takes.unshift({ id: uid('tk'), text: text.trim(), src: i.audio ?? '', duration: Math.max(1.2, text.trim().split(/\s+/).length / 2.5), createdAt: nowIso(), by: s.viewer.personId });
    });
  },
};

/** DEMO ONLY: a generation "finishes" by borrowing a piece of existing media of the same kind. */
let poolTurn = 0;
function resolveGeneration(id: string) {
  const g = state.generations.find((x) => x.id === id);
  if (!g || g.status !== 'generating') return;
  const k = poolTurn++;
  update((s) => {
    const x = s.generations.find((q) => q.id === id); if (!x) return;
    if (x.want) { x.src = x.want.src; x.poster = x.want.poster ?? (x.kind === 'image' ? x.want.src : undefined); if (x.want.duration) x.duration = x.want.duration; delete x.want; }
    else if (x.kind === 'image') { const src = POOLS.image[k % POOLS.image.length]; x.src = src; x.poster = src; x.aspect = '1:1'; }
    else if (x.kind === 'audio') { x.src = POOLS.audio[k % POOLS.audio.length]; x.duration = 4 + (k % 5); }
    else { const v = POOLS.video[k % POOLS.video.length]; x.src = v.src; x.poster = v.poster; x.duration = v.duration; }
    x.status = 'ready';
    syncGeneration(s, x);
  });
}
/** Generations still running when the page was closed finish shortly after it opens again. */
export function resumeGenerations() {
  state.generations.filter((g) => g.status === 'generating').forEach((g, i) => window.setTimeout(() => resolveGeneration(g.id), 4000 + i * 2500));
}

function claudeSummary(n: Note): string {
  const b = n.body.toLowerCase();
  if (b.includes('first frame') || b.includes('hook')) return '“Spent last month: $???” is on screen from the first frame.';
  if (b.includes('strike')) return 'Old prices now strike through one at a time, with a tick and a soft click on each.';
  if (b.includes('plus tax')) return 'Added “plus tax” under $17.99/mo at the same size.';
  if (b.includes('palette') || b.includes('pie')) return 'Pie redrawn in Lesson blue, Lesson yellow and Lavender.';
  if (b.includes('vo') || b.includes('music')) return 'Music ducked 3 dB under the narrator from 0:58 to 1:03.';
  return `Addressed: “${n.body.length > 60 ? n.body.slice(0, 57) + '…' : n.body}”`;
}

/* ====================================================================================================
   formatting helpers
   ==================================================================================================== */

export function fmtTime(t: number, precise = false): string {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  if (precise) return `${m}:${s.toFixed(1).padStart(4, '0')}`;
  return `${m}:${Math.floor(s).toString().padStart(2, '0')}`;
}

export function fmtAgo(iso: string, now = Date.now()): string {
  const d = Math.max(0, now - new Date(iso).getTime()) / 1000;
  if (d < 45) return 'now';
  if (d < 3600) return `${Math.round(d / 60)}m`;
  if (d < 86400) return `${Math.round(d / 3600)}h`;
  if (d < 86400 * 7) return `${Math.round(d / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** an ISO day (2026-12-18) n days from today */
export function dayFromNow(n: number): string {
  const d = new Date(); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** a due day the way people say it: Today, Tomorrow, Friday, Dec 24. `late` when it has passed. */
export function fmtDue(day?: string): { label: string; late: boolean; soon: boolean } | null {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  const due = new Date(y, (m || 1) - 1, d || 1);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday'
    : diff > 1 && diff < 7 ? due.toLocaleDateString(undefined, { weekday: 'long' })
    : due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return { label, late: diff < 0, soon: diff <= 1 };
}
/** "by Friday", "tomorrow", "today", "next week" at the end of a sentence → an ISO day */
export function parseDue(text: string): { day: string; match: string } | null {
  const m = /\b(?:by|due|before|for)?\s*(today|tonight|tomorrow|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b[.!]?\s*$/i.exec(text.trim());
  if (!m) return null;
  const w = m[1].toLowerCase();
  let n = 0;
  if (w === 'today' || w === 'tonight') n = 0;
  else if (w === 'tomorrow') n = 1;
  else if (w === 'next week') n = 7;
  else {
    const idx = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.slice(0, 3));
    const today = new Date().getDay();
    n = (idx - today + 7) % 7 || 7;
  }
  return { day: dayFromNow(n), match: m[0] };
}

export function fmtAgoLong(iso: string): string {
  const s = fmtAgo(iso);
  if (s === 'now') return 'just now';
  if (/^\d+m$/.test(s)) return `${s.slice(0, -1)} min ago`;
  if (/^\d+h$/.test(s)) return `${s.slice(0, -1)} h ago`;
  if (/^\d+d$/.test(s)) return s === '1d' ? 'yesterday' : `${s.slice(0, -1)} days ago`;
  return s;
}

export const KIND_LABEL: Record<LibraryKind, { one: string; many: string; icon: string }> = {
  brand: { one: 'Brand', many: 'Brand', icon: 'brand' },
  character: { one: 'Character', many: 'Characters', icon: 'character' },
  product: { one: 'Product', many: 'Products', icon: 'product' },
  style: { one: 'Style', many: 'Styles', icon: 'style' },
  voice: { one: 'Voice', many: 'Voices', icon: 'voice' },
  skill: { one: 'Skill', many: 'Skills', icon: 'skill' },
  file: { one: 'File', many: 'Files', icon: 'doc' },
};
/** the kinds with a role (a plain file, kind 'file', is not one of them) */
export const LIBRARY_KINDS: LibraryKind[] = ['brand', 'character', 'product', 'style', 'voice', 'skill'];
