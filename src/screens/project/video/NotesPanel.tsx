/* The notes panel: one time-ordered conversation about this version (AVA, the copilot, lives in its own dock).
   The version card on top shows what changed and which notes it answered: the loop closing.
   On a phone the card and the fixed list start folded, replies fold into "2 replies", and every action is a
   thumb-sized row. */
import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { actions, fmtAgo, fmtAgoLong, fmtTime, sel, useAppState } from '@/data/store';
import type { Note, Project, State, Version } from '@/data/types';
import { routes, siteRoot } from '@/app/router';
import { ClaudeGlyph, Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { fixWithAva } from './fixWithAva';
import { Avatar, AvatarStack, ClaudeAvatar, Menu, OrgLabel, Segmented, Timecode } from '@/ui/parts';
import { rememberNote } from '../Context';
import { copyText, toast } from '@/ui/toast';
import { prefersReducedMotion, revealInList, type ViewMode } from './model';

type Tab = 'open' | 'all';

export const NotesPanel = memo(function NotesPanel({
  project: p, version: v, versions, mode, full, allNotes, listNotes, tab, onTab, fixed, compareWith,
  selectedId, nowId, onSelect, onSeek, onGoNote, onGoVersion, compact, onNeedName, shareTl, reviewId, cut,
}: {
  project: Project;
  version: Version;
  versions: Version[];
  mode: ViewMode;
  full: boolean;
  allNotes: Note[];
  listNotes: Note[];
  tab: Tab;
  onTab: (t: Tab) => void;
  fixed: Note[];
  compareWith?: Version;
  selectedId: string | null;
  nowId: string | null;
  onSelect: (id: string) => void;
  onSeek: (t: number) => void;
  onGoNote: (n: Note) => void;
  onGoVersion: (n: number, t: number) => void;
  /** phone layout */
  compact: boolean;
  /** a guest tried to reply before giving a name */
  onNeedName: () => void;
  /** the timeline links should name (the project holds several videos) */
  shareTl?: string;
  /** the version this video sent for review: a review link needs no ?v= for it */
  reviewId?: string;
  /** in the Editor the list is about the cut on screen: its latest render, when there is one, and what was said
      on the cut since */
  cut?: { rendered: boolean };
}) {
  const s = useAppState();
  const listRef = useRef<HTMLDivElement | null>(null);
  const hovering = useRef(false);
  // the last time a person touched, wheeled or scrolled the list: following the playhead waits for them
  const touched = useRef(0);
  // what changed stays one quiet line until it is asked for; comparing two versions is asking for it
  const [cardOpen, setCardOpen] = useState(!!compareWith);
  const comparing = !!compareWith;
  useEffect(() => { if (comparing) setCardOpen(true); }, [comparing]);
  const [fixedOpen, setFixedOpen] = useState(false);
  const [replying, setReplying] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const openCount = allNotes.filter((n) => n.status === 'open' || n.status === 'claude').length;

  const reveal = (id: string) => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`.vv-n[data-id="${CSS.escape(id)}"]`);
    if (list && el) revealInList(list, el, !prefersReducedMotion());
  };

  useEffect(() => {
    if (selectedId) reveal(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (!nowId || hovering.current || performance.now() - touched.current < 3500) return;
    reveal(nowId);
  }, [nowId]);

  // when comparing, the newer version's changes sit in the header
  const newer = compareWith ? (compareWith.n > v.n ? compareWith : v) : undefined;
  const older = compareWith ? (compareWith.n > v.n ? v : compareWith) : undefined;

  return (
    <>
      <header className="vv-ph">
        <div className="vv-ph-row">
          <h2 className="t-h3">Comments</h2>
          <Segmented<Tab>
            size="sm"
            label="Which comments"
            value={tab}
            onChange={onTab}
            options={[
              { value: 'open', label: <>Open <span className="vv-segn">{openCount}</span></> },
              { value: 'all', label: <>All <span className="vv-segn">{allNotes.length}</span></> },
            ]}
          />
        </div>
        {newer && older ? (
          <VersionCard s={s} v={newer} versions={versions} mode={mode} full={full} open={cardOpen} onToggle={() => setCardOpen((o) => !o)} onGoNote={onGoNote} since={older.n} />
        ) : null}
      </header>

      <div
        className="vv-list"
        ref={listRef}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') hovering.current = true; }}
        onPointerLeave={() => { hovering.current = false; }}
        onPointerDown={() => { touched.current = performance.now(); }}
        onWheel={() => { touched.current = performance.now(); }}
        onTouchMove={() => { touched.current = performance.now(); }}
      >
        {!compareWith && (!cut || cut.rendered) ? (
          <VersionCard s={s} v={v} versions={versions} mode={mode} full={full} open={cardOpen} onToggle={() => setCardOpen((o) => !o)} onGoNote={onGoNote} />
        ) : null}

        {fixed.length ? (
          <section className="vv-fixed" aria-label={`Fixed in v${v.n}`}>
            <button type="button" className="vv-fixed-h" aria-expanded={fixedOpen} onClick={() => setFixedOpen((o) => !o)}>
              <Icon name="checkCircle" size={16} />
              <span>Fixed in this version</span>
              <span className="count">{fixed.length}</span>
              <Icon name={fixedOpen ? 'chevronUp' : 'chevronDown'} size={14} className="vv-fixed-chev" />
            </button>
            {fixedOpen ? (
              <ul className="vv-fixed-list">
                {fixed.map((n) => {
                  const a = sel.person(s, n.authorId);
                  const from = sel.version(s, n.versionId);
                  const answer = [...n.replies].reverse().find((r) => r.authorId === 'claude') ?? n.replies[n.replies.length - 1];
                  const canGo = !!from && versions.some((x) => x.id === from.id);
                  return (
                    <li key={n.id}>
                      <article className="vv-fx" data-id={n.id}>
                        <div className="vv-fx-h">
                          <Avatar person={a} size="xs" />
                          <b className="ellipsis">{a.short}</b>
                          {from ? <span className="mute t-micro">on v{from.n}</span> : null}
                          <span className="spacer" />
                          <Timecode t={n.t} tEnd={n.tEnd} onClick={() => onSeek(n.t)} />
                        </div>
                        <p className="vv-fx-b">{n.body}</p>
                        {answer ? (
                          <p className="vv-fx-a">
                            {answer.authorId === 'claude' ? <ClaudeGlyph className="claude-mark" /> : <Icon name="reply" size={14} />}
                            <span>{answer.body}</span>
                          </p>
                        ) : null}
                        {canGo && from ? (
                          <button type="button" className="vv-ref" onClick={() => onGoNote(n)}>See it on v{from.n}<Icon name="arrowRight" size={13} /></button>
                        ) : null}
                      </article>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        ) : null}

        {listNotes.length ? (
          <ul className="vv-notes" aria-label={cut ? 'Comments on this cut' : `Comments on v${v.n}`}>
            {listNotes.map((n) => (
              <li key={n.id}>
                <NoteItem
                  s={s}
                  n={n}
                  project={p}
                  version={v}
                  versions={versions}
                  mode={mode}
                  full={full}
                  selected={n.id === selectedId}
                  now={n.id === nowId}
                  replying={replying === n.id}
                  editing={editing === n.id}
                  compact={compact}
                  onNeedName={onNeedName}
                  onReply={(on) => setReplying(on ? n.id : null)}
                  onEdit={(on) => setEditing(on ? n.id : null)}
                  onSelect={onSelect}
                  onGoVersion={onGoVersion}
                  shareTl={shareTl}
                  reviewId={reviewId}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="vv-none">
            {allNotes.length ? (
              <>
                <p>{cut ? 'Nothing open on this cut.' : `Nothing open on v${v.n}.`}</p>
                <button type="button" className="link" onClick={() => onTab('all')}>Show all {allNotes.length}</button>
              </>
            ) : (
              <>
                <p>{cut ? 'No comments on this cut yet.' : `No comments on v${v.n} yet.`}</p>
                {cut ? (
                  <p className="faint">Press the pencil and draw on the picture, or write one below.</p>
                ) : compact ? (
                  <p className="faint">Pause on a moment and write one below. Tap the pen to draw on the frame.</p>
                ) : (
                  <p className="faint">Pause on a moment and write one below. <kbd>N</kbd></p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
});

/* ---------- version card ---------- */
function VersionCard({ s, v, versions, mode, full, open, onToggle, onGoNote, since }: {
  s: State;
  v: Version;
  versions: Version[];
  mode: ViewMode;
  full: boolean;
  open: boolean;
  onToggle: () => void;
  onGoNote: (n: Note) => void;
  since?: number;
}) {
  const by = sel.person(s, v.by);
  const isClaude = v.by === 'claude';
  return (
    <section className={`vv-vc${since ? ' cmp' : ''}`} data-id={v.id} aria-label={since ? `What changed in v${v.n}` : `About v${v.n}`}>
      <button type="button" className="vv-vc-h" aria-expanded={open} onClick={onToggle}>
        <span className="vv-vc-n mono">v{v.n}</span>
        <span className="vv-vc-by ellipsis">
          {since ? <>What changed since v{since}</> : (
            <>
              by {isClaude ? <span className="claude-mark">Claude</span> : by.name}
              {mode === 'app' && v.via ? ` via ${v.via}` : ''} · {fmtAgoLong(v.createdAt)}
            </>
          )}
        </span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} className="vv-vc-chev" />
      </button>
      {open ? (
        <>
          <ul className="vv-vc-list">
            {sel.versionChanges(s, v, full ? 'studio' : 'client').map((c, i) => {
              const ref = c.noteId ? s.notes.find((n) => n.id === c.noteId) : undefined;
              const showRef = !!ref && (full || ref.visibility === 'everyone') && versions.some((x) => x.id === ref.versionId);
              return (
                <li key={i}>
                  <span className="vv-vc-t">{c.text}</span>
                  {showRef && ref ? (
                    <button type="button" className="vv-ref" onClick={() => onGoNote(ref)} data-id={ref.id}>
                      <Icon name="reply" size={13} />
                      {sel.person(s, ref.authorId).short}’s comment at <span className="mono">{fmtTime(ref.t)}</span>
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {full ? (
            <button type="button" className="vv-id mono" title="Copy version ID" aria-label={`Copy version ID ${v.id}`} onClick={() => void copyText(v.id, 'Version ID copied')}>
              {v.id}<Icon name="copy" size={12} />
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/* ---------- one note ---------- */
function NoteItem({ s, n, project: p, version: v, versions, mode, full, selected, now, replying, editing, compact, onNeedName, onReply, onEdit, onSelect, onGoVersion, shareTl, reviewId }: {
  s: State;
  n: Note;
  project: Project;
  version: Version;
  versions: Version[];
  mode: ViewMode;
  full: boolean;
  selected: boolean;
  now: boolean;
  replying: boolean;
  editing: boolean;
  compact: boolean;
  onNeedName: () => void;
  onReply: (on: boolean) => void;
  onEdit: (on: boolean) => void;
  onSelect: (id: string) => void;
  onGoVersion: (n: number, t: number) => void;
  shareTl?: string;
  reviewId?: string;
}) {
  const a = sel.person(s, n.authorId);
  const own = n.authorId === s.viewer.personId;
  const canResolve = full || own;
  const fixedV = n.status === 'fixed' ? sel.version(s, n.fixedInVersionId) : undefined;
  const fixedVisible = !!fixedV && versions.some((x) => x.id === fixedV.id);
  // phones fold replies into one line until asked; replying always shows the thread
  const [repliesOpen, setRepliesOpen] = useState(!compact);
  const showReplies = repliesOpen || replying || !compact;

  const click = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input, textarea, [role="menu"]')) return;
    if (window.getSelection()?.toString()) return; // let people select text
    onSelect(n.id);
  };

  const resolve = () => {
    const prev = n.status;
    actions.setNoteStatus(n.id, 'resolved');
    toast(`Resolved ${a.short}’s comment at ${fmtTime(n.t)}`, { action: { label: 'Undo', run: () => actions.setNoteStatus(n.id, prev) } });
  };

  // a guest names themselves once (in the composer) before their words go on the record
  const needsName = s.viewer.role === 'guest' && !s.guestName;
  const startReply = () => {
    if (needsName && !replying) {
      onNeedName();
      toast('Add your name below first, so the studio knows who’s talking');
      return;
    }
    if (!replying) setRepliesOpen(true);
    onReply(!replying);
  };

  const link = () => {
    const base = mode === 'share' && p.shareId
      ? routes.share(p.shareId, { t: n.t, note: n.id, tl: shareTl }) + (reviewId !== v.id ? `&v=${v.n}` : '')
      : routes.project(p.id, { tl: shareTl, v: v.n, t: n.t, note: n.id });
    void copyText(siteRoot() + base, 'Link to this comment copied');
  };

  const menu = [
    { label: 'Copy link to this comment', icon: 'link', onSelect: link },
    { label: 'Copy comment ID', icon: 'copy', hint: n.id, onSelect: () => void copyText(n.id, 'Comment ID copied') },
    // what a client said can become something the project knows
    ...(s.viewer.role === 'studio' && mode !== 'share' ? ['sep' as const, { label: 'Remember for this project', icon: 'context', onSelect: () => rememberNote(n) }] : []),
    ...(own ? ['sep' as const, { label: 'Edit comment', icon: 'text', onSelect: () => onEdit(true) }] : []),
  ];

  return (
    <article
      className={`vv-n${selected ? ' sel' : ''}${now ? ' now' : ''}${n.status === 'resolved' ? ' resolved' : ''}`}
      data-id={n.id}
      aria-current={selected ? 'true' : undefined}
      aria-label={`${a.name} at ${fmtTime(n.t)}`}
      onClick={click}
    >
      <header className="vv-n-h">
        <Avatar person={a} size="sm" />
        <span className="vv-n-name ellipsis">{a.name}</span>
        <OrgLabel person={a} />
        <span className="spacer" />
        <time className="vv-n-ago" dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()}>{fmtAgo(n.createdAt)}</time>
        <Menu
          align="end"
          width={260}
          items={menu}
          trigger={(t) => <button type="button" className="ib sm vv-n-more" {...t} aria-label={`More for ${a.short}’s comment`}><Icon name="more" /></button>}
        />
      </header>

      <div className="vv-n-b">
        {editing ? (
          <EditBody n={n} onDone={() => onEdit(false)} />
        ) : (
          <p className="vv-n-text">
            <Timecode t={n.t} tEnd={n.tEnd} onClick={() => onSelect(n.id)} /> {n.body}
          </p>
        )}

        {n.drawing?.length || n.visibility === 'studio' || n.tlId ? (
          <div className="vv-n-meta">
            {n.tlId ? <span className="vv-meta" title="This comment was made on the cut. It joins the next render of this timeline."><Icon name="render" size={14} />Joins the next render</span> : null}
            {n.drawing?.length ? (
              <button type="button" className="vv-meta" onClick={() => onSelect(n.id)} aria-label={`Show ${a.short}’s drawing on the frame`}>
                <Icon name="draw" size={14} />Drawing
              </button>
            ) : null}
            {n.visibility === 'studio' ? <span className="vv-meta"><Icon name="lock" size={14} />Studio only</span> : null}
          </div>
        ) : null}

        <div className="vv-n-st">
          {n.status === 'open' ? (
            <>
              {full ? (
                <button type="button" className="btn line xs vv-fix-ava" onClick={() => fixWithAva(n, { goToEditor: true })} title="Opens the Editor; AVA makes the next version from this comment">
                  <AvaGlyph size={13} />Fix with AVA
                </button>
              ) : null}
              {canResolve ? <button type="button" className="btn ghost xs" onClick={resolve}><Icon name="check" />Resolve</button> : null}
            </>
          ) : n.status === 'claude' ? (
            <span className="vv-with-claude" title="The next version is being made with this comment">
              <span className="vv-spin" aria-hidden="true"><AvaGlyph size={13} /></span>Being fixed
            </span>
          ) : n.status === 'fixed' && fixedV ? (
            fixedVisible ? (
              <button type="button" className="vv-fixedchip" onClick={() => onGoVersion(fixedV.n, n.t)} title={`Watch v${fixedV.n} at ${fmtTime(n.t)}`}>
                <Icon name="check" size={13} />Fixed in v{fixedV.n}
              </button>
            ) : (
              <span className="vv-fixedchip static" title="The studio hasn’t sent this version yet"><Icon name="check" size={13} />Fixed in v{fixedV.n}</span>
            )
          ) : n.status === 'resolved' ? (
            <>
              <span className="vv-resolved"><Icon name="check" size={13} />Resolved</span>
              {canResolve ? <button type="button" className="btn ghost xs" onClick={() => actions.setNoteStatus(n.id, 'open')}>Reopen</button> : null}
            </>
          ) : null}
          <button type="button" className="btn ghost xs" aria-expanded={replying} onClick={startReply}>
            <Icon name="reply" />Reply
          </button>
        </div>

        {n.replies.length && compact ? (
          <button
            type="button"
            className="vv-rt"
            aria-expanded={showReplies}
            aria-controls={`vv-rep-${n.id}`}
            onClick={() => setRepliesOpen((o) => !o)}
          >
            <AvatarStack ids={[...new Set(n.replies.map((r) => r.authorId))]} max={3} size="xs" />
            <span>{n.replies.length} {n.replies.length === 1 ? 'reply' : 'replies'}</span>
            <Icon name={showReplies ? 'chevronUp' : 'chevronDown'} size={14} />
          </button>
        ) : null}

        {n.replies.length && showReplies ? (
          <ul className="vv-replies" id={`vv-rep-${n.id}`} aria-label="Replies">
            {n.replies.map((r) => {
              const ra = sel.person(s, r.authorId);
              const claude = r.authorId === 'claude';
              return (
                <li key={r.id} className="vv-r" data-id={r.id}>
                  {claude ? <ClaudeAvatar size="xs" /> : <Avatar person={ra} size="xs" />}
                  <div className="vv-r-b">
                    <div className="vv-r-h">
                      <span className={`vv-r-name${claude ? ' claude-mark' : ''}`}>{ra.short}</span>
                      <time className="vv-n-ago" dateTime={r.createdAt}>{fmtAgo(r.createdAt)}</time>
                    </div>
                    <p>{r.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {replying ? <ReplyInput to={a.short} onSend={(text) => { actions.reply(n.id, text); onReply(false); }} onCancel={() => onReply(false)} /> : null}
      </div>
    </article>
  );
}

export function ReplyInput({ to, onSend, onCancel }: { to: string; onSend: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement | null>(null);
  // focus while the Reply tap is still being handled, so a phone brings its keyboard up
  useLayoutEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && text.trim()) { e.preventDefault(); onSend(text.trim()); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
  };
  return (
    <div className="vv-reply">
      <input
        ref={ref}
        className="input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={key}
        enterKeyHint="send"
        placeholder={`Reply to ${to}`}
        aria-label={`Reply to ${to}. Enter sends, Escape cancels`}
      />
      <button type="button" className="ib sm" aria-label="Send reply" disabled={!text.trim()} onClick={() => text.trim() && onSend(text.trim())}>
        <Icon name="send" />
      </button>
    </div>
  );
}

export function EditBody({ n, onDone }: { n: Note; onDone: () => void }) {
  const [text, setText] = useState(n.body);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);
  const save = () => { if (text.trim() && text.trim() !== n.body) actions.editNote(n.id, text); onDone(); };
  return (
    <div className="vv-edit">
      <textarea
        ref={ref}
        className="textarea"
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone(); }
        }}
        aria-label="Edit comment. Enter saves, Escape cancels"
      />
      <div className="vv-edit-row">
        <button type="button" className="btn ghost xs" onClick={onDone}>Cancel</button>
        <button type="button" className="btn ink xs" onClick={save} disabled={!text.trim()}>Save</button>
      </div>
    </div>
  );
}
