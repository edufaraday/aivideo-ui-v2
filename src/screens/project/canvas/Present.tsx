/* Present: the client-facing way to see a project's Directions. One direction at a time, big, quiet, with one
   decision (Choose this direction), a like and a short thread. The studio sees the same page with where the choice
   stands instead of the button. Rendered bare: no sidebar, no project top bar.
   On a phone this is how a client chooses: images first in a swipeable carousel, the words below, and Like and
   Choose in a bar under the thumb. Comments open in a bottom sheet. */
import {
  useCallback, useEffect, useMemo, useRef, useState,
  type CSSProperties, type FormEvent, type PointerEvent as RPointerEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { actions, fmtAgoLong, sel, useAppState } from '@/data/store';
import type { Direction, Project, State } from '@/data/types';
import { navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { Avatar, OrgLabel, Sheet } from '@/ui/parts';
import { copyText } from '@/ui/toast';
import { scrollBehavior, usePhone } from './usePhone';
import './present.css';

const AR: Record<string, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5 };

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

/** Who chose a direction, from what happened (the activity log). Undefined when nobody on record did. */
function whoChose(s: State, projectId: string, d: Direction): string | undefined {
  if (d.chosenBy) return d.chosenBy;
  const prefix = `${d.code} ${d.title}`;
  return s.activity.find((a) => a.projectId === projectId && a.verb === 'chose' && a.text.startsWith(prefix))?.actorId;
}

/** "Laura likes this", "You and Maya like this", "Laura, Maya and 2 others like this" */
function likeLine(s: State, ids: string[]): string {
  if (!ids.length) return '';
  const me = s.viewer.personId;
  const ordered = [...ids].sort((a, b) => (a === me ? -1 : b === me ? 1 : 0));
  const names = ordered.map((id) => (id === me ? 'You' : sel.person(s, id).short));
  const verb = names.length === 1 && names[0] !== 'You' ? 'likes' : 'like';
  if (names.length === 1) return `${names[0]} ${verb} this`;
  if (names.length === 2) return `${names[0]} and ${names[1]} like this`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]} like this`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others like this`;
}

/** Where the choice stands, in the studio's words, with the status kind for its dot. */
function studioLine(s: State, project: Project, d: Direction, chosen: Direction | undefined): [string, string] {
  const chooserId = chosen ? whoChose(s, project.id, chosen) : undefined;
  const chooser = chooserId ? sel.person(s, chooserId) : undefined;
  if (chosen) return chosen.id === d.id ? [`Chosen by ${chooser ? chooser.short : 'a reviewer'}`, 'approved'] : [`${chooser ? chooser.short : 'A reviewer'} chose ${chosen.code} ${chosen.title}`, 'concept'];
  return d.status === 'passed' ? ['Passed', 'concept'] : ['Waiting for a choice', 'concept'];
}

/** "2 h ago", "yesterday", or "on Nov 3" — reads after a verb ("chose this direction …") */
function when(iso: string): string {
  const t = fmtAgoLong(iso);
  return /ago$|^just now$|^yesterday$/.test(t) ? t : `on ${t}`;
}

/** "You", a first name, or a plain stand-in when nobody on record chose. */
function chooserName(s: State, project: Project, chosen: Direction): { who: string; mine: boolean } {
  const id = whoChose(s, project.id, chosen);
  const mine = !!id && id === s.viewer.personId;
  return { who: mine ? 'You' : id ? sel.person(s, id).short : s.viewer.role === 'studio' ? 'A reviewer' : 'Your team', mine };
}

export function Present({ project }: { project: Project }) {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const studio = s.viewer.role === 'studio';
  const dirs = useMemo(() => sel.directions(s, project.id), [s, project.id]);
  const found = dirs.findIndex((d) => d.id === query.get('d'));
  const idx = found >= 0 ? found : 0;
  const d = dirs[idx] as Direction | undefined;
  const overview = query.get('view') === 'all' && dirs.length > 0;
  const ar = AR[project.aspect] ?? 0.8;
  const mainRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const ids = dirs.map((x) => x.id).join(',');

  const go = useCallback((i: number) => {
    const t = dirs[Math.max(0, Math.min(dirs.length - 1, i))];
    if (t) setQuery({ d: t.id, view: null });
    // ids is the stable identity of the list; dirs itself is a fresh array on every store change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  const open = useCallback((id: string) => setQuery({ d: id, view: null }), []);
  const toggleOverview = useCallback(() => setQuery({ view: overview ? null : 'all' }), [overview]);
  const back = () => navigate(studio ? routes.canvas(project.id) : routes.home());

  // each direction (and the overview) starts at the top
  useEffect(() => { mainRef.current?.scrollTo({ top: 0, behavior: 'auto' }); }, [d?.id, overview]);

  // with many directions the strip scrolls sideways; keep the current card in view
  useEffect(() => {
    const strip = stripRef.current;
    const cur = strip?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!strip || !cur) return;
    const sr = strip.getBoundingClientRect(), cr = cur.getBoundingClientRect();
    if (cr.left < sr.left) strip.scrollLeft += cr.left - sr.left - 8;
    else if (cr.right > sr.right) strip.scrollLeft += cr.right - sr.right + 8;
  }, [idx, overview]);

  // warm the neighbours so moving between directions feels instant
  useEffect(() => {
    [dirs[idx - 1], dirs[idx + 1]].forEach((x) => x?.images.forEach((src) => { const im = new Image(); im.src = src; }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, ids]);

  // ←/→ between directions, G for the overview, Esc leaves it. The lightbox handles its own keys first,
  // and nothing moves while the comments sheet (or any other modal) is open.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || !dirs.length) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (e.key === 'g' || e.key === 'G') { e.preventDefault(); toggleOverview(); return; }
      if (overview) { if (e.key === 'Escape') { e.preventDefault(); setQuery({ view: null }); } return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [go, idx, overview, toggleOverview, dirs.length]);

  return (
    <div className={`pr${phone ? ' pr-phone' : ''}`} style={{ '--pr-ar': ar } as CSSProperties}>
      <header className="pr-top glass">
        <div className="pr-top-l">
          <button type="button" className="ib" onClick={back} aria-label={studio ? 'Back to the canvas' : 'Back to Home'} title={studio ? 'Back to the canvas' : 'Home'}>
            <Icon name="arrowLeft" />
          </button>
          <h1 className="pr-ptitle ellipsis" title={project.title}>{project.title}</h1>
          <span className="pr-crumb mute">Directions</span>
        </div>
        <p className="pr-pos" aria-live="polite">
          {!dirs.length ? null : overview ? <span className="mute">{dirs.length} directions</span> : d ? <><b>{d.code}</b> <span className="mute">of {dirs.length}</span></> : null}
        </p>
        <div className="pr-top-r">
          {dirs.length ? (
            <button type="button" className="ib" aria-pressed={overview} aria-label="Overview of all directions" title="Overview  G" onClick={toggleOverview}>
              <Icon name="grid" />
            </button>
          ) : null}
          {studio ? (
            <button type="button" className="btn sm ghost pr-tocanvas" onClick={() => navigate(`${routes.canvas(project.id)}${d && !overview ? `?d=${d.id}` : ''}`)}>
              <Icon name="frame" />Back to canvas
            </button>
          ) : null}
          {s.viewer.role !== 'guest' ? (
            <button type="button" className="ib pr-ava" aria-pressed={s.avaOpen} onClick={() => actions.avaToggle(!s.avaOpen)} aria-label="Ask AVA about these directions" title="Ask AVA  ⌘J">
              <NavIcon name="ava" active={s.avaOpen} />
            </button>
          ) : null}
        </div>
      </header>

      <div className="pr-main" ref={mainRef}>
        {!dirs.length || !d ? (
          <div className="pr-empty">
            <div className="empty">
              <b>No directions yet</b>
              <span>{studio ? 'Directions on this project’s canvas show up here, one at a time, the way reviewers see them.' : `When the studio shares directions for ${project.title}, you’ll choose one here.`}</span>
              {studio ? (
                <button type="button" className="btn" onClick={() => navigate(routes.canvas(project.id))}><Icon name="frame" />Back to canvas</button>
              ) : (
                <button type="button" className="btn" onClick={() => navigate(routes.home())}>Go home</button>
              )}
            </div>
          </div>
        ) : overview ? (
          <Overview project={project} dirs={dirs} current={d.id} onOpen={open} />
        ) : (
          phone
            ? <PhoneDirection key={d.id} project={project} d={d} dirs={dirs} studio={studio} onOpen={open} />
            : <DirectionView key={d.id} project={project} d={d} dirs={dirs} studio={studio} onOpen={open} />
        )}
      </div>

      {phone ? (
        d && !overview ? <PhoneDock project={project} d={d} dirs={dirs} idx={idx} studio={studio} go={go} /> : null
      ) : dirs.length > 1 && d && !overview ? (
        <nav className="pr-strip" aria-label="All directions">
          <span className="pr-prog" style={{ width: `${((idx + 1) / dirs.length) * 100}%` }} aria-hidden="true" />
          <button type="button" className="ib" aria-label="Previous direction" title="Previous  ←" onClick={() => go(idx - 1)} disabled={idx === 0}>
            <Icon name="chevronLeft" />
          </button>
          <div className="pr-strip-in" ref={stripRef}>
            <ol>
              {dirs.map((x, i) => (
                <li key={x.id}>
                  <button type="button" className="pr-sc" data-id={x.id} aria-current={i === idx ? 'step' : undefined} onClick={() => go(i)} aria-label={`${x.code} ${x.title}${x.status === 'chosen' ? ', chosen' : ''}${x.likes.length ? `, ${x.likes.length} ${x.likes.length === 1 ? 'like' : 'likes'}` : ''}`}>
                    <img src={x.images[0]} alt="" loading="lazy" decoding="async" />
                    <span className="pr-sc-t"><span className="mono">{x.code}</span><span className="ellipsis">{x.title}</span></span>
                    {x.status === 'chosen' ? (
                      <span className="pr-sc-s on" title="Chosen"><Icon name="check" /></span>
                    ) : x.likes.length ? (
                      <span className="pr-sc-s" title={likeLine(s, x.likes)}><Icon name="heart" />{x.likes.length}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <button type="button" className="ib" aria-label="Next direction" title="Next  →" onClick={() => go(idx + 1)} disabled={idx === dirs.length - 1}>
            <Icon name="chevronRight" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}

/* ====================================================================================================
   one direction
   ==================================================================================================== */

function DirectionView({ project, d, dirs, studio, onOpen }: { project: Project; d: Direction; dirs: Direction[]; studio: boolean; onOpen: (id: string) => void }) {
  const s = useAppState();
  const [order, setOrder] = useState<number[]>(() => d.images.map((_, i) => i));
  const [lightbox, setLightbox] = useState<number | null>(null);
  const shown = order.filter((i) => i < d.images.length);
  const hero = shown[0] ?? 0;
  const chosen = dirs.find((x) => x.status === 'chosen');
  const closeLightbox = useCallback(() => setLightbox(null), []);

  const swap = (pos: number) => setOrder((o) => {
    const n = o.filter((i) => i < d.images.length);
    [n[0], n[pos]] = [n[pos], n[0]];
    return n;
  });

  return (
    <article className="pr-dir" data-id={d.id} aria-labelledby={`pr-t-${d.id}`}>
      <div className="pr-text">
        <div className="pr-kicker">
          <span className="label">Direction {d.code}</span>
          {d.status === 'passed' ? <span className="tag">Passed</span> : null}
          {studio ? <button type="button" className="pr-id mono" onClick={() => void copyText(d.id, 'Direction ID copied')} title="Copy direction ID" aria-label={`Copy direction ID ${d.id}`}>{d.id}</button> : null}
        </div>
        <h2 className="pr-title" id={`pr-t-${d.id}`}>{d.title}</h2>
        <p className="pr-rat">{d.rationale}</p>

        {studio ? <StudioDecision project={project} d={d} chosen={chosen} /> : <ClientDecision project={project} d={d} chosen={chosen} onOpen={onOpen} />}
        <LikeRow d={d} s={s} />
        <Comments d={d} s={s} />
      </div>

      {d.images.length ? (
        <div className="pr-imgs">
          <button type="button" className="pr-hero" onClick={() => setLightbox(hero)} aria-label={`View image ${hero + 1} of ${d.images.length} full screen`}>
            <img key={d.images[hero]} src={d.images[hero]} alt={`${d.code} ${d.title}, image ${hero + 1} of ${d.images.length}`} />
            <span className="pr-hero-hint pill-dark" aria-hidden="true"><Icon name="fullscreen" /></span>
          </button>
          {shown.length > 1 ? (
            <ul className="pr-thumbs" aria-label="More images">
              {shown.slice(1).map((imgIdx, k) => (
                <li key={imgIdx}>
                  <button type="button" className="pr-thumb" onClick={() => swap(k + 1)} aria-label={`Show image ${imgIdx + 1} large`}>
                    <img src={d.images[imgIdx]} alt="" loading="lazy" decoding="async" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {lightbox !== null ? <Lightbox images={d.images} start={lightbox} title={`${d.code} ${d.title}`} onClose={closeLightbox} /> : null}
    </article>
  );
}

function ClientDecision({ project, d, chosen, onOpen }: { project: Project; d: Direction; chosen?: Direction; onOpen: (id: string) => void }) {
  const s = useAppState();
  const { who, mine } = chosen ? chooserName(s, project, chosen) : { who: '', mine: false };

  if (chosen && chosen.id === d.id) {
    return (
      <div className="pr-decide">
        <div className="pr-done" role="status">
          <span className="pr-done-ic" aria-hidden="true"><Icon name="check" /></span>
          <div>
            <p><b>{who} chose {d.code} {d.title}.</b> The studio will start producing it, and you’ll see the first cut here.</p>
            {mine ? <button type="button" className="btn ghost sm" onClick={() => actions.unchooseDirection(d.id)}>Undo</button> : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pr-decide">
      {chosen ? (
        <p className="pr-other">
          <Icon name="check" />
          <span>{who} chose <button type="button" className="pr-link" onClick={() => onOpen(chosen.id)}>{chosen.code} {chosen.title}</button>.</span>
        </p>
      ) : null}
      <button type="button" className={`btn lg ${chosen ? 'line' : 'pri'}`} onClick={() => actions.chooseDirection(d.id)}>
        {chosen ? `Choose ${d.code} instead` : 'Choose this direction'}
      </button>
      {!chosen ? <p className="pr-hintline">The studio hears about it right away. You can undo it.</p> : null}
    </div>
  );
}

function StudioDecision({ project, d, chosen }: { project: Project; d: Direction; chosen?: Direction }) {
  const s = useAppState();
  const [line, kind] = studioLine(s, project, d, chosen);
  return (
    <div className="pr-decide">
      <div className="pr-studio">
        <span className={`status ${kind}`}>{line}</span>
      </div>
    </div>
  );
}

function LikeRow({ d, s }: { d: Direction; s: State }) {
  const liked = d.likes.includes(s.viewer.personId);
  const line = likeLine(s, d.likes);
  return (
    <div className="pr-like">
      <button type="button" className="btn line sm" aria-pressed={liked} onClick={() => actions.toggleLike(d.id)} aria-label={`Like ${d.code} ${d.title}${d.likes.length ? `, ${d.likes.length} ${d.likes.length === 1 ? 'like' : 'likes'}` : ''}`}>
        <Icon name="heart" />
        {liked ? 'Liked' : 'Like'}
        {d.likes.length ? <span className="pr-n">{d.likes.length}</span> : null}
      </button>
      {line ? <span className="t-small mute">{line}</span> : null}
    </div>
  );
}

function Comments({ d, s }: { d: Direction; s: State }) {
  return (
    <section className="pr-comments" aria-label={`Comments on ${d.code}`}>
      {d.comments.length ? (
        <>
          <h3 className="pr-comments-h label">Comments <span className="count">{d.comments.length}</span></h3>
          <CommentList d={d} s={s} />
        </>
      ) : null}
      <CommentForm d={d} s={s} />
    </section>
  );
}

function CommentList({ d, s }: { d: Direction; s: State }) {
  const me = sel.me(s);
  return (
    <ul className="pr-clist">
      {d.comments.map((c) => {
        const p = sel.person(s, c.authorId);
        return (
          <li key={c.id} className="pr-c" data-id={c.id}>
            <Avatar person={p} size="xs" />
            <div>
              <p className="pr-c-h"><b>{p.id === me.id ? 'You' : p.name}</b><OrgLabel person={p} /><span className="faint t-micro">{fmtAgoLong(c.createdAt)}</span></p>
              <p className="pr-c-b">{c.body}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CommentForm({ d, s, onPosted }: { d: Direction; s: State; onPosted?: () => void }) {
  const [text, setText] = useState('');
  const me = sel.me(s);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    actions.commentDirection(d.id, text);
    setText('');
    onPosted?.();
  };
  return (
    <form className="pr-compose" onSubmit={submit}>
      <Avatar person={me} size="sm" />
      <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Comment on ${d.code}…`} aria-label={`Comment on ${d.code} ${d.title}`} enterKeyHint="send" />
      <button type="submit" className="ib sm" aria-label="Post comment" title="Post  ↵" disabled={!text.trim()}>
        <Icon name="send" />
      </button>
    </form>
  );
}

/* ====================================================================================================
   phones: images first, words below, the decision under the thumb
   ==================================================================================================== */

function PhoneDirection({ project, d, dirs, studio, onOpen }: { project: Project; d: Direction; dirs: Direction[]; studio: boolean; onOpen: (id: string) => void }) {
  const s = useAppState();
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [comments, setComments] = useState(false);
  const closeLightbox = useCallback(() => setLightbox(null), []);
  const closeComments = useCallback(() => setComments(false), []);
  const chosen = dirs.find((x) => x.status === 'chosen');
  const { who } = chosen ? chooserName(s, project, chosen) : { who: '' };
  const likes = likeLine(s, d.likes);
  const last = d.comments[d.comments.length - 1];
  const lastBy = last ? sel.person(s, last.authorId) : undefined;
  const n = d.comments.length;

  return (
    <article className="pr-mdir" data-id={d.id} aria-labelledby={`pr-t-${d.id}`}>
      {d.images.length ? <Carousel images={d.images} label={`${d.code} ${d.title}`} onOpen={setLightbox} /> : null}

      <div className="pr-mtext">
        <div className="pr-kicker">
          <span className="label">Direction {d.code}</span>
          {d.status === 'passed' ? <span className="tag">Passed</span> : null}
        </div>
        <h2 className="pr-title" id={`pr-t-${d.id}`}>{d.title}</h2>
        <p className="pr-rat">{d.rationale}</p>

        {chosen ? (
          chosen.id === d.id ? (
            <p className="pr-other"><Icon name="check" /><span><b>{who} chose this direction</b>{chosen.chosenAt ? ` ${when(chosen.chosenAt)}` : ''}.{studio ? '' : ' The studio will start producing it.'}</span></p>
          ) : (
            <p className="pr-other"><Icon name="check" /><span>{who} chose <button type="button" className="pr-link" onClick={() => onOpen(chosen.id)}>{chosen.code} {chosen.title}</button>.</span></p>
          )
        ) : null}
        {likes ? <p className="pr-mlikes"><Icon name="heart" />{likes}</p> : null}

        <button type="button" className="pr-mcom" aria-haspopup="dialog" onClick={() => setComments(true)}>
          <Icon name="note" />
          <span className="pr-mcom-b">
            <b>{n ? `${n} ${n === 1 ? 'comment' : 'comments'}` : 'Add a comment'}</b>
            {last && lastBy ? (
              <span className="ellipsis">{lastBy.id === s.viewer.personId ? 'You' : lastBy.short}: {last.body}</span>
            ) : (
              <span className="ellipsis">{studio ? 'Reviewers see every comment' : 'The studio sees every comment'}</span>
            )}
          </span>
          <Icon name="chevronRight" />
        </button>
      </div>

      <Sheet open={comments} onClose={closeComments} label={`Comments on ${d.code} ${d.title}`} className="pr-sheet">
        <CommentsSheet d={d} s={s} onClose={closeComments} />
      </Sheet>
      {lightbox !== null ? <Lightbox images={d.images} start={lightbox} title={`${d.code} ${d.title}`} onClose={closeLightbox} /> : null}
    </article>
  );
}

function CommentsSheet({ d, s, onClose }: { d: Direction; s: State; onClose: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const n = d.comments.length;
  // open at the newest comment, and follow the thread as people post
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [n]);
  return (
    <>
      <header className="pr-sheet-h">
        <span className="pr-sheet-grip" aria-hidden="true" />
        <div className="pr-sheet-t">
          <h2>Comments{n ? <span className="count">{n}</span> : null}</h2>
          <span className="ellipsis">{d.code} · {d.title}</span>
        </div>
        <button type="button" className="ib" onClick={onClose} aria-label="Close comments"><Icon name="close" /></button>
      </header>
      <div className="pr-sheet-b" ref={listRef}>
        {n ? <CommentList d={d} s={s} /> : <p className="pr-sheet-empty">No comments on {d.code} yet. Say what works and what doesn’t; the studio reads every one.</p>}
      </div>
      <div className="pr-sheet-f">
        <CommentForm d={d} s={s} />
      </div>
    </>
  );
}

/** Full-width images, one at a time. Native scroll snapping does the swiping, so it stays smooth under a thumb;
    the dots follow the scroll position, read once per frame. */
function Carousel({ images, label, onOpen }: { images: string[]; label: string; onOpen: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const n = images.length;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const w = el.clientWidth || 1;
      setAt(Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / w))));
    };
    const onScroll = () => { if (!raf) raf = window.requestAnimationFrame(read); };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [n]);

  const goTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * el.clientWidth, behavior: scrollBehavior() });
  };

  return (
    <div className="pr-car" role="region" aria-roledescription="carousel" aria-label={`${label}, ${n} ${n === 1 ? 'image' : 'images'}`}>
      <div className="pr-car-track" ref={ref}>
        {images.map((src, i) => (
          <button
            key={src + i}
            type="button"
            className="pr-slide"
            aria-label={`Image ${i + 1} of ${n}. View full screen`}
            onClick={() => onOpen(i)}
          >
            <img src={src} alt={`${label}, image ${i + 1} of ${n}`} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" draggable={false} />
          </button>
        ))}
      </div>
      {n > 1 ? (
        <>
          <span className="pr-car-n pill-dark mono" aria-hidden="true">{at + 1} / {n}</span>
          <div className="pr-dots" aria-hidden="true">
            {images.map((src, i) => <span key={src + i} className="pr-dot" data-on={i === at ? 'true' : undefined} />)}
          </div>
          {/* with a mouse there is no swipe: small arrows, shown only to fine pointers */}
          <button type="button" className="pr-car-btn prev" tabIndex={-1} aria-hidden="true" onClick={() => goTo(at - 1)} disabled={at === 0}><Icon name="chevronLeft" /></button>
          <button type="button" className="pr-car-btn next" tabIndex={-1} aria-hidden="true" onClick={() => goTo(at + 1)} disabled={at === n - 1}><Icon name="chevronRight" /></button>
        </>
      ) : null}
    </div>
  );
}

/** The bottom of the phone: which direction you're on, then Like and the decision. */
function PhoneDock({ project, d, dirs, idx, studio, go }: { project: Project; d: Direction; dirs: Direction[]; idx: number; studio: boolean; go: (i: number) => void }) {
  const s = useAppState();
  const liked = d.likes.includes(s.viewer.personId);
  const chosen = dirs.find((x) => x.status === 'chosen');
  const n = d.likes.length;

  let decision: ReactNode;
  if (studio) {
    const [line, kind] = studioLine(s, project, d, chosen);
    decision = <span className={`status ${kind} pr-dock-st`}><span className="ellipsis">{line}</span></span>;
  } else if (chosen && chosen.id === d.id) {
    const { who, mine } = chooserName(s, project, chosen);
    decision = (
      <div className="pr-dock-done" role="status">
        <span className="pr-done-ic" aria-hidden="true"><Icon name="check" /></span>
        <b className="ellipsis">{who} chose {d.code}</b>
        {mine ? <button type="button" className="btn ghost sm" onClick={() => actions.unchooseDirection(d.id)}>Undo</button> : null}
      </div>
    );
  } else {
    decision = (
      <button type="button" className={`btn lg ${chosen ? 'line' : 'pri'} pr-dock-go`} onClick={() => actions.chooseDirection(d.id)}>
        {chosen ? `Choose ${d.code} instead` : 'Choose this direction'}
      </button>
    );
  }

  return (
    <div className="pr-dock glass">
      {dirs.length > 1 ? (
        <nav className="pr-pager" aria-label="Directions">
          <button type="button" className="ib" aria-label="Previous direction" onClick={() => go(idx - 1)} disabled={idx === 0}>
            <Icon name="chevronLeft" />
          </button>
          <p aria-live="polite"><b className="mono">{d.code}</b><span className="mute">{idx + 1} of {dirs.length}</span></p>
          <button type="button" className="ib" aria-label="Next direction" onClick={() => go(idx + 1)} disabled={idx === dirs.length - 1}>
            <Icon name="chevronRight" />
          </button>
        </nav>
      ) : null}
      <div className="pr-dock-act">
        <button
          type="button"
          className="btn line lg pr-dock-like"
          aria-pressed={liked}
          onClick={() => actions.toggleLike(d.id)}
          aria-label={`${liked ? 'Liked' : 'Like'} ${d.code}${n ? `, ${n} ${n === 1 ? 'like' : 'likes'}` : ''}`}
        >
          <Icon name="heart" />
          {n ? <span className="pr-n">{n}</span> : null}
        </button>
        {decision}
      </div>
    </div>
  );
}

/* ====================================================================================================
   overview: every direction at once
   ==================================================================================================== */

function Overview({ project, dirs, current, onOpen }: { project: Project; dirs: Direction[]; current: string; onOpen: (id: string) => void }) {
  const s = useAppState();
  return (
    <section className="pr-ov" aria-labelledby="pr-ov-t">
      <header className="pr-ov-h">
        <p className="label">{dirs.length} directions</p>
        <h2 className="pr-ov-title" id="pr-ov-t">{project.title}</h2>
        {project.brief ? <p className="pr-ov-brief">{project.brief}</p> : null}
      </header>
      <ul className="pr-ov-grid">
        {dirs.map((d) => (
          <li key={d.id}>
            <article className="pr-oc" data-id={d.id} data-current={d.id === current ? 'true' : undefined}>
              <div className="media pr-oc-img">{d.images[0] ? <img src={d.images[0]} alt="" loading="lazy" decoding="async" /> : null}</div>
              <div className="pr-oc-b">
                <div className="pr-oc-k">
                  <span className="pr-code mono">{d.code}</span>
                  {d.status === 'chosen' ? <span className="pr-st"><Icon name="check" />Chosen</span> : d.status === 'passed' ? <span className="pr-st mute">Passed</span> : null}
                </div>
                <h3 className="pr-oc-t">{d.title}</h3>
                <p className="pr-oc-r">{d.rationale}</p>
                <div className="pr-oc-f">
                  {d.likes.length ? <span className="pr-lk" title={likeLine(s, d.likes)}><Icon name="heart" />{d.likes.length}</span> : null}
                  {d.comments.length ? <span className="pr-lk"><Icon name="note" />{d.comments.length}</span> : null}
                  <span>{d.images.length} {d.images.length === 1 ? 'image' : 'images'}</span>
                </div>
              </div>
              <button type="button" className="pr-oc-hit" aria-label={`Open ${d.code} ${d.title}`} onClick={() => onOpen(d.id)} />
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ====================================================================================================
   lightbox
   ==================================================================================================== */

function Lightbox({ images, start, title, onClose }: { images: string[]; start: number; title: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const ref = useRef<HTMLDivElement>(null);
  const n = images.length;
  // a horizontal swipe (touch or mouse) changes image; only the start and end are read, nothing per move
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || n < 2) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const st = swipe.current;
    swipe.current = null;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    swiped.current = true;
    setI((x) => (x + (dx < 0 ? 1 : -1) + n) % n);
  };

  // focus moves in, and goes back to where it was on close
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('.pr-lb-close')?.focus();
    return () => { prev?.focus?.(); };
  }, []);

  // capture phase, so ←/→ and Esc belong to the lightbox while it is open
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setI((x) => (x + 1) % n); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setI((x) => (x - 1 + n) % n); }
      else if (e.key === 'Tab') {
        const els = [...(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
        if (!els.length) return;
        const at = els.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        els[(at + (e.shiftKey ? -1 : 1) + els.length) % els.length].focus();
      } else if (e.key === 'g' || e.key === 'G') { e.stopPropagation(); }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [n, onClose]);

  return createPortal(
    <div className="pr-lb" role="dialog" aria-modal="true" aria-label={`${title}, image ${i + 1} of ${n}`} ref={ref} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <button type="button" className="pr-lb-btn pr-lb-close" onClick={onClose} aria-label="Close" title="Close  Esc"><Icon name="close" /></button>
      {n > 1 ? <button type="button" className="pr-lb-btn pr-lb-prev" onClick={() => setI((x) => (x - 1 + n) % n)} aria-label="Previous image" title="Previous  ←"><Icon name="chevronLeft" /></button> : null}
      <div
        className="pr-lb-img"
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={() => { swipe.current = null; }}
        onClick={(e) => {
          if (swiped.current) { swiped.current = false; return; }
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img key={images[i]} src={images[i]} alt={`${title}, image ${i + 1} of ${n}`} draggable={false} />
      </div>
      {n > 1 ? <button type="button" className="pr-lb-btn pr-lb-next" onClick={() => setI((x) => (x + 1) % n)} aria-label="Next image" title="Next  →"><Icon name="chevronRight" /></button> : null}
      <p className="pr-lb-cap"><span>{title}</span><span className="mono">{i + 1} / {n}</span></p>
    </div>,
    document.body,
  );
}
