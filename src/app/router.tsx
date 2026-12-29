/* A tiny history router. State lives in the URL so people and Claude can link to an exact moment:
   /p/prj_money_lesson?v=3&t=42.1&note=nte_m3 */
import { createContext, useContext, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

export type Loc = { path: string; search: string; hash: string };

/* Where the site lives: '' locally, '/aivideo-ui-v2' on GitHub Pages. App paths never include it. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
/* Storage: the address bar says /storage, and the one folder Storage comes with is /storage/library (its folders are
   /storage/library/characters, …/styles, …/other). Inside the app these paths are still /library…, so every older
   link and every place that reads the path keeps working; only what the browser shows, and takes, changes. */
const KINDS = 'brand|character|product|style|voice|skill|file';
/* a kind's folder is named as people say it: in the plural, and what is none of the named kinds is "other" */
const FOLDER: Record<string, string> = { brand: 'other', character: 'characters', product: 'products', style: 'styles', voice: 'voices', skill: 'skills', file: 'files' };
const KIND_OF: Record<string, string> = Object.fromEntries(Object.entries(FOLDER).map(([k, f]) => [f, k]));
const LIB_KIND = new RegExp(`^/library/(${KINDS})(?=/|$)`);
const STO_KIND = new RegExp(`^/storage/library/(${KINDS}|${Object.values(FOLDER).join('|')})(?=/|$)`);
const shown = (p: string) => (p === '/library/shelf' ? '/storage/library' : LIB_KIND.test(p) ? p.replace(LIB_KIND, (_, k: string) => `/storage/library/${FOLDER[k] ?? k}`) : p.replace(/^\/library(?=\/|$)/, '/storage'));
const inner = (p: string) => (p === '/storage/library' ? '/library/shelf' : STO_KIND.test(p) ? p.replace(STO_KIND, (_, k: string) => `/library/${KIND_OF[k] ?? k}`) : p.replace(/^\/storage(?=\/|$)/, '/library'));
/** a browser path → the app's path (drops the base) */
export const appPath = (p: string) => inner(BASE && (p === BASE || p.startsWith(BASE + '/')) ? p.slice(BASE.length) || '/' : p);
/** an app path → the browser path (adds the base) */
export const withBase = (p: string) => BASE + shown(appPath(p));
/** the site's root as an absolute URL, for links people copy: siteRoot() + routes.project(id) */
export const siteRoot = () => window.location.origin + BASE;
let loc: Loc = read();
const subs = new Set<() => void>();

function read(): Loc {
  return { path: appPath(window.location.pathname), search: window.location.search, hash: window.location.hash };
}
function emit() {
  loc = read();
  subs.forEach((f) => f());
}
/** call `f` whenever the address changes (outside React); returns how to stop */
export function onNavigate(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}
window.addEventListener('popstate', emit);

/* The last place that was not inside a project or a review link: where a project's back arrow returns to. */
const isPlace = (p: string) => !p.startsWith('/p/') && !p.startsWith('/share/');
let place = isPlace(loc.path) ? loc.path : '/';
subs.add(() => { if (isPlace(loc.path)) place = loc.path; });
export const lastPlace = () => place;

export function navigate(to: string, opts: { replace?: boolean; keepScroll?: boolean } = {}) {
  const url = new URL(to, window.location.origin);
  const next = withBase(url.pathname) + url.search + url.hash;
  const cur = window.location.pathname + window.location.search + window.location.hash;
  if (next === cur) return;
  if (opts.replace) window.history.replaceState(null, '', next);
  else window.history.pushState(null, '', next);
  emit();
}

/** Change query params on the current URL. null removes a key. Replaces history by default. */
export function setQuery(patch: Record<string, string | number | null | undefined>, opts: { push?: boolean } = {}) {
  const url = new URL(window.location.href);
  Object.entries(patch).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') url.searchParams.delete(k);
    else url.searchParams.set(k, String(v));
  });
  navigate(url.pathname + url.search + url.hash, { replace: !opts.push });
}

function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
const get = () => loc;
/** where the app is right now (outside React) */
export const getLocation = get;

/** The Flow (src/flow): while the dashboard is the outgoing layer of a transition, everything under this provider
    keeps reading the address it had when the transition began, so it never redraws for the project's URL. */
export const FrozenLocation = createContext<Loc | null>(null);

export function useLocation() {
  const live = useSyncExternalStore(subscribe, get, get);
  const l = useContext(FrozenLocation) ?? live;
  return { path: l.path, query: new URLSearchParams(l.search), hash: l.hash, href: l.path + l.search + l.hash };
}

/** match('/p/:id/canvas', '/p/abc/canvas') → { id: 'abc' } */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function Link({ to, onClick, replace, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; replace?: boolean }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to, { replace });
  };
  return <a href={withBase(to)} onClick={handle} {...rest} />;
}

export const routes = {
  home: () => '/',
  projects: () => '/projects',
  project: (id: string, q?: { v?: number; t?: number; note?: string; tl?: string }) => {
    const sp = new URLSearchParams();
    if (q?.tl) sp.set('tl', q.tl);
    if (q?.v) sp.set('v', String(q.v));
    if (q?.t !== undefined) sp.set('t', q.t.toFixed(1));
    if (q?.note) sp.set('note', q.note);
    const s = sp.toString();
    return `/p/${id}${s ? '?' + s : ''}`;
  },
  /** the project's page; with a line's id the page opens on that line */
  doc: (id: string, block?: string) => `/p/${id}/doc${block ? '#' + block : ''}`,
  canvas: (id: string) => `/p/${id}/canvas`,
  present: (id: string, dir?: string) => `/p/${id}/present${dir ? '?d=' + dir : ''}`,
  /** a library canvas (the last one opened when no id), or a section kind in the main library */
  library: (idOrKind?: string) => (idOrKind ? `/library/${idOrKind}` : '/library'),
  libraryItem: (id: string, libraryId?: string) => (libraryId ? `/library/${libraryId}/item/${id}` : `/library/item/${id}`),
  /** the link to all videos: the page of folders and videos, or one of its videos with tl */
  share: (shareId: string, q?: { t?: number; note?: string; tl?: string }) => {
    const sp = new URLSearchParams();
    if (q?.t !== undefined) sp.set('t', q.t.toFixed(1));
    if (q?.note) sp.set('note', q.note);
    const s = sp.toString();
    return `/share/${shareId}${q?.tl ? '/' + q.tl : ''}${s ? '?' + s : ''}`;
  },
  /** the link to one draft: this version of this video, and nothing else */
  draft: (shareId: string, timelineId: string, n: number, q?: { t?: number; note?: string }) => {
    const sp = new URLSearchParams();
    if (q?.t !== undefined) sp.set('t', q.t.toFixed(1));
    if (q?.note) sp.set('note', q.note);
    const s = sp.toString();
    return `/share/${shareId}/${timelineId}/v${n}${s ? '?' + s : ''}`;
  },
  /** what is for you: comments, tasks given to you, invitations, new cuts */
  notifications: () => '/notifications',
  /** tasks: everything that is yours, or one board */
  tasks: (boardId?: string) => (boardId ? `/tasks/${boardId}` : '/tasks'),
  /** a conversation with AVA that is not a project (yet) */
  talk: (id: string) => `/c/${id}`,
  /** Memory: what AVA knows, at the organization or (with a folder's or a project's id) at that level */
  context: (levelId?: string) => (levelId ? `/memory?in=${levelId}` : '/memory'),
  claude: () => '/claude',
};
