/* The left navigation. Search at its top, what is for you (Notifications), the places (Home, Projects, Storage,
   Tasks), and what you pinned and had open last, one click away. You at the bottom. Nothing else: no borders, no badges, no second level.
   Beside Home, Projects and the Library it is docked. Inside a project the work has the whole width, and the same
   navigation comes over it when asked for: the button at the left of the project's bar (hover to look, click to
   keep), the window's left edge, or ⌘\. Choosing a place puts it away again. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import { actions, sel, useAppState, VIEWERS } from '@/data/store';
import type { Project, Talk } from '@/data/types';
import { Link, navigate, routes, useLocation } from '@/app/router';
import { openPath, startProject } from '@/app/open';
import { Icon, Logo } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Avatar, Menu } from '@/ui/parts';
import { openCommandK } from './events';
import { side, useSide } from './side';
import { NameBoard } from '@/screens/tasks/Tasks';
import { DropHint, useOver, zone } from '@/screens/library/drops';
import { toast } from '@/ui/toast';
import { OrgSettings, WhatsNew, orgKnows } from './OrgSettings';
import { unreadCount } from '@/screens/notifications/rows';
import './nav.css';

/* ---------- over the work: look (hover) or keep (click) ---------- */
let kept = false;
let tIn = 0;
let tOut = 0;
const clear = () => { window.clearTimeout(tIn); window.clearTimeout(tOut); };
export const nav = {
  /** the pointer rests on the button or the edge: the navigation comes for a look */
  peek() { clear(); if (!side.get().nav) tIn = window.setTimeout(() => side.setNav(true), 110); },
  /** the pointer left: a look ends, something kept stays */
  leave() { clear(); if (!kept) tOut = window.setTimeout(() => side.setNav(false), 300); },
  stay() { clear(); },
  toggle() {
    clear();
    if (side.get().nav && kept) { kept = false; side.setNav(false); return; }
    kept = true;
    side.setNav(true);
  },
  close() { clear(); kept = false; side.setNav(false); },
};

/** The button that brings the navigation over the work. */
export function NavToggle({ className = '', dock = false }: { className?: string; dock?: boolean }) {
  const { nav: open } = useSide();
  return (
    <button
      type="button"
      data-nav-toggle
      className={`ib nav-toggle${className ? ' ' + className : ''}`}
      aria-expanded={open}
      aria-controls="app-nav"
      aria-label={open ? 'Close the navigation' : 'Navigation: Home, Projects, Storage and your recent projects'}
      title={'Navigation  ⌘\\'}
      onClick={() => { if (dock) { nav.close(); actions.setSidebarCollapsed(false); } else nav.toggle(); }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') nav.peek(); }}
      onPointerLeave={() => nav.leave()}
    >
      <Icon name="sidebar" />
    </button>
  );
}

export function Sidebar() {
  const s = useAppState();
  const { path } = useLocation();
  const { nav: open } = useSide();
  const ref = useRef<HTMLElement>(null);
  const atEdge = useRef(false);
  const me = sel.me(s);
  const studio = s.viewer.role === 'studio';
  const [settings, setSettings] = useState(false);
  const [news, setNews] = useState(false);
  const inProject = path.startsWith('/p/');
  const docked = !inProject && !s.sidebarCollapsed;
  const ws = sel.workspace(s);
  const mine = (p: Project | undefined): p is Project => !!p && p.workspaceId === ws.id && sel.canSee(s, p);
  // what was pinned, projects and conversations in one list, in the order they were pinned
  const talks = studio ? sel.talks(s) : [];
  const pinned = sel.pins(s).map((id): Pin | null => {
    const p = sel.project(s, id);
    if (mine(p)) return { kind: 'project', id, p };
    const t = talks.find((x) => x.id === id);
    return t ? { kind: 'talk', id, t } : null;
  }).filter((x): x is Pin => !!x);
  const recent = s.recent.map((id) => sel.project(s, id)).filter(mine).filter((p) => !sel.pins(s).includes(p.id)).slice(0, 6);
  const at = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));
  const unread = useMemo(() => unreadCount(s), [s]);
  const dropKey = useOver()?.key;
  /** files let go on "Library": kept in the space looked at last (the team's "Unsorted", or one's own sketchbook) */
  const keepInLibrary = (files: File[]) => {
    let scope: 'mine' | 'team' = 'team';
    try { if (window.localStorage.getItem('aivideo.library.scope') === 'mine') scope = 'mine'; } catch { /* private mode */ }
    void import('@/screens/library/parts').then((m) => { navigate(routes.library(m.keepFiles(files, scope))); });
  };

  // a place was chosen: the navigation steps back
  useEffect(() => { nav.close(); }, [path]);

  // ⌘\ : beside the dashboard it docks and undocks; over a project it comes and goes
  const where = useRef({ inProject, collapsed: s.sidebarCollapsed });
  where.current = { inProject, collapsed: s.sidebarCollapsed };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== '\\') return;
      e.preventDefault();
      if (where.current.inProject) nav.toggle();
      else { nav.close(); actions.setSidebarCollapsed(!where.current.collapsed); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // over the work: Esc and a click on the work put it away
  useEffect(() => {
    if (!open || docked) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu')) { e.stopPropagation(); nav.close(); } };
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || ref.current?.contains(t) || t.closest('[data-nav-toggle], .menu')) return;
      nav.close();
    };
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', down, true);
    return () => { window.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', down, true); };
  }, [open, docked]);

  const shown = docked || open;

  return (
    <>
      {!docked ? (
        <>
          {/* the window's left edge brings it for a look: the pointer has to move there, so a page that appears
              under a resting pointer stays as it is */}
          <div
            className="nav-edge"
            aria-hidden="true"
            onPointerMove={(e) => { if (e.pointerType === 'mouse' && e.buttons === 0 && !atEdge.current) { atEdge.current = true; nav.peek(); } }}
            onPointerLeave={() => { atEdge.current = false; nav.leave(); }}
          />
          {!inProject ? <NavToggle className="nav-float" dock /> : null}
        </>
      ) : null}
      <nav
        ref={ref}
        id="app-nav"
        className={`sb${docked ? '' : ' over'}${!docked && open ? ' is-open' : ''}`}
        aria-label="Main"
        inert={!shown ? true : undefined}
        onPointerEnter={() => { if (!docked) nav.stay(); }}
        onPointerLeave={(e) => { if (!docked && e.pointerType === 'mouse' && !document.querySelector('.menu')) nav.leave(); }}
      >
        <div className="sb-top">
          <Link to="/" className="sb-logo" aria-label="aivideo.com, Home"><Logo height={14} /></Link>
          <span className="sb-top-r">
            {/* beside the dashboard the navigation can stay or step aside: one button, the same mark both ways */}
            {!inProject ? (
              <button type="button" className="ib sm sb-toggle" onClick={() => { nav.close(); actions.setSidebarCollapsed(docked); }} aria-label={docked ? 'Hide the navigation' : 'Keep the navigation open'} title={docked ? 'Hide  ⌘\\' : 'Keep open  ⌘\\'}>
                <Icon name="sidebar" />
              </button>
            ) : null}
            <button type="button" className="ib sm sb-find" onClick={() => { nav.close(); openCommandK(); }} aria-label="Search" title="Search  ⌘K">
              <NavIcon name="search" size={17} />
            </button>
          </span>
        </div>

        <div className="sb-group">
          {/* a project is started the way a conversation is: one press, and it is open */}
          {studio ? (
            <button type="button" className="sb-i sb-new" onClick={() => { nav.close(); startProject(); }}>
              <span className="sb-new-ic" aria-hidden="true"><Icon name="plus" size={12} /></span>
              <span className="sb-l">New project</span>
            </button>
          ) : null}
          {/* what is for you: comments, tasks given to you, invitations. The number is what you have not opened. */}
          <Link to={routes.notifications()} className="sb-i" aria-current={at('/notifications') ? 'page' : undefined}>
            <NavIcon name="bell" active={at('/notifications')} size={17} /><span className="sb-l">Notifications</span>
            {unread ? <span className="sb-n is-new" aria-label={`${unread} unread`}>{unread}</span> : null}
          </Link>
          <Link to="/" className="sb-i" aria-current={at('/') ? 'page' : undefined}>
            <NavIcon name="home" active={at('/')} size={17} /><span className="sb-l">Home</span>
          </Link>
          <Link to="/projects" className="sb-i" aria-current={at('/projects') ? 'page' : undefined}>
            <NavIcon name="projects" active={at('/projects')} size={17} /><span className="sb-l">Projects</span>
          </Link>
          {/* files dropped on the word "Library", from any page, are kept there */}
          {studio ? (
            <Link to="/library" className={`sb-i${dropKey === 'nav:library' ? ' is-over' : ''}`} aria-current={at('/library') ? 'page' : undefined} {...zone('nav:library', { label: 'Storage', files: keepInLibrary })}>
              <NavIcon name="library" active={at('/library')} size={17} /><span className="sb-l">Storage</span>
            </Link>
          ) : null}
          {studio ? <TasksNav path={path} /> : null}
        </div>

        <div className="sb-scroll">
          {pinned.length ? <PinnedList items={pinned} path={path} /> : null}
          {studio ? <ChatList path={path} /> : null}
          {recent.length ? <ProjectList title="Recent" items={recent} path={path} /> : null}
        </div>

        <div className="sb-foot">
          <Menu
            placement="top"
            width={248}
            items={[
              ...(studio ? [
                { label: 'Memory', icon: 'context', onSelect: () => navigate(routes.context()) },
                { label: 'Integrations', icon: 'link', hint: (s.connections ?? []).length ? String((s.connections ?? []).length) : undefined, onSelect: () => navigate('/memory?view=integrations') },
                { label: 'Organization settings', icon: 'settings', onSelect: () => setSettings(true) },
                'sep' as const,
              ] : []),
              { label: 'What’s new', icon: 'sparkle', onSelect: () => setNews(true) },
              { label: 'Terms and conditions', icon: 'doc', onSelect: () => window.open('https://aivideo.com/terms', '_blank', 'noopener') },
              { label: 'Privacy policy', icon: 'lock', onSelect: () => window.open('https://aivideo.com/privacy', '_blank', 'noopener') },
              'sep',
              // the demo's people: each one opens on their own Home, with what is theirs
              { label: 'Demo', icon: 'users', items: [
                ...VIEWERS.map((id) => {
                  const x = sel.person(s, id);
                  return { label: x.short, hint: x.title, checked: s.viewer.personId === id, onSelect: () => { actions.viewAs(id); navigate('/'); } };
                }),
                'sep' as const,
                { label: 'Reset the demo', icon: 'history', onSelect: () => { actions.resetDemo(); side.reset(); navigate('/'); } },
              ] },
              { label: 'Log out', icon: 'arrowRight', onSelect: () => toast('There are no accounts in this prototype') },
            ]}
            trigger={(p) => (
              <button type="button" className="sb-i sb-me" {...p} aria-label={`${me.name}, account and view`}>
                <Avatar person={me} size="sm" />
                <span className="sb-l ellipsis">{me.name}</span>
              </button>
            )}
          />
        </div>
      </nav>
      <DropHint />
      <OrgSettings open={settings} onClose={() => setSettings(false)} />
      <WhatsNew open={news} onClose={() => setNews(false)} />
    </>
  );
}

/* ---------- Pinned: what a person keeps at hand, projects and conversations in one list ----------
   Each keeps the mark it has everywhere else: a project its picture, a conversation the conversation mark. So the
   two are told apart at a glance and nothing has to be explained. The order is the order of pinning, and a row can
   be dragged to another place. The pin at the end of a row takes it off the list. */
type Pin = { kind: 'project'; id: string; p: Project } | { kind: 'talk'; id: string; t: Talk };

/** the pin at the end of a row: under the pointer, or when the row is reached with the keyboard */
function PinButton({ on, name, onToggle }: { on: boolean; name: string; onToggle: () => void }) {
  return (
    <button type="button" className={`sb-pin${on ? ' is-on' : ''}`} onClick={onToggle} aria-pressed={on} aria-label={on ? `Unpin ${name}` : `Pin ${name}`} data-tip={on ? 'Unpin' : 'Pin'} data-tip-side="right">
      <Icon name="pin" size={14} />
    </button>
  );
}

/** the row's own menu, on a right click: open it, pin it, or take the pin off */
function useRowMenu() {
  const s = useAppState();
  const [at, setAt] = useState<{ x: number; y: number; id: string; talk: boolean; to: string } | null>(null);
  const ask = (id: string, talk: boolean, to: string) => (e: ReactMouseEvent) => { e.preventDefault(); setAt({ x: e.clientX, y: e.clientY, id, talk, to }); };
  const on = !!at && sel.pins(s).includes(at.id);
  const menu = (
    <Menu
      at={at} onClose={() => setAt(null)} width={176}
      items={at ? [
        { label: 'Open', icon: 'arrowRight', onSelect: () => navigate(at.to) },
        { label: on ? 'Unpin' : 'Pin', icon: 'pin', onSelect: () => (at.talk ? actions.toggleTalkPin(at.id) : actions.togglePin(at.id)) },
      ] : []}
    />
  );
  return { ask, menu };
}

function PinnedList({ items, path }: { items: Pin[]; path: string }) {
  const s = useAppState();
  const row = useRowMenu();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const drop = (before: string | null) => { if (drag && drag !== before) actions.movePin(drag, before); setDrag(null); setOver(null); };
  return (
    <div className="sb-sec sb-pins">
      <div className="sb-h">Pinned</div>
      <ul onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { if (drag && e.target === e.currentTarget) { e.preventDefault(); drop(null); } }}>
        {items.map((it) => {
          const p = it.kind === 'project' ? it.p : it.t.projectId ? sel.project(s, it.t.projectId) : undefined;
          const title = it.kind === 'project' ? it.p.title : it.t.title;
          const to = it.kind === 'project' ? openPath(s, it.p) : p ? openPath(s, p) : routes.talk(it.id);
          const active = it.kind === 'project' ? path === `/p/${it.id}` || path.startsWith(`/p/${it.id}/`) : path === `/c/${it.id}`;
          return (
            <li
              key={it.id} className={`sb-row sb-rowp${drag === it.id ? ' is-drag' : ''}${over === it.id && drag !== it.id ? ' is-over' : ''}`} data-pin={it.kind}
              draggable onDragStart={(e) => { setDrag(it.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-pin', it.id); }}
              onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (over !== it.id) setOver(it.id); }}
              onDrop={(e) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); drop(it.id); }}
              onContextMenu={row.ask(it.id, it.kind === 'talk', to)}
            >
              <Link to={to} className={`sb-i sb-p${it.kind === 'talk' ? ' sb-c' : ''}`} aria-current={active ? 'page' : undefined} title={title} data-id={it.id} draggable={false}>
                {it.kind === 'project' || p?.poster
                  ? <span className="sb-thumb" style={{ backgroundImage: p?.poster ? `url(${p.poster})` : undefined } as CSSProperties} aria-hidden="true" />
                  : <NavIcon name={p ? 'projects' : 'chat'} active={active} size={16} />}
                <span className="sb-l ellipsis">{title}</span>
              </Link>
              <PinButton on name={title} onToggle={() => (it.kind === 'project' ? actions.togglePin(it.id) : actions.toggleTalkPin(it.id))} />
            </li>
          );
        })}
      </ul>
      {row.menu}
    </div>
  );
}

function ProjectList({ title, items, path }: { title: string; items: Project[]; path: string }) {
  const s = useAppState();
  const row = useRowMenu();
  return (
    <div className="sb-sec">
      <div className="sb-h">{title}</div>
      <ul>
        {items.map((p) => {
          const active = path === `/p/${p.id}` || path.startsWith(`/p/${p.id}/`);
          return (
            <li key={p.id} className="sb-row sb-rowp" onContextMenu={row.ask(p.id, false, openPath(s, p))}>
              <Link to={openPath(s, p)} className="sb-i sb-p" aria-current={active ? 'page' : undefined} title={p.title} data-id={p.id}>
                <span className="sb-thumb" style={{ backgroundImage: p.poster ? `url(${p.poster})` : undefined } as CSSProperties} aria-hidden="true" />
                <span className="sb-l ellipsis">{p.title}</span>
              </Link>
              <PinButton on={false} name={p.title} onToggle={() => actions.togglePin(p.id)} />
            </li>
          );
        })}
      </ul>
      {row.menu}
    </div>
  );
}

/* ---------- Tasks: the place, and under it the boards, which fold away ---------- */
function TasksNav({ path }: { path: string }) {
  const s = useAppState();
  const boards = sel.boards(s);
  const [closed, setClosed] = useLocalFlag('aivideo.nav.tasks.closed');
  const [naming, setNaming] = useState(false);
  const on = path === '/tasks';
  const inside = path.startsWith('/tasks/');
  const open = !closed;
  return (
    <div className="sb-tasks">
      <div className="sb-row">
        <Link to="/tasks" className="sb-i" aria-current={on || (inside && !open) ? 'page' : undefined}>
          <NavIcon name="tasks" active={on || inside} size={17} /><span className="sb-l">Tasks</span>
        </Link>
        <button type="button" className="sb-fold" aria-expanded={open} aria-controls="sb-boards" aria-label={open ? 'Hide the boards' : 'Show the boards'} title={open ? 'Hide the boards' : 'Show the boards'} onClick={() => setClosed(open)}>
          <Icon name="chevronDown" size={14} />
        </button>
      </div>
      {open ? (
        <ul id="sb-boards" className="sb-sub">
          {boards.map((b) => {
            const done = new Set(b.columns.filter((c) => c.done).map((c) => c.id));
            const n = sel.cards(s, b.id).filter((p) => !done.has(p.task!.col)).length;
            return (
              <li key={b.id}>
                <Link to={routes.tasks(b.id)} className="sb-i sb-p sb-b" aria-current={path === `/tasks/${b.id}` ? 'page' : undefined} data-id={b.id}>
                  <span className="sb-l ellipsis" title={b.name}>{b.name}</span>
                  {n ? <span className="sb-n" aria-label={`${n} open`}>{n}</span> : null}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" className="sb-i sb-p sb-b sb-newb" onClick={() => setNaming(true)}>
              <span className="sb-l">New board</span>
            </button>
          </li>
        </ul>
      ) : null}
      <NameBoard open={naming} onClose={() => setNaming(false)} />
    </div>
  );
}

/* ---------- Chats: the conversations with AVA that are not projects, the last one spoken in first ----------
   One that became a project stays in the list, with the project's picture, and leads to the project. */
const CHATS_SHOWN = 5;
function ChatList({ path }: { path: string }) {
  const s = useAppState();
  // a pinned conversation is in Pinned, above: it is not listed twice
  const pins = sel.pins(s);
  const all = sel.talks(s).filter((t) => !pins.includes(t.id));
  const [more, setMore] = useLocalFlag('aivideo.nav.chats.more');
  const row = useRowMenu();
  const shown = more ? all : all.slice(0, CHATS_SHOWN);
  const to = (t: Talk) => { const p = t.projectId ? sel.project(s, t.projectId) : undefined; return p ? openPath(s, p) : routes.talk(t.id); };
  return (
    <div className="sb-sec">
      <div className="sb-h">
        <span>Chats</span>
        <Link to="/c/new" className="sb-h-b" aria-label="New chat" title="New chat"><Icon name="plus" size={14} /></Link>
      </div>
      {all.length ? (
        <ul>
          {shown.map((t) => {
            const p = t.projectId ? sel.project(s, t.projectId) : undefined;
            const active = path === `/c/${t.id}`;
            return (
              <li key={t.id} className="sb-row sb-rowp" onContextMenu={row.ask(t.id, true, to(t))}>
                <Link to={to(t)} className="sb-i sb-p sb-c" aria-current={active ? 'page' : undefined} title={p ? `${t.title} (now the project ${p.title})` : t.title} data-id={t.id}>
                  {p?.poster ? <span className="sb-thumb" style={{ backgroundImage: `url(${p.poster})` } as CSSProperties} aria-hidden="true" /> : <NavIcon name={p ? 'projects' : 'chat'} active={active} size={16} />}
                  <span className="sb-l ellipsis">{t.title}</span>
                </Link>
                <PinButton on={false} name={t.title} onToggle={() => actions.toggleTalkPin(t.id)} />
              </li>
            );
          })}
        </ul>
      ) : null}
      {all.length > CHATS_SHOWN ? (
        <button type="button" className="sb-i sb-p sb-more" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `${all.length - CHATS_SHOWN} more`}</button>
      ) : null}
      {row.menu}
    </div>
  );
}

/** a small choice of this browser's (a list unfolded, a group put away) */
function useLocalFlag(key: string): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  return [v, (x) => { setV(x); try { if (x) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* private mode */ } }];
}
