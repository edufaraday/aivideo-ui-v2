/* Phones only: a slim strip with the mark and you. The places are in the tab bar (TabBar.tsx).
   On a computer the left navigation (Sidebar.tsx) holds all of it. */
import { actions, sel, useAppState, VIEWERS } from '@/data/store';
import { Link, navigate } from '@/app/router';
import { Logo } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { side } from './side';
import './nav.css';

export function TopBar() {
  return (
    <header className="top" aria-label="Main">
      <Link to="/" className="top-logo" aria-label="aivideo.com, Home"><Logo height={15} /></Link>
      <span className="spacer" />
      <AccountMenu />
    </header>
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
