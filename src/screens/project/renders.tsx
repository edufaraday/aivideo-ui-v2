/* Renders: what a project has made.

   A render is one version of one timeline, frozen. Every render belongs to its project, whichever timeline it came
   from, and keeps the notes and drawings people left on it: a newer render never takes them away.

   - RenderHistory: the button in the project's bar. One list of every render of the project, newest first, each
     with the timeline it came from (a colour and a name), its number, who made it and what was said about it.
   - RenderViewer: opens one render over whatever is on screen, with its notes beside it. It is the same player and
     the same notes everywhere: from the history, from the Editor, from a folder of the Library. The address
     carries ?render=, so a render can be linked. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, fmtAgoLong, fmtTime, sel, useAppState } from '@/data/store';
import type { Project, State, Timeline, Version } from '@/data/types';
import { navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { VideoView } from './video/VideoView';
import './renders.css';

export const openRender = (id: string, note?: string) => setQuery({ render: id, note: note ?? null, t: null, v: null, compare: null }, { push: true });
export const closeRender = () => setQuery({ render: null, note: null, t: null, v: null, compare: null });

/** one colour per timeline, in the order the project holds them: the same in the history and in the viewer */
const HUES = ['var(--pink-2)', 'var(--claude)', 'var(--yellow)', '#7fd1b9', '#f2a66b', '#b9a3ff', '#9ec5ff', '#d7d7d7'];
export const hueOf = (tls: Timeline[], id: string) => HUES[Math.max(0, tls.findIndex((t) => t.id === id)) % HUES.length];

const openNotes = (s: State, v: Version) => s.notes.filter((n) => n.versionId === v.id && (n.status === 'open' || n.status === 'claude')).length;
const allNotes = (s: State, v: Version) => s.notes.filter((n) => n.versionId === v.id).length;
/** what a render is to the people outside the studio */
function standing(tl: Timeline | undefined, v: Version): string | null {
  if (!tl) return null;
  if (tl.approvedVersionId === v.id) return 'Approved';
  if (tl.changesVersionId === v.id) return 'Changes asked';
  if (tl.reviewVersionId === v.id) return 'In review';
  return null;
}

/** The project's renders, in one place. */
export function RenderHistory({ project: p }: { project: Project }) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState<string | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const tls = sel.timelines(s, p.id);
  const all = useMemo(() => s.versions.filter((v) => v.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [s.versions, p.id]);
  const list = only ? all.filter((v) => v.timelineId === only) : all;
  const waiting = all.reduce((n, v) => n + openNotes(s, v), 0);
  const { query } = useLocation();
  const showing = query.get('render');
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { const t = e.target as HTMLElement; if (root.current?.contains(t) || t.closest?.('.menu')) return; setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu')) setOpen(false); };
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [open]);
  if (!all.length) return null;
  const used = tls.filter((t) => all.some((v) => v.timelineId === t.id));
  return (
    <div className="rh" ref={root}>
      <button type="button" className="ptb-ver rh-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Every render of this project">
        <Icon name="render" size={15} />Renders<span className="rh-n">{all.length}</span>
        {waiting ? <i className="rh-dot" aria-label={`${waiting} open comments`} /> : null}
      </button>
      {open ? (
        <div className="rh-pop" role="dialog" aria-label="Render history">
          <header className="rh-h">
            <div>
              <b>Render history</b>
              <span>{all.length} {all.length === 1 ? 'render' : 'renders'}{used.length > 1 ? ` from ${used.length} timelines` : ''}. Each keeps its own comments.</span>
            </div>
            {used.length > 1 ? (
              <Menu
                align="end" width={240}
                trigger={(t) => <button type="button" className="rh-filter" {...t}>{only ? <i className="rh-hue" style={{ background: hueOf(tls, only) }} /> : null}<span className="ellipsis">{only ? sel.timeline(s, only)?.name : 'All timelines'}</span><Icon name="chevronDown" size={13} /></button>}
                items={[
                  { label: 'All timelines', checked: !only, onSelect: () => setOnly(null) },
                  'sep',
                  ...used.map((t) => ({ label: t.name, hint: String(all.filter((v) => v.timelineId === t.id).length), checked: only === t.id, onSelect: () => setOnly(t.id) })),
                ]}
              />
            ) : null}
          </header>
          <ol className="rh-list">
            {list.map((v) => {
              const tl = tls.find((t) => t.id === v.timelineId);
              const o = openNotes(s, v), n = allNotes(s, v);
              const st = standing(tl, v);
              const newest = sel.latest(s, p.id, v.timelineId)?.id === v.id;
              return (
                <li key={v.id}>
                  <button type="button" className={`rh-row${showing === v.id ? ' is-on' : ''}`} onClick={() => { setOpen(false); openRender(v.id); }}>
                    <span className="rh-pic" style={{ aspectRatio: (tl?.aspect ?? p.aspect).replace(':', ' / ') }}>{v.poster ? <img src={v.poster} alt="" /> : <Icon name="film" size={16} />}</span>
                    <span className="rh-b">
                      <span className="rh-t"><i className="rh-hue" style={{ background: hueOf(tls, v.timelineId) }} /><span className="ellipsis">{tl?.name ?? 'Timeline'}</span><b>v{v.n}</b>{newest ? <em>Latest</em> : null}{st ? <em className="is-st">{st}</em> : null}</span>
                      <span className="rh-c ellipsis">{sel.versionChanges(s, v)[0]?.text ?? 'Rendered.'}</span>
                      <span className="rh-m">{fmtAgoLong(v.createdAt)} · {v.by === 'claude' ? 'Claude' : v.by === 'ava' ? 'AVA' : sel.person(s, v.by).short} · {fmtTime(v.duration)}</span>
                    </span>
                    <span className={`rh-notes${o ? ' is-open' : ''}`} title={n ? `${n} ${n === 1 ? 'comment' : 'comments'}${o ? `, ${o} open` : ''}` : 'No comments'}>
                      {n ? <><Icon name="note" size={14} />{o || n}</> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

/** One render, over whatever is on screen: the player, and beside it the notes that belong to this render. */
export function RenderViewer() {
  const s = useAppState();
  const { query, path } = useLocation();
  const id = query.get('render');
  const v = id ? sel.version(s, id) : undefined;
  const p = v ? sel.project(s, v.projectId) : undefined;
  // a render that is gone (its timeline was deleted) closes quietly
  useEffect(() => { if (id && (!v || !p)) closeRender(); }, [id, v, p]);
  useEffect(() => {
    if (!v) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, [contenteditable="true"]') || document.querySelector('.menu, .dialog, .vv-stage.typing, .vv-frame.drawing')) return;
      closeRender();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [v?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v || !p) return null;
  const tls = sel.timelines(s, p.id);
  const tl = tls.find((t) => t.id === v.timelineId);
  const siblings = sel.versions(s, p.id, v.timelineId);
  const all = s.versions.filter((x) => x.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const i = all.findIndex((x) => x.id === v.id);
  const inProject = path.startsWith(`/p/${p.id}`);
  const kept = s.library.filter((x) => x.renderId === v.id);
  const folders = s.libraries.filter((l) => (l.ownerId ? l.ownerId === s.viewer.personId : true) && l.workspaceId === p.workspaceId);
  const studio = s.viewer.role === 'studio';
  const cmp = Number(query.get('compare'));
  return (
    <div className="rv" role="dialog" aria-modal="true" aria-label={`${p.title}, ${tl?.name ?? ''} v${v.n}`}>
      <div className="rv-scrim" onClick={closeRender} />
      <div className="rv-sheet">
        <header className="rv-h">
          <div className="rv-id">
            <i className="rh-hue" style={{ background: hueOf(tls, v.timelineId) }} />
            <div className="rv-names">
              <b className="ellipsis">{tl?.name ?? 'Timeline'} <span>v{v.n}</span>{sel.latest(s, p.id, v.timelineId)?.id === v.id ? null : <em>of {siblings.length}</em>}</b>
              <span className="ellipsis">
                {inProject ? null : <><button type="button" className="rv-link" onClick={() => navigate(routes.project(p.id, { tl: tls[0]?.id === v.timelineId ? undefined : v.timelineId }))}>{p.title}</button> · </>}
                Rendered {fmtAgoLong(v.createdAt)} by {v.by === 'claude' ? 'Claude' : v.by === 'ava' ? 'AVA' : sel.person(s, v.by).short}
              </span>
            </div>
          </div>
          <div className="rv-acts">
            {siblings.length > 1 ? (
              <Menu
                align="end" width={260}
                trigger={(t) => <button type="button" className="btn ghost sm" {...t}><Icon name="compare" />{cmp ? `With v${cmp}` : 'Compare'}</button>}
                items={[
                  ...(cmp ? [{ label: 'Stop comparing', onSelect: () => setQuery({ compare: null }) }, 'sep' as const] : []),
                  { header: `Other renders of ${tl?.name ?? 'this timeline'}` },
                  ...[...siblings].reverse().filter((x) => x.id !== v.id).map((x) => ({ label: `v${x.n}`, hint: fmtAgoLong(x.createdAt), checked: cmp === x.n, onSelect: () => setQuery({ compare: x.n }) })),
                ]}
              />
            ) : null}
            {studio ? (
              <Menu
                align="end" width={280}
                trigger={(t) => <button type="button" className="btn ghost sm" {...t}><Icon name="library" />{kept.length ? `In the Library` : 'Add to Library'}</button>}
                items={[
                  { header: kept.length ? 'This render is kept in' : 'Keep this render in a folder' },
                  ...folders.map((l) => {
                    const has = kept.some((x) => x.libraryId === l.id);
                    return { label: l.name, hint: l.ownerId ? 'Personal' : 'Team', checked: has, onSelect: () => { if (has) return; actions.addRendersToLibrary(l.id, [v.id]); toast(`Added to ${l.name}`, { action: { label: 'Open', run: () => navigate(routes.library(l.id)) } }); } };
                  }),
                ]}
              />
            ) : null}
            {v.src ? <a className="btn ghost sm" href={v.src} download={`${p.title} ${tl?.name ?? ''} v${v.n}.mp4`.replace(/\s+/g, ' ')}><Icon name="download" />Download</a> : null}
            <i className="rv-sep" aria-hidden="true" />
            <button type="button" className="ib" onClick={() => all[i + 1] && openSwap(all[i + 1].id)} disabled={!all[i + 1]} aria-label="Older render" title="Older render"><Icon name="chevronLeft" /></button>
            <button type="button" className="ib" onClick={() => all[i - 1] && openSwap(all[i - 1].id)} disabled={!all[i - 1]} aria-label="Newer render" title="Newer render"><Icon name="chevronRight" /></button>
            <button type="button" className="ib" onClick={closeRender} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
          </div>
        </header>
        <div className="rv-body">
          <VideoView key={v.id} project={p} mode="app" viewer={v.id} />
        </div>
      </div>
    </div>
  );
}
/** step to the next render without stacking the browser's history */
const openSwap = (id: string) => setQuery({ render: id, note: null, t: null, compare: null });
