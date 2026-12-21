/* ⌘K: one box to find any project or note in this workspace, or to run a command. Mounted once in App.
   Opens on ⌘K / Ctrl+K anywhere and on the OPEN_CMDK window event (the sidebar's Search).
   On phones it takes the whole screen: the field at the top, big rows under the thumb, Cancel to leave. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { actions, fmtTime, getState, sel, useAppState, VIEWERS } from '@/data/store';
import type { Note, Person, Project, State, Version } from '@/data/types';
import { match, navigate, routes, useLocation } from '@/app/router';
import { openPath, viewPath } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Timecode } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { MCP_URL } from '@/claude/handoff';
import { usePhone } from '@/screens/project/canvas/usePhone';
import { OPEN_CMDK } from './events';
import { isPhone, openChat } from './side';
import './cmdk.css';

const LIMIT = 6;

type Action = { id: string; label: string; icon?: string; ava?: boolean; hint?: string; keys: string; run: () => void };

/** The project a path is inside, if any: /p/:id and its views. */
function projectInPath(path: string): { id: string; view: 'video' | 'doc' | 'canvas' | 'present' } | null {
  let m: Record<string, string> | null;
  if ((m = match('/p/:id', path))) return { id: m.id, view: 'video' };
  if ((m = match('/p/:id/doc', path))) return { id: m.id, view: 'doc' };
  if ((m = match('/p/:id/canvas', path))) return { id: m.id, view: 'canvas' };
  if ((m = match('/p/:id/present', path))) return { id: m.id, view: 'present' };
  return null;
}

type Row =
  | { kind: 'project'; key: string; p: Project }
  | { kind: 'note'; key: string; n: Note; p: Project; v?: Version; author: Person }
  | { kind: 'action'; key: string; a: Action };

type Group = { id: string; title: string; rows: Row[] };

export function CommandK() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a field that uses ⌘K itself (and says so with preventDefault) keeps it; holding the keys doesn't flicker
      if (e.defaultPrevented || e.repeat) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key || '').toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_CMDK, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_CMDK, onOpen);
    };
  }, []);

  return open ? <Palette onClose={() => setOpen(false)} /> : null;
}

/* ====================================================================================================
   matching
   ==================================================================================================== */
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function matcher(q: string) {
  const full = norm(q.trim());
  const words = full.split(/\s+/).filter(Boolean);
  const hit = (hay: string) => {
    const h = norm(hay);
    return words.every((w) => h.includes(w));
  };
  /** 0: title starts with the query, 0.5: a word in the title starts with it, 1: title contains it, 2: matched elsewhere */
  const esc = full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const atWord = new RegExp(`(^|[^a-z0-9])${esc}`);
  const rank = (title: string) => {
    const t = norm(title);
    return t.startsWith(full) ? 0 : atWord.test(t) ? 0.5 : t.includes(full) ? 1 : 2;
  };
  return { hit, rank };
}

/* ====================================================================================================
   actions
   ==================================================================================================== */
function buildActions(s: State, path: string): Action[] {
  const role = s.viewer.role;
  const studio = role === 'studio';
  const guest = role === 'guest';
  const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const here = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));
  const A: Action[] = [];

  // a project starts by being written in, drawn on or cut: each of the three opens blank, at once
  if (studio) {
    const blank = (view: 'doc' | 'canvas' | 'editor') => () => {
      const id = actions.createProject({ title: 'Untitled', kind: 'ad', brief: '', canvas: view === 'canvas' });
      navigate(viewPath(id, view));
    };
    A.push({ id: 'new', label: 'New Doc', icon: 'doc', keys: 'create start add make new project brief page write blank', run: blank('doc') });
    A.push({ id: 'new-canvas', label: 'New Canvas', icon: 'frame', keys: 'create start add make new project board moodboard storyboard blank', run: blank('canvas') });
    A.push({ id: 'new-editor', label: 'New edit', icon: 'film', keys: 'create start add make new project video editor timeline cut blank', run: blank('editor') });
  }
  if (!guest) {
    // the chat: the project's panel on a computer, a sheet on a phone
    if (isPhone()) {
      A.push(s.avaOpen
        ? { id: 'ava', label: 'Close the chat', ava: true, hint: '⌘J', keys: 'ava copilot assistant chat hide panel', run: () => actions.avaToggle(false) }
        : { id: 'ava', label: 'Open the chat', ava: true, hint: '⌘J', keys: 'ava copilot assistant chat ask help generate edit', run: () => actions.avaToggle(true) });
    } else if (projectInPath(path)) {
      A.push({ id: 'ava', label: 'Chat with the team and AVA', ava: true, hint: '⌘J', keys: 'ava copilot assistant chat ask help generate edit message team panel', run: () => openChat() });
    }
  }
  if (studio) {
    // a conversation with AVA needs no project; the ones already had are a few letters away
    A.push({ id: 'chat-new', label: 'New chat with AVA', ava: true, keys: 'new chat conversation ask ava talk question', run: () => navigate('/c/new') });
    sel.talks(s).slice(0, 8).forEach((t) => {
      const to = t.projectId && sel.project(s, t.projectId) ? routes.doc(t.projectId) : routes.talk(t.id);
      A.push({ id: `chat-${t.id}`, label: t.title, icon: 'chat', keys: `chat conversation ava ${t.title.toLowerCase()}`, run: () => navigate(to) });
    });
    // tasks: every board is a place
    A.push({ id: 'tasks', label: 'Go to Tasks', icon: 'board', keys: 'go open tasks kanban board my tasks todo', run: () => navigate('/tasks') });
    (s.boards ?? []).filter((b) => b.workspaceId === s.workspaceId).forEach((b) => {
      A.push({ id: `board-${b.id}`, label: b.name, icon: 'board', keys: `board tasks kanban ${b.name.toLowerCase()}`, run: () => navigate(`/tasks/${b.id}`) });
    });
  }
  // inside a project: its other views
  const inP = guest ? null : projectInPath(path);
  const p = inP ? sel.project(s, inP.id) : undefined;
  if (inP && p) {
    const name = p.title.toLowerCase();
    if (inP.view !== 'doc') {
      A.push({ id: 'go-doc', label: 'Go to Doc', icon: 'doc', keys: `go open doc page brief script tasks ${name}`, run: () => navigate(routes.doc(p.id)) });
    }
    if (inP.view !== 'video' && (studio || p.versionIds.length)) {
      A.push({ id: 'go-editor', label: 'Go to Editor', icon: 'film', keys: `go open editor video player comments cut ${name}`, run: () => navigate(routes.project(p.id)) });
    }
    if (studio && inP.view !== 'canvas') {
      A.push({ id: 'go-canvas', label: 'Go to Canvas', icon: 'frame', keys: `go open canvas board directions ${name}`, run: () => navigate(routes.canvas(p.id)) });
    }
    if (!studio && inP.view !== 'present' && sel.directions(s, p.id).length) {
      A.push({ id: 'go-present', label: 'See the directions', icon: 'present', keys: `go open directions present choose ${name}`, run: () => navigate(routes.present(p.id)) });
    }
  }
  if (!guest) {
    ([['/', 'Home', 'home'], ['/projects', 'Projects', 'projects']] as const).forEach(([to, name, icon]) => {
      if (here(to)) return;
      A.push({ id: `go-${name.toLowerCase()}`, label: `Go to ${name}`, icon, keys: 'go open page navigate', run: () => navigate(to) });
    });
    A.push({ id: 'copy-mcp', label: 'Copy the AIVideo MCP address', icon: 'link', keys: 'connect mcp server url install setup', run: () => void copyText(MCP_URL, 'MCP address copied') });
  }
  VIEWERS.filter((id) => id !== s.viewer.personId).forEach((id) => {
    const x = sel.person(s, id);
    A.push({ id: `as-${id}`, label: `View as ${x.short}, ${x.title.toLowerCase()}`, icon: 'user', hint: 'Demo', keys: `view as switch user person teammate ${x.name} ${x.title}`, run: () => { actions.viewAs(id); navigate('/'); } });
  });
  A.push({
    id: 'reset', label: 'Reset the demo', icon: 'history', hint: 'Demo', keys: 'restart start over clear seed',
    run: () => { actions.resetDemo(); navigate('/'); toast('The demo is back where it started'); },
  });
  return A;
}

const SUGGESTED = ['new', 'go-doc', 'go-canvas', 'go-present', 'go-editor', 'ava', 'go-projects', 'go-home'];

/* ====================================================================================================
   results
   ==================================================================================================== */
function buildGroups(s: State, path: string, q: string): Group[] {
  const guest = s.viewer.role === 'guest';
  const studio = s.viewer.role === 'studio';
  // v2 has no client switcher: the palette stays in the workspace the app is on
  const projects = guest ? [] : s.projects.filter((p) => p.workspaceId === s.workspaceId);
  const all = buildActions(s, path);
  const groups: Group[] = [];

  if (!q.trim()) {
    const recent = s.recent
      .map((id) => projects.find((p) => p.id === id))
      .filter((p): p is Project => !!p)
      .slice(0, LIMIT)
      .map((p): Row => ({ kind: 'project', key: `p-${p.id}`, p }));
    if (recent.length) groups.push({ id: 'recent', title: 'Recent projects', rows: recent });
    const suggested = SUGGESTED.map((id) => all.find((a) => a.id === id)).filter((a): a is Action => !!a).slice(0, LIMIT);
    groups.push({ id: 'actions', title: 'Actions', rows: suggested.map((a): Row => ({ kind: 'action', key: `a-${a.id}`, a })) });
    return groups;
  }

  const { hit, rank } = matcher(q);
  if (!guest) {
    const ps = projects
      .filter((p) => hit(`${p.title} ${folderName(s, p)} ${p.kind} ${p.id}`))
      .sort((a, b) => rank(a.title) - rank(b.title) || b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, LIMIT);
    if (ps.length) groups.push({ id: 'projects', title: 'Projects', rows: ps.map((p) => ({ kind: 'project', key: `p-${p.id}`, p })) });

    // notes the viewer may see: clients never see studio-only notes or versions that weren't sent to them
    const visibleVersionIds = new Set(projects.flatMap((p) => (studio ? sel.versions(s, p.id) : sel.visibleVersions(s, p.id)).map((v) => v.id)));
    const live = (n: Note) => (n.status === 'open' || n.status === 'claude' ? 0 : 1);
    const ns = s.notes
      .filter((n) => visibleVersionIds.has(n.versionId) && (studio || n.visibility === 'everyone'))
      .filter((n) => hit(`${n.body} ${sel.person(s, n.authorId).name} ${fmtTime(n.t)} ${n.id}`))
      .sort((a, b) => live(a) - live(b) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, LIMIT)
      .flatMap((n): Row[] => {
        const p = projects.find((x) => x.id === n.projectId);
        return p ? [{ kind: 'note', key: `n-${n.id}`, n, p, v: sel.version(s, n.versionId), author: sel.person(s, n.authorId) }] : [];
      });
    if (ns.length) groups.push({ id: 'notes', title: 'Comments', rows: ns });
  }

  // an action whose name says the word ("light appearance") beats things that only mention it somewhere
  const arank = rank;
  const acts = all.filter((a) => hit(`${a.label} ${a.keys}`)).sort((a, b) => arank(a.label) - arank(b.label)).slice(0, LIMIT);
  if (acts.length) groups.push({ id: 'actions', title: 'Actions', rows: acts.map((a) => ({ kind: 'action', key: `a-${a.id}`, a })) });

  // groups are ordered by how well their best row's name matches, so the strongest answer is always on top
  const best = (g: Group) => Math.min(...g.rows.map((r) => r.kind === 'project' ? rank(r.p.title) : r.kind === 'action' ? arank(r.a.label) : r.kind === 'note' ? rank(r.n.body) + 0.5 : 2));
  const order = ['projects', 'notes', 'actions'];
  groups.sort((a, b) => best(a) - best(b) || order.indexOf(a.id) - order.indexOf(b.id));
  // files are found in the Library, which has the whole page for it: the last row hands the words over
  if (!guest) groups.push({ id: 'library', title: 'Library', rows: [{ kind: 'action', key: 'a-lib-search', a: { id: 'lib-search', label: `Search the Library for “${q.trim()}”`, icon: 'library', keys: '', run: () => navigate(`/library?q=${encodeURIComponent(q.trim())}`) } }] });
  return groups;
}

/** the folder a project sits in on the Projects page; '' when loose */
function folderName(s: State, p: Project): string {
  return (p.folderId && s.folders.find((f) => f.id === p.folderId)?.name) || '';
}

function runRow(row: Row, role: State['viewer']['role']) {
  switch (row.kind) {
    case 'project':
      void role;
      navigate(openPath(getState(), row.p));
      return;
    case 'note':
      navigate(routes.project(row.p.id, { v: row.v?.n, t: row.n.t, note: row.n.id }));
      return;
    case 'action':
      row.a.run();
  }
}

/* ====================================================================================================
   the palette
   ==================================================================================================== */
function Palette({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const { path } = useLocation();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);
  const guest = s.viewer.role === 'guest';
  const phone = usePhone();

  const groups = useMemo(() => buildGroups(s, path, q), [s, path, q]);
  const flat = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const act = flat.length ? Math.min(active, flat.length - 1) : -1;

  // focus the input; give focus back to where it was when the palette closes. A layout effect, so anything the
  // chosen item opens (a dialog that autofocuses its field) gets focus after this, not before.
  useLayoutEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => { if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true }); };
  }, []);

  // Esc closes from anywhere, before any other overlay hears it
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return; // Esc while composing (IME) cancels the composition only
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);

  // a new query starts at the top
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = 0; }, [q]);

  // keep the active row in view when moving with the keyboard
  useEffect(() => {
    if (!byKey.current || act < 0) return;
    byKey.current = false;
    document.getElementById(`ck-opt-${act}`)?.scrollIntoView({ block: 'nearest' });
  }, [act]);

  const run = (row: Row | undefined) => {
    if (!row) return;
    onClose();
    runRow(row, s.viewer.role);
  };

  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!flat.length) return;
      byKey.current = true;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setActive((Math.max(act, 0) + d + flat.length) % flat.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(flat[act]);
    } else if (e.key === 'Tab') {
      e.preventDefault(); // the input is the only stop in the palette
    }
  };

  // plain keys typed in the palette stay in the palette (players and canvases listen on window)
  const contain = (e: ReactKeyboardEvent) => { if (!e.metaKey && !e.ctrlKey) e.stopPropagation(); };

  let i = 0;
  return (
    <>
      <div className="ck-scrim" onClick={onClose} aria-hidden="true" />
      <div className="ck" role="dialog" aria-modal="true" aria-label="Search and commands" onKeyDown={contain}>
        <div className="ck-in">
          <Icon name="search" />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="go"
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="ck-list"
            aria-autocomplete="list"
            aria-activedescendant={act >= 0 ? `ck-opt-${act}` : undefined}
            aria-label="Search and commands"
            placeholder={guest ? 'Type a command' : phone ? 'Search or type a command' : 'Search projects and comments, or type a command'}
            value={q}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={onKey}
            spellCheck={false}
            autoComplete="off"
          />
          <kbd className="ck-esc">Esc</kbd>
          <button type="button" className="ck-cancel" onClick={onClose}>Cancel</button>
        </div>

        {flat.length ? (
          <div className="ck-list" id="ck-list" role="listbox" aria-label="Results" ref={listRef} onMouseDown={(e) => e.preventDefault()}>
            {groups.map((g) => (
              <div className="ck-g" role="group" aria-label={g.title} key={g.id}>
                <div className="ck-h" aria-hidden="true">{g.title}</div>
                {g.rows.map((row) => {
                  const idx = i++;
                  return (
                    <div
                      key={row.key}
                      id={`ck-opt-${idx}`}
                      role="option"
                      aria-selected={idx === act}
                      className="ck-o"
                      data-id={rowId(row)}
                      onMouseMove={() => { if (idx !== act) setActive(idx); }}
                      onClick={() => run(row)}
                    >
                      <RowView row={row} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div className="ck-empty" id="ck-list">
            <b>No matches for “{q.trim()}”</b>
            <span>{guest ? 'Try “view as”.' : 'Try a project name, words from a comment, a timecode like 1:06, or an ID.'}</span>
          </div>
        )}

        <div className="ck-f" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>Esc</kbd> close</span>
          {guest ? null : <span className="ck-f-r"><AvaGlyph size={14} />AVA <kbd>⌘J</kbd></span>}
        </div>
        <div className="vh" role="status" aria-live="polite">{q.trim() ? `${flat.length} ${flat.length === 1 ? 'result' : 'results'}` : ''}</div>
      </div>
    </>
  );
}

function rowId(row: Row): string | undefined {
  switch (row.kind) {
    case 'project': return row.p.id;
    case 'note': return row.n.id;
    case 'action': return undefined;
  }
}

function RowView({ row }: { row: Row }) {
  const s = useAppState();
  switch (row.kind) {
    case 'project': {
      const vs = sel.visibleVersions(s, row.p.id);
      const poster = vs[vs.length - 1]?.poster || row.p.poster;
      return (
        <>
          <span className="ck-thumb" aria-hidden="true">{poster ? <img src={poster} alt="" loading="lazy" /> : <Icon name="film" size={14} />}</span>
          <span className="ck-t ellipsis">{row.p.title}</span>
          {folderName(s, row.p) ? <span className="ck-m ellipsis"><Icon name="folder" size={13} />{folderName(s, row.p)}</span> : null}
        </>
      );
    }
    case 'note':
      return (
        <>
          <Timecode t={row.n.t} tEnd={row.n.tEnd} />
          <span className="ck-t ellipsis">{row.n.body}</span>
          {row.n.visibility === 'studio' ? <Icon name="lock" size={13} className="ck-lock" title="Studio only" /> : null}
          <span className="ck-m ellipsis ck-m-wide">{row.author.short} · {row.p.title}</span>
        </>
      );
    case 'action': {
      const a = row.a;
      return (
        <>
          <span className="ck-ico plain" aria-hidden="true">
            {a.ava ? <AvaGlyph size={17} /> : <Icon name={a.icon ?? 'arrowRight'} size={16} />}
          </span>
          <span className="ck-t ellipsis">{a.label}</span>
          {a.hint ? (a.hint.startsWith('⌘') ? <kbd>{a.hint}</kbd> : <span className="ck-m">{a.hint}</span>) : null}
        </>
      );
    }
  }
}
