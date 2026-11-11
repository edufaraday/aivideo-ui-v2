/* The one project card. Home, Projects and search all use it, so a project always looks the same.
   v2: no status. A poster, a title and when it was last edited; folders do the organizing. */
import { actions, fmtAgoLong, sel, useAppState } from '@/data/store';
import type { ReactNode } from 'react';
import type { Project } from '@/data/types';
import { Link, routes } from '@/app/router';
import { Icon } from './Icon';
import { AspectIcon, AvatarStack, Poster } from './parts';

/** `menu`: an optional ⋯ trigger at the end of the meta row (the Projects page puts folder moves there). */
export function ProjectCard({ project: p, showMembers, showPin = true, menu }: { project: Project; showMembers?: boolean; showPin?: boolean; menu?: ReactNode }) {
  const s = useAppState();
  const visible = sel.visibleVersions(s, p.id);
  const shown = visible[visible.length - 1];
  const pinned = sel.isPinned(s, p.id);
  const href = p.versionIds.length ? routes.project(p.id) : s.viewer.role === 'studio' ? routes.canvas(p.id) : routes.present(p.id);
  const ago = fmtAgoLong(p.updatedAt);
  return (
    <article className="pcard" data-id={p.id}>
      <Link to={href} aria-label={p.title} style={{ display: 'contents' }}>
        <Poster src={shown?.poster ?? p.poster} aspect={p.aspect} hoverVideo={shown?.src} />
      </Link>
      <span className="over tl pcard-over" style={{ position: 'absolute', left: 10, top: 10, zIndex: 3, display: 'flex', gap: 6, pointerEvents: 'none' }}>
        <span className="pill-dark"><AspectIcon aspect={p.aspect} /></span>
      </span>
      {showPin ? (
        <span style={{ position: 'absolute', right: 10, top: 10, zIndex: 3, display: 'flex', gap: 6 }}>
          <button
            type="button"
            aria-pressed={pinned}
            className={`pill-dark pcard-pin${pinned ? ' on' : ''}`}
            onClick={(e) => { e.preventDefault(); actions.togglePin(p.id); }}
            aria-label={pinned ? `Unpin ${p.title}` : `Pin ${p.title} to the menu`}
            title={pinned ? 'Unpin' : 'Pin to the menu'}
            style={{ border: 0, cursor: 'pointer' }}
          >
            <Icon name="pin" />
          </button>
        </span>
      ) : null}
      <div className="pcard-b">
        <Link to={href} className="pcard-t ellipsis">{p.title}</Link>
        <div className="pcard-m">
          <time className="pcard-ago ellipsis" dateTime={p.updatedAt} title={new Date(p.updatedAt).toLocaleString()} style={{ minWidth: 0 }}>
            {ago === 'just now' ? 'Edited just now' : `Edited ${ago}`}
          </time>
          {showMembers ? <span style={{ marginLeft: 'auto' }}><AvatarStack ids={p.members.filter((m) => m !== 'claude')} max={3} size="xs" /></span> : null}
          {menu ? <span className="pcard-menu" style={showMembers ? undefined : { marginLeft: 'auto' }}>{menu}</span> : null}
        </div>
      </div>
    </article>
  );
}
