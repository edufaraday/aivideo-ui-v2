/* What a link opens. A link is one of two things (see model.ts), and the page says which:
   /share/:shareId/:timelineId/vN is one draft: that version of that video with its notes, under a bar that names
   it. No other version, no other video, no way into the rest of the project.
   /share/:shareId is all videos: with more than one it opens on the page of folders and videos (ShareList); a video
   opened from there is /share/:shareId/:timelineId, with the way back, its place in the set and the next one.
   The page is the studio's player with less on it: no navigation, media panel, timeline or chat. The notes are
   the panel on the right; a drawing shows on the frame when its note is opened.
   Most people open these from email or Slack on a phone, so the phone bar is one compact row: the way back (or the
   logo), the title with its version underneath, and a ⋯ menu.
   /share/:shareId/brief is the project's page, to read: what the work is for, under the same bar. A reader can
   leave a note on a line the way they do on a moment of a video. When no video is in the link yet, it opens there. */
import { actions, docText, fmtAgoLong, sel, useAppState } from '@/data/store';
import type { Project, Timeline } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon, Logo } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { VideoView } from '@/screens/project/video/VideoView';
import { DocView } from '@/screens/project/doc/DocView';
import { approvedIdOf, chooseVersion, isOpen, notesFor, reviewIdOf, shareTimelines, versionsFor } from '@/screens/project/video/model';
import { usePhone } from '@/screens/project/video/hooks';
import { ShareList } from './ShareList';
import { BRIEF, BriefLink, hasBrief } from './brief';
import { inFolders } from './model';
import './share.css';

export function Share({ shareId, timelineId, draft }: { shareId: string; timelineId?: string; /** "v3": the link is to that one draft */ draft?: string }) {
  const s = useAppState();
  const p = sel.projectByShare(s, shareId);
  const guest = s.viewer.role === 'guest';
  if (!p) return <ShareNotFound guest={guest} />;
  // a link kept to the people on the project asks everyone else to sign in
  if (guest && p.linkAccess === 'members') return <ShareNotFound guest locked />;

  // one draft: this version of this video, whatever the link to all videos holds
  if (draft) {
    const t = sel.timeline(s, timelineId);
    const n = Number(/^v(\d+)$/.exec(draft)?.[1]);
    const dv = t && t.projectId === p.id && n ? sel.versions(s, p.id, t.id).find((x) => x.n === n) : undefined;
    if (!t || !dv) return <ShareNotFound guest={guest} />;
    return <SharePreview key={dv.id} project={p} tl={t} set={[]} pin={dv.n} />;
  }

  // the videos in the link, in the order its page shows them (folder by folder)
  const visible = inFolders(shareTimelines(s, p)).flatMap((g) => g.items);
  const written = hasBrief(s, p.id);
  // the brief: asked for by name, or all there is to see so far
  if (timelineId === BRIEF || (!timelineId && !visible.length && written && s.viewer.role !== 'studio')) return <ShareBrief project={p} videos={visible.length} />;
  let tl: Timeline | undefined;
  if (timelineId) {
    const byId = sel.timeline(s, timelineId);
    // the studio may preview any of the project's videos, sent or not; everyone else only what was sent
    tl = visible.find((t) => t.id === timelineId) ?? (s.viewer.role === 'studio' && byId?.projectId === p.id ? byId : undefined);
  }
  if (!tl && visible.length > 1) return <ShareList project={p} timelines={visible} staleLink={!!timelineId} />;
  return <SharePreview key={tl?.id ?? visible[0]?.id ?? 'none'} project={p} tl={tl ?? visible[0]} set={visible} />;
}

function ShareBrief({ project: p, videos }: { project: Project; videos: number }) {
  const s = useAppState();
  const phone = usePhone();
  const role = s.viewer.role;
  const studio = role === 'studio';
  const guest = role === 'guest';
  const name = guest ? s.guestName || 'Guest' : sel.me(s).name;
  const back = p.shareId ? routes.share(p.shareId) : '/';
  const more = [
    { header: `Reviewing as ${name}` },
    { label: 'Copy link to the brief', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
    ...(guest && s.guestName ? [{ label: 'Change your name', icon: 'user', onSelect: () => actions.setGuestName('') }] : []),
    ...(studio ? [{ label: 'Back to the project', icon: 'arrowLeft', onSelect: () => navigate(routes.doc(p.id)) }] : []),
    ...(guest ? ['sep' as const, { label: 'Leave guest preview', icon: 'logout', onSelect: () => { actions.viewAs('studio'); navigate(routes.doc(p.id)); } }] : []),
  ];
  return (
    <div className={`sh sh-doc${studio ? ' has-banner' : ''}${phone ? ' m' : ''}`} data-id={p.id}>
      <header className="sh-bar glass">
        <div className="sh-l">
          {phone && videos ? (
            <Link to={back} className="ib sh-back-m" aria-label={videos > 1 ? 'All videos' : 'The video'}><Icon name="chevronLeft" /></Link>
          ) : guest ? <span className="sh-logo"><Logo height={phone ? 11 : 14} /></span> : <Link to="/" className="sh-logo" aria-label="aivideo.com, Home"><Logo height={phone ? 11 : 14} /></Link>}
          {videos && !phone ? (
            <>
              <span className="sh-div" aria-hidden="true" />
              <Link to={back} className="btn ghost sm sh-back"><Icon name="chevronLeft" size={16} />{videos > 1 ? 'All videos' : 'The video'}</Link>
            </>
          ) : null}
          <span className="sh-div" aria-hidden="true" />
          <h1 className="sh-title ellipsis" title={p.title}>{p.title}</h1>
        </div>
        <div className="sh-r">
          {!phone ? <span className="sh-who">Reviewing as <b>{name}</b></span> : null}
          {guest && !phone ? (
            <button type="button" className="btn xs ghost" title="This prototype lets you step into a guest’s shoes; this takes you back" onClick={() => { actions.viewAs('studio'); navigate(routes.doc(p.id)); }}>
              Leave guest preview
            </button>
          ) : null}
          <Menu align="end" width={260} items={more} trigger={(t) => <button type="button" className="ib sh-more" {...t} aria-label="More"><Icon name="more" /></button>} />
        </div>
      </header>

      {studio ? (
        <div className="sh-banner" role="note">
          <Icon name="eye" size={16} />
          <span>{phone ? 'This is what the link opens.' : 'This is what the link to the brief opens: the page to read, with a comment on any line.'}</span>
          <button type="button" className="btn xs line" onClick={() => navigate(routes.doc(p.id))}>{phone ? 'Back' : 'Back to the project'}</button>
        </div>
      ) : null}

      <div className="sh-body">
        <DocView project={p} readOnly share />
      </div>
    </div>
  );
}

function SharePreview({ project: p, tl, set, pin }: {
  project: Project; tl?: Timeline;
  /** the videos of the link this one was opened from, in order; none for a link to one draft */
  set: Timeline[];
  /** a link to one draft: the version it holds */
  pin?: number;
}) {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const role = s.viewer.role;
  const studio = role === 'studio';
  const guest = role === 'guest';
  const me = sel.me(s);
  const one = !!pin;
  const several = !one && set.length > 1;
  const named = sel.timelines(s, p.id).length > 1 && !!tl;
  const versions = one ? sel.versions(s, p.id, tl?.id).filter((x) => x.n === pin) : versionsFor(s, p, 'share', tl);
  const v = chooseVersion(s, p, 'share', versions, query.get('v'), query.get('note'), tl);
  const reviewId = reviewIdOf(p, tl);
  const reviewV = sel.version(s, reviewId);
  const name = guest ? s.guestName || 'Guest' : me.name;
  const isClient = role === 'client' && me.org === p.workspaceId;
  const approved = !!v && approvedIdOf(p, tl) === v.id;
  // v2: the review link is for comments; no sign-off or status words
  const canApprove = false as boolean;
  // on a phone, Approve sits above the composer while the client has nothing open; the bar offers it otherwise
  const myOpen = !!v && notesFor(s, p, v, 'share').some((n) => n.authorId === me.id && isOpen(n));
  const barApprove = canApprove && (!phone || myOpen);
  const comparing = !!Number(query.get('compare'));
  const other = v ? versions.filter((x) => x.n < v.n).pop() ?? versions.find((x) => x.n > v.n) : undefined;
  const what = named && tl ? `${tl.name} v` : 'v';
  const backToProject = routes.project(p.id, { tl: named ? tl?.id : undefined, v: v?.n });
  const allVideos = p.shareId ? routes.share(p.shareId) : '/';
  const unsent = studio && !one && !!tl && !tl.reviewVersionId;
  // its place in the set, and the videos on either side
  const at = several && tl ? set.findIndex((t) => t.id === tl.id) : -1;
  const prev = at > 0 ? set[at - 1] : undefined;
  const next = at >= 0 && at < set.length - 1 ? set[at + 1] : undefined;
  const to = (t: Timeline) => routes.share(p.shareId ?? '', { tl: t.id });
  // where it stands: its folder inside the set; the project when it is shared alone
  const place = several && tl?.folder ? tl.folder : p.title;

  const approve = () => {
    if (!v) return;
    actions.approve(p.id, v.id);
    toast(`You approved ${what}${v.n}. The studio has been told.`);
  };

  const versionItems = v ? [
    { header: named && tl ? `${tl.name}: versions` : 'Versions' },
    ...[...versions].reverse().map((x) => ({
      label: `v${x.n}  ·  ${sel.versionChanges(s, x, 'client')[0]?.text ?? ''}`,
      hint: x.id === reviewId ? 'Latest' : fmtAgoLong(x.createdAt),
      checked: x.n === v.n,
      onSelect: () => setQuery({ v: x.id === reviewId ? null : x.n, t: null, note: null, compare: null }),
    })),
    ...(comparing
      ? ['sep' as const, { label: 'Stop comparing', icon: 'compare', onSelect: () => setQuery({ compare: null }) }]
      : other
        ? ['sep' as const, { label: `Compare v${v.n} with v${other.n}`, icon: 'compare', onSelect: () => setQuery({ compare: other.n }) }]
        : []),
  ] : [];

  const status = '';

  const moreItems = [
    { header: `Reviewing as ${name}` },
    // phones: while the pink Approve sits above the composer, the bar still offers it, quietly, in this menu
    ...(canApprove && !barApprove && v ? [{ label: `Approve ${what}${v.n}`, icon: 'check', onSelect: approve }] : []),
    // phones have no room for the arrows: the videos on either side are here
    ...(phone && next ? [{ label: `Next: ${next.name}`, icon: 'arrowRight', onSelect: () => navigate(to(next)) }] : []),
    ...(phone && prev ? [{ label: `Previous: ${prev.name}`, icon: 'arrowLeft', onSelect: () => navigate(to(prev)) }] : []),
    { label: 'Copy link to this moment', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
    ...(guest && s.guestName ? [{ label: 'Change your name', icon: 'user', onSelect: () => actions.setGuestName('') }] : []),
    ...(studio ? [{ label: 'Back to the project', icon: 'arrowLeft', onSelect: () => navigate(backToProject) }] : []),
    ...(guest ? ['sep' as const, { label: 'Leave guest preview', icon: 'logout', onSelect: () => { actions.viewAs('studio'); navigate(routes.project(p.id)); } }] : []),
  ];

  const logo = guest
    ? <span className="sh-logo"><Logo height={phone ? 11 : 14} /></span>
    : <Link to="/" className="sh-logo" aria-label="aivideo.com, Home"><Logo height={phone ? 11 : 14} /></Link>;

  return (
    <div className={`sh${studio ? ' has-banner' : ''}${phone ? ' m' : ''}`} data-id={p.id} data-link={one ? 'draft' : 'all'}>
      <header className="sh-bar glass">
        <div className="sh-l">
          {phone && several ? (
            <Link to={allVideos} className="ib sh-back-m" aria-label="All videos"><Icon name="chevronLeft" /></Link>
          ) : logo}
          {several && !phone ? (
            <>
              <span className="sh-div" aria-hidden="true" />
              <Link to={allVideos} className="btn ghost sm sh-back"><Icon name="chevronLeft" size={16} />All videos</Link>
            </>
          ) : null}
          <span className="sh-div" aria-hidden="true" />
          {phone ? (
            <div className="sh-id">
              <h1 className="sh-id-t ellipsis">{named && tl ? tl.name : p.title}</h1>
              {v && versions.length > 1 ? (
                <Menu
                  width={320}
                  items={versionItems}
                  trigger={(t) => (
                    <button type="button" className="sh-id-v" {...t} aria-label={`Version ${v.n}${status ? `, ${status}` : ''}. Change version or compare`}>
                      <span className="mono">v{v.n}</span>
                      {status ? <span className="ellipsis">· {status}</span> : null}
                      <Icon name="chevronDown" size={12} />
                    </button>
                  )}
                />
              ) : v ? (
                <span className="sh-id-v static">
                  <span className="mono">v{v.n}</span>
                  {at >= 0 ? <span className="ellipsis">· {at + 1} of {set.length}</span> : null}
                </span>
              ) : null}
            </div>
          ) : (
            <>
              <h1 className="sh-title ellipsis" title={named && tl ? `${place} · ${tl.name}` : p.title}>
                {named && tl ? <><span className="sh-title-p">{place}</span><span className="sh-title-sep" aria-hidden="true">/</span>{tl.name}</> : p.title}
              </h1>
              {v && versions.length > 1 ? (
                <Menu
                  width={340}
                  items={versionItems}
                  trigger={(t) => (
                    <button type="button" className="sh-ver" {...t} aria-label={`Version ${v.n}. Change version or compare`}>
                      v{v.n}{reviewV && v.n !== reviewV.n ? <span className="mute"> of {reviewV.n}</span> : null}
                      <Icon name="chevronDown" size={14} />
                    </button>
                  )}
                />
              ) : v ? (
                <span className="sh-ver static">v{v.n}</span>
              ) : null}
            </>
          )}
        </div>
        <div className="sh-r">
          {at >= 0 && !phone ? (
            <nav className="sh-step" aria-label="Videos in this link">
              {prev ? <Link to={to(prev)} className="ib sm" aria-label={`Previous: ${prev.name}`} title={`Previous: ${prev.name}`}><Icon name="chevronLeft" /></Link> : <span className="ib sm off" aria-hidden="true"><Icon name="chevronLeft" /></span>}
              <span className="sh-step-n">{at + 1} of {set.length}</span>
              {next ? <Link to={to(next)} className="ib sm" aria-label={`Next: ${next.name}`} title={`Next: ${next.name}`}><Icon name="chevronRight" /></Link> : <span className="ib sm off" aria-hidden="true"><Icon name="chevronRight" /></span>}
            </nav>
          ) : null}
          {!one && hasBrief(s, p.id) ? <BriefLink project={p} phone={phone} /> : null}
          {!phone ? <span className="sh-who">Reviewing as <b>{name}</b></span> : null}
          {guest && !phone ? (
            <button type="button" className="btn xs ghost" title="This prototype lets you step into a guest’s shoes; this takes you back" onClick={() => { actions.viewAs('studio'); navigate(routes.project(p.id)); }}>
              Leave guest preview
            </button>
          ) : null}
          <Menu
            align="end"
            width={260}
            items={moreItems}
            trigger={(t) => <button type="button" className="ib sh-more" {...t} aria-label="More"><Icon name="more" /></button>}
          />
          {barApprove && v ? (
            <button type="button" className="btn pri sm sh-approve" onClick={approve}>
              <Icon name="check" />{phone ? 'Approve' : `Approve ${named && tl ? `${tl.name} ` : ''}v${v.n}`}
            </button>
          ) : null}
        </div>
      </header>

      {studio ? (
        <div className="sh-banner" role="note">
          <Icon name="eye" size={16} />
          <span>
            {one
              ? (phone ? 'This is what the link opens.' : `This is what the link to this draft opens: ${named && tl ? `${tl.name} ` : ''}v${v?.n ?? pin}, with its comments.`)
              : unsent && tl
                ? (phone ? `${named ? tl.name : 'This video'} isn’t in the link.` : `${named ? tl.name : 'This video'} isn’t in the link to all videos yet. Once you tick it in Share, it opens like this.`)
                : phone ? 'This is what the link opens.' : `This is what the link to all videos opens${several ? ' when this video is picked' : ''}. Comments kept to the studio are hidden.`}
          </span>
          <button type="button" className="btn xs line" onClick={() => navigate(backToProject)}>{phone ? 'Back' : 'Back to the project'}</button>
        </div>
      ) : null}

      <div className="sh-body">
        <VideoView project={p} mode="share" timelineId={tl?.id} pin={pin} />
      </div>
    </div>
  );
}

function ShareNotFound({ guest, locked }: { guest: boolean; locked?: boolean }) {
  return (
    <div className="sh sh-404">
      <header className="sh-bar">
        <span className="sh-logo"><Logo height={14} /></span>
      </header>
      <div className="sh-404-b">
        <div className="empty">
          <b>{locked ? 'This link is for the people on the project' : 'This link doesn’t open anything'}</b>
          <span>{locked ? 'Sign in with the account you were invited with, or ask whoever sent it for a link anyone can open.' : 'It may have been turned off, or part of the address is missing. Ask whoever sent it for a new one.'}</span>
          {!guest ? <button type="button" className="btn sm" onClick={() => navigate('/')}>Go to AIVideo</button> : null}
          {guest && locked ? <button type="button" className="btn sm" onClick={() => { actions.viewAs('studio'); navigate('/'); }}>Leave guest preview</button> : null}
        </div>
      </div>
    </div>
  );
}
