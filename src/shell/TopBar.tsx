/* Phones only: a slim strip with the mark, search, what is for you, and you. The places are in the tab bar (TabBar.tsx).
   On a computer the left navigation (Sidebar.tsx) holds all of it. */
import { useMemo } from 'react';
import { actions, sel, useAppState, VIEWERS } from '@/data/store';
import { Link, navigate, routes, useLocation } from '@/app/router';
import { unreadCount } from '@/screens/notifications/rows';
import { Logo } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { NavIcon } from '@/ui/NavIcon';
import { openCommandK } from './events';
import { side } from './side';
import './nav.css';

export function TopBar() {
  return (
    <header className="top" aria-label="Main">
      <Link to="/" className="top-logo" aria-label="aivideo.com, Home"><Logo height={15} /></Link>
      <span className="spacer" />
      <button type="button" className="top-find" onClick={openCommandK} aria-label="Search and commands"><NavIcon name="search" size={21} /></button>
      <Bell />
      <AccountMenu />
    </header>
  );
}

/** What is for you. The dot says something was not opened yet. */
function Bell() {
  const s = useAppState();
  const { path } = useLocation();
  const unread = useMemo(() => unreadCount(s), [s]);
  const on = path.startsWith('/notifications');
  return (
    <Link to={routes.notifications()} className={`top-find top-bell${unread ? ' is-new' : ''}`} aria-current={on ? 'page' : undefined} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
      <NavIcon name="bell" active={on} size={21} />
    </Link>
  );
}

/** You: who you are looking as (the demo's people), appearance, and the way back to a clean demo. */
function AccountMenu() {
  const s = useAppState();
  const me = sel.me(s);
  return (
    <Menu
      align="end"
      width={260}
      items={[
        { header: 'Team' },
        ...VIEWERS.map((id) => {
          const x = sel.person(s, id);
          return { label: x.short, hint: x.title, checked: s.viewer.personId === id, onSelect: () => { actions.viewAs(id); navigate('/'); } };
        }),
        'sep',
        { label: 'Reset the demo', icon: 'history', onSelect: () => { actions.resetDemo(); side.reset(); navigate('/'); } },
      ]}
      trigger={(p) => (
        <button className="top-me sb-me" {...p} aria-label={`${me.name}, account and view`} title={me.name}>
          <Avatar person={me} size="sm" />
        </button>
      )}
    />
  );
}
