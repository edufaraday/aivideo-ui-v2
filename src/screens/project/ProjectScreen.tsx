/* A project is one place with three views of the same work, in the order the work happens:
   Doc (say what it is), Canvas (explore how it looks) and Editor (watch it, talk about it, cut it).
   The top bar is shared so the project always feels like one place; so is the panel on the right, where the
   project's chat lives (and, while a video is on screen, its notes). */
import { useEffect, useRef, useState } from 'react';
import { actions, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { lastPlace, Link, navigate, routes, setQuery, useLocation, siteRoot } from '@/app/router';
import { rememberView } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { Avatar, Dialog, Menu } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { NavIcon } from '@/ui/NavIcon';
import { NavToggle } from '@/shell/Sidebar';
import { SidePanel, SideToggle } from '@/shell/SidePanel';
import { openSaveFormat } from '@/shell/events';
import { usePhone } from '@/ava/AvaPanel';
import { MiniFrame } from '@/ui/MiniFrame';
import { slideTo } from '@/app/slide';
import { VideoView } from './video/VideoView';
import { selectTimeline } from './video/TimelineTabs';
import { DocView } from './doc/DocView';
import { CanvasView } from './canvas/CanvasView';
import { Present } from './canvas/Present';
import { BRIEF } from '@/screens/share/brief';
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
  return (
    <div className="prj">
      <ProjectTopBar project={p} view={view} />
      <div className="prj-body">{view === 'doc' ? <DocView project={p} /> : view === 'canvas' ? <CanvasView project={p} /> : <VideoView project={p} mode="app" />}</div>
      {!phone && s.viewer.role !== 'guest' ? <SidePanel projectId={p.id} /> : null}
    </div>
  );
}

export function ProjectTopBar({ project: p, view }: { project: Project; view: ProjectViewName }) {
  const s = useAppState();
  const { query } = useLocation();
  const studio = s.viewer.role === 'studio';
  const tls = sel.timelines(s, p.id);
  const tl = sel.timeline(s, query.get('tl')) ?? tls[0];
  const sharedTls = sel.sharedTimelines(s, p.id);
  const versions = sel.visibleVersions(s, p.id, tl?.id);
  const vNum = Number(query.get('v')) || versions[versions.length - 1]?.n;
  const v = versions.find((x) => x.n === vNum) ?? versions[versions.length - 1];
  const latest = versions[versions.length - 1];
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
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
        {view === 'video' && versions.length ? (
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
            // a project can hold more than one video; the second one starts here
            ...(view === 'video' && studio ? [
              { label: 'New video in this project', icon: 'plus', onSelect: () => { const id = actions.createTimeline(p.id, { name: `Video ${tls.length + 1}`, aspect: tls[0]?.aspect ?? p.aspect }); selectTimeline(p, id); } },
              'sep' as const,
            ] : []),
            { label: sel.isPinned(s, p.id) ? 'Unpin from the navigation' : 'Pin to the navigation', icon: 'pin', onSelect: () => actions.togglePin(p.id) },
            { label: sel.isFavorite(s, p.id) ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onSelect: () => actions.toggleFavorite(p.id) },
            // what worked once is worth making again: the project becomes a template on Home
            ...(studio && (p.versionIds.length || p.poster) ? [{ label: 'Save as a template', icon: 'copy', onSelect: () => openSaveFormat(p.id, view === 'video' ? tl?.id : undefined) }] : []),
            'sep',
            { label: 'Copy link to this moment', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
            { label: 'Copy project ID', icon: 'copy', hint: p.id, onSelect: () => void copyText(p.id, 'Project ID copied') },
            ...(p.shareId ? ['sep' as const, { label: 'Open the review link', icon: 'external', onSelect: () => navigate(routes.share(p.shareId!)) }] : []),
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
        {/* v2: no 'Preview as the client sees it' in the header */}
        {p.shareId ? <button className="btn sm ptb-share" onClick={() => setSharing(true)} aria-label="Share"><Icon name="share" /><span>Share</span></button> : null}
        {/* the chat: the panel on the right on a computer, a sheet on a phone */}
        <SideToggle />
        <button className="ib ptb-ava" aria-pressed={s.avaOpen} onClick={() => actions.avaToggle()} aria-label={s.avaOpen ? 'Close the chat' : 'Open the chat'}>
          <NavIcon name="ava" active={s.avaOpen} />
        </button>
      </div>
      <ShareDialog project={p} open={sharing} onClose={() => setSharing(false)} brief={view === 'doc'} />
    </header>
  );
}

/** Share shares what you are looking at: from the Doc the link opens on the brief, from anywhere else on the video. */
export function ShareDialog({ project: p, open, onClose, brief = false }: { project: Project; open: boolean; onClose: () => void; brief?: boolean }) {
  const s = useAppState();
  const [access, setAccess] = useState<'link' | 'team'>('link');
  const path = routes.share(p.shareId ?? '', brief ? { tl: BRIEF } : undefined);
  const url = `${siteRoot()}${path}`;
  const reviewers = p.members.map((id) => sel.person(s, id)).filter((x) => x.role === 'client');
  const studio = p.members.map((id) => sel.person(s, id)).filter((x) => x.org === 'studio');
  const rv = sel.version(s, p.reviewVersionId);
  const sharedTls = sel.sharedTimelines(s, p.id);
  return (
    <Dialog open={open} onClose={onClose} title={`Share ${p.title}`} footer={<><button className="btn ghost" onClick={() => { onClose(); navigate(path); }}><Icon name="eye" />Open the review link</button><button className="btn ink" onClick={() => void copyText(url, 'Review link copied')}><Icon name="link" />Copy link</button></>}>
      <div className="share-link">
        <Icon name="link" />
        <input className="input mono" readOnly value={url} aria-label="Review link" onFocus={(e) => e.currentTarget.select()} />
      </div>
      {sharedTls.length > 1 && !brief ? (
        <div className="share-vids">
          <span className="label">The link opens on {sharedTls.length} videos</span>
          <div className="share-vids-row">
            {sharedTls.map((t) => {
              const tv = sel.version(s, t.reviewVersionId);
              return (
                <button key={t.id} type="button" className="share-vid" data-id={t.id} title={`Preview ${t.name} v${tv?.n ?? ''}`} onClick={() => { onClose(); navigate(routes.share(p.shareId!, { tl: t.id })); }}>
                  <span className="share-vid-img">{tv?.poster ? <img src={tv.poster} alt="" loading="lazy" /> : null}</span>
                  <span className="share-vid-n ellipsis">{t.name}</span>
                  <span className="share-vid-v mono">v{tv?.n ?? ''}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="share-opts" role="radiogroup" aria-label="Who can open it">
        <button role="radio" aria-checked={access === 'link'} className="share-opt" onClick={() => setAccess('link')}>
          <Icon name="globe" /><span><b>Anyone with the link</b><small>Can {brief ? 'read' : 'watch'} and leave notes. They’re asked for a name.</small></span>
        </button>
        <button role="radio" aria-checked={access === 'team'} className="share-opt" onClick={() => setAccess('team')}>
          <Icon name="lock" /><span><b>Only people on this project</b><small>People sign in to {brief ? 'read' : 'watch'}.</small></span>
        </button>
      </div>
      <p className="t-small mute">
        {brief
          ? <>The link opens on the brief. Reviewers read it and leave a note on any line{sharedTls.length ? '; the videos you sent are one click away' : ''}. Tasks and the page’s history stay with the studio.</>
          : sharedTls.length > 1
          ? <>Reviewers see a page with a card for each video, then that video with its comments. Each shows only the versions you sent. Studio-only notes stay hidden.</>
          : <>Reviewers only see {rv ? <>versions up to <b style={{ color: 'var(--ink)' }}>v{rv.n}</b>, the one you sent</> : 'versions you send for review'}. Studio-only notes stay hidden.</>}
      </p>
      {reviewers.length || studio.length ? (
        <div className="share-people">
          {[...reviewers, ...studio].map((x) => (
            <div className="row" key={x.id}>
              <Avatar person={x} size="sm" />
              <span className="ellipsis" style={{ flex: 1 }}>{x.name} <span className="mute">· {x.title}</span></span>
              <span className="mute t-small">{x.org === 'studio' ? 'Studio' : 'Reviewer'}</span>
            </div>
          ))}
        </div>
      ) : null}
    </Dialog>
  );
}
