/* The first page of the link to all videos: what was shared, by whom, and the videos in their folders.
   Folders are the row of names under the title (one press shows that folder alone); below it the videos stand folder
   by folder, each as a card: its poster (a muted preview plays under a mouse), name, version, length, and how many
   notes it has. A card opens that video with its notes beside it.
   The count of notes turns the same page into every note left across the set, video by video; one opens its video
   at that moment, with its drawing on the frame. Two columns of cards on a phone. */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { actions, fmtAgo, fmtTime, sel, useAppState } from '@/data/store';
import type { Note, Project, Timeline, Version } from '@/data/types';
import { Link, navigate, routes } from '@/app/router';
import { Icon, Logo } from '@/ui/Icon';
import { Avatar, Menu, Timecode } from '@/ui/parts';
import { copyText } from '@/ui/toast';
import { prefersReducedMotion, versionsFor } from '@/screens/project/video/model';
import { usePhone } from '@/screens/project/video/hooks';
import { BriefLink, hasBrief } from './brief';
import { notesOn, folderCount, inFolders, tally } from './model';
import { arOf, arStyle, useTrueShape } from '@/screens/project/media/frame';

type Item = { t: Timeline; v?: Version; notes: Note[]; href: string };

/** the folder a person was looking at, kept while they go into a video and come back */
const lastFolder = new Map<string, string>();

export function ShareList({ project: p, timelines, staleLink }: { project: Project; timelines: Timeline[]; staleLink: boolean }) {
  const s = useAppState();
  const phone = usePhone();
  const role = s.viewer.role;
  const studio = role === 'studio';
  const guest = role === 'guest';
  const me = sel.me(s);
  const name = guest ? s.guestName || 'Guest' : me.name;
  const sid = p.shareId ?? '';
  const [folder, setFolder] = useState(() => lastFolder.get(sid) ?? '');
  const [talk, setTalk] = useState(false);

  const item = (t: Timeline): Item => {
    const vs = versionsFor(s, p, 'share', t);
    const v = vs.find((x) => x.id === t.reviewVersionId) ?? vs[vs.length - 1];
    return { t, v, notes: notesOn(s, p, v), href: routes.share(sid, { tl: t.id }) };
  };
  // a folder is known by its name; the videos in no folder go by '·'
  const groups = inFolders(timelines).map((g) => ({ key: g.name || '·', name: g.name, items: g.items.map(item) }));
  const folders = folderCount(groups);
  const pickable = groups.length > 1;
  const here = pickable && groups.some((g) => g.key === folder) ? folder : '';
  const shown = here ? groups.filter((g) => g.key === here) : groups;
  const all = groups.flatMap((g) => g.items);
  const total = all.reduce((n, i) => n + i.notes.length, 0);
  const by = sel.lead(s, p);
  const sharer = by ? sel.person(s, by) : undefined;
  const pick = (f: string) => { setFolder(f); lastFolder.set(sid, f); };

  const back = routes.project(p.id);
  const more = [
    { header: `Reviewing as ${name}` },
    { label: 'Copy link to this page', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
    ...(guest && s.guestName ? [{ label: 'Change your name', icon: 'user', onSelect: () => actions.setGuestName('') }] : []),
    ...(studio ? [{ label: 'Back to the project', icon: 'arrowLeft', onSelect: () => navigate(back) }] : []),
    ...(guest ? ['sep' as const, { label: 'Leave guest preview', icon: 'logout', onSelect: () => { actions.viewAs('studio'); navigate(routes.project(p.id)); } }] : []),
  ];

  return (
    <div className={`sh${studio ? ' has-banner' : ''}${phone ? ' m' : ''}`} data-id={p.id} data-link="all">
      <header className="sh-bar glass">
        <div className="sh-l">
          {guest ? (
            <span className="sh-logo"><Logo height={phone ? 11 : 14} /></span>
          ) : (
            <Link to="/" className="sh-logo" aria-label="aivideo.com, Home"><Logo height={phone ? 11 : 14} /></Link>
          )}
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
          <span>{phone ? 'This is what the link opens.' : 'This is what the link to all videos opens: the videos you ticked, in their folders, each with its comments.'}</span>
          <button type="button" className="btn xs line" onClick={() => navigate(back)}>{phone ? 'Back' : 'Back to the project'}</button>
        </div>
      ) : null}

      {/* the app's <main> already holds this page */}
      <div className="sh-page">
        <section className="sh-page-in" aria-labelledby="sh-lh-t">
          <header className="sh-lh">
            <h1 className="t-title sh-lh-t" id="sh-lh-t">{p.title}</h1>
            <p className="sh-lh-by">
              {sharer ? <><Avatar person={sharer} size="xs" /><span><b>{sharer.name}</b> shared {tally(all.length, folders)} with you</span></> : <span>{tally(all.length, folders)}</span>}
            </p>
            {staleLink ? <p className="sh-lh-note" role="status"><Icon name="clock" size={14} />The video in that link isn’t shared here any more. These are.</p> : null}
          </header>

          <div className="sh-nav">
            {pickable ? (
              <div className="sh-fs" role="group" aria-label="Folders">
                <button type="button" aria-pressed={!here} onClick={() => pick('')}>All<span className="n">{all.length}</span></button>
                {groups.map((g) => (
                  <button key={g.key} type="button" data-folder={g.name} aria-pressed={here === g.key} onClick={() => pick(g.key)}>
                    {g.name || 'Other'}<span className="n">{g.items.length}</span>
                  </button>
                ))}
              </div>
            ) : <span />}
            {total ? (
              <button type="button" className="sh-talk" aria-pressed={talk} onClick={() => setTalk((x) => !x)} title={talk ? 'Back to the videos' : 'Every comment, video by video'}>
                <Icon name="note" size={15} />{total} {total === 1 ? 'comment' : 'comments'}
              </button>
            ) : null}
          </div>

          {talk ? (
            <Talk groups={shown} />
          ) : shown.map((g) => (
            <section key={g.key} className="sh-sec" aria-label={g.name || 'Videos'}>
              {pickable && !here ? <h2 className="sh-sec-h">{g.name ? <><Icon name="folder" size={16} />{g.name}</> : 'Other'}</h2> : null}
              <ul className="sh-grid">
                {g.items.map((it) => <li key={it.t.id}><Card it={it} /></li>)}
              </ul>
            </section>
          ))}
        </section>
      </div>
    </div>
  );
}

/** Every note in the folders on show, video by video. One opens its video at that moment. */
function Talk({ groups }: { groups: { name: string; items: Item[] }[] }) {
  const s = useAppState();
  const items = groups.flatMap((g) => g.items).filter((it) => it.notes.length);
  if (!items.length) return <p className="sh-talk-none">No comments in this folder yet.</p>;
  return (
    <div className="sh-talks">
      {items.map((it) => (
        <section key={it.t.id} className="sh-tk" aria-label={`Comments on ${it.t.name}`}>
          <Link to={it.href} className="sh-tk-h">
            <span className="sh-tk-th" style={arStyle(arOf(it.t.aspect))}>{it.v?.poster ? <img src={it.v.poster} alt="" loading="lazy" /> : null}</span>
            <span className="sh-tk-n ellipsis">{it.t.name}</span>
            {it.v ? <span className="sh-tk-v">v{it.v.n}</span> : null}
          </Link>
          <ul>
            {[...it.notes].sort((a, b) => a.t - b.t).map((n) => {
              const a = sel.person(s, n.authorId);
              const to = `${it.href}?note=${n.id}&t=${n.t.toFixed(1)}`;
              return (
                <li key={n.id}>
                  <Link to={to} className={`sh-tn${n.status === 'resolved' || n.status === 'fixed' ? ' done' : ''}`} data-id={n.id}>
                    <Avatar person={a} size="sm" />
                    <span className="sh-tn-b">
                      <span className="sh-tn-h"><b className="ellipsis">{a.name}</b><time dateTime={n.createdAt}>{fmtAgo(n.createdAt)}</time></span>
                      <span className="sh-tn-t"><Timecode t={n.t} tEnd={n.tEnd} /> {n.body}</span>
                      {n.drawing?.length || n.replies.length || n.status === 'resolved' || n.status === 'fixed' ? (
                        <span className="sh-tn-m">
                          {n.drawing?.length ? <span><Icon name="draw" size={13} />Drawing</span> : null}
                          {n.replies.length ? <span><Icon name="reply" size={13} />{n.replies.length} {n.replies.length === 1 ? 'reply' : 'replies'}</span> : null}
                          {n.status === 'resolved' ? <span><Icon name="check" size={13} />Resolved</span> : n.status === 'fixed' ? <span><Icon name="check" size={13} />Fixed</span> : null}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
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
  const n = it.notes.length;
  const label = `${it.t.name}${it.v ? `, v${it.v.n}` : ''}${n ? `, ${n} ${n === 1 ? 'comment' : 'comments'}` : ''}`;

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
        <span className="sh-card-m">
          {it.v ? <span>v{it.v.n} · {fmtTime(it.v.duration)}</span> : <span>Nothing to watch yet</span>}
          {n ? <span className="sh-cc" title={`${n} ${n === 1 ? 'comment' : 'comments'}`}><Icon name="note" size={14} />{n}</span> : null}
        </span>
      </div>
    </Link>
  );
}
