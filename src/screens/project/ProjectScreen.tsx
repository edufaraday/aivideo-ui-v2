/* A project is one place with three views of the same work, in the order the work happens:
   Doc (say what it is), Canvas (explore how it looks) and Editor (cut it: the project's timelines).
   The top bar is shared so the project always feels like one place. It holds what belongs to the whole project,
   whichever view is up: its render history (every render of every timeline, each with its own notes), its
   context (what the project has learned), Download and Share, and AVA, whose panel is on the right. */
import { useEffect, useRef, useState } from 'react';
import { actions, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { lastPlace, Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { rememberView } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { NavIcon } from '@/ui/NavIcon';
import { NavToggle } from '@/shell/Sidebar';
import { SidePanel, SideToggle } from '@/shell/SidePanel';
import { TaskChip } from '@/screens/tasks/Tasks';
import { side, useSide } from '@/shell/side';
import { openSaveFormat } from '@/shell/events';
import { usePhone } from '@/ava/AvaPanel';
import { MiniFrame } from '@/ui/MiniFrame';
import { slideTo } from '@/app/slide';
import { VideoView } from './video/VideoView';
import { Editor } from './video/Editor';
import { RenderHistory, openRender } from './renders';
import { ContextSheet, FolderContextHost, OPEN_CONTEXT, contextCount } from './Context';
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
      <div className="prj-body">{view === 'doc' ? <DocView project={p} /> : view === 'canvas' ? <CanvasView project={p} /> : desk ? <Editor project={p} /> : <VideoView project={p} mode="app" />}</div>
      {!phone && s.viewer.role !== 'guest' ? <SidePanel projectId={p.id} /> : null}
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

/** The comments of the cut on screen, one click away: the word opens the side panel on them. */
function CommentsButton({ project: p, timelineId }: { project: Project; timelineId?: string }) {
  const s = useAppState();
  const st = useSide();
  const latest = timelineId ? sel.latest(s, p.id, timelineId) : undefined;
  const open = (n: { status: string }) => n.status === 'open' || n.status === 'claude';
  const n = (timelineId ? sel.cutNotes(s, timelineId).filter(open).length : 0) + (latest ? sel.notes(s, p.id, latest.id).filter(open).length : 0);
  const on = st.open && st.tab === 'notes';
  return (
    <button type="button" className="ptb-ver cm-btn" aria-pressed={on} onClick={() => (on ? side.setOpen(false) : side.show('notes'))} title="What was said about this cut">
      <Icon name="note" size={15} />Comments{n ? <span>{n}</span> : null}
    </button>
  );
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
  const [context, setContext] = useState(false);
  const [editing, setEditing] = useState(false);
  const desk = studio && !phone;
  /** what Download gives: in the Editor the latest render of the timeline on screen, elsewhere the project's newest */
  const newest = view === 'video' ? sel.latest(s, p.id, tl?.id) : [...s.versions].filter((x) => x.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const newestTl = newest ? sel.timeline(s, newest.timelineId) : undefined;
  /** what this project knows, with what its folder knows for it */
  const ctxCount = contextCount(s, p.id) + contextCount(s, sel.folder(s, p.folderId)?.id);
  const titleRef = useRef<HTMLInputElement>(null);
  const dirs = sel.directions(s, p.id);
  const doc = sel.doc(s, p.id);
  const snap = doc?.history.find((h) => h.id === query.get('h'));
  const back = studio ? lastPlace() : '/';
  // what the Canvas frame shows when small: the directions on the board, else the cuts pinned to it
  const boardPics = [...dirs.map((d) => d.images[0]), ...sel.versions(s, p.id).map((x) => x.poster)].filter(Boolean).slice(0, 3);
  /** the three frames stand side by side (Doc, Canvas, Editor): going to one slides the room that way */
  const go = (to: 'doc' | 'canvas' | 'video') => {
    if (to === view) return;
    const order = { doc: 0, canvas: 1, video: 2, present: 1 } as const;
    slideTo(to === 'doc' ? routes.doc(p.id) : to === 'canvas' ? routes.canvas(p.id) : routes.project(p.id), order[to] > order[view] ? 'fwd' : 'back');
  };

  useEffect(() => { if (editing) titleRef.current?.select(); }, [editing]);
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
        {editing && studio ? (
          <input
            ref={titleRef}
            className="ptb-title-in"
            defaultValue={p.title}
            aria-label="Project title"
            onBlur={(e) => { actions.renameProject(p.id, e.currentTarget.value); setEditing(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
          />
        ) : (
          <h1 className="ptb-title ellipsis" onDoubleClick={() => studio && setEditing(true)} title={studio ? 'Double-click to rename' : p.title}>{p.title.trim() || 'Untitled'}</h1>
        )}
        {/* a project that is a task says where it stands, and moves from here */}
        {desk ? <TaskChip project={p} /> : null}
        {/* the project, what it has made, what it knows */}
        {desk ? <RenderHistory project={p} /> : null}
        {desk && view === 'video' ? <CommentsButton project={p} timelineId={tl?.id} /> : null}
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
        <div className="ptb-tabs" role="tablist" aria-label="View">
          <button role="tab" className="ptb-tab" data-view="doc" aria-pressed={view === 'doc'} aria-selected={view === 'doc'} onClick={() => go('doc')}>
            <MiniFrame view="doc" lines={Math.min(4, Math.max(2, (doc?.blocks.length ?? 0) - 1))} /><span>Doc</span>
          </button>
          {studio ? (
            <button role="tab" className="ptb-tab" data-view="canvas" aria-pressed={view === 'canvas'} aria-selected={view === 'canvas'} onClick={() => go('canvas')}>
              <MiniFrame view="canvas" images={boardPics} /><span>Canvas</span>
            </button>
          ) : !studio && dirs.length ? (
            <button role="tab" className="ptb-tab" data-view="canvas" aria-pressed={false} aria-selected={false} onClick={() => navigate(routes.present(p.id))}>
              <MiniFrame view="canvas" images={boardPics} /><span>Directions</span>
            </button>
          ) : null}
          <button role="tab" className="ptb-tab" data-view="editor" aria-pressed={view === 'video'} aria-selected={view === 'video'} onClick={() => go('video')}>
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
            ...(studio ? [{ label: 'Project context', icon: 'context', hint: ctxCount ? String(ctxCount) : undefined, onSelect: () => setContext(true) }, 'sep' as const] : []),
            // a project becomes a task by being put on a board; nothing else changes
            ...(studio && !(p.task && sel.board(s, p.task.boardId)) && sel.boards(s).length ? [
              { header: 'Make it a task on' } as const,
              ...sel.boards(s).map((b) => ({ label: b.name, icon: 'board', onSelect: () => { actions.moveTask(p.id, b.id, b.columns[0].id); toast(`On ${b.name}, in ${b.columns[0].name}`, { action: { label: 'Open the board', run: () => navigate(routes.tasks(b.id)) } }); } })),
              'sep' as const,
            ] : []),
            { label: sel.isPinned(s, p.id) ? 'Unpin' : 'Pin for me', icon: 'pin', onSelect: () => actions.togglePin(p.id) },
            { label: sel.isFavorite(s, p.id) ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onSelect: () => actions.toggleFavorite(p.id) },
            // what worked once is worth making again: the project becomes a template on Home
            ...(studio && (p.versionIds.length || p.poster) ? [{ label: 'Save as a template', icon: 'copy', onSelect: () => openSaveFormat(p.id, view === 'video' ? tl?.id : undefined) }] : []),
            'sep',
            { label: 'Copy project ID', icon: 'copy', hint: p.id, onSelect: () => void copyText(p.id, 'Project ID copied') },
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
          newest?.src ? (
            <a className="ib ptb-dl" href={newest.src} download={`${p.title} ${tls.length > 1 ? `${newestTl?.name ?? ''} ` : ''}v${newest.n}.mp4`.replace(/\s+/g, ' ')} aria-label={`Download ${tls.length > 1 ? `${newestTl?.name ?? ''} ` : ''}v${newest.n}`} title={`Download ${tls.length > 1 ? `${newestTl?.name ?? ''} · ` : ''}v${newest.n}`} onClick={() => toast(`Downloading ${tls.length > 1 ? `${newestTl?.name ?? ''} · ` : ''}v${newest.n}`)}><Icon name="download" /></a>
          ) : (
            <button type="button" className="ib ptb-dl" disabled aria-label="Download" title="Nothing is rendered yet"><Icon name="download" /></button>
          )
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
      {studio ? <FolderContextHost /> : null}
    </header>
  );
}
