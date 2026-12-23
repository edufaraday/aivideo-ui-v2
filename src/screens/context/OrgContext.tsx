/* The organization's context: a page of its own, reached from the account menu.
   The same surface as a project's or a folder's, with the whole page to itself. Going into a folder or a project
   from here stays here: the crumb grows and the way back is the name before it. */
import { useMemo, useState } from 'react';
import { useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { INTEGRATIONS } from '@/data/integrations';
import { useLocation } from '@/app/router';
import { Brain, type BrainTab } from './Brain';
import { chain, sameLevel, type Level } from './model';

export function OrgContext() {
  const s = useAppState();
  const [home, setHome] = useState<Level>({ kind: 'org' });
  const [level, setLevel] = useState<Level>({ kind: 'org' });
  const go = (l: Level) => { if (!chain(s, home).some((x) => sameLevel(x, l))) setHome(l); setLevel(l); };
  /* a link can land on the integrations, and on one of them (AVA's "Connect Meta Ads") */
  const { query, href } = useLocation();
  const start = useMemo(() => {
    const tab = query.get('tab');
    const at = query.get('at');
    const int = at && INTEGRATIONS.some((i) => i.id === at) ? (at as IntegrationId) : undefined;
    if (tab === 'integrations' || tab === 'sources') return { tab: 'sources' as const, int };
    if (tab === 'history' || tab === 'knowledge') return { tab: tab as BrainTab };
    return int ? { int } : undefined;
  }, [href]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className="bn-page" aria-label="Organization context">
      <Brain key={href} page home={home} level={level} onLevel={go} start={start} />
    </main>
  );
}
