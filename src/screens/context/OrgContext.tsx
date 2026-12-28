/* Memory as a page of its own: the organization's, reached from the account menu, a link or a word to AVA.
   The same surface as a project's or a folder's, with the whole page to itself. Going into a folder or a project
   from here stays here: the path grows and the way back is the name before it. */
import { useEffect, useMemo, useState } from 'react';
import { sel, useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { INTEGRATIONS } from '@/data/integrations';
import { AREAS, type AreaId } from '@/data/memory';
import { navigate, routes, useLocation } from '@/app/router';
import { Memory, type MemoryView } from './Memory';
import { chain, sameLevel, type Level } from './model';

export function OrgContext() {
  const s = useAppState();
  const { query, href } = useLocation();
  /* a link can land on a level, on one of its areas, on a narrowed list, on the sources or on one connection */
  const from = useMemo(() => {
    const at = query.get('in');
    const lvl: Level = at && sel.folder(s, at) ? { kind: 'folder', id: at } : at && sel.project(s, at) ? { kind: 'project', id: at } : { kind: 'org' };
    const view = query.get('view') ?? query.get('tab');
    const int = query.get('at');
    const id = int && INTEGRATIONS.some((i) => i.id === int) ? (int as IntegrationId) : undefined;
    const area = query.get('area');
    const a = AREAS.some((x) => x.id === area) ? (area as AreaId) : undefined;
    const days = Number(query.get('days'));
    let start: MemoryView | undefined;
    if (id) start = { k: 'integrations', int: id };
    else if (view === 'sources' || view === 'integrations') start = { k: 'integrations' };
    else if (view === 'files' || view === 'rules' || view === 'work' || view === 'references' || view === 'history') start = { k: view };
    else if (view === 'list' || view === 'knowledge' || a || query.get('q') || query.get('from') || query.get('who') || query.get('written') || days) {
      start = { k: 'list', area: a, q: query.get('q') ?? undefined, from: query.get('from') ?? undefined, who: query.get('who') ?? undefined, days: days > 0 ? days : undefined, doc: query.get('doc') ?? undefined, written: query.get('written') === 'true' || undefined };
    }
    return { lvl, start };
  }, [href]); // eslint-disable-line react-hooks/exhaustive-deps
  /* the level is part of the address, so Back returns to the level before; `home` is the deepest one visited,
     which keeps the whole path on screen on the way back up */
  const level = from.lvl;
  const [home, setHome] = useState<Level>(from.lvl);
  useEffect(() => { if (!chain(s, home).some((x) => sameLevel(x, level))) setHome(level); }, [href]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (l: Level) => navigate(routes.context(l.kind === 'org' ? undefined : l.id));
  const shown = chain(s, home).some((x) => sameLevel(x, level)) ? home : level;
  return (
    <main className="mem-page" aria-label="Memory">
      <Memory key={href} page home={shown} level={level} onLevel={go} start={from.start} />
    </main>
  );
}
