/* A project is one place with three views of the same work, in the order the work happens:
   Doc (say what it is), Canvas (explore how it looks) and Editor (cut it: the project's timelines).
   The top bar is shared so the project always feels like one place. It holds what belongs to the whole project,
   whichever view is up: its render history (every render of every timeline, each with its own notes), its
   context (what the project has learned), Download and Share, and AVA, whose panel is on the right. */
import { SyncWithFolderDialog, syncedWith } from '@/screens/library/FromProject';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { actions, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { lastPlace, Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { rememberView } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { NavIcon } from '@/ui/NavIcon';
import { NavToggle } from '@/shell/Sidebar';
import { SidePanel, SideToggle } from '@/shell/SidePanel';
import { BoardControl } from './BoardControl';
import { side, useSide } from '@/shell/side';
import { openSaveFormat } from '@/shell/events';
import { usePhone } from '@/ava/AvaPanel';
import { MiniFrame } from '@/ui/MiniFrame';
import { swapTo } from '@/app/slide';
import { VideoView } from './video/VideoView';
import { Editor } from './video/Editor';
import { RendersDialog, cutAsRender, downloadRender, openRender, openRenders, renderName, useCut } from './renders';
import { ContextSheet, FolderContextHost, OPEN_CONTEXT, mindCount } from './Context';
import { DocView } from './doc/DocView';
import { CanvasView } from './canvas/CanvasView';
import { Present } from './canvas/Present';
import { ShareDialog } from '@/screens/share/ShareDialog';
import './project.css';

export type ProjectViewName = 'doc' | 'video' | 'canvas' | 'present';

export function ProjectScreen({ id, view }: { id: string; view: ProjectViewName }) {
  const s = useAppState();
  const p = sel.project(s, id);
  const phone = usePhone();
  /** the floor of the Editor: the timeline stands here, across the whole window, under the frame and the chat alike */
  const [floor, setFloor] = useState<HTMLDivElement | null>(null);

  // every project opens on the work: the timeline and the media panel come when they are called
  useEffect(() => { if (p) { actions.touchRecent(p.id); actions.setTimelineOpen(false); } }, [p?.id]);
  // the view this person had the project in is where it opens next time
  useEffect(() => { if (p && view !== 'present') rememberView(getState(), p.id, view === 'video' ? 'editor' : view); }, [p?.id, view]);
  // on a phone the chat is a sheet: it leaves with the project
  useEffect(() => () => { window.setTimeout(() => { if (!window.location.pathname.includes('/p/') && getState().avaOpen) actions.avaToggle(false); }, 0); }, []);

  if (!p) {
    return (
      <div className="page"><div className="page-in"><div className="empty"><b>This project doesn’t exist, or you don’t have access.</b><Link className="btn" to="/projects">All projects</Link></div></div></div>
    );
  }
  if (view === 'present') return <Present project={p} />;
  /** the studio, on a computer: the Editor is the timeline. Everyone else, and every phone, watches renders. */
  const desk = s.viewer.role === 'studio' && !phone;
  return (
    <div className="prj">
      <ProjectTopBar project={p} view={view} />
      {desk && view === 'video' ? <RenderLinks project={p} /> : null}
      {/* the room: the work, and the chat beside it. Under both, in the Editor, the floor. */}
      <div className="prj-room">
        <div className="prj-body">{view === 'doc' ? <DocView project={p} /> : view === 'canvas' ? <CanvasView project={p} /> : desk ? <Editor project={p} floor={floor} /> : <VideoView project={p} mode="app" />}</div>
        {!phone && s.viewer.role !== 'guest' ? <SidePanel projectId={p.id} /> : null}
      </div>
      {desk && view === 'video' ? <div className="prj-floor" ref={setFloor} /> : null}
    </div>
  );
}

/** A link to a note or to a version (Home, the feed, a task) names a render: in the Editor it opens that render,
    with its notes, over the timeline. */
function RenderLinks({ project: p }: { project: Project }) {
  const s = useAppState();
  const { query } = useLocation();
  const note = query.get('note'), v = query.get('v'), tl = query.get('tl'), render = query.get('render');
  useEffect(() => {
    if (render || (!note && !v)) return;
    const st = getState();
    const byNote = note ? st.notes.find((n) => n.id === note && n.projectId === p.id)?.versionId : undefined;
    const byN = v ? sel.versions(st, p.id, sel.timeline(st, tl)?.id).find((x) => x.n === Number(v))?.id : undefined;
    const id = byNote || byN;
    if (id) setQuery({ render: id, v: null });
    else setQuery({ v: null, note: null });
  }, [note, v, tl, render, p.id, s.versions.length]);
  return null;
}

export function ProjectTopBar({ project: p, view }: { project: Project; view: ProjectViewName }) {
  const phone = usePhone();
  const s = useAppState();
  const { query } = useLocation();
  const studio = s.viewer.role === 'studio';
  const tls = sel.timelines(s, p.id);
  const tl = sel.timeline(s, query.get('tl')) ?? tls[0];
  const versions = sel.visibleVersions(s, p.id, tl?.id);
  const vNum = Number(query.get('v')) || versions[versions.length - 1]?.n;
  const v = versions.find((x) => x.n === vNum) ?? versions[versions.length - 1];
  const latest = versions[versions.length - 1];
  const [sharing, setSharing] = useState(false);
  /** the cut in the Editor: Download gives it as it is now, rendering first when it has changed */
  const cut = useCut();
  const [fetching, setFetching] = useState(false);
  const download = async () => {
    if (fetching) return;
    setFetching(true);
    const made = view === 'video' && cut.can ? await cutAsRender() : undefined;
    setFetching(false);
    const v = made ?? newest;
    if (v) downloadRender(getState(), v);
  };
  const [context, setContext] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const desk = studio && !phone;
  /** what Download gives: in the Editor the latest render of the timeline on screen, elsewhere the project's newest */
  const newest = view === 'video' ? sel.latest(s, p.id, tl?.id) : [...s.versions].filter((x) => x.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  /** what AVA has in mind here: the project's own with its folder's and the organization's, as the window counts it */
  const ctxCount = mindCount(s, { kind: 'project', id: p.id });
  const renderCount = s.versions.filter((x) => x.projectId === p.id).length;
  const dirs = sel.directions(s, p.id);
  const doc = sel.doc(s, p.id);
  const snap = doc?.history.find((h) => h.id === query.get('h'));
  const back = studio ? lastPlace() : '/';
  // what the Canvas frame shows when small: the directions on the board, else the cuts pinned to it
  const boardPics = [...dirs.map((d) => d.images[0]), ...sel.versions(s, p.id).map((x) => x.poster)].filter(Boolean).slice(0, 3);
  /** Doc, Canvas, Editor: the press is answered here at once (the mark glides to it), then the view changes */
  const [going, setGoing] = useState<'doc' | 'canvas' | 'video' | null>(null);
  useEffect(() => { setGoing(null); }, [view]);
  const at = going ?? view;
  const go = (to: 'doc' | 'canvas' | 'video') => {
    if (to === at) return;
    setGoing(to);
    swapTo(to === 'doc' ? routes.doc(p.id) : to === 'canvas' ? routes.canvas(p.id) : routes.project(p.id));
  };
  // the mark under the view that is open: one shape that moves, measured from the name it rests under
  const tabs = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ x: number; w: number; ready: boolean } | null>(null);
  useLayoutEffect(() => {
    const box = tabs.current;
    if (!box) return;
    const measure = () => {
      const on = box.querySelector<HTMLElement>('.ptb-tab[aria-pressed="true"]');
      setMark((m) => (on ? (m && m.x === on.offsetLeft && m.w === on.offsetWidth ? m : { x: on.offsetLeft, w: on.offsetWidth, ready: !!m }) : null));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [at, studio, dirs.length]);

  useEffect(() => {
    if (!studio) return;
    const on = () => setContext(true);
    window.addEventListener(OPEN_CONTEXT, on);
    return () => window.removeEventListener(OPEN_CONTEXT, on);
  }, [studio]);

  return (
    <header className="ptb">
      <div className="ptb-l">
        {/* a computer: the navigation comes over the work. A phone has no column, so it has a way back. */}
        <NavToggle />
        <Link to={back} className="ib ptb-back" aria-label={back === '/' ? 'Back to Home' : 'Back'} title={back === '/' ? 'Home' : back === '/projects' ? 'Projects' : 'Back'}><Icon name="chevronLeft" /></Link>
        {/* the name is written where it stands: one click, and it is a field */}
        {studio ? <Title project={p} /> : <h1 className="ptb-title ellipsis" title={p.title}>{p.title.trim() || 'Untitled'}</h1>}
        {/* where the project stands: its board and its column, in one control. A project on no board offers one here.
            Nothing else stands beside the name. */}
        {desk ? <BoardControl project={p} /> : null}
        {!desk && view === 'video' && versions.length ? (
          <Menu
            width={340}
            items={[
              { header: 'Versions' },
              ...[...versions].reverse().map((x) => ({
                label: `v${x.n}  ·  ${sel.versionChanges(s, x)[0]?.text ?? ''}`,
                hint: fmtAgoLong(x.createdAt),
                checked: x.n === v?.n,
                onSelect: () => setQuery({ v: x.n, t: null, note: null }),
              })),
              ...(versions.length > 1 && v ? ['sep' as const, { label: `Compare v${v.n} with v${(versions.find((x) => x.n < v.n) ?? versions[0]).n}`, icon: 'compare', onSelect: () => setQuery({ compare: (versions.filter((x) => x.n < v.n).pop() ?? versions[0]).n }) }] : []),
            ]}
            trigger={(t) => (
              <button className="ptb-ver" {...t} aria-label={`Version ${v?.n}. Change version`}>
                v{v?.n}{v && latest && v.n !== latest.n ? <span className="mute"> of {latest.n}</span> : null}
                <Icon name="chevronDown" size={14} />
              </button>
            )}
          />
        ) : null}
      </div>

      <div className="ptb-c">
        {/* the three frames of the project, as they are right now: the page, the board, the latest cut */}
        <div className="ptb-tabs" role="tablist" aria-label="View" ref={tabs}>
          {mark ? <span className="ptb-mark" aria-hidden="true" data-ready={mark.ready || undefined} style={{ width: mark.w, transform: `translateX(${mark.x}px)` }} /> : null}
          <button role="tab" className="ptb-tab" data-view="doc" aria-pressed={at === 'doc'} aria-selected={at === 'doc'} onClick={() => go('doc')}>
            <MiniFrame view="doc" lines={Math.min(4, Math.max(2, (doc?.blocks.length ?? 0) - 1))} /><span>Doc</span>
          </button>
          {studio ? (
            <button role="tab" className="ptb-tab" data-view="canvas" aria-pressed={at === 'canvas'} aria-selected={at === 'canvas'} onClick={() => go('canvas')}>
              <MiniFrame view="canvas" images={boardPics} /><span>Canvas</span>
            </button>
          ) : !studio && dirs.length ? (
            <button role="tab" className="ptb-tab" data-view="canvas" aria-pressed={false} aria-selected={false} onClick={() => navigate(routes.present(p.id))}>
              <MiniFrame view="canvas" images={boardPics} /><span>Directions</span>
            </button>
          ) : null}
          <button role="tab" className="ptb-tab" data-view="editor" aria-pressed={at === 'video'} aria-selected={at === 'video'} onClick={() => go('video')}>
            <MiniFrame view="editor" poster={latest?.poster || p.poster || undefined} /><span>{studio ? 'Editor' : 'Video'}</span>
          </button>
        </div>
      </div>

      <div className="ptb-r">
        <Menu
          align="end"
          items={[
            // the page's history lives here: asked for rarely, one click away when it is
            ...(view === 'doc' && doc && doc.history.length ? [
              { header: 'The page' } as const,
              { label: 'Now', hint: `${sel.person(s, doc.updatedBy).short}, ${fmtAgoLong(doc.updatedAt)}`, checked: !snap, onSelect: () => setQuery({ h: null }) },
              ...[...doc.history].reverse().map((h) => ({ label: `As ${sel.person(s, h.by).short} left it`, hint: fmtAgoLong(h.at), checked: h.id === snap?.id, onSelect: () => setQuery({ h: h.id }) })),
              'sep' as const,
            ] : []),
            // what the project knows (instructions, what was said on renders, what worked): asked for now and then
            ...(studio ? [
              ...(renderCount ? [{ label: 'Renders', icon: 'render', hint: String(renderCount), onSelect: openRenders }] : []),
              { label: 'Memory', icon: 'context', onSelect: () => setContext(true) },
              { label: 'Sync with Folder', icon: 'folder', hint: syncedWith(s, p.id)[0]?.name, onSelect: () => setSyncing(true) },
              'sep' as const,
            ] : []),
            { label: sel.isPinned(s, p.id) ? 'Unpin' : 'Pin for me', icon: 'pin', onSelect: () => actions.togglePin(p.id) },
            { label: sel.isFavorite(s, p.id) ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onSelect: () => actions.toggleFavorite(p.id) },
            // what worked once is worth making again: the project becomes a template on Home
            ...(studio && (p.versionIds.length || p.poster) ? [{ label: 'Save as a template', icon: 'copy', onSelect: () => openSaveFormat(p.id, view === 'video' ? tl?.id : undefined) }] : []),
            ...(studio ? ['sep' as const, {
              label: 'Delete project', icon: 'trash', danger: true,
              onSelect: () => {
                const d = actions.deleteProject(p.id);
                if (!d) return;
                navigate('/projects');
                toast(`Deleted ${p.title}`, { action: { label: 'Undo', run: () => { actions.restoreProject(d); navigate(routes.project(p.id)); } }, ms: 6000 });
              },
            }] : []),
          ]}
          trigger={(t) => <button className="ib" {...t} aria-label="More"><Icon name="more" /></button>}
        />
        {/* the newest render, one click away */}
        {studio ? (
          <button
            type="button" className="ib ptb-dl" disabled={!(newest?.src || (view === 'video' && cut.can))} aria-busy={fetching} onClick={() => void download()}
            aria-label={fetching ? 'Rendering' : 'Download'} title={fetching ? 'Rendering' : view === 'video' && cut.can && cut.ahead ? `Download${cut.next ? ` as v${cut.next}` : ''}` : newest ? `Download ${renderName(s, newest)}` : 'Download'}
          >{fetching ? <i className="ptb-spin" aria-hidden="true" /> : <Icon name="download" />}</button>
        ) : null}
        {p.shareId || studio ? <button className="btn sm ptb-share" onClick={() => { actions.ensureShare(p.id); setSharing(true); }} aria-label="Share"><Icon name="share" /><span>Share</span></button> : null}
        {/* the chat: the panel on the right on a computer, a sheet on a phone */}
        <SideToggle />
        <button className="ib ptb-ava" aria-pressed={s.avaOpen} onClick={() => actions.avaToggle()} aria-label={s.avaOpen ? 'Close the chat' : 'Open the chat'}>
          <NavIcon name="ava" active={s.avaOpen} />
        </button>
      </div>
      <ShareDialog project={p} open={sharing} onClose={() => setSharing(false)} view={view} timelineId={tl?.id} versionN={view === 'video' && !desk ? v?.n : undefined} />
      {studio ? <ContextSheet project={p} open={context} onClose={() => setContext(false)} onOpenRender={openRender} /> : null}
      {studio ? <SyncWithFolderDialog project={p} open={syncing} onClose={() => setSyncing(false)} /> : null}
      {studio ? <FolderContextHost /> : null}
      {studio ? <RendersDialog project={p} /> : null}
    </header>
  );
}

/** The project's name, at the top left. One click and it is a field, in the same place and the same letters: Enter
    or a click elsewhere keeps what was written, Esc leaves it as it was. */
function Title({ project: p }: { project: Project }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.title);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!editing) setText(p.title); }, [p.title, editing]);
  useEffect(() => { if (editing) ref.current?.select(); }, [editing]);
  const name = p.title.trim() || 'Untitled';
  if (!editing) {
    return (
      <h1 className="ptb-title is-field">
        <button type="button" className="ptb-name" onClick={() => setEditing(true)} aria-label={`${name}. Rename the project`} title="Rename">
          <span className="ellipsis">{name}</span>
        </button>
      </h1>
    );
  }
  const keep = () => { const v = text.trim(); if (v && v !== p.title) actions.renameProject(p.id, v); setEditing(false); };
  return (
    <span className="ptb-title ptb-name-w" data-v={text || ' '}>
      <input
        ref={ref} className="ptb-name-in" value={text} aria-label="Project name" spellCheck={false} autoComplete="off"
        onChange={(e) => setText(e.target.value)} onBlur={keep}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(p.title); setEditing(false); } }}
      />
    </span>
  );
}
