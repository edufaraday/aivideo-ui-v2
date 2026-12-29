/* Phones: the sidebar becomes a tab bar with the places people use from a phone.
   Home, Projects, Tasks and Library (the studio's) and AVA (full screen). Search is in the strip at the top.
   Not shown inside a project. */
import { actions, useAppState } from '@/data/store';
import { Link, useLocation } from '@/app/router';
import { NavIcon } from '@/ui/NavIcon';

export function TabBar() {
  const s = useAppState();
  const { path } = useLocation();
  const at = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));
  return (
    <nav className="tabbar" aria-label="Main">
      <Link to="/" className="tb-i" aria-current={at('/') ? 'page' : undefined}>
        <NavIcon name="home" active={at('/')} size={22} /><span>Home</span>
      </Link>
      <Link to="/projects" className="tb-i" aria-current={at('/projects') ? 'page' : undefined}>
        <NavIcon name="projects" active={at('/projects')} size={22} /><span>Projects</span>
      </Link>
      {s.viewer.role === 'studio' ? (
        <>
          <Link to="/tasks" className="tb-i" aria-current={at('/tasks') ? 'page' : undefined}>
            <NavIcon name="tasks" active={at('/tasks')} size={22} /><span>Tasks</span>
          </Link>
          <Link to="/library" className="tb-i" aria-current={at('/library') ? 'page' : undefined}>
            <NavIcon name="library" active={at('/library')} size={22} /><span>Storage</span>
          </Link>
        </>
      ) : null}
      <button className="tb-i tb-ava" aria-pressed={s.avaOpen} onClick={() => actions.avaToggle()}>
        <NavIcon name="ava" active={s.avaOpen} size={22} /><span>AVA</span>
      </button>
    </nav>
  );
}
