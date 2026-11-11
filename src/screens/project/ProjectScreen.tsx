/* A project is one page with three views of the same work, one per part of the process:
   Editor (play it, talk about it, cut it), Playground (generate the pieces) and Canvas (arrange ideas and directions).
   The top bar is shared so the project always feels like one place. */
import { useEffect, useRef, useState } from 'react';
import { actions, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation, siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, Dialog, Menu } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { NavIcon } from '@/ui/NavIcon';
import { VideoView } from './video/VideoView';
import { PlaygroundView } from './playground/PlaygroundView';
import { CanvasView } from './canvas/CanvasView';
import { Present } from './canvas/Present';
import './project.css';

export type ProjectViewName = 'video' | 'playground' | 'canvas' | 'present';

export function ProjectScreen({ id, view }: { id: string; view: ProjectViewName }) {
  const s = useAppState();
  const p = sel.project(s, id);

  // every project opens the same way: timeline and media panel closed, only AVA open
  useEffect(() => { if (p) { actions.touchRecent(p.id); actions.setTimelineOpen(false); } }, [p?.id]);

  // In the Editor, AVA is the right-hand panel: it opens on the way in, unless it was closed there this session.
  useEffect(() => {
    if (view !== 'video' || s.viewer.role !== 'studio' || window.matchMedia('(max-width: 760px)').matches) return;
    if (getState().avaOpen) return;
    actions.avaToggle(true);
    // AVA opened for the Editor goes away with it, unless someone kept it (closing or reopening it themselves)
    const opened = getState().ava;
    return () => { if (getState().avaOpen && getState().ava === opened) actions.avaToggle(false); };
  }, [view, p?.id]);
  const wasOpen = useRef(s.avaOpen);
  useEffect(() => {
    if (view === 'video' && wasOpen.current && !s.avaOpen) { try { sessionStorage.setItem('aivideo.ava.editorClosed', '1'); } catch { /* ignore */ } }
    if (view === 'video' && !wasOpen.current && s.avaOpen) { try { sessionStorage.removeItem('aivideo.ava.editorClosed'); } catch { /* ignore */ } }
    wasOpen.current = s.avaOpen;
  }, [s.avaOpen, view]);

  if (!p) {
    return (
      <div className="page"><div className="page-in"><div className="empty"><b>This project doesn’t exist, or you don’t have access.</b><Link className="btn" to="/projects">All projects</Link></div></div></div>
    );
  }
  if (view === 'present') return <Present project={p} />;
  return (
    <div className="prj">
      <ProjectTopBar project={p} view={view} />
      <div className="prj-body">{view === 'canvas' ? <CanvasView project={p} /> : view === 'playground' ? <PlaygroundView project={p} /> : <VideoView project={p} mode="app" />}</div>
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

  useEffect(() => { if (editing) titleRef.current?.select(); }, [editing]);

  return (
    <header className="ptb">
      <div className="ptb-l">
        <Link to={studio ? '/projects' : '/'} className="ib ptb-back" aria-label="Back to projects" title="Back to projects"><Icon name="chevronLeft" /></Link>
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
          <h1 className="ptb-title ellipsis" onDoubleClick={() => studio && setEditing(true)} title={studio ? 'Double-click to rename' : p.title}>{p.title}</h1>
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
        <div className="seg ptb-tabs" role="tablist" aria-label="View">
          <button role="tab" aria-pressed={view === 'video'} aria-selected={view === 'video'} onClick={() => navigate(routes.project(p.id))}><Icon name="film" size={15} />Editor</button>
          {studio ? (
            <button role="tab" aria-pressed={view === 'playground'} aria-selected={view === 'playground'} onClick={() => navigate(`/p/${p.id}/playground`)}><Icon name="sparkle" size={15} />Playground</button>
          ) : null}
          {studio ? (
            <button role="tab" aria-pressed={view === 'canvas'} aria-selected={view === 'canvas'} onClick={() => navigate(routes.canvas(p.id))}><Icon name="frame" size={15} />Canvas</button>
          ) : !studio && dirs.length ? (
            <button role="tab" aria-pressed={false} aria-selected={false} onClick={() => navigate(routes.present(p.id))}><Icon name="present" size={15} />Directions</button>
          ) : null}
        </div>
      </div>

      <div className="ptb-r">
        <Menu
          align="end"
          items={[
            { label: sel.isPinned(s, p.id) ? 'Unpin from the menu' : 'Pin to the menu', icon: 'pin', onSelect: () => actions.togglePin(p.id) },
            { label: sel.isFavorite(s, p.id) ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onSelect: () => actions.toggleFavorite(p.id) },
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
        {studio ? <button className="ib ptb-ava" aria-pressed={s.avaOpen} onClick={() => actions.avaToggle()} aria-label={s.avaOpen ? 'Close AVA' : 'Open AVA, your copilot'} title="AVA  ⌘J">
          <NavIcon name="ava" active={s.avaOpen} />
        </button> : null}
      </div>
      <ShareDialog project={p} open={sharing} onClose={() => setSharing(false)} />
    </header>
  );
}

export function ShareDialog({ project: p, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const s = useAppState();
  const [access, setAccess] = useState<'link' | 'team'>('link');
  const url = `${siteRoot()}/share/${p.shareId}`;
  const reviewers = p.members.map((id) => sel.person(s, id)).filter((x) => x.role === 'client');
  const studio = p.members.map((id) => sel.person(s, id)).filter((x) => x.org === 'studio');
  const rv = sel.version(s, p.reviewVersionId);
  const sharedTls = sel.sharedTimelines(s, p.id);
  return (
    <Dialog open={open} onClose={onClose} title={`Share ${p.title}`} footer={<><button className="btn ghost" onClick={() => { onClose(); navigate(routes.share(p.shareId!)); }}><Icon name="eye" />Open the review link</button><button className="btn ink" onClick={() => void copyText(url, 'Review link copied')}><Icon name="link" />Copy link</button></>}>
      <div className="share-link">
        <Icon name="link" />
        <input className="input mono" readOnly value={url} aria-label="Review link" onFocus={(e) => e.currentTarget.select()} />
      </div>
      {sharedTls.length > 1 ? (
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
          <Icon name="globe" /><span><b>Anyone with the link</b><small>Can watch and leave notes. They’re asked for a name.</small></span>
        </button>
        <button role="radio" aria-checked={access === 'team'} className="share-opt" onClick={() => setAccess('team')}>
          <Icon name="lock" /><span><b>Only people on this project</b><small>People sign in to watch.</small></span>
        </button>
      </div>
      <p className="t-small mute">
        {sharedTls.length > 1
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
