/* The review link. /share/:shareId shows the videos being shared: when there's more than one (one per speaker, Ad
   1–4…) it opens on a page of them, like a shared Drive folder; with one it goes straight to it.
   /share/:shareId/:timelineId is one video's preview: the same Video view in 'share' mode under a minimal bar, with
   the comments panel on the right. The client's page is the studio's page with less on it: no sidebar, media panel,
   timeline, AVA or Claude.
   Most people open these from email or Slack on a phone, so the phone bar is one compact row: the logo (or the way
   back to all videos), the title with its version underneath (tap it to change version or compare), a ⋯ menu and,
   for the client, Approve.
   /share/:shareId/brief is the project's page, to read: what the work is for, under the same bar. A reviewer can
   leave a note on a line the way they do on a moment of a video. When nothing has been sent yet, the link opens
   there, so a brief can go out for a yes before anything is made. */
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
import './share.css';

export function Share({ shareId, timelineId }: { shareId: string; timelineId?: string }) {
  const s = useAppState();
  const p = sel.projectByShare(s, shareId);
  if (!p) return <ShareNotFound guest={s.viewer.role === 'guest'} />;

  const visible = shareTimelines(s, p);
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
  return <SharePreview key={tl?.id ?? visible[0]?.id ?? 'none'} project={p} tl={tl ?? visible[0]} several={visible.length > 1} />;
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
          <span>{phone ? 'You’re seeing what reviewers see.' : 'You’re seeing the brief as reviewers see it. They can read it and leave a note on any line. Tasks and the page’s history are hidden.'}</span>
          <button type="button" className="btn xs line" onClick={() => navigate(routes.doc(p.id))}>{phone ? 'Back' : 'Back to the project'}</button>
        </div>
      ) : null}

      <div className="sh-body">
        <DocView project={p} readOnly share />
      </div>
    </div>
  );
}

function SharePreview({ project: p, tl, several }: { project: Project; tl?: Timeline; several: boolean }) {
  const s = useAppState();
  const { query } = useLocation();
  const phone = usePhone();
  const role = s.viewer.role;
  const studio = role === 'studio';
  const guest = role === 'guest';
  const me = sel.me(s);
  const named = sel.timelines(s, p.id).length > 1 && !!tl;
  const versions = versionsFor(s, p, 'share', tl);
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
  const unsent = studio && !!tl && !tl.reviewVersionId;

  const approve = () => {
    if (!v) return;
    actions.approve(p.id, v.id);
    toast(`You approved ${what}${v.n}. The studio has been told.`);
  };

  const versionItems = v ? [
    { header: named && tl ? `${tl.name}: versions` : 'Versions' },
    ...[...versions].reverse().map((x) => ({
      label: `v${x.n}  ·  ${sel.versionChanges(s, x, 'client')[0]?.text ?? ''}`,
      hint: x.id === reviewId ? 'For review' : fmtAgoLong(x.createdAt),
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
    ...(several ? [{ label: 'All videos', icon: 'grid', onSelect: () => navigate(allVideos) }] : []),
    { label: 'Copy link to this moment', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
    ...(guest && s.guestName ? [{ label: 'Change your name', icon: 'user', onSelect: () => actions.setGuestName('') }] : []),
    ...(studio ? [{ label: 'Back to the project', icon: 'arrowLeft', onSelect: () => navigate(backToProject) }] : []),
    ...(guest ? ['sep' as const, { label: 'Leave guest preview', icon: 'logout', onSelect: () => { actions.viewAs('studio'); navigate(routes.project(p.id)); } }] : []),
  ];

  const logo = guest
    ? <span className="sh-logo"><Logo height={phone ? 11 : 14} /></span>
    : <Link to="/" className="sh-logo" aria-label="aivideo.com, Home"><Logo height={phone ? 11 : 14} /></Link>;

  return (
    <div className={`sh${studio ? ' has-banner' : ''}${phone ? ' m' : ''}`} data-id={p.id}>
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
                  {status ? <span className="ellipsis">· {named ? `${p.title} · ` : ''}{status}</span> : null}
                </span>
              ) : null}
            </div>
          ) : (
            <>
              <h1 className="sh-title ellipsis" title={named && tl ? `${p.title} · ${tl.name}` : p.title}>
                {named && tl ? <><span className="sh-title-p">{p.title}</span><span className="sh-title-sep" aria-hidden="true">/</span>{tl.name}</> : p.title}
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
          {hasBrief(s, p.id) ? <BriefLink project={p} phone={phone} /> : null}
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
            {unsent && tl
              ? (phone ? `${named ? tl.name : 'This video'} isn’t sent yet.` : `${named ? tl.name : 'This video'} isn’t in the review link yet. Once you send it, reviewers see it like this.`)
              : phone ? 'You’re seeing what reviewers see.' : 'You’re seeing the review link as reviewers see it. Studio-only notes, the timeline, the media panel, AVA and Claude are hidden.'}
          </span>
          <button type="button" className="btn xs line" onClick={() => navigate(backToProject)}>{phone ? 'Back' : 'Back to the project'}</button>
        </div>
      ) : null}

      <div className="sh-body">
        <VideoView project={p} mode="share" timelineId={tl?.id} />
      </div>
    </div>
  );
}

function ShareNotFound({ guest }: { guest: boolean }) {
  return (
    <div className="sh sh-404">
      <header className="sh-bar">
        <span className="sh-logo"><Logo height={14} /></span>
      </header>
      <div className="sh-404-b">
        <div className="empty">
          <b>This review link doesn’t work</b>
          <span>It may have been turned off, or part of the address is missing. Ask the studio for a new link.</span>
          {!guest ? <button type="button" className="btn sm" onClick={() => navigate('/')}>Go to AIVideo</button> : null}
        </div>
      </div>
    </div>
  );
}
