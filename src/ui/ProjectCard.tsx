/* The one project card. Home, Projects and search all use it, so a project always looks the same.
   v2: no status. A poster, a title and when it was last edited; folders do the organizing.
   The poster is the work: the latest cut, else what was brought in, else the page itself when the project is
   still words. A click opens the project where this person left it (src/app/open.ts). */
import { actions, docText, fmtAgoLong, sel, useAppState } from '@/data/store';
import type { ReactNode } from 'react';
import { isTextBlock, type Project } from '@/data/types';
import { Link } from '@/app/router';
import { openPath } from '@/app/open';
import { useLocal } from '@/screens/project/media/local';
import { Icon } from './Icon';
import { AspectIcon, AvatarStack, Poster } from './parts';

/** `menu`: an optional ⋯ trigger at the end of the meta row (the Projects page puts folder moves there).
    `actions`: what shows beside the pin when the pointer is over the card. `where`: the folder it lives in, when
    the card is shown outside it (the Pinned row, a search). */
export function ProjectCard({ project: p, showMembers, showPin = true, menu, actions: extra, where }: { project: Project; showMembers?: boolean; showPin?: boolean; menu?: ReactNode; actions?: ReactNode; where?: string }) {
  const s = useAppState();
  const visible = sel.visibleVersions(s, p.id);
  const shown = visible[visible.length - 1];
  const pinned = sel.isPinned(s, p.id);
  const href = openPath(s, p);
  const local = useLocal(p.id);
  const poster = shown?.poster ?? (p.poster || local.uploads.find((u) => u.poster)?.poster || '');
  // a project that is still words: its first lines
  const lines = poster ? [] : (sel.doc(s, p.id)?.blocks ?? []).filter((b) => isTextBlock(b.type)).map((b) => ({ id: b.id, type: b.type, text: docText(b.html) })).filter((b) => b.text).slice(0, 5);
  const ago = fmtAgoLong(p.updatedAt);
  return (
    <article className="pcard" data-id={p.id}>
      <Link to={href} aria-label={p.title} style={{ display: 'contents' }}>
        {poster ? <Poster src={poster} aspect={p.aspect} hoverVideo={shown?.src} /> : (
          <div className="media poster pcard-page" aria-hidden="true">
            <div className="pcard-sheet">
              <b>{p.title.trim() || 'Untitled'}</b>
              {lines.map((l) => <span key={l.id} className={`t-${l.type}`}>{l.text}</span>)}
            </div>
          </div>
        )}
      </Link>
      {poster ? (
        <span className="over tl pcard-over" style={{ position: 'absolute', left: 10, top: 10, zIndex: 3, display: 'flex', gap: 6, pointerEvents: 'none' }}>
          <span className="pill-dark"><AspectIcon aspect={p.aspect} /></span>
        </span>
      ) : null}
      {showPin ? (
        <span className="pcard-acts" style={{ position: 'absolute', right: 10, top: 10, zIndex: 3, display: 'flex', gap: 6 }}>
          {extra}
          <button
            type="button"
            aria-pressed={pinned}
            className={`pill-dark pcard-pin${pinned ? ' on' : ''}`}
            onClick={(e) => { e.preventDefault(); actions.togglePin(p.id); }}
            aria-label={pinned ? `Unpin ${p.title}` : `Pin ${p.title}`}
            title={pinned ? 'Unpin' : 'Pin: only you see your pins'}
            style={{ border: 0, cursor: 'pointer' }}
          >
            <Icon name="pin" />
          </button>
        </span>
      ) : null}
      <div className="pcard-b">
        <Link to={href} className="pcard-t ellipsis">{p.title}</Link>
        <div className="pcard-m">
          {where ? <span className="pcard-where ellipsis"><Icon name="folder" size={12} />{where}</span> : null}
          <time className="pcard-ago ellipsis" dateTime={p.updatedAt} title={new Date(p.updatedAt).toLocaleString()} style={{ minWidth: 0 }}>
            {where ? ago : ago === 'just now' ? 'Edited just now' : `Edited ${ago}`}
          </time>
          {showMembers ? <span style={{ marginLeft: 'auto' }}><AvatarStack ids={p.members.filter((m) => m !== 'claude')} max={3} size="xs" /></span> : null}
          {menu ? <span className="pcard-menu" style={showMembers ? undefined : { marginLeft: 'auto' }}>{menu}</span> : null}
        </div>
      </div>
    </article>
  );
}
