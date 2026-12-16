/* The top strip. There is no sidebar: the room is the work. The strip holds the way home (the mark), the two other
   places (Projects, Library), search, and you. It floats over the page and never takes a column from it.
   Inside a project the project's own strip takes its place (ProjectScreen.tsx). */
import { actions, sel, useAppState, VIEWERS } from '@/data/store';
import { Link, navigate, routes, useLocation } from '@/app/router';
import { Icon, Logo } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { openCommandK } from './events';
import './room.css';

export function TopBar() {
  const s = useAppState();
  const { path } = useLocation();
  const studio = s.viewer.role === 'studio';
  const at = (to: string) => path.startsWith(to);

  return (
    <header className="top" aria-label="Main">
      <Link to="/" className="top-logo" aria-label="aivideo.com, Home"><Logo height={15} /></Link>
      <span className="spacer" />
      <nav className="top-nav" aria-label="Places">
        <Link to="/projects" className="top-a" aria-current={at('/projects') ? 'page' : undefined}>Projects</Link>
        {studio ? <Link to="/library" className="top-a" aria-current={at('/library') ? 'page' : undefined}>Library</Link> : null}
      </nav>
      <button type="button" className="ib top-search" onClick={openCommandK} aria-label="Search" title="Search  ⌘K"><Icon name="search" /></button>
      <AccountMenu />
    </header>
  );
}

/** You: who you are looking as (the demo's people), appearance, and the way back to a clean demo. */
export function AccountMenu() {
  const s = useAppState();
  const me = sel.me(s);
  return (
    <Menu
      align="end"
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
        <button className="top-me sb-me" {...p} aria-label={`${me.name}, account and view`} title={me.name}>
          <Avatar person={me} size="sm" />
        </button>
      )}
    />
  );
}
