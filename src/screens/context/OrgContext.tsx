/* The organization's context: a page of its own, reached from the account menu.
   The same window as a project's or a folder's, with the whole page to itself. Going into a folder or a project
   from here stays here: the scope grows a shell and the way back is the shell around it. */
import { useMemo, useState } from 'react';
import { sel, useAppState } from '@/data/store';
import { navigate, routes, useLocation } from '@/app/router';
import { Brain, type Tab } from './Brain';

const TABS_OK = ['overview', 'rules', 'memory', 'sources', 'integrations'];
import { chain, sameLevel, type Level } from './model';

export function OrgContext() {
  const s = useAppState();
  const [home, setHome] = useState<Level>({ kind: 'org' });
  const [level, setLevel] = useState<Level>({ kind: 'org' });
  const go = (l: Level) => { if (!chain(s, home).some((x) => sameLevel(x, l))) setHome(l); setLevel(l); };
  /* a link can land on a tab, and on one thing in it (AVA's "Connect Meta Ads") */
  const { query, href } = useLocation();
  const start = useMemo(() => {
    const tab = query.get('tab');
    return tab && TABS_OK.includes(tab) ? { tab: tab as Tab, at: query.get('at') ?? undefined } : undefined;
  }, [href]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className="bn-page" aria-label="Organization context">
      <Brain
        page home={home} level={level} onLevel={go} start={start}
        onLeave={(to) => navigate(to)}
        onOpenRender={(versionId, noteId) => { const v = sel.version(s, versionId); if (v) navigate(`${routes.project(v.projectId)}?render=${v.id}${noteId ? `&note=${noteId}` : ''}`); }}
      />
    </main>
  );
}
