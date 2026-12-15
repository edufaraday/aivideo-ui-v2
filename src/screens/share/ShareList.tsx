/* The first page of a review link that shares several videos (renders from several timelines): a calm page of
   cards, like a shared Drive folder. Each card is one video: its poster (a muted preview plays under a mouse), length,
   name, version and age, where it stands with the viewer, and how many notes it has. A card opens that video's
   preview with its comments. Every poster sits whole in the same square frame, whatever the video's shape, so the
   cards line up in equal columns. Grid or a plain list on a computer; two columns of square cards on a phone. */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { actions, fmtAgoLong, fmtTime, sel, useAppState } from '@/data/store';
import type { Aspect, Project, ProjectStatus, Timeline, Version } from '@/data/types';
import { Link, navigate, routes } from '@/app/router';
import { Icon, Logo } from '@/ui/Icon';
import { Menu, Segmented } from '@/ui/parts';
import { copyText } from '@/ui/toast';
import { isOpen, notesFor, prefersReducedMotion, readLS, versionsFor, writeLS } from '@/screens/project/video/model';
import { usePhone } from '@/screens/project/video/hooks';
import { BriefLink, hasBrief } from './brief';
import { arOf, arStyle, useTrueShape } from '@/screens/project/media/frame';

type View = 'grid' | 'list';
const VIEW_KEY = 'aivideo.share.view';

type Item = {
  t: Timeline;
  v?: Version;
  notes: number;
  open: number;
  st: ProjectStatus | 'unsent';
  words: string;
  href: string;
};

const ratio = (a: Aspect) => a.replace(':', ' / ');

export function ShareList({ project: p, timelines, staleLink }: { project: Project; timelines: Timeline[]; staleLink: boolean }) {
  const s = useAppState();
  const phone = usePhone();
  const role = s.viewer.role;
  const studio = role === 'studio';
  const guest = role === 'guest';
  const me = sel.me(s);
  const name = guest ? s.guestName || 'Guest' : me.name;
  const [view, setView] = useState<View>(() => (readLS(VIEW_KEY) === 'list' ? 'list' : 'grid'));
  const pick = (x: View) => { setView(x); writeLS(VIEW_KEY, x); };
  const shown: View = phone ? 'grid' : view;

  const items: Item[] = timelines.map((t) => {
    const vs = versionsFor(s, p, 'share', t);
    const v = vs.find((x) => x.id === t.reviewVersionId) ?? vs[vs.length - 1];
    const ns = v ? notesFor(s, p, v, 'share') : [];
    const open = ns.filter(isOpen).length;
    const approved = !!v && t.approvedVersionId === v.id;
    const st: Item['st'] = !t.reviewVersionId ? 'unsent' : approved ? 'approved' : open ? 'changes' : 'review';
    const words = st === 'unsent' ? 'Not sent yet'
      : st === 'approved' ? 'Approved'
      : st === 'changes' ? 'Changes requested'
      : 'In review';
    return { t, v, notes: ns.length, open, st, words, href: routes.share(p.shareId ?? '', { tl: t.id }) };
  });

  // the list's small thumbnails share one shape (the grid's cards are all square frames)
  const shapes = [...new Set(timelines.map((t) => t.aspect))];
  const box: Aspect = shapes.length === 1 ? shapes[0] : '4:5';
  const listFrame = { ['--sh-ar' as string]: ratio(box) };

  const n = items.length;
  const approvedN = items.filter((i) => i.st === 'approved').length;
  const changesN = items.filter((i) => i.st === 'changes').length;
  const waitingN = items.filter((i) => i.st === 'review').length;
  const title = `${n} videos for review`;
  const summary = [
  ].filter(Boolean);

  const back = routes.project(p.id);
  const more = [
    { header: `Reviewing as ${name}` },
    { label: 'Copy link to this page', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
    ...(guest && s.guestName ? [{ label: 'Change your name', icon: 'user', onSelect: () => actions.setGuestName('') }] : []),
    ...(studio ? [{ label: 'Back to the project', icon: 'arrowLeft', onSelect: () => navigate(back) }] : []),
    ...(guest ? ['sep' as const, { label: 'Leave guest preview', icon: 'logout', onSelect: () => { actions.viewAs('studio'); navigate(routes.project(p.id)); } }] : []),
  ];

  return (
    <div className={`sh${studio ? ' has-banner' : ''}${phone ? ' m' : ''}`} data-id={p.id}>
      <header className="sh-bar glass">
        <div className="sh-l">
          {guest ? (
            <span className="sh-logo"><Logo height={phone ? 11 : 14} /></span>
          ) : (
            <Link to="/" className="sh-logo" aria-label="aivideo.com, Home"><Logo height={phone ? 11 : 14} /></Link>
          )}
          <span className="sh-div" aria-hidden="true" />
          <span className="sh-title ellipsis" title={p.title}>{p.title}</span>
        </div>
        <div className="sh-r">
          {hasBrief(s, p.id) ? <BriefLink project={p} phone={phone} /> : null}
          {!phone ? <span className="sh-who">Reviewing as <b>{name}</b></span> : null}
          {guest && !phone ? (
            <button type="button" className="btn xs ghost" onClick={() => { actions.viewAs('studio'); navigate(routes.project(p.id)); }}>Leave guest preview</button>
          ) : null}
          <Menu align="end" width={260} items={more} trigger={(t) => <button type="button" className="ib sh-more" {...t} aria-label="More"><Icon name="more" /></button>} />
        </div>
      </header>

      {studio ? (
        <div className="sh-banner" role="note">
          <Icon name="eye" size={16} />
          <span>{phone ? 'You’re seeing what reviewers see.' : 'You’re seeing the review link as reviewers see it: the videos sent for review, each with its comments.'}</span>
          <button type="button" className="btn xs line" onClick={() => navigate(back)}>{phone ? 'Back' : 'Back to the project'}</button>
        </div>
      ) : null}

      {/* the app's <main> already holds this page */}
      <div className="sh-page">
        <section className="sh-page-in" aria-labelledby="sh-lh-t">
          <header className="sh-lh">
            <div className="sh-lh-c">
              <p className="label">Review</p>
              <h1 className="t-title sh-lh-t" id="sh-lh-t">{title}</h1>
              {p.brief ? <p className="sh-lh-brief" title={p.brief}>{p.brief}</p> : null}
              {summary.length ? (
                <p className="sh-lh-sum">{summary.map((x, i) => <span key={i}>{x}</span>)}</p>
              ) : null}
              {staleLink ? <p className="sh-lh-note" role="status"><Icon name="clock" size={14} />The video in that link isn’t shared here any more. These are.</p> : null}
            </div>
            {!phone ? (
              <Segmented<View>
                size="sm"
                label="Show as"
                value={view}
                onChange={pick}
                options={[{ value: 'grid', label: '', icon: 'grid', ariaLabel: 'Grid' }, { value: 'list', label: '', icon: 'list', ariaLabel: 'List' }]}
              />
            ) : null}
          </header>

          {shown === 'grid' ? (
            <ul className="sh-grid" aria-label="Videos">
              {items.map((it) => <li key={it.t.id}><Card it={it} /></li>)}
            </ul>
          ) : (
            <table className="sh-table" aria-label="Videos" style={listFrame}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Version</th>
                  <th scope="col">Updated</th>
                  <th scope="col">Notes</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.t.id} data-id={it.t.id} onClick={(e) => { if (!(e.target as Element).closest('a')) navigate(it.href); }}>
                    <td>
                      <Link to={it.href} className="sh-tname">
                        <span className="sh-tthumb" aria-hidden="true">{it.v ? <img src={it.v.poster} alt="" loading="lazy" decoding="async" /> : null}</span>
                        <span className="ellipsis">{it.t.name}</span>
                      </Link>
                    </td>
                    <td className="mono">{it.v ? `v${it.v.n}` : '–'}</td>
                    <td>{it.v ? fmtAgoLong(it.v.createdAt) : '–'}</td>
                    <td className="num">{it.notes ? <span className="sh-cc"><Icon name="note" size={14} />{it.notes}</span> : <span className="faint">None</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

export function StatusLine({ it }: { it: Item }) {
  if (it.st === 'approved') return <span className="sh-ok"><Icon name="checkCircle" size={14} />Approved</span>;
  if (it.st === 'unsent') return <span className="status concept">{it.words}</span>;
  return <span className={`status ${it.st}`}>{it.words}</span>;
}

/** One video, in a square frame: its poster whole and centred, whatever its shape. Under a mouse its preview plays
    muted, in the same box, after a short rest; touch and keyboard just open it. */
function Card({ it }: { it: Item }) {
  const [hot, setHot] = useState(false);
  const [live, setLive] = useState(false);
  const timer = useRef(0);
  const { ar, measure } = useTrueShape(it.v?.poster, arOf(it.t.aspect));
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const enter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !it.v || prefersReducedMotion()) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHot(true), 180);
  };
  const leave = () => { window.clearTimeout(timer.current); setHot(false); setLive(false); };
  const label = `${it.t.name}${it.v ? `, v${it.v.n}` : ''}${it.notes ? `, ${it.notes} ${it.notes === 1 ? 'note' : 'notes'}` : ''}`;

  return (
    <Link to={it.href} className={`sh-card${live ? ' live' : ''}`} data-id={it.t.id} onPointerEnter={enter} onPointerLeave={leave} aria-label={label}>
      <div className="sh-thumb" aria-hidden="true">
        {it.v ? (
          <>
            <span className="sh-fit">
              <span className="sh-pic" style={arStyle(ar)}>
                <img src={it.v.poster} alt="" loading="lazy" decoding="async" draggable={false} onLoad={measure} />
                {hot ? (
                  <video className="sh-vid" src={it.v.src} muted loop playsInline autoPlay preload="auto" onPlaying={() => setLive(true)} />
                ) : null}
              </span>
            </span>
            <span className="sh-playic"><Icon name="play" /></span>
          </>
        ) : (
          <span className="sh-none"><Icon name="film" size={24} /></span>
        )}
      </div>
      <div className="sh-card-b">
        <span className="sh-card-t" title={it.t.name}>{it.t.name}</span>
        <span className="sh-card-m ellipsis">{it.v ? <><span className="mono">v{it.v.n}</span> · {fmtAgoLong(it.v.createdAt)}</> : 'Nothing rendered yet'}</span>
        <span className="sh-card-s">
          {it.notes ? <span className="sh-cc" title={`${it.notes} ${it.notes === 1 ? 'note' : 'notes'}${it.open ? `, ${it.open} open` : ''}`}><Icon name="note" size={14} />{it.notes}</span> : null}
        </span>
      </div>
    </Link>
  );
}
