/* Memory as a page of its own: the organization's, reached from the account menu, a link or a word to AVA.
   The same list as a project's or a folder's window, with the whole page to itself. */
import { useMemo } from 'react';
import { sel, useAppState } from '@/data/store';
import type { IntegrationId } from '@/data/types';
import { INTEGRATIONS } from '@/data/integrations';
import { AREAS, type AreaId } from '@/data/memory';
import { navigate, useLocation } from '@/app/router';
import { Memory, memoryHref, type MemoryView } from './Memory';
import type { Level } from './model';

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
    const q = query.get('q') ?? undefined;
    const who = query.get('who') ?? undefined;
    const origin = query.get('from') ?? undefined;
    const doc = query.get('doc') ?? undefined;
    const written = !!query.get('written');
    const narrowed = !!(a || q || who || origin || doc || days > 0);
    let start: MemoryView | undefined;
    if (id) start = { k: 'integrations', int: id };
    else if (view === 'sources' || view === 'integrations') start = { k: 'integrations' };
    else if (view === 'rules' || view === 'files' || view === 'references' || view === 'history') start = { k: view };
    else if (written && !narrowed) start = { k: 'rules' };
    else if (narrowed) start = { k: 'list', area: a, q, from: origin, who, days: days > 0 ? days : undefined, doc, written: written || undefined };
    else if (view === 'knowledge' || view === 'work' || view === 'list') start = { k: 'knowledge' };
    return { lvl, start };
  }, [href]); // eslint-disable-line react-hooks/exhaustive-deps
  /* the level and what is open are both part of the address, so Back in the browser is a way back too. Another
     level keeps the page that was open (a folder's rules after the organization's rules). */
  const level = from.lvl;
  const idOf = (l: Level) => (l.kind === 'org' ? undefined : l.id);
  const kept: MemoryView = from.start && from.start.k !== 'list' && !(from.start.k === 'integrations' && from.start.int) ? from.start : { k: 'front' };
  return (
    <main className="mem-page" aria-label="Memory">
      <Memory page home={level} level={level} onLevel={(l) => navigate(memoryHref(idOf(l), kept))} onView={(v) => navigate(memoryHref(idOf(level), v))} start={from.start} />
    </main>
  );
}
