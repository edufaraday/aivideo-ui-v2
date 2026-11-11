/* Notes in the Editor, without a panel. AVA is the only column on the right, so a note opens where it lives: a glass
   card anchored to its yellow marker on the scrubber (or its pin on the timeline's Notes lane). The card reads the
   whole note, its drawing shows on the frame while it's open, and it does what the panel did:
   Resolve (with Undo), Reply, and Open in Preview. ←/→ inside it step through the notes; Esc closes it.
   The composer is the same kind of card, anchored at the playhead (N, or the Note button in the transport).
   Both live inside the stage, so they also work in full screen. */
import { memo, useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { actions, fmtAgo, fmtAgoLong, fmtTime, sel, useAppState } from '@/data/store';
import type { Note, Project, Timeline, Version } from '@/data/types';
import { navigate, routes, siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { fixWithAva } from './fixWithAva';
import { Avatar, AvatarStack, ClaudeAvatar, Menu, OrgLabel, Timecode } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { clamp } from './model';
import { EditBody, ReplyInput } from './NotesPanel';

type Pos = { left: number; bottom: number; caret: number; maxH: number };
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** Keeps a card above its anchor inside the stage: the first selector that matches a visible element wins (a pin
    scrolled out of the timeline falls back to the scrubber marker). With `frac`, the anchor is that point along the
    element (the playhead on the scrubber track). Re-measures on resize, on any scroll (the timeline's bed) and when
    `layoutKey` changes (the timeline opening moves the transport). */
function useAnchor(stageRef: RefObject<HTMLElement | null>, cardRef: RefObject<HTMLElement | null>, selectors: string[], frac: number | undefined, layoutKey: string) {
  const [pos, setPos] = useState<Pos | null>(null);
  const key = selectors.join('|');
  const sels = useRef(selectors);
  sels.current = selectors;
  const fracRef = useRef(frac);
  fracRef.current = frac;

  const measure = useCallback(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card) return;
    const sr = stage.getBoundingClientRect();
    let r: DOMRect | null = null;
    for (const q of sels.current) {
      const el = stage.querySelector<HTMLElement>(q);
      if (!el || !el.getClientRects().length) continue;
      const er = el.getBoundingClientRect();
      // a pin outside the visible part of the timeline's bed doesn't count
      const view = el.closest('.tl-view');
      if (view) {
        const vr = view.getBoundingClientRect();
        if (er.right < vr.left || er.left > vr.right) continue;
      }
      r = er;
      break;
    }
    if (!r) { setPos(null); return; }
    const f = fracRef.current;
    const ax = f === undefined ? r.left + r.width / 2 : r.left + clamp(f, 0, 1) * r.width;
    const ay = r.top;
    const w = card.offsetWidth || 340;
    const left = clamp(ax - sr.left - w / 2, 12, Math.max(12, sr.width - w - 12));
    const next: Pos = {
      left: Math.round(left),
      bottom: Math.round(sr.bottom - ay + 12),
      caret: Math.round(clamp(ax - sr.left - left, 20, w - 20)),
      maxH: Math.max(160, Math.round(ay - sr.top - 24)),
    };
    setPos((p) => (p && p.left === next.left && p.bottom === next.bottom && p.caret === next.caret && p.maxH === next.maxH ? p : next));
  }, [stageRef, cardRef]);

  useLayoutEffect(() => { measure(); }, [measure, key, frac, layoutKey]);
  useLayoutEffect(() => {
    let raf = 0;
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; measure(); }); };
    window.addEventListener('resize', later);
    document.addEventListener('scroll', later, true);
    const ro = new ResizeObserver(later);
    if (stageRef.current) ro.observe(stageRef.current);
    if (cardRef.current) ro.observe(cardRef.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', later);
      document.removeEventListener('scroll', later, true);
      ro.disconnect();
    };
  }, [measure, stageRef, cardRef]);
  return pos;
}

/** The glass card both kinds share: positioned over the stage, a caret pointing at its anchor. */
function FloatCard({ stageRef, selectors, frac, layoutKey, className, label, hidden, onKeyDown, children, cardRef }: {
  stageRef: RefObject<HTMLElement | null>;
  selectors: string[];
  frac?: number;
  layoutKey: string;
  className: string;
  label: string;
  hidden?: boolean;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
  cardRef: RefObject<HTMLDivElement | null>;
}) {
  const pos = useAnchor(stageRef, cardRef, selectors, frac, layoutKey);
  return (
    <div
      ref={cardRef}
      className={`vv-float glass ${className}${pos ? '' : ' unplaced'}`}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      hidden={hidden}
      onKeyDown={onKeyDown}
      style={pos ? { left: pos.left, bottom: pos.bottom, maxHeight: pos.maxH, ['--caret' as string]: `${pos.caret}px` } : undefined}
    >
      {children}
    </div>
  );
}

/* ====================================================================================================
   The note card
   ==================================================================================================== */

export const NoteCard = memo(function NoteCard({
  stageRef, layoutKey, project: p, timeline: tl, multi, note: n, version: v, versions, index, total, from, previewable,
  openCount, onClose, onStep, onGoVersion,
}: {
  stageRef: RefObject<HTMLElement | null>;
  layoutKey: string;
  project: Project;
  timeline?: Timeline;
  /** the project holds several videos: links name the timeline */
  multi: boolean;
  note: Note;
  version: Version;
  versions: Version[];
  index: number;
  total: number;
  from: 'scrubber' | 'timeline';
  /** the note shows on the review link (everyone can see it, on a version that was sent) */
  previewable: boolean;
  openCount: number;
  onClose: () => void;
  onStep: (dir: 1 | -1) => void;
  onGoVersion: (n: number, t: number) => void;
}) {
  const s = useAppState();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const a = sel.person(s, n.authorId);
  const own = n.authorId === s.viewer.personId;
  const fixedV = n.status === 'fixed' ? sel.version(s, n.fixedInVersionId) : undefined;
  const fixedVisible = !!fixedV && versions.some((x) => x.id === fixedV.id);
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [repliesOpen, setRepliesOpen] = useState(false);

  useLayoutEffect(() => {
    const el = cardRef.current;
    const before = document.activeElement as HTMLElement | null;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      // closing hands the keyboard back to the player, not to the page
      if (el && el.contains(document.activeElement)) {
        const back = before && document.contains(before) && !el.contains(before) ? before : document.querySelector<HTMLElement>('.vv-scrub-hit');
        back?.focus({ preventScroll: true });
      }
    };
  }, []);
  // a different note: start folded, and keep the keyboard in the card so ←/→ keep stepping
  useLayoutEffect(() => {
    setReplying(false);
    setEditing(false);
    setRepliesOpen(false);
    // picked from a marker, a pin or the count: the keyboard follows into the card
    const el = cardRef.current;
    const at = document.activeElement as HTMLElement | null;
    if (el && (!at || at === document.body || (!el.contains(at) && at.closest('.vv-mk, .tl-pin, .vv-nchip')))) el.focus({ preventScroll: true });
  }, [n.id]);

  // after a field inside closes, the keyboard stays with the card (←/→, Esc)
  const refocus = () => window.setTimeout(() => cardRef.current?.focus({ preventScroll: true }), 0);

  const pinSel = `.tl-pin[data-id="${CSS.escape(n.id)}"]:not(.tl-under)`;
  const mkSel = `.vv-mk[data-id="${CSS.escape(n.id)}"]`;
  const selectors = from === 'timeline' ? [pinSel, mkSel] : [mkSel, pinSel];

  const resolve = () => {
    const prev = n.status;
    actions.setNoteStatus(n.id, 'resolved');
    toast(`Resolved ${a.short}’s note at ${fmtTime(n.t)}`, { action: { label: 'Undo', run: () => actions.setNoteStatus(n.id, prev) } });
  };

  const previewHref = p.shareId ? routes.share(p.shareId, { tl: multi ? tl?.id : undefined, note: n.id, t: n.t }) : '';
  const link = () => void copyText(siteRoot() + routes.project(p.id, { tl: multi ? tl?.id : undefined, v: v.n, t: n.t, note: n.id }), 'Link to this note copied');

  const menu = [
    { label: 'Copy link to this note', icon: 'link', onSelect: link },
    { label: 'Copy note ID', icon: 'copy', hint: n.id, onSelect: () => void copyText(n.id, 'Note ID copied') },
    ...(own ? ['sep' as const, { label: 'Edit note', icon: 'text', onSelect: () => setEditing(true) }] : []),
  ];

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    const tgt = e.target as HTMLElement;
    if (tgt.closest('input, textarea')) return;
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      onStep(e.key === 'ArrowLeft' ? -1 : 1);
    }
  };

  const replies = n.replies;
  const showReplies = repliesOpen || replying;

  return (
    <FloatCard stageRef={stageRef} cardRef={cardRef} selectors={selectors} layoutKey={layoutKey} className={`vv-ncard${n.status === 'resolved' ? ' resolved' : ''}`} label={`Note by ${a.name} at ${fmtTime(n.t)}`} onKeyDown={key}>
      <div className="vv-nc-scroll" data-id={n.id}>
        <header className="vv-nc-h">
          <Avatar person={a} size="sm" />
          <span className="vv-nc-who">
            <span className="vv-nc-name ellipsis">{a.name}</span>
            <span className="vv-nc-org">{a.id === 'claude' || a.id === 'ava' || a.org === 'studio' || a.org === 'guest' ? <><OrgLabel person={a} /><span className="faint"> · </span></> : null}<time className="faint t-micro" dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()}>{fmtAgo(n.createdAt)}</time></span>
          </span>
          <button type="button" className="ib sm vv-nc-x" onClick={onClose} aria-label="Close note" title="Close  Esc"><Icon name="close" /></button>
        </header>

        {editing ? (
          <EditBody n={n} onDone={() => { setEditing(false); refocus(); }} />
        ) : (
          <p className="vv-nc-body"><Timecode t={n.t} tEnd={n.tEnd} /> {n.body}</p>
        )}

        {n.drawing?.length || n.visibility === 'studio' ? (
          <div className="vv-nc-meta">
            {n.drawing?.length ? <span className="vv-meta"><Icon name="draw" size={14} />Drawing on the frame</span> : null}
            {n.visibility === 'studio' ? <span className="vv-meta"><Icon name="lock" size={14} />Studio only</span> : null}
          </div>
        ) : null}

        {replies.length ? (
          <button type="button" className="vv-rt" aria-expanded={showReplies} onClick={() => setRepliesOpen((o) => !o)}>
            <AvatarStack ids={[...new Set(replies.map((r) => r.authorId))]} max={3} size="xs" />
            <span>{replies.length} {replies.length === 1 ? 'reply' : 'replies'}</span>
            <Icon name={showReplies ? 'chevronUp' : 'chevronDown'} size={14} />
          </button>
        ) : null}
        {replies.length && showReplies ? (
          <ul className="vv-replies" aria-label="Replies">
            {replies.map((r) => {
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
        {replying ? <ReplyInput to={a.short} onSend={(text) => { actions.reply(n.id, text); setReplying(false); setRepliesOpen(true); refocus(); }} onCancel={() => { setReplying(false); refocus(); }} /> : null}

        <div className="vv-nc-act">
          {n.status === 'open' ? (
            <>
              <button type="button" className="btn line xs vv-fix-ava" onClick={() => fixWithAva(n)} title="AVA makes the next version from this note">
                <AvaGlyph size={13} />Fix with AVA
              </button>
              <button type="button" className="btn ghost xs" onClick={resolve}><Icon name="check" />Resolve</button>
            </>
          ) : n.status === 'claude' ? (
            <span className="vv-with-claude" title="The next version is being made with this note"><span className="vv-spin" aria-hidden="true"><AvaGlyph size={13} /></span>Being fixed</span>
          ) : n.status === 'fixed' && fixedV ? (
            fixedVisible ? (
              <button type="button" className="vv-fixedchip" onClick={() => onGoVersion(fixedV.n, n.t)} title={`Watch v${fixedV.n} at ${fmtTime(n.t)}`}><Icon name="check" size={13} />Fixed in v{fixedV.n}</button>
            ) : (
              <span className="vv-fixedchip static"><Icon name="check" size={13} />Fixed in v{fixedV.n}</span>
            )
          ) : n.status === 'resolved' ? (
            <>
              <span className="vv-resolved"><Icon name="check" size={13} />Resolved</span>
              <button type="button" className="btn ghost xs" onClick={() => actions.setNoteStatus(n.id, 'open')}>Reopen</button>
            </>
          ) : null}
          <button type="button" className="btn ghost xs" aria-expanded={replying} onClick={() => setReplying((r) => !r)}><Icon name="reply" />Reply</button>
          <span className="spacer" />
          <Menu
            align="end"
            width={270}
            items={menu}
            trigger={(t) => <button type="button" className="ib sm vv-nc-more" {...t} aria-label={`More for ${a.short}’s note`}><Icon name="more" /></button>}
          />
        </div>
      </div>

      <footer className="vv-nc-f">
        <span className="vv-nc-step" role="group" aria-label="Step through notes">
          <button type="button" className="ib sm" onClick={() => onStep(-1)} disabled={total < 2} aria-label="Previous note" title="Previous note  ←"><Icon name="chevronLeft" /></button>
          <span className="mono" aria-live="polite">{index + 1} of {total}</span>
          <button type="button" className="ib sm" onClick={() => onStep(1)} disabled={total < 2} aria-label="Next note" title="Next note  →"><Icon name="chevronRight" /></button>
        </span>
        {previewHref ? (
          previewable ? (
            <button type="button" className="vv-nc-pv" onClick={() => navigate(previewHref)} title="See this note the way reviewers do, with their comments">
              Open in Preview<Icon name="external" size={13} />
            </button>
          ) : (
            <span className="vv-nc-pv off" title={n.visibility === 'studio' ? 'Studio-only notes never show on the review link' : `v${v.n} hasn’t been sent for review`}>
              {n.visibility === 'studio' ? 'Not in Preview' : `v${v.n} not sent yet`}
            </span>
          )
        ) : null}
      </footer>
    </FloatCard>
  );
});

/* ====================================================================================================
   What changed in this version: the loop closing, which the notes panel used to open with. In the Editor it
   sits at the end of the timeline tabs and opens as a small glass card under them.
   ==================================================================================================== */

export const VersionAbout = memo(function VersionAbout({ version: v, versions, fixed, onGoNote }: {
  version: Version;
  /** what this viewer can play: a note on another version is only a link when that version is here */
  versions: Version[];
  /** notes left on earlier versions that this one fixed */
  fixed: Note[];
  onGoNote: (n: Note) => void;
}) {
  const s = useAppState();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const changes = sel.versionChanges(s, v, 'studio');
  const by = sel.person(s, v.by);
  const popId = `vv-about-${v.id}`;

  // a different version starts closed
  useLayoutEffect(() => { setOpen(false); }, [v.id]);
  useLayoutEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    // capture, so Esc closes this card and nothing else (the note card, the composer, the player keep theirs)
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
      btnRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key, true); };
  }, [open]);

  if (!changes.length && !fixed.length) return null;
  const go = (n: Note) => { setOpen(false); onGoNote(n); };

  return (
    <div className="vv-about">
      <button
        ref={btnRef}
        type="button"
        className="btn ghost sm vv-about-btn"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        onClick={() => setOpen((o) => !o)}
        title={`What changed in v${v.n}, and the notes it answered`}
      >
        <span className="mono">v{v.n}</span>
        <span className="vv-about-l">What changed</span>
        {fixed.length ? <span className="vv-about-n" aria-label={`${fixed.length} ${fixed.length === 1 ? 'note' : 'notes'} fixed`}><Icon name="check" size={12} />{fixed.length}</span> : null}
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} />
      </button>
      {open ? (
        <div ref={popRef} id={popId} className="vv-about-pop glass" role="dialog" aria-label={`What changed in v${v.n}`}>
          <p className="vv-about-h">
            <span className="mono">v{v.n}</span> by {v.by === 'claude' ? <span className="claude-mark">Claude</span> : by.name}
            {v.via ? ` via ${v.via}` : ''} · {fmtAgoLong(v.createdAt)}
          </p>
          {changes.length ? (
            <ul className="vv-vc-list vv-about-list">
              {changes.map((c, i) => {
                const ref = c.noteId ? s.notes.find((x) => x.id === c.noteId) : undefined;
                const canGo = !!ref && versions.some((x) => x.id === ref.versionId);
                return (
                  <li key={i}>
                    <span className="vv-vc-t">{c.text}</span>
                    {ref && canGo ? (
                      <button type="button" className="vv-ref" onClick={() => go(ref)} data-id={ref.id}>
                        <Icon name="reply" size={13} />
                        {sel.person(s, ref.authorId).short}’s note at <span className="mono">{fmtTime(ref.t)}</span>
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {fixed.length ? (
            <section className="vv-about-fx" aria-label={`Fixed in v${v.n}`}>
              <p className="label">Fixed in this version</p>
              <ul>
                {fixed.map((n) => {
                  const a = sel.person(s, n.authorId);
                  const from = sel.version(s, n.versionId);
                  const canGo = !!from && versions.some((x) => x.id === from.id);
                  return (
                    <li key={n.id} data-id={n.id}>
                      <Avatar person={a} size="xs" />
                      <span className="vv-about-fx-b">
                        <span className="vv-about-fx-t"><b>{a.short}</b> <Timecode t={n.t} tEnd={n.tEnd} />{from ? <span className="faint"> on v{from.n}</span> : null}</span>
                        <span className="vv-about-fx-q">{n.body}</span>
                      </span>
                      {canGo && from ? (
                        <button type="button" className="ib sm" onClick={() => go(n)} aria-label={`See ${a.short}’s note on v${from.n}`} title={`See it on v${from.n}`}><Icon name="arrowRight" /></button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <button type="button" className="vv-id mono" title="Copy version ID" aria-label={`Copy version ID ${v.id}`} onClick={() => void copyText(v.id, 'Version ID copied')}>
            {v.id}<Icon name="copy" size={12} />
          </button>
        </div>
      ) : null}
    </div>
  );
});

/* ====================================================================================================
   The composer card (N): the panel's composer, floating at the playhead
   ==================================================================================================== */

export function ComposerCard({ stageRef, layoutKey, frac, hidden, onClose, hasText, children }: {
  stageRef: RefObject<HTMLElement | null>;
  layoutKey: string;
  /** where the held moment (or the playhead) is along the scrubber */
  frac: number;
  /** while drawing on the frame the card steps aside; it stays mounted so the words survive */
  hidden: boolean;
  onClose: () => void;
  /** whether the composer holds words: the first Esc in the field only leaves it */
  hasText: () => boolean;
  children: ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    const inField = !!(e.target as HTMLElement).closest('textarea');
    if (inField && hasText()) return; // the composer took focus out of the field; a second Esc closes
    e.preventDefault();
    onClose();
  };
  return (
    <FloatCard stageRef={stageRef} cardRef={cardRef} selectors={['.vv-scrub-track']} frac={frac} layoutKey={layoutKey} className="vv-ccard" label="New note" hidden={hidden} onKeyDown={key}>
      <div className="vv-cc-h">
        <span className="label">New note</span>
        <span className="spacer" />
        <kbd title={`${IS_MAC ? 'Command' : 'Control'} Enter adds it`}>{IS_MAC ? '⌘↵' : 'Ctrl ↵'}</kbd>
        <button type="button" className="ib sm vv-nc-x" onClick={onClose} aria-label="Close without adding" title="Close  Esc"><Icon name="close" /></button>
      </div>
      {children}
    </FloatCard>
  );
}
