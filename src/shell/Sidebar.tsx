/* The left menu. The brand, three places (Home, Projects, Library), then the projects you pinned and the ones you
   opened lately, one click away. You at the bottom. Nothing else.
   New opens a blank page at once: a project starts by being written in, not by being set up.
   It is not shown inside a project: the project takes the whole width and its header leads back. */
import type { CSSProperties } from 'react';
import { actions, sel, useAppState, VIEWERS } from '@/data/store';
import type { Project } from '@/data/types';
import { Link, navigate, routes, useLocation } from '@/app/router';
import { openPath } from '@/app/open';
import { Icon, Logo } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Avatar, Menu } from '@/ui/parts';
import { openCommandK } from './events';
import './shell.css';

export function Sidebar({ rail }: { rail: boolean }) {
  const s = useAppState();
  const { path } = useLocation();
  const ws = sel.workspace(s);
  const me = sel.me(s);
  const studio = s.viewer.role === 'studio';
  const projects = sel.projects(s);
  const pinned = s.pinned.map((id) => sel.project(s, id)).filter((p): p is Project => !!p && p.workspaceId === ws.id && sel.canSee(s, p));
  const recent = s.recent.map((id) => sel.project(s, id)).filter((p): p is Project => !!p && p.workspaceId === ws.id && sel.canSee(s, p) && !s.pinned.includes(p.id)).slice(0, 5);
  const isActive = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));

  return (
    <nav className={`sb${rail ? ' rail' : ''}`} aria-label="Main">
      <div className="sb-top">
        <Link to="/" className="sb-logo" aria-label="aivideo.com, Home"><Logo height={15} /></Link>
        <button className="ib sm sb-toggle" onClick={() => actions.setSidebarCollapsed(!s.sidebarCollapsed)} aria-label={rail ? 'Expand the menu' : 'Collapse the menu'} title={rail ? 'Expand  ⌘\\' : 'Collapse  ⌘\\'}>
          <Icon name="sidebar" />
        </button>
      </div>

      <div className="sb-group">
        {studio ? (
          // New opens a blank page straight away, the caret in its title (no detour, nothing to fill in first)
          <button
            type="button"
            className="sb-i sb-new"
            title="New: a blank Doc"
            onClick={() => {
              const id = actions.createProject({ title: 'Untitled', kind: 'ad', brief: '' });
              navigate(routes.doc(id));
            }}
          >
            <span className="sb-plus"><NavIcon name="new" size={14} /></span>
            <span className="sb-label">New</span>
          </button>
        ) : null}
        <button className="sb-i" onClick={openCommandK} title="Search  ⌘K">
          <NavIcon name="search" />
          <span className="sb-label">Search</span>
          <kbd className="sb-label">⌘K</kbd>
        </button>
      </div>

      <div className="sb-group">
        <Link to="/" className="sb-i" aria-current={isActive('/') ? 'page' : undefined} title="Home">
          <NavIcon name="home" active={isActive('/')} /><span className="sb-label">Home</span>
        </Link>
        <Link to="/projects" className="sb-i" aria-current={isActive('/projects') ? 'page' : undefined} title="Projects">
          <NavIcon name="projects" active={isActive('/projects')} /><span className="sb-label">Projects</span>
        </Link>
        {studio ? (
          // the cast, the voices, the products and the looks the work is made with (reached by @ everywhere; kept here)
          <Link to="/library" className="sb-i" aria-current={isActive('/library') ? 'page' : undefined} title="Library">
            <NavIcon name="library" active={isActive('/library')} /><span className="sb-label">Library</span>
          </Link>
        ) : null}
      </div>

      <div className="sb-scroll">
        {pinned.length ? <ProjectList title="Pinned" items={pinned} path={path} pinnedList /> : null}
        {recent.length ? <ProjectList title="Recent" items={recent} path={path} /> : null}
        {!pinned.length && !recent.length && projects.length ? <ProjectList title="Projects" items={projects.slice(0, 6)} path={path} /> : null}
      </div>

      <div className="sb-foot">
        {/* v2: AVA lives in each screen's header (and ⌘J), not in the left menu */}
        <Menu
          placement="top"
          width={260}
          items={[
            { header: 'View as' },
            // the demo's people: each one opens on their own Home, with what waits for them
            ...VIEWERS.map((id) => {
              if (id === 'guest') return { label: 'Guest', hint: 'Review link', checked: false, onSelect: () => { actions.viewAs('guest'); navigate(routes.share('gl-money-lesson')); } };
              const x = sel.person(s, id);
              return { label: x.short, hint: x.role === 'client' ? 'Client' : x.title, checked: s.viewer.personId === id, onSelect: () => { actions.viewAs(id); navigate('/'); } };
            }),
            'sep',
            { label: 'Apps and tutorials', icon: 'bolt', onSelect: () => navigate(routes.more()) },
            { label: s.theme === 'light' ? 'Dark appearance' : 'Light appearance', icon: s.theme === 'light' ? 'moon' : 'sun', onSelect: () => actions.setTheme(s.theme === 'light' ? 'dark' : 'light') },
            'sep',
            { label: 'Reset the demo', icon: 'history', onSelect: () => { actions.resetDemo(); navigate('/'); } },
          ]}
          trigger={(p) => (
            <button className="sb-i sb-me" {...p} aria-label={`${me.name}, account and view`}>
              <Avatar person={me} size="sm" />
              <span className="sb-label sb-me-t">
                <span className="ellipsis">{me.name}</span>
                <small className="ellipsis">{me.title}</small>
              </span>
            </button>
          )}
        />
      </div>
    </nav>
  );
}

function ProjectList({ title, items, path, pinnedList }: { title: string; items: Project[]; path: string; pinnedList?: boolean }) {
  const s = useAppState();
  return (
    <div className="sb-sec">
      <div className="sb-h label sb-label">{title}</div>
      <ul>
        {items.map((p) => {
          const active = path.startsWith(`/p/${p.id}`);
          return (
            <li key={p.id} className="sb-p-li">
              <Link to={openPath(s, p)} className="sb-p" aria-current={active ? 'page' : undefined} title={p.title} data-id={p.id}>
                <span className="sb-thumb" style={{ backgroundImage: p.poster ? `url(${p.poster})` : undefined } as CSSProperties} aria-hidden="true">
                  {p.poster ? null : <Icon name="doc" size={13} />}
                </span>
                <span className="sb-label ellipsis">{p.title}</span>
              </Link>
              {pinnedList ? (
                <button className="sb-unpin sb-label" aria-label={`Unpin ${p.title}`} title="Unpin" onClick={() => actions.togglePin(p.id)}>
                  <Icon name="close" size={12} />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
