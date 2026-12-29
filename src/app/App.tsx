import type React from 'react';
import { Suspense, lazy, useEffect, type CSSProperties } from 'react';
import { actions, FrozenState, getState, LIBRARY_KINDS, resumeGenerations, useAppState } from '@/data/store';
import type { LibraryKind } from '@/data/types';
import { FrozenLocation, match, navigate, routes, useLocation } from './router';
import { TopBar } from '@/shell/TopBar';
import { Sidebar } from '@/shell/Sidebar';
import { isPhone, side, useSide } from '@/shell/side';
import { AvaFloat, AvaSide } from '@/shell/SidePanel';
import { TalkScreen } from '@/screens/talk/Talk';
import { BoardScreen, TasksHome } from '@/screens/tasks/Tasks';
import { CommandK } from '@/shell/CommandK';
import { RenderViewer } from '@/screens/project/renders';
import { TabBar } from '@/shell/TabBar';
import { AvaPanel } from '@/ava/AvaPanel';
import { Toasts } from '@/ui/toast';
import { KeepHost } from '@/screens/library/Keep';
import { AdsReview } from '@/ads/Review';
import { SaveFormatDialog } from '@/formats/SaveFormatDialog';
import { Home } from '@/screens/home/Home';
import { Projects } from '@/screens/projects/Projects';
import { OrgContext } from '@/screens/context/OrgContext';
import { Notifications } from '@/screens/notifications/Notifications';
import { ProjectScreen } from '@/screens/project/ProjectScreen';
import { Share } from '@/screens/share/Share';
import { useFlow } from '@/flow/flow';

// the Library is the heaviest screen: it loads when it is opened, not with the app.
const LibraryFront = lazy(() => import('@/screens/library/Front').then((m) => ({ default: m.LibraryFront })));
const LibraryFolder = lazy(() => import('@/screens/library/Folder').then((m) => ({ default: m.LibraryFolder })));
const LibraryItemLink = lazy(() => import('@/screens/library/Folder').then((m) => ({ default: m.LibraryItemLink })));
const LibraryBrowser = lazy(() => import('@/screens/library/Browser').then((m) => ({ default: m.LibraryBrowser })));

/* v2: the Claude page is put away for now; its old links land on Home. */
const RETIRED = (path: string) => path === '/claude' || path.startsWith('/claude/');

export function App() {
  const s = useAppState();
  const { path } = useLocation();
  const flow = useFlow();
  const st = useSide();

  // one appearance for now: dark
  useEffect(() => { document.documentElement.dataset.theme = 'dark'; }, []);

  // generations left running finish after a reload
  useEffect(() => { resumeGenerations(); }, []);

  // global key: ⌘J is the chat. In a project it is the panel on the right; on a phone, a sheet over any screen.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || (e.key !== 'j' && e.key !== 'J')) return;
      e.preventDefault();
      if (getState().viewer.role === 'guest') return;
      const at = window.location.pathname;
      if (/\/share\//.test(at)) return;
      if (isPhone()) actions.avaToggle();
      else if (/\/p\/[^/]+/.test(at)) side.toggle();
      // Home's field and a conversation's own page are AVA already: the caret goes there
      else if (document.querySelector('.hm-page, .talk')) document.querySelector<HTMLTextAreaElement>('.hm-page textarea, .talk textarea')?.focus();
      else side.toggleFree();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  useEffect(() => {
    // on a phone the chat is a full-screen sheet: moving to another place puts it away
    if (window.matchMedia('(max-width: 760px)').matches && getState().avaOpen) actions.avaToggle(false);
  }, [path]);

  // guests only ever see review links
  const share = match('/share/:sid', path) ?? match('/share/:sid/:tl', path) ?? match('/share/:sid/:tl/:ver', path);
  if (s.viewer.role === 'guest' && !share) {
    queueMicrotask(() => navigate(routes.share('gl-money-lesson'), { replace: true }));
  } else if (RETIRED(path)) {
    queueMicrotask(() => navigate(routes.home(), { replace: true }));
  }
  // the Playground is gone: its prompt box lives in the Media Panel, and what it makes lands on the Canvas
  const oldPlayground = match('/p/:id/playground', path);
  if (oldPlayground) queueMicrotask(() => navigate(routes.canvas(oldPlayground.id), { replace: true }));

  let screen: React.ReactElement;
  let m: Record<string, string> | null;
  const isProject = path.startsWith('/p/');
  if (share) screen = <Share shareId={share.sid} timelineId={share.tl} draft={share.ver} />;
  else if (path === '/' || RETIRED(path)) screen = <Home />;
  else if (path === '/projects') screen = <Projects />;
  else if ((m = match('/c/:id', path))) screen = <TalkScreen key={m.id === 'new' ? 'new' : 'talk'} id={m.id} />;
  else if (path === '/memory' || path === '/context') screen = <OrgContext />;
  else if (path === '/notifications') screen = <Notifications />;
  else if (path === '/tasks') screen = <TasksHome />;
  else if ((m = match('/tasks/:id', path))) screen = <BoardScreen id={m.id} />;
  else if (path === '/library' || path === '/library/canvas') screen = <LibraryFront />;
  else if (path === '/library/shelf') screen = <LibraryFront shelf />;
  else if (path === '/library/files') screen = <LibraryBrowser />;
  else if ((m = match('/library/item/:id', path))) screen = <LibraryItemLink id={m.id} />;
  else if ((m = match('/library/:lib/item/:id', path))) screen = <LibraryFolder libraryId={m.lib} itemId={m.id} />;
  else if ((m = match('/library/:x', path))) screen = m.x === 'file' || (LIBRARY_KINDS as string[]).includes(m.x) ? <LibraryFront kind={m.x as LibraryKind} /> : <LibraryFolder libraryId={m.x} />;
  else if ((m = match('/p/:id', path))) screen = <ProjectScreen id={m.id} view="video" />;
  else if ((m = match('/p/:id/doc', path))) screen = <ProjectScreen id={m.id} view="doc" />;
  else if ((m = match('/p/:id/canvas', path))) screen = <ProjectScreen id={m.id} view="canvas" />;
  else if ((m = match('/p/:id/present', path))) screen = <ProjectScreen id={m.id} view="present" />;
  else screen = <NotFound />;

  // inside a project (Doc, Canvas, Editor, Present) and on review links the phone has no strip of ours and no
  // tab bar: the project's own strip carries the way back.
  const bare = !!share || isProject;
  const guest = s.viewer.role === 'guest';
  // the left navigation: beside Home, Projects and the Library; over the work inside a project (Sidebar.tsx)
  const nav = !share && !guest;
  const docked = nav && !isProject && !s.sidebarCollapsed;
  // phones: the tab bar is for moving between places, and the chat is a sheet
  const tabbar = !bare;
  const sheet = !guest && !share && s.avaOpen;
  // AVA beside the pages that are not a project. Home's field and a conversation's own page are AVA already.
  const freeHost = nav && !isProject && path !== '/' && !path.startsWith('/c/') && path !== '/memory' && path !== '/context';
  const avaDocked = freeHost && st.free;

  /* The Flow (src/flow, MOTION.md): from Enter on the dashboard until the project has settled, the dashboard stays
     mounted (the same Sidebar and Home instances, frozen on the address and state they had) as the outgoing layer,
     lifted out of the grid by flow.css, while the project is laid out by the grid exactly as it will be afterwards.
     The keys keep each <main> the same element across that switch, so settling moves and remounts nothing. */
  const flowOn = flow.phase === 'letgo' || flow.phase === 'assemble';
  const out = flowOn ? flow.out : null;
  const inProject = isProject && !share;
  const layered = !!out && flow.layered && inProject;
  const flowVars = layered && out ? ({ '--flow-sb-w': `${out.sbW}px`, '--flow-out-x': `${out.mainX}px`, '--flow-out-w': `${out.mainW}px` } as CSSProperties) : undefined;

  return (
    <>
      <div
        className={`app${bare ? ' bare' : ''}${inProject ? ' in-prj' : ''}${docked ? ' nav-docked' : ''}${avaDocked ? ' ava-docked' : ''}${tabbar ? ' has-tabbar' : ''}${flowOn ? ' flow-on' : ''}${layered ? ' flow-layered' : ''}`}
        style={flowVars}
      >
        <FrozenLocation.Provider value={out ? out.loc : null}>
          <FrozenState.Provider value={out ? out.state : null}>
            {nav ? <Sidebar key="nav" /> : null}
            {!bare || layered ? <TopBar key="top" /> : null}
            {layered ? (
              <main key="page" className="main" data-flow-layer="out" aria-hidden="true"><Suspense fallback={null}><Home /></Suspense></main>
            ) : !inProject ? (
              <main key="page" className="main" id="main"><Suspense fallback={null}>{screen}</Suspense></main>
            ) : null}
          </FrozenState.Provider>
        </FrozenLocation.Provider>
        {inProject ? <main key="prj" className="main" id="main"><Suspense fallback={null}>{screen}</Suspense></main> : null}
        {freeHost && !flowOn ? <><AvaSide key="ava-side" /><AvaFloat key="ava-float" /></> : null}
        {sheet ? <AvaPanel key="ava" /> : null}
      </div>
      {tabbar || layered ? <TabBar /> : null}
      <RenderViewer />
      <CommandK />
      <SaveFormatDialog />
      <KeepHost />
      <AdsReview />
      <Toasts />
    </>
  );
}

function NotFound() {
  return (
    <div className="page"><div className="page-in"><div className="empty"><b>Nothing here.</b><span>That link doesn’t go anywhere.</span><button className="btn" onClick={() => navigate('/')}>Go home</button></div></div></div>
  );
}
