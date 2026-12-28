/* Share. A person shares one of two things, and the dialog says which one the link holds:
   - One draft: this version of this video and nothing else. The link opens that version for as long as it lives.
   - All videos: the project's videos. A tick puts a video in the link.
   From the Doc there is a third, first: the brief itself.
   Under either: one link with one Copy, one line for who may open it, and Preview to see what the other person will. */
import { useState } from 'react';
import { cutAsRender, useCut } from '@/screens/project/renders';
import { actions, fmtTime, sel, useAppState } from '@/data/store';
import type { Project, Timeline } from '@/data/types';
import { navigate, routes, siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AvatarStack, Dialog, Menu } from '@/ui/parts';
import { arOf, arStyle, RenderPic } from '@/screens/project/media/frame';
import { copyText } from '@/ui/toast';
import { BRIEF, hasBrief } from './brief';
import { notesOn } from './model';
import { PeoplePanel } from './People';
import './share-dialog.css';

type What = 'brief' | 'draft' | 'all' | 'people';
const notes = (n: number) => `${n} ${n === 1 ? 'comment' : 'comments'}`;

export function ShareDialog(props: {
  project: Project; open: boolean; onClose: () => void;
  /** open on who is in, not on a link */
  people?: boolean;
  /** where Share was pressed: the dialog opens on what is in front of the person */
  view: 'doc' | 'video' | 'canvas' | 'present';
  /** the video and the version on screen, when there is one */
  timelineId?: string; versionN?: number;
}) {
  // mounted only while open, so it starts from what is on screen every time
  return props.open ? <Sharing {...props} /> : null;
}

function Sharing({ project: p, onClose, view, timelineId, versionN, people }: Parameters<typeof ShareDialog>[0]) {
  const s = useAppState();
  /** the studio decides what a link holds; anyone else passes on what they were given */
  const studio = s.viewer.role === 'studio';
  const versionsOf = (t: Timeline) => (studio ? sel.versions(s, p.id, t.id) : sel.visibleVersions(s, p.id, t.id));
  /** the Editor's cut, when it is ahead of its last render: it is shared as the next version, rendered when the link is used */
  const live = useCut();
  const ahead = (t?: Timeline) => studio && view === 'video' && live.can && live.ahead && !!t && t.id === live.timelineId;
  /** the videos that have something to watch */
  const cut = (studio ? sel.timelines(s, p.id) : sel.sharedTimelines(s, p.id)).filter((t) => versionsOf(t).length > 0 || ahead(t));
  const written = hasBrief(s, p.id);
  const options: { id: What; label: string }[] = [
    ...(written && (view === 'doc' || !cut.length) ? [{ id: 'brief' as const, label: 'The brief' }] : []),
    ...(cut.length ? [{ id: 'draft' as const, label: 'One draft' }, { id: 'all' as const, label: 'All videos' }] : []),
    // who is on the project: the team's people and anyone invited
    ...(studio ? [{ id: 'people' as const, label: 'People' }] : []),
  ];
  const [what, setWhat] = useState<What>(() => (people && studio ? 'people' : options.some((o) => o.id === 'brief') ? 'brief' : !cut.length ? 'people' : view === 'video' || !sel.sharedTimelines(s, p.id).length ? 'draft' : 'all'));
  const [tlId, setTlId] = useState(timelineId);
  const [n, setN] = useState(versionN);
  const [copied, setCopied] = useState(false);
  const [making, setMaking] = useState(false);

  const tl = cut.find((t) => t.id === tlId) ?? cut[0];
  const versions = tl ? versionsOf(tl) : [];
  const v = versions.find((x) => x.n === n) ?? versions[versions.length - 1];
  /** the draft in the link is the cut as it is now, one number on from the last render */
  const fresh = what === 'draft' && ahead(tl) && n === undefined;
  const shownN = fresh ? live.next ?? (v?.n ?? 0) + 1 : v?.n;
  const inLink = cut.filter((t) => !!t.reviewVersionId);

  const sid = p.shareId ?? '';
  const path = what === 'brief' ? routes.share(sid, { tl: BRIEF }) : what === 'draft' && tl && shownN ? routes.draft(sid, tl.id, shownN) : routes.share(sid);
  const url = `${siteRoot()}${path}`;
  const empty = what === 'all' && !inLink.length;
  const access = p.linkAccess ?? 'anyone';
  const does = what === 'brief' ? 'read and leave comments' : 'watch and leave comments';

  /** a link to the cut as it is now needs its render first */
  const ready = async (): Promise<boolean> => {
    if (!fresh) return true;
    setMaking(true);
    const made = await cutAsRender();
    setMaking(false);
    if (made) setN(made.n);
    return !!made;
  };
  const copy = async () => {
    if (making || !(await ready())) return;
    await copyText(url, 'Link copied');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  const pick = (id: What) => { setWhat(id); setCopied(false); };

  if (!options.length) {
    return (
      <Dialog open onClose={onClose} title="Share" width={480}>
        <p className="shd-none">Nothing to share yet.</p>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title="Share" width={500}>
      {options.length > 1 ? (
        <div className="shd-seg" role="tablist" aria-label="What to share">
          {options.map((o) => (
            <button key={o.id} type="button" role="tab" data-what={o.id} aria-selected={what === o.id} onClick={() => pick(o.id)}>{o.label}</button>
          ))}
        </div>
      ) : null}

      {what === 'people' ? <PeoplePanel target={{ kind: 'project', id: p.id }} /> : null}
      {what === 'people' ? null : what === 'draft' && tl && (v || fresh) ? (
        <div className="shd-draft" data-id={fresh ? 'cut' : v?.id}>
          <span className="shd-poster" style={arStyle(arOf((fresh ? undefined : v?.aspect) ?? tl.aspect))}>{v?.poster ? <RenderPic v={v} aspect={(fresh ? undefined : v.aspect) ?? tl.aspect} /> : null}</span>
          <div className="shd-draft-b">
            {cut.length > 1 ? (
              <Menu
                width={280}
                items={cut.map((t) => ({ label: t.name, checked: t.id === tl.id, onSelect: () => { setTlId(t.id); setN(undefined); setCopied(false); } }))}
                trigger={(t) => <button type="button" className="shd-name" {...t} aria-label={`${tl.name}. Choose another video`}><span className="ellipsis">{tl.name}</span><Icon name="chevronDown" size={14} /></button>}
              />
            ) : <b className="shd-name static ellipsis">{cut.length === 1 && tl.name === 'Main' ? p.title : tl.name}</b>}
            <div className="shd-facts">
              {versions.length + (ahead(tl) ? 1 : 0) > 1 ? (
                <Menu
                  width={300}
                  items={[
                    ...(ahead(tl) ? [{ label: `v${live.next ?? ''}  ·  The timeline as it is now`, checked: fresh, onSelect: () => { setN(undefined); setCopied(false); } }] : []),
                    ...[...versions].reverse().map((x) => ({ label: `v${x.n}  ·  ${sel.versionChanges(s, x)[0]?.text ?? ''}`, checked: !fresh && x.n === v?.n, onSelect: () => { setN(x.n); setCopied(false); } })),
                  ]}
                  trigger={(t) => <button type="button" className="shd-ver" {...t} aria-label={`Version ${shownN}. Choose another version`}>v{shownN}<Icon name="chevronDown" size={13} /></button>}
                />
              ) : <span className="shd-ver static">v{shownN}</span>}
              {fresh ? <span>The timeline as it is now</span> : v ? <span>{fmtTime(v.duration)}</span> : null}
              {!fresh && v && notesOn(s, p, v).length ? <span>{notes(notesOn(s, p, v).length)}</span> : null}
            </div>
          </div>
        </div>
      ) : what === 'all' ? (
        <AllVideos project={p} videos={cut} readOnly={!studio} />
      ) : (
        <div className="shd-draft">
          <span className="shd-poster page" aria-hidden="true"><Icon name="doc" size={22} /></span>
          <div className="shd-draft-b">
            <b className="shd-name static ellipsis">{p.title}</b>
          </div>
        </div>
      )}

      {what === 'people' ? null : <>
      <div className={`shd-link${empty ? ' off' : ''}`}>
        <Icon name="link" size={16} />
        <input readOnly value={empty ? 'Tick a video to make the link' : url.replace(/^https?:\/\//, '')} aria-label="Link" disabled={empty} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn ink sm shd-copy" disabled={empty || making} onClick={() => void copy()}>{making ? 'Rendering' : copied ? <><Icon name="check" size={15} />Copied</> : 'Copy link'}</button>
      </div>

      <div className="shd-foot">
        {!studio ? (
          <span className="shd-access static"><Icon name={access === 'anyone' ? 'globe' : 'lock'} size={15} /><span>{access === 'anyone' ? `Anyone with the link can ${does}` : `Only people on this project can ${does}`}</span></span>
        ) : (
        <Menu
          width={300}
          placement="top"
          items={[
                        { label: 'Anyone with the link', icon: 'globe', hint: 'No account', checked: access === 'anyone', onSelect: () => actions.setLinkAccess(p.id, 'anyone') },
            { label: 'Only people on this project', icon: 'lock', hint: `${p.members.length}`, checked: access === 'members', onSelect: () => actions.setLinkAccess(p.id, 'members') },
          ]}
          trigger={(t) => (
            <button type="button" className="shd-access" {...t}>
              <Icon name={access === 'anyone' ? 'globe' : 'lock'} size={15} />
              <span>{access === 'anyone' ? `Anyone with the link can ${does}` : `Only people on this project can ${does}`}</span>
              <Icon name="chevronDown" size={13} />
            </button>
          )}
        />
        )}
        {access === 'members' ? <AvatarStack ids={p.members} max={4} size="xs" /> : null}
        <button type="button" className="shd-preview" disabled={empty || making} onClick={() => { void ready().then((ok) => { if (ok) { onClose(); navigate(path); } }); }} title="See what the other person will see"><Icon name="eye" size={15} />Preview</button>
      </div>
      </>}
    </Dialog>
  );
}

/** The project's videos. A tick puts a video in the link at its newest version; a video whose link is behind says so. */
function AllVideos({ project: p, videos, readOnly }: { project: Project; videos: Timeline[]; readOnly?: boolean }) {
  const s = useAppState();
  const latestOf = (t: Timeline) => sel.latest(s, p.id, t.id);
  const toggle = (t: Timeline) => {
    const last = latestOf(t);
    if (t.reviewVersionId) actions.unshare(p.id, t.id);
    else if (last) actions.requestReview(p.id, last.id);
  };
  return (
    <div className="shd-all">
      <ul className="shd-tree" aria-label="Videos in the link">
        {videos.map((t) => {
          const last = latestOf(t);
          const now = sel.version(s, t.reviewVersionId);
          const shown = now ?? last;
          const count = notesOn(s, p, shown).length;
          const behind = !!now && !!last && now.n < last.n;
          return (
            <li key={t.id} className={`shd-v${now ? '' : ' out'}`} data-id={t.id}>
              {readOnly ? (
                <span className="shd-v-main">
                  <span className="shd-th" style={arStyle(arOf(shown?.aspect ?? t.aspect))}>{shown?.poster ? <RenderPic v={shown} aspect={shown.aspect ?? t.aspect} /> : null}</span>
                  <span className="shd-v-n ellipsis">{t.name}</span>
                </span>
              ) : (
                <button type="button" role="checkbox" className="shd-v-main" aria-checked={!!now} onClick={() => toggle(t)}>
                  <span className="shd-ck" aria-hidden="true"><Icon name="check" size={12} /></span>
                  <span className="shd-th" style={arStyle(arOf(shown?.aspect ?? t.aspect))}>{shown?.poster ? <RenderPic v={shown} aspect={shown.aspect ?? t.aspect} /> : null}</span>
                  <span className="shd-v-n ellipsis">{t.name}</span>
                </button>
              )}
              {behind && last && !readOnly ? (
                <button type="button" className="shd-up" onClick={() => actions.requestReview(p.id, last.id)} title={`The link shows v${now.n}. Show v${last.n} instead`}>v{now.n}<Icon name="arrowRight" size={12} />v{last.n}</button>
              ) : shown ? <span className="shd-v-ver">v{shown.n}</span> : null}
              <span className="shd-v-c" title={count ? notes(count) : undefined}>{count ? <><Icon name="note" size={13} />{count}</> : null}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
