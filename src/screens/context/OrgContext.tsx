/* The organization's context: a page of its own, reached from the account menu.
   The same surface as a project's or a folder's, with the whole page to itself. Going into a folder or a project
   from here stays here: the crumb grows and the way back is the name before it. */
import { useMemo, useState } from 'react';
import { useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { INTEGRATIONS } from '@/data/integrations';
import { useLocation } from '@/app/router';
import { Brain } from './Brain';
import { chain, sameLevel, type Level } from './model';

export function OrgContext() {
  const s = useAppState();
  const [home, setHome] = useState<Level>({ kind: 'org' });
  const [level, setLevel] = useState<Level>({ kind: 'org' });
  const go = (l: Level) => { if (!chain(s, home).some((x) => sameLevel(x, l))) setHome(l); setLevel(l); };
  /* a link can land on the integrations, and on one of them (AVA's "Connect Meta Ads") */
  const { query, href } = useLocation();
  const start = useMemo(() => {
    if (query.get('tab') !== 'integrations') return undefined;
    const at = query.get('at');
    return { ints: at && INTEGRATIONS.some((i) => i.id === at) ? (at as IntegrationId) : (true as const) };
  }, [href]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className="bn-page" aria-label="Organization context">
      <Brain page home={home} level={level} onLevel={go} start={start} />
    </main>
  );
}
