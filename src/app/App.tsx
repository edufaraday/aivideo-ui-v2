import type React from 'react';
import { Suspense, lazy, useEffect } from 'react';
import { actions, getState, LIBRARY_KINDS, resumeGenerations, useAppState } from '@/data/store';
import type { LibraryKind } from '@/data/types';
import { match, navigate, routes, useLocation } from './router';
import { Sidebar } from '@/shell/Sidebar';
import { CommandK } from '@/shell/CommandK';
import { TabBar } from '@/shell/TabBar';
import { AvaPanel } from '@/ava/AvaPanel';
import { Toasts } from '@/ui/toast';
import { SaveFormatDialog } from '@/formats/SaveFormatDialog';
import { Home } from '@/screens/home/Home';
import { Projects } from '@/screens/projects/Projects';
import { ProjectScreen } from '@/screens/project/ProjectScreen';
import { Share } from '@/screens/share/Share';

// the Library is the heaviest screen (a whole canvas): it loads when it is opened, not with the app.
// It stays out of the left menu and search; AVA's "/" menu opens it.
const Library = lazy(() => import('@/screens/library/Library').then((m) => ({ default: m.Library })));

/* v2: the Claude page is put away for now; its old links land on Home. */
const RETIRED = (path: string) => path === '/claude' || path.startsWith('/claude/');

export function App() {
  const s = useAppState();
  const { path } = useLocation();

  // theme
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
  }, [s.theme]);

  // generations left running finish after a reload
  useEffect(() => { resumeGenerations(); }, []);

  // global keys: ⌘\ sidebar, ⌘J AVA
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === '\\') { e.preventDefault(); actions.setSidebarCollapsed(!getState().sidebarCollapsed); }
      if (mod && (e.key === 'j' || e.key === 'J')) { e.preventDefault(); if (getState().viewer.role !== 'guest') actions.avaToggle(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  useEffect(() => {
    // on a phone AVA is a full-screen sheet: moving to another place puts it away
    if (window.matchMedia('(max-width: 760px)').matches && getState().avaOpen) actions.avaToggle(false);
  }, [path]);

  // guests only ever see review links
  const share = match('/share/:sid', path) ?? match('/share/:sid/:tl', path);
  if (s.viewer.role === 'guest' && !share) {
    queueMicrotask(() => navigate(routes.share('gl-money-lesson'), { replace: true }));
  } else if (RETIRED(path)) {
    queueMicrotask(() => navigate(routes.home(), { replace: true }));
  }

  let screen: React.ReactElement;
  let m: Record<string, string> | null;
  const isProject = path.startsWith('/p/');
  if (share) screen = <Share shareId={share.sid} timelineId={share.tl} />;
  else if (path === '/' || RETIRED(path)) screen = <Home />;
  else if (path === '/projects') screen = <Projects />;
  else if (path === '/library') screen = <Library />;
  else if ((m = match('/library/item/:id', path))) screen = <Library itemId={m.id} />;
  else if ((m = match('/library/:lib/item/:id', path))) screen = <Library libraryId={m.lib} itemId={m.id} />;
  else if ((m = match('/library/:x', path))) screen = (LIBRARY_KINDS as string[]).includes(m.x) ? <Library kind={m.x as LibraryKind} /> : <Library libraryId={m.x} />;
  else if ((m = match('/p/:id', path))) screen = <ProjectScreen id={m.id} view="video" />;
  else if ((m = match('/p/:id/canvas', path))) screen = <ProjectScreen id={m.id} view="canvas" />;
  else if ((m = match('/p/:id/playground', path))) screen = <ProjectScreen id={m.id} view="playground" />;
  else if ((m = match('/p/:id/present', path))) screen = <ProjectScreen id={m.id} view="present" />;
  else screen = <NotFound />;

  // inside a project (Editor, Canvas, Playground, Present) and on review links the work takes the whole width:
  // no left menu, no tab bar. The project header carries the way back.
  const bare = !!share || isProject;
  const rail = s.sidebarCollapsed;
  // one right-hand panel: AVA in the studio's Editor; comments for clients (their project page behaves like Preview)
  const avaOn = s.avaOpen && s.viewer.role !== 'guest' && !share && !(isProject && s.viewer.role === 'client');
  // phones: the tab bar is for moving between places
  const tabbar = !bare;

  return (
    <>
      <div className={`app${bare ? ' bare' : rail ? ' collapsed' : ''}${isProject && !share ? ' in-prj' : ''}${avaOn ? ' ava-on' : ''}${tabbar ? ' has-tabbar' : ''}`}>
        {!bare ? <Sidebar rail={rail} /> : null}
        <main className="main" id="main"><Suspense fallback={null}>{screen}</Suspense></main>
        {avaOn ? <AvaPanel /> : null}
      </div>
      {tabbar ? <TabBar /> : null}
      <CommandK />
      <SaveFormatDialog />
      <Toasts />
    </>
  );
}

function NotFound() {
  return (
    <div className="page"><div className="page-in"><div className="empty"><b>Nothing here.</b><span>That link doesn’t go anywhere.</span><button className="btn" onClick={() => navigate('/')}>Go home</button></div></div></div>
  );
}
