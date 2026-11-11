/* The left menu. The brand, two places (Home, Projects), then the projects you pinned and the ones you
   opened lately, one click away. AVA and you at the bottom. Nothing else.
   It is not shown inside a project: the project takes the whole width and its header leads back. */
import type { CSSProperties } from 'react';
import { actions, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { Link, navigate, routes, useLocation } from '@/app/router';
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
  const pinned = s.pinned.map((id) => sel.project(s, id)).filter((p): p is Project => !!p && p.workspaceId === ws.id);
  const recent = s.recent.map((id) => sel.project(s, id)).filter((p): p is Project => !!p && p.workspaceId === ws.id && !s.pinned.includes(p.id)).slice(0, 5);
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
          // v2: New opens a fresh, empty project straight away (no detour to the dashboard)
          <button
            type="button"
            className="sb-i sb-new"
            title="New project"
            onClick={() => {
              const id = actions.createProject({ title: 'Untitled project', kind: 'ad', aspect: '9:16', brief: '' });
              navigate(routes.project(id));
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
            { label: 'Studio — Eduardo', checked: s.viewer.role === 'studio', onSelect: () => { actions.viewAs('studio'); navigate('/'); } },
            { label: 'Client — Laura', checked: s.viewer.role === 'client', onSelect: () => { actions.viewAs('client'); navigate('/'); } },
            { label: 'Guest with a review link', checked: false, onSelect: () => { actions.viewAs('guest'); navigate(routes.share('gl-money-lesson')); } },
            'sep',
            { label: s.theme === 'light' ? 'Dark appearance' : 'Light appearance', icon: s.theme === 'light' ? 'moon' : 'sun', onSelect: () => actions.setTheme(s.theme === 'light' ? 'dark' : 'light') },
            'sep',
            { label: 'Reset the demo', icon: 'history', onSelect: () => { actions.resetDemo(); navigate('/'); } },
          ]}
          trigger={(p) => (
            <button className="sb-i sb-me" {...p} aria-label={`${me.name}, account and view`}>
              <Avatar person={me} size="sm" />
              <span className="sb-label sb-me-t">
                <span className="ellipsis">{me.name}</span>
                <small className="ellipsis">{studio ? 'AIVideo Studio' : me.title}</small>
              </span>
            </button>
          )}
        />
      </div>
    </nav>
  );
}

function ProjectList({ title, items, path, pinnedList }: { title: string; items: Project[]; path: string; pinnedList?: boolean }) {
  return (
    <div className="sb-sec">
      <div className="sb-h label sb-label">{title}</div>
      <ul>
        {items.map((p) => {
          const active = path.startsWith(`/p/${p.id}`);
          return (
            <li key={p.id} className="sb-p-li">
              <Link to={p.versionIds.length ? routes.project(p.id) : routes.canvas(p.id)} className="sb-p" aria-current={active ? 'page' : undefined} title={p.title} data-id={p.id}>
                <span className="sb-thumb" style={{ backgroundImage: p.poster ? `url(${p.poster})` : undefined } as CSSProperties} aria-hidden="true" />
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
