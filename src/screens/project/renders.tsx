/* Renders: what a project has made.

   A render is one version of one timeline, frozen. Every render belongs to its project, whichever timeline it came
   from, and keeps the notes and drawings people left on it: a newer render never takes them away.

   Nobody renders by hand. A render is made when the cut leaves the Editor (it is downloaded, or its link is
   copied), and AVA makes one when asked: `cutAsRender` asks the Editor for the cut on screen as a render.

   - RenderMenu: at the foot of the Editor, always, so the bar has its right end: the word Renders and how many the
     project has. It opens the renders of the timeline on screen, newest first, and with one word the renders of
     the whole project. With none it looks switched off, and a press says that there are none yet.
   - RendersDialog: the same list for the whole project, from the project's menu (the Doc and the Canvas have no
     timeline under them).
   - RenderViewer: opens one render over whatever is on screen, with its notes beside it. It is the same player and
     the same notes everywhere: from the list, from the Editor, from a folder of the Library. The address
     carries ?render=, so a render can be linked. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { actions, fmtAgo, fmtAgoLong, sel, useAppState } from '@/data/store';
import type { Project, State, Timeline, Version } from '@/data/types';
import { navigate, routes, setQuery, useLocation } from '@/app/router';
import { TkIcon } from './video/icons';
import { Icon } from '@/ui/Icon';
import { Dialog, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { arOf, arStyle, RenderPic } from './media/frame';
import { VideoView } from './video/VideoView';
import './renders.css';

export const openRender = (id: string, note?: string) => setQuery({ render: id, note: note ?? null, t: null, v: null, compare: null }, { push: true });
export const closeRender = () => setQuery({ render: null, note: null, t: null, v: null, compare: null });

/* ---------- the cut on screen, as a render ---------- */

export interface CutState {
  /** the Editor is open on a timeline that has something on it */
  can: boolean;
  /** a render is being made */
  busy: boolean;
  /** the timeline has changed since its last render, or was never rendered */
  ahead: boolean;
  timelineId?: string;
  /** the number the next render of this timeline takes */
  next?: number;
}
const NO_CUT: CutState = { can: false, busy: false, ahead: false };
let cut: CutState = NO_CUT;
const cutSubs = new Set<() => void>();
export function setCut(next: Partial<CutState> | null) {
  const to = next ? { ...cut, ...next } : NO_CUT;
  if ((Object.keys(to) as (keyof CutState)[]).every((k) => to[k] === cut[k]) && Object.keys(to).length === Object.keys(cut).length) return;
  cut = to;
  cutSubs.forEach((f) => f());
}
export const useCut = (): CutState => useSyncExternalStore((f) => { cutSubs.add(f); return () => { cutSubs.delete(f); }; }, () => cut);

const CUT_ASKED = 'aivideo:cut-as-render';
type CutAsk = (v: Version | undefined) => void;
/** The cut on screen as a render: the timeline's newest, made now when the cut has changed since. */
export function cutAsRender(): Promise<Version | undefined> {
  return new Promise((resolve) => {
    const taken = !window.dispatchEvent(new CustomEvent<CutAsk>(CUT_ASKED, { detail: resolve, cancelable: true }));
    if (!taken) resolve(undefined);
  });
}
/** the Editor answers */
export function onCutAsked(answer: (then: CutAsk) => void): () => void {
  const on = (e: Event) => { e.preventDefault(); answer((e as CustomEvent<CutAsk>).detail); };
  window.addEventListener(CUT_ASKED, on);
  return () => window.removeEventListener(CUT_ASKED, on);
}

export const renderName = (s: State, v: Version) => {
  const tls = sel.timelines(s, v.projectId);
  return `${tls.length > 1 ? `${sel.timeline(s, v.timelineId)?.name ?? ''} · ` : ''}v${v.n}`;
};
/** hand a render's file to the browser */
export function downloadRender(s: State, v: Version) {
  const p = sel.project(s, v.projectId);
  if (!v.src || !p) return;
  const a = document.createElement('a');
  a.href = v.src;
  a.download = `${p.title} ${renderName(s, v).replace(' · ', ' ')}.mp4`.replace(/\s+/g, ' ');
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast(`Downloading ${renderName(s, v)}`);
}

/** the project's menu asks for the list of every render */
export const OPEN_RENDERS = 'aivideo:renders';
export const openRenders = () => window.dispatchEvent(new Event(OPEN_RENDERS));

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
const rendersOf = (s: State, projectId: string) => s.versions.filter((v) => v.projectId === projectId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** Renders, newest first. A row is the render: its picture, its number, what it changed, when, and what was said
    on it. A click opens it; the arrow takes the file. */
function RenderList({ project: p, list, named, onPick }: { project: Project; list: Version[]; /** rows say which timeline they are of */ named: boolean; onPick: () => void }) {
  const s = useAppState();
  const { query } = useLocation();
  const showing = query.get('render');
  const tls = sel.timelines(s, p.id);
  return (
    <ol className="rh-list">
      {list.map((v) => {
        const tl = tls.find((t) => t.id === v.timelineId);
        const o = openNotes(s, v), n = allNotes(s, v);
        const st = standing(tl, v);
        const what = sel.versionChanges(s, v)[0]?.text;
        const name = `${named ? `${tl?.name ?? 'Timeline'} ` : ''}v${v.n}`;
        return (
          <li key={v.id} className={`rh-row${showing === v.id ? ' is-on' : ''}`} data-id={v.id}>
            <button type="button" className="rh-open" onClick={() => { onPick(); openRender(v.id); }} aria-label={`Open ${name}`}>
              <span className="rh-pic" style={arStyle(arOf(v.aspect ?? tl?.aspect ?? p.aspect))}>{v.poster ? <RenderPic v={v} aspect={v.aspect ?? tl?.aspect ?? p.aspect} /> : <Icon name="film" size={16} />}</span>
              <span className="rh-b">
                <span className="rh-t">{named ? <span className="ellipsis">{tl?.name ?? 'Timeline'}</span> : null}<b>v{v.n}</b>{st ? <em>{st}</em> : null}</span>
                {what ? <span className="rh-c ellipsis">{what}</span> : null}
              </span>
              <span className="rh-m">
                {n ? <span className={`rh-notes${o ? ' is-open' : ''}`} title={`${n} ${n === 1 ? 'comment' : 'comments'}${o ? `, ${o} open` : ''}`}><Icon name="draw" size={13} />{o || n}</span> : null}
                <time dateTime={v.createdAt} title={fmtAgoLong(v.createdAt)}>{fmtAgo(v.createdAt)}</time>
              </span>
            </button>
            {v.src ? (
              <a className="ib sm rh-dl" href={v.src} download={`${p.title} ${tls.length > 1 ? `${tl?.name ?? ''} ` : ''}v${v.n}.mp4`.replace(/\s+/g, ' ')} aria-label={`Download ${name}`} title="Download"><Icon name="download" /></a>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** At the foot of the Editor, always: the word Renders and how many the project has. It opens the renders of this
    timeline, and of the whole project when there is more than one timeline. With none it looks switched off and
    still opens, to say so. */
export function RenderMenu({ project: p, timeline: tl, clean }: { project: Project; timeline: Timeline; /** the timeline is as its latest render shows it */ clean: boolean }) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const every = useMemo(() => rendersOf(s, p.id), [s.versions, p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = every.filter((v) => v.timelineId === tl.id);
  const latest = mine[0];
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { const t = e.target as HTMLElement; if (root.current?.contains(t) || t.closest?.('.menu')) return; setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu')) { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key, true); };
  }, [open]);
  useEffect(() => { setAll(false); }, [tl.id]);
  const none = !every.length;
  const others = every.length > mine.length;
  const says = none ? 'Renders. None yet' : `Renders. ${every.length}${latest ? `. This timeline is at v${latest.n}${clean ? ', as it is now' : ''}` : ''}`;
  return (
    <div className="rh" ref={root}>
      <button type="button" className={`ed-render rh-btn${none ? ' is-none' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={says} title="Renders">
        Renders{none ? null : <span className="rh-n">{every.length}</span>}
        <TkIcon name="caretUp" size={14} className="ed-tl-c" />
      </button>
      {open && none ? (
        <div className="rh-pop is-none" role="dialog" aria-label="Renders">
          <p className="rh-none"><b>No renders yet</b>Sharing or downloading this cut makes the first one.</p>
        </div>
      ) : open ? (
        <div className="rh-pop" role="dialog" aria-label="Renders">
          {others ? (
            <div className="rh-scope" role="group" aria-label="Which renders">
              <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>{tl.name}</button>
              <button type="button" aria-pressed={all} onClick={() => setAll(true)}>All<span>{every.length}</span></button>
            </div>
          ) : null}
          <RenderList project={p} list={all || !mine.length ? every : mine} named={all || !mine.length} onPick={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}

/** Every render of the project, in a window of its own: asked for from the project's menu. */
export function RendersDialog({ project: p }: { project: Project }) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN_RENDERS, on);
    return () => window.removeEventListener(OPEN_RENDERS, on);
  }, []);
  const every = rendersOf(s, p.id);
  const named = new Set(every.map((v) => v.timelineId)).size > 1;
  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Renders" width={520}>
      <div className="rh-dlg"><RenderList project={p} list={every} named={named} onPick={() => setOpen(false)} /></div>
    </Dialog>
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
            <div className="rv-names">
              <b className="ellipsis">{tl?.name ?? 'Timeline'} <span>v{v.n}</span>{sel.latest(s, p.id, v.timelineId)?.id === v.id ? null : <em>of {siblings.length}</em>}</b>
              <span className="ellipsis">
                {inProject ? null : <><button type="button" className="rv-link" onClick={() => navigate(routes.project(p.id, { tl: tls[0]?.id === v.timelineId ? undefined : v.timelineId }))}>{p.title}</button> · </>}
                {fmtAgoLong(v.createdAt)}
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
                  ...[...siblings].reverse().filter((x) => x.id !== v.id).map((x) => ({ label: `v${x.n}`, hint: fmtAgoLong(x.createdAt), checked: cmp === x.n, onSelect: () => setQuery({ compare: x.n }) })),
                ]}
              />
            ) : null}
            {studio ? (
              <Menu
                align="end" width={280}
                trigger={(t) => <button type="button" className="btn ghost sm" {...t}><Icon name="library" />{kept.length ? 'In Storage' : 'Add to Storage'}</button>}
                items={[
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
