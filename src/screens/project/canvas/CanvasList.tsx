/* Canvas on a phone. A free board you pan and pinch is the wrong tool on a small screen, so the same content reads
   top to bottom: the brief, then one card per direction (or the storyboard and references), then whatever people
   wrote on the board and the comments left on it. Present stays one tap away at the bottom. Read-only: arranging
   happens on a computer. Thumbnails are the same square frames as on the desktop board. */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { fmtAgo, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Direction, Project, State, Version } from '@/data/types';
import { Link, navigate, routes, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, AvatarStack } from '@/ui/parts';
import type { CommentObj, ImageObj, StickyObj, TextObj } from '@/canvaskit';
import { onBoardLaid } from './boardPort';
import { boardObjects } from './canvasDoc';
import './canvas.css';

const AR: Record<string, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5 };

export function CanvasList({ project }: { project: Project }) {
  const s = useAppState();
  const { query } = useLocation();
  const canEdit = s.viewer.role === 'studio';
  const dirs = useMemo(() => sel.directions(s, project.id), [s, project.id]);
  const versions = useMemo(() => sel.visibleVersions(s, project.id), [s, project.id]);
  const refs = useMemo(
    // v2: the Library is hidden for now, so no references from it
    () => (dirs.length || true ? [] : sel.library(s, undefined, project.workspaceId).filter((i) => i.usedIn.includes(project.id))),
    [s, project.id, project.workspaceId, dirs.length],
  );
  // what people put on the board (the CanvasKit board), in reading order (top to bottom, then left to right)
  const [objects, setObjects] = useState(() => boardObjects(project.id));
  // something outside this list put things on the board (AVA's storyboard, when the Flow brings the project in)
  useEffect(() => onBoardLaid(project.id, () => setObjects(boardObjects(project.id))), [project.id]);
  const board = useMemo(() => objects.filter((o) => !o.hidden).sort((a, b) => a.y - b.y || a.x - b.x), [objects]);
  const notes = board.filter((o): o is TextObj | StickyObj => (o.kind === 'text' || o.kind === 'sticky') && !!o.text.trim());
  const pics = board.filter((o): o is ImageObj => o.kind === 'image' && !!o.src);
  const comments = board.filter((o): o is CommentObj => o.kind === 'comment');

  const latest = versions[versions.length - 1];
  const chosen = dirs.find((d) => d.status === 'chosen');
  const focus = query.get('d');
  const presentId = dirs.some((d) => d.id === focus) ? focus ?? undefined : chosen?.id;
  const trayOn = false;
  // tall work is cropped to 4:5 in the 2×2 grid, so a card never becomes a wall of one direction
  const cellAr = Math.max(AR[project.aspect] ?? 0.8, 0.8);
  const empty = !dirs.length && !versions.length && !refs.length && !notes.length && !pics.length && !comments.length;

  return (
    <div className={`cv-m${trayOn ? ' tray-on' : ''}`} style={{ '--cv-ar': cellAr } as CSSProperties}>
      <div className="cv-m-scroll">
        <header className="cv-m-head">
          {dirs.length ? <p className="label">{dirs.length} directions</p> : null}
          <h2 className="cv-m-title">{project.title}</h2>
          {project.brief ? <p className="cv-m-brief">{project.brief}</p> : null}
        </header>

        {dirs.length ? (
          <section aria-label="Directions">
            <ol className="cv-m-list">
              {dirs.map((d) => <li key={d.id}><DirectionCard project={project} d={d} s={s} /></li>)}
            </ol>
          </section>
        ) : null}

        {!dirs.length && versions.length ? (
          <section className="cv-m-sec" aria-labelledby="cv-m-story">
            <h3 className="label" id="cv-m-story">Storyboard <span className="cv-m-n">{versions.length}</span></h3>
            <ol className="cv-m-story">
              {[...versions].reverse().map((v) => <li key={v.id}><VersionRow project={project} v={v} s={s} /></li>)}
            </ol>
          </section>
        ) : null}

        {refs.length ? (
          <section className="cv-m-sec" aria-labelledby="cv-m-refs">
            <h3 className="label" id="cv-m-refs">References <span className="cv-m-n">{refs.length}</span></h3>
            <ul className="cv-m-refs">
              {refs.map((i) => (
                <li key={i.id} data-id={i.id}>
                  <Link to={routes.libraryItem(i.id)} className="cv-m-ref" aria-label={`${i.name}, ${KIND_LABEL[i.kind].one}. Open in the Library`}>
                    <span className="cv-m-ref-img">
                      {i.images[0] ? <img src={i.images[0]} alt="" loading="lazy" decoding="async" /> : <Icon name={KIND_LABEL[i.kind].icon} />}
                    </span>
                    <span className="cv-m-ref-t ellipsis">{i.name}</span>
                    <span className="cv-m-ref-k">{KIND_LABEL[i.kind].one}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {notes.length || pics.length ? (
          <section className="cv-m-sec" aria-labelledby="cv-m-board">
            <h3 className="label" id="cv-m-board">On the board</h3>
            {notes.length ? (
              <ul className="cv-m-notes">
                {notes.map((n) => (
                  <li key={n.id} data-id={n.id} className={n.kind === 'sticky' ? 'cv-m-sticky' : 'cv-m-text'}>{n.text}</li>
                ))}
              </ul>
            ) : null}
            {pics.length ? (
              <ul className="cv-m-pics">
                {pics.map((n) => (
                  <li key={n.id} data-id={n.id}><img src={n.src} alt={n.name} loading="lazy" decoding="async" /></li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {comments.length ? (
          <section className="cv-m-sec" aria-labelledby="cv-m-comments">
            <h3 className="label" id="cv-m-comments">Comments <span className="cv-m-n">{comments.length}</span></h3>
            <ul className="cv-m-comments">
              {comments.map((c) => {
                const by = sel.person(s, c.by);
                const replies = c.thread.length - 1;
                return (
                  <li key={c.id} data-id={c.id} className={`cv-m-comment${c.resolved ? ' is-resolved' : ''}`}>
                    <Avatar person={by} size="xs" />
                    <p className="cv-m-comment-t">{c.thread[0]?.text}</p>
                    <span className="cv-m-comment-m">
                      {by.short}{c.thread[0] ? ` · ${fmtAgo(c.thread[0].at)}` : ''}{replies ? ` · ${replies} ${replies === 1 ? 'reply' : 'replies'}` : ''}{c.resolved ? ' · Resolved' : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {empty ? (
          <div className="empty cv-m-empty">
            <b>Nothing on this canvas yet</b>
            <span>{canEdit ? 'Directions, text, sticky notes and comments you add on a computer show up here as a list.' : 'The studio hasn’t added anything here yet.'}</span>
          </div>
        ) : null}
      </div>

      {dirs.length ? (
        <div className="cv-m-bar glass">
          <button type="button" className="btn pri lg" onClick={() => navigate(routes.present(project.id, presentId))}>
            <Icon name="present" />Present
          </button>
        </div>
      ) : latest ? (
        <div className="cv-m-bar glass">
          <button type="button" className="btn lg" onClick={() => navigate(routes.project(project.id, { v: latest.n }))}>
            <Icon name="play" />Watch v{latest.n} in the Editor
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- one direction: the same reading order as Present, small ---------- */
function DirectionCard({ project, d, s }: { project: Project; d: Direction; s: State }) {
  const imgs = d.images.slice(0, 4);
  const likers = d.likes.map((id) => (id === s.viewer.personId ? 'You' : sel.person(s, id).short));
  const state = d.status === 'chosen' ? ', chosen' : d.status === 'passed' ? ', passed' : '';
  return (
    <article className={`cv-m-card${d.status === 'passed' ? ' passed' : ''}`} data-id={d.id}>
      <Link to={routes.present(project.id, d.id)} className="cv-m-hit" aria-label={`${d.code} ${d.title}${state}. Open in Present`}>
        <header className="cv-m-card-h">
          <span className="cv-code mono">{d.code}</span>
          <h3 className="ellipsis">{d.title}</h3>
          {d.status === 'chosen' ? <span className="cv-st on"><Icon name="check" />Chosen</span> : d.status === 'passed' ? <span className="cv-st">Passed</span> : null}
        </header>
        {imgs.length ? (
          <div className="cv-imgs cv-m-imgs" data-n={imgs.length}>
            {imgs.map((src, i) => (
              <div key={i} className="cv-img"><img src={src} alt="" loading="lazy" decoding="async" draggable={false} /></div>
            ))}
          </div>
        ) : null}
        <p className="cv-m-rat">{d.rationale}</p>
        <footer className="cv-m-card-f">
          {d.likes.length ? (
            <span className="cv-m-meta">
              <AvatarStack ids={d.likes} size="xs" max={3} />
              <span className="ellipsis">{likers.length === 1 ? `${likers[0]} ${likers[0] === 'You' ? 'like' : 'likes'} this` : `${likers.length} likes`}</span>
            </span>
          ) : <span className="cv-m-meta faint">No likes yet</span>}
          {d.comments.length ? <span className="cv-m-meta"><Icon name="note" />{d.comments.length}</span> : null}
          <span className="cv-m-go" aria-hidden="true"><Icon name="chevronRight" /></span>
        </footer>
      </Link>
    </article>
  );
}

/* ---------- one version on the storyboard ---------- */
function VersionRow({ project, v, s }: { project: Project; v: Version; s: State }) {
  const by = v.by === 'claude' ? 'Claude' : sel.person(s, v.by).short;
  const state = '' as string;
  const change = sel.versionChanges(s, v)[0]?.text;
  return (
    <Link to={routes.project(project.id, { v: v.n })} className="cv-m-ver" data-id={v.id} aria-label={`v${v.n} by ${by}${state ? `, ${state.toLowerCase()}` : ''}. Open in the Editor`}>
      <span className="cv-m-ver-img">
        {v.poster ? <img src={v.poster} alt="" loading="lazy" decoding="async" /> : null}
      </span>
      <span className="cv-m-ver-b">
        <span className="cv-m-ver-t"><b className="mono">v{v.n}</b>{state ? <span className="tag">{state}</span> : null}</span>
        {change ? <span className="cv-m-ver-c">{change}</span> : null}
        <span className="cv-m-ver-m">{by} · {fmtAgo(v.createdAt)}</span>
      </span>
      <Icon name="chevronRight" />
    </Link>
  );
}
