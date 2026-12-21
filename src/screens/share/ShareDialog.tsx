/* Share. A person shares one of two things, and the dialog says which one the link holds:
   - One draft: this version of this video and nothing else. The link opens that version for as long as it lives.
   - All videos: the project's videos in their folders. A tick puts a video in the link; folders are kept here too.
   From the Doc there is a third, first: the brief itself.
   Under either: one link with one Copy, one line for who may open it, and Preview to see what the other person will. */
import { useState } from 'react';
import { actions, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Project, Timeline } from '@/data/types';
import { navigate, routes, siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AvatarStack, Dialog, Menu } from '@/ui/parts';
import { copyText } from '@/ui/toast';
import { BRIEF, hasBrief } from './brief';
import { notesOn, folderCount, freshFolderName, inFolders, tally, type Group } from './model';
import './share-dialog.css';

type What = 'brief' | 'draft' | 'all';
type Items = Parameters<typeof Menu>[0]['items'];
const ratio = (a: string) => a.replace(':', ' / ');
const notes = (n: number) => `${n} ${n === 1 ? 'comment' : 'comments'}`;

export function ShareDialog(props: {
  project: Project; open: boolean; onClose: () => void;
  /** where Share was pressed: the dialog opens on what is in front of the person */
  view: 'doc' | 'video' | 'canvas' | 'present';
  /** the video and the version on screen, when there is one */
  timelineId?: string; versionN?: number;
}) {
  // mounted only while open, so it starts from what is on screen every time
  return props.open ? <Sharing {...props} /> : null;
}

function Sharing({ project: p, onClose, view, timelineId, versionN }: Parameters<typeof ShareDialog>[0]) {
  const s = useAppState();
  /** the studio decides what a link holds; anyone else passes on what they were given */
  const studio = s.viewer.role === 'studio';
  const versionsOf = (t: Timeline) => (studio ? sel.versions(s, p.id, t.id) : sel.visibleVersions(s, p.id, t.id));
  /** the videos that have something to watch */
  const cut = (studio ? sel.timelines(s, p.id) : sel.sharedTimelines(s, p.id)).filter((t) => versionsOf(t).length > 0);
  const written = hasBrief(s, p.id);
  const options: { id: What; label: string }[] = [
    ...(written && (view === 'doc' || !cut.length) ? [{ id: 'brief' as const, label: 'The brief' }] : []),
    ...(cut.length ? [{ id: 'draft' as const, label: 'One draft' }, { id: 'all' as const, label: 'All videos' }] : []),
  ];
  const [what, setWhat] = useState<What>(() => (options.some((o) => o.id === 'brief') ? 'brief' : view === 'video' || !sel.sharedTimelines(s, p.id).length ? 'draft' : 'all'));
  const [tlId, setTlId] = useState(timelineId);
  const [n, setN] = useState(versionN);
  const [copied, setCopied] = useState(false);

  const tl = cut.find((t) => t.id === tlId) ?? cut[0];
  const versions = tl ? versionsOf(tl) : [];
  const v = versions.find((x) => x.n === n) ?? versions[versions.length - 1];
  const inLink = cut.filter((t) => !!t.reviewVersionId);
  const groups = inFolders(cut);

  const sid = p.shareId ?? '';
  const path = what === 'brief' ? routes.share(sid, { tl: BRIEF }) : what === 'draft' && tl && v ? routes.draft(sid, tl.id, v.n) : routes.share(sid);
  const url = `${siteRoot()}${path}`;
  const empty = what === 'all' && !inLink.length;
  const access = p.linkAccess ?? 'anyone';
  const does = what === 'brief' ? 'read and leave comments' : 'watch and leave comments';

  const copy = () => { void copyText(url, 'Link copied').then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }); };
  const pick = (id: What) => { setWhat(id); setCopied(false); };

  if (!options.length) {
    return (
      <Dialog open onClose={onClose} title="Share" width={480}>
        <p className="shd-none">There is nothing to share yet. A link shows a video once it has a first cut, or the brief once it has a first line.</p>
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

      {what === 'draft' && tl && v ? (
        <div className="shd-draft" data-id={v.id}>
          <span className="shd-poster" style={{ aspectRatio: ratio(tl.aspect) }}>{v.poster ? <img src={v.poster} alt="" /> : null}</span>
          <div className="shd-draft-b">
            {cut.length > 1 ? (
              <Menu
                width={280}
                items={groups.flatMap((g): Items => [
                  ...(g.name ? [{ header: g.name }] : groups.length > 1 ? [{ header: 'No folder' }] : []),
                  ...g.items.map((t) => ({ label: t.name, checked: t.id === tl.id, onSelect: () => { setTlId(t.id); setN(undefined); setCopied(false); } })),
                ])}
                trigger={(t) => <button type="button" className="shd-name" {...t} aria-label={`${tl.name}. Choose another video`}><span className="ellipsis">{tl.name}</span><Icon name="chevronDown" size={14} /></button>}
              />
            ) : <b className="shd-name static ellipsis">{cut.length === 1 && tl.name === 'Main' ? p.title : tl.name}</b>}
            <div className="shd-facts">
              {versions.length > 1 ? (
                <Menu
                  width={300}
                  items={[
                    { header: 'Version to share' },
                    ...[...versions].reverse().map((x) => ({ label: `v${x.n}  ·  ${sel.versionChanges(s, x)[0]?.text ?? ''}`, checked: x.n === v.n, onSelect: () => { setN(x.n); setCopied(false); } })),
                  ]}
                  trigger={(t) => <button type="button" className="shd-ver" {...t} aria-label={`Version ${v.n}. Choose another version`}>v{v.n}<Icon name="chevronDown" size={13} /></button>}
                />
              ) : <span className="shd-ver static">v{v.n}</span>}
              <span>{fmtTime(v.duration)}</span>
              {notesOn(s, p, v).length ? <span>{notes(notesOn(s, p, v).length)}</span> : null}
            </div>
            <p className="shd-say">The link opens this version, with its comments. Nothing else in the project.</p>
          </div>
        </div>
      ) : what === 'all' ? (
        <AllVideos project={p} groups={groups} total={cut.length} shared={inLink.length} readOnly={!studio} />
      ) : (
        <div className="shd-draft">
          <span className="shd-poster page" aria-hidden="true"><Icon name="doc" size={22} /></span>
          <div className="shd-draft-b">
            <b className="shd-name static ellipsis">{p.title}</b>
            <p className="shd-say">The link opens the brief to read. A comment can be left on any line. Tasks stay with the team.</p>
          </div>
        </div>
      )}

      <div className={`shd-link${empty ? ' off' : ''}`}>
        <Icon name="link" size={16} />
        <input readOnly value={empty ? 'Tick a video to make the link' : url.replace(/^https?:\/\//, '')} aria-label="Link" disabled={empty} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn ink sm shd-copy" disabled={empty} onClick={copy}>{copied ? <><Icon name="check" size={15} />Copied</> : 'Copy link'}</button>
      </div>

      <div className="shd-foot">
        {!studio ? (
          <span className="shd-access static"><Icon name={access === 'anyone' ? 'globe' : 'lock'} size={15} /><span>{access === 'anyone' ? `Anyone with the link can ${does}` : `Only people on this project can ${does}`}</span></span>
        ) : (
        <Menu
          width={300}
          placement="top"
          items={[
            { header: 'Who can open the link' },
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
        <button type="button" className="shd-preview" disabled={empty} onClick={() => { onClose(); navigate(path); }} title="See what the other person will see"><Icon name="eye" size={15} />Preview</button>
      </div>
    </Dialog>
  );
}

/** The project's videos in their folders. A tick puts a video in the link at its newest version; a video whose link is
    behind says so. Folders are made, named and filled here, because this is where the set is looked at as a whole. */
function AllVideos({ project: p, groups, total, shared, readOnly }: { project: Project; groups: Group[]; total: number; shared: number; readOnly?: boolean }) {
  const s = useAppState();
  const [renaming, setRenaming] = useState<string | null>(null);
  const folders = groups.filter((g) => g.name).map((g) => g.name);
  const latestOf = (t: Timeline) => sel.latest(s, p.id, t.id);
  const toggle = (t: Timeline) => {
    const last = latestOf(t);
    if (t.reviewVersionId) actions.unshare(p.id, t.id);
    else if (last) actions.requestReview(p.id, last.id);
  };
  const toggleAll = (g: Group) => {
    const all = g.items.every((t) => !!t.reviewVersionId);
    g.items.forEach((t) => {
      const last = latestOf(t);
      if (all) actions.unshare(p.id, t.id);
      else if (!t.reviewVersionId && last) actions.requestReview(p.id, last.id);
    });
  };
  const newFolder = (t: Timeline) => {
    const name = freshFolderName(getState(), p.id);
    actions.setTimelineFolder(t.id, name);
    setRenaming(name);
  };

  return (
    <div className="shd-all">
      <p className="shd-count">
        {shared === total ? `The link shows ${tally(total, folderCount(groups))}.` : shared ? `The link shows ${shared} of ${total} videos.` : 'No video is in the link yet.'}
      </p>
      <ul className="shd-tree" aria-label="Videos in the link">
        {groups.map((g) => {
          const on = g.items.filter((t) => !!t.reviewVersionId).length;
          return (
            <li key={g.name || '·'} className="shd-g">
              {g.name ? (
                <div className="shd-f" data-folder={g.name}>
                  {readOnly ? null : (
                    <button type="button" role="checkbox" className="shd-ck" aria-checked={on === g.items.length ? true : on ? 'mixed' : false} aria-label={`Every video in ${g.name}`} onClick={() => toggleAll(g)}>
                      <Icon name={on && on < g.items.length ? 'minus' : 'check'} size={12} />
                    </button>
                  )}
                  <Icon name="folder" size={16} />
                  {renaming === g.name ? (
                    <input
                      className="shd-f-in"
                      defaultValue={g.name}
                      aria-label="Folder name"
                      ref={(el) => { if (el && !el.dataset.on) { el.dataset.on = '1'; window.setTimeout(() => { el.focus(); el.select(); }, 40); } }}
                      onBlur={(e) => { actions.renameTimelineFolder(p.id, g.name, e.currentTarget.value); setRenaming(null); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = g.name; e.currentTarget.blur(); }
                      }}
                    />
                  ) : (
                    <span className="shd-f-n ellipsis" title={readOnly ? undefined : 'Double-click to rename'} onDoubleClick={() => { if (!readOnly) setRenaming(g.name); }}>{g.name}</span>
                  )}
                  <span className="shd-f-c">{g.items.length}</span>
                </div>
              ) : groups.length > 1 ? <div className="shd-f loose"><span className="shd-f-n">No folder</span></div> : null}
              <ul>
                {g.items.map((t) => {
                  const last = latestOf(t);
                  const now = sel.version(s, t.reviewVersionId);
                  const shown = now ?? last;
                  const count = notesOn(s, p, shown).length;
                  const behind = !!now && !!last && now.n < last.n;
                  const move: Items = [
                    { header: 'Move to' },
                    ...folders.map((f) => ({ label: f, icon: 'folder', checked: t.folder === f, onSelect: () => actions.setTimelineFolder(t.id, f) })),
                    { label: 'New folder', icon: 'plus', onSelect: () => newFolder(t) },
                    ...(t.folder ? ['sep' as const, { label: 'No folder', onSelect: () => actions.setTimelineFolder(t.id) }] : []),
                  ];
                  return (
                    <li key={t.id} className={`shd-v${now ? '' : ' out'}${g.name ? ' in' : ''}`} data-id={t.id}>
                      {readOnly ? (
                        <span className="shd-v-main">
                          <span className="shd-th" style={{ aspectRatio: ratio(t.aspect) }}>{shown?.poster ? <img src={shown.poster} alt="" loading="lazy" /> : null}</span>
                          <span className="shd-v-n ellipsis">{t.name}</span>
                        </span>
                      ) : (
                        <button type="button" role="checkbox" className="shd-v-main" aria-checked={!!now} onClick={() => toggle(t)}>
                          <span className="shd-ck" aria-hidden="true"><Icon name="check" size={12} /></span>
                          <span className="shd-th" style={{ aspectRatio: ratio(t.aspect) }}>{shown?.poster ? <img src={shown.poster} alt="" loading="lazy" /> : null}</span>
                          <span className="shd-v-n ellipsis">{t.name}</span>
                        </button>
                      )}
                      {behind && last && !readOnly ? (
                        <button type="button" className="shd-up" onClick={() => actions.requestReview(p.id, last.id)} title={`The link shows v${now.n}. Show v${last.n} instead`}>v{now.n}<Icon name="arrowRight" size={12} />v{last.n}</button>
                      ) : shown ? <span className="shd-v-ver">v{shown.n}</span> : null}
                      <span className="shd-v-c" title={count ? notes(count) : undefined}>{count ? <><Icon name="note" size={13} />{count}</> : null}</span>
                      {readOnly ? null : <Menu align="end" width={220} items={move} trigger={(m) => <button type="button" className="ib sm shd-v-more" {...m} aria-label={`Move ${t.name}`}><Icon name="more" /></button>} />}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
