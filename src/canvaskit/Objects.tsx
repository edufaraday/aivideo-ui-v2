/* How board objects look. Everything here is drawn in world units inside the scaled world; anything that must stay
   a steady size on screen (handles, frame titles, comment pins) divides by --ck-z. Every object carries
   data-ck-obj (the stage finds it by that) and data-id (agents find it by that). */
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { fmtAgo } from '@/data/store';
import type { Person } from '@/data/types';
import { Avatar } from '@/ui/parts';
import {
  COLORS, KIND_NAME, hasColor, isLine, isShape, stampLabel,
  type BoardObject, type ColorKey, type CommentObj, type FrameObj, type ImageObj, type LineObj, type ShapeObj, type StampObj, type StickyObj, type TextObj,
} from './board';
import { CkIcon } from './icons';
import { useCanvasSettings } from './settings';

export type ObjOps = {
  setText: (id: string, text: string) => void;
  setTitle: (id: string, title: string) => void;
  endEdit: (id: string) => void;
  /** an image learned its proportions */
  setRatio: (id: string, ratio: number) => void;
  person: (id: string) => Person;
};

type ViewProps = { o: BoardObject; selected: boolean; single: boolean; editing: boolean; editable: boolean; ops: ObjOps };

/** One object, any kind. Memoised: the stage re-renders on selection and tool changes, objects mostly don't. */
export const ObjView = memo(function ObjView(p: ViewProps) {
  const { o } = p;
  if (isShape(o)) return <ShapeView {...p} o={o} />;
  if (isLine(o)) return <LineView {...p} o={o} />;
  switch (o.kind) {
    case 'frame': return <FrameView {...p} o={o} />;
    case 'text': case 'sticky': return <NoteView {...p} o={o} />;
    case 'image': return <ImageView {...p} o={o} />;
    case 'comment': return <PinView {...p} o={o} />;
    case 'stamp': return <StampView {...p} o={o} />;
    default: return null;
  }
});

const sel = (b: boolean) => (b ? 'true' : undefined);

/** corner handles (and side handles for things that only change width); the stage reads data-ck-rz */
function Handles({ kind }: { kind: 'box' | 'ratio' | 'width' }) {
  const hs = kind === 'width' ? ['w', 'e'] : ['nw', 'ne', 'sw', 'se'];
  return <>{hs.map((h) => <span key={h} className={`ck2-h is-${h}`} data-ck-rz={h} aria-hidden="true" />)}</>;
}

/* ---------- shapes ---------- */

function ShapeView({ o, selected, single, editable }: ViewProps & { o: ShapeObj }) {
  const { w, h } = o;
  const r = Math.min(10, w / 4, h / 4);
  return (
    <div
      className="ck2-o ck2-shape"
      data-ck-obj={o.id} data-id={o.id} data-kind={o.kind} data-color={o.color ?? 'none'} data-selected={sel(selected)}
      tabIndex={0} role="img" aria-label={KIND_NAME[o.kind]}
      style={{ left: o.x, top: o.y, width: w, height: h }}
    >
      <svg className="ck2-shape-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {o.kind === 'rect' ? <rect x={1} y={1} width={Math.max(1, w - 2)} height={Math.max(1, h - 2)} rx={r} /> : null}
        {o.kind === 'ellipse' ? <ellipse cx={w / 2} cy={h / 2} rx={Math.max(1, w / 2 - 1)} ry={Math.max(1, h / 2 - 1)} /> : null}
        {o.kind === 'triangle' ? <polygon points={`${w / 2},1.5 ${w - 1.5},${h - 1.5} 1.5,${h - 1.5}`} /> : null}
      </svg>
      {selected && single && editable ? <Handles kind="box" /> : null}
    </div>
  );
}

/* ---------- lines and arrows ---------- */

const LINE_PAD = 14;

function LineView({ o, selected, single, editable }: ViewProps & { o: LineObj }) {
  const x0 = Math.min(o.x, o.x2) - LINE_PAD, y0 = Math.min(o.y, o.y2) - LINE_PAD;
  const w = Math.abs(o.x2 - o.x) + LINE_PAD * 2, h = Math.abs(o.y2 - o.y) + LINE_PAD * 2;
  const ax = o.x - x0, ay = o.y - y0, bx = o.x2 - x0, by = o.y2 - y0;
  const ang = Math.atan2(by - ay, bx - ax), L = 14, spread = 0.5;
  const head = `M${bx - L * Math.cos(ang - spread)} ${by - L * Math.sin(ang - spread)}L${bx} ${by}L${bx - L * Math.cos(ang + spread)} ${by - L * Math.sin(ang + spread)}`;
  return (
    <div
      className="ck2-o ck2-line"
      data-ck-obj={o.id} data-id={o.id} data-kind={o.kind} data-color={o.color ?? 'none'} data-selected={sel(selected)}
      tabIndex={0} role="img" aria-label={KIND_NAME[o.kind]}
      style={{ left: x0, top: y0, width: w, height: h }}
    >
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {selected ? <line className="ck2-line-sel" x1={ax} y1={ay} x2={bx} y2={by} /> : null}
        <line className="ck2-line-hit" x1={ax} y1={ay} x2={bx} y2={by} />
        <line className="ck2-line-vis" x1={ax} y1={ay} x2={bx} y2={by} />
        {o.kind === 'arrow' ? <path className="ck2-line-vis" d={head} /> : null}
      </svg>
      {selected && single && editable ? (
        <>
          <span className="ck2-h is-pt" data-ck-rz="p1" style={{ left: ax, top: ay }} aria-hidden="true" />
          <span className="ck2-h is-pt" data-ck-rz="p2" style={{ left: bx, top: by }} aria-hidden="true" />
        </>
      ) : null}
    </div>
  );
}

/* ---------- frames ---------- */

function FrameView({ o, selected, single, editing, editable, ops }: ViewProps & { o: FrameObj }) {
  return (
    <div
      className="ck2-o ck2-frame"
      data-ck-obj={o.id} data-id={o.id} data-kind="frame" data-color={o.color ?? 'none'} data-selected={sel(selected)}
      style={{ left: o.x, top: o.y, width: o.w, height: o.h, '--ck2-fw': `${o.w}px` } as CSSProperties}
    >
      <div className="ck2-frame-t" data-ck-handle="" tabIndex={editing ? -1 : 0} role="group" aria-label={`Frame: ${o.title || 'Untitled'}`} data-ck-focus={o.id}>
        {editing ? (
          <InlineInput value={o.title} label="Frame name" onChange={(v) => ops.setTitle(o.id, v)} onDone={() => ops.endEdit(o.id)} />
        ) : (
          <span className="ck2-frame-n">{o.title || 'Frame'}</span>
        )}
      </div>
      <div className="ck2-frame-b" data-ck-body="" />
      {selected && single && editable ? <Handles kind="box" /> : null}
    </div>
  );
}

function InlineInput({ value, label, onChange, onDone }: { value: string; label: string; onChange: (v: string) => void; onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const t = window.setTimeout(() => { ref.current?.focus({ preventScroll: true }); ref.current?.select(); }, 0);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <input
      ref={ref}
      className="ck2-frame-in"
      value={value}
      maxLength={80}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}
    />
  );
}

/* ---------- text and sticky notes ---------- */

function NoteView({ o, selected, single, editing, editable, ops }: ViewProps & { o: TextObj | StickyObj }) {
  const sticky = o.kind === 'sticky';
  const label = sticky ? 'Sticky note' : 'Text';
  return (
    <div
      className={`ck2-o ${sticky ? 'ck2-sticky' : 'ck2-text'}`}
      data-ck-obj={o.id} data-id={o.id} data-kind={o.kind} data-color={o.color ?? (sticky ? 'yellow' : 'none')} data-selected={sel(selected)}
      data-editing={editing ? 'true' : undefined}
      tabIndex={editing ? -1 : 0}
      role={sticky ? 'note' : undefined}
      aria-label={`${label}${o.text ? `: ${o.text.slice(0, 120)}` : ''}`}
      style={{ left: o.x, top: o.y, width: o.w }}
      // while editing, a press on the padding keeps the caret in the text instead of ending the edit
      onMouseDown={editing ? (e) => {
        if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
        e.preventDefault();
        e.currentTarget.querySelector('textarea')?.focus();
      } : undefined}
    >
      {editing ? (
        <Grow value={o.text} label={label} placeholder={sticky ? 'Write a note' : 'Type something'} onChange={(v) => ops.setText(o.id, v)} onDone={() => ops.endEdit(o.id)} />
      ) : (
        <p className="ck2-note-p">{o.text || <span className="ck2-faint">Empty</span>}</p>
      )}
      {selected && single && editable && !editing ? <Handles kind="width" /> : null}
    </div>
  );
}

/** a textarea that grows with what's typed (the grid trick: a hidden copy sets the height) */
function Grow({ value, label, placeholder, onChange, onDone }: { value: string; label: string; placeholder: string; onChange: (v: string) => void; onDone: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = window.setTimeout(() => {
      const el = ref.current; if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="ck2-grow" data-value={value}>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        maxLength={4000}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onDone}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); }
        }}
      />
    </div>
  );
}

/* ---------- images ---------- */

function ImageView({ o, selected, single, editable, ops }: ViewProps & { o: ImageObj }) {
  return (
    <figure
      className="ck2-o ck2-image"
      data-ck-obj={o.id} data-id={o.id} data-kind="image" data-selected={sel(selected)}
      tabIndex={0} aria-label={`Image: ${o.name}`}
      style={{ left: o.x, top: o.y, width: o.w }}
    >
      <div className="ck2-image-m" style={o.ratio ? { aspectRatio: `${1} / ${o.ratio}` } : undefined}>
        <img
          src={o.src} alt={o.name} draggable={false} decoding="async" loading="lazy"
          onLoad={o.ratio ? undefined : (e) => { const i = e.currentTarget; if (i.naturalWidth) ops.setRatio(o.id, i.naturalHeight / i.naturalWidth); }}
        />
        {o.video ? <ClipOver src={o.video} /> : null}
      </div>
      {o.name ? <figcaption className="ck2-image-c">{o.name}</figcaption> : null}
      {selected && single && editable ? <Handles kind="ratio" /> : null}
    </figure>
  );
}

/** A clip over its still. With "Autoplay videos" on it plays, silently and in a loop, where it lies; off, it plays
    while the pointer is on it. The still stays underneath, so nothing jumps when the film arrives or leaves. */
export function ClipOver({ src }: { src: string }) {
  const { autoplay } = useCanvasSettings();
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host || autoplay) return;
    const on = () => setOver(true), off = () => setOver(false);
    host.addEventListener('pointerenter', on);
    host.addEventListener('pointerleave', off);
    return () => { host.removeEventListener('pointerenter', on); host.removeEventListener('pointerleave', off); setOver(false); };
  }, [autoplay]);
  const play = autoplay || over;
  return (
    <span ref={ref} className="ck2-clip" data-on={play ? '' : undefined}>
      {play ? <video src={src} muted loop playsInline autoPlay preload="metadata" draggable={false} onPlaying={(e) => e.currentTarget.setAttribute('data-live', '')} /> : null}
      <i className="ck2-clip-m" aria-hidden="true"><svg viewBox="0 0 12 12" width="9" height="9"><path d="M3.2 1.8v8.4L10 6z" fill="currentColor" /></svg></i>
    </span>
  );
}

/* ---------- comment pins and stamps ---------- */

function PinView({ o, selected, ops }: ViewProps & { o: CommentObj }) {
  const by = ops.person(o.by);
  const n = o.thread.length;
  return (
    <div
      className="ck2-o ck2-pin"
      data-ck-obj={o.id} data-id={o.id} data-kind="comment" data-selected={sel(selected)} data-resolved={o.resolved ? 'true' : undefined}
      style={{ left: o.x, top: o.y }}
    >
      <span
        className="ck2-pin-b"
        tabIndex={0}
        role="button"
        aria-expanded={selected}
        aria-label={`Comment by ${by.name}${o.resolved ? ', resolved' : ''}: ${o.thread[0]?.text ?? ''}${n > 1 ? `. ${n - 1} ${n === 2 ? 'reply' : 'replies'}` : ''}`}
        data-ck-focus={o.id}
        style={{ '--av-bg': by.color, '--av-ink': by.ink } as CSSProperties}
      >
        {o.resolved ? <CkIcon name="check" /> : by.initials}
        {n > 1 ? <span className="ck2-pin-n" aria-hidden="true">{n}</span> : null}
      </span>
    </div>
  );
}

/** the pin of a comment that is still being written */
export function DraftPin({ x, y, me }: { x: number; y: number; me: Person }) {
  return (
    <div className="ck2-o ck2-pin is-draft" style={{ left: x, top: y }} aria-hidden="true">
      <span className="ck2-pin-b" style={{ '--av-bg': me.color, '--av-ink': me.ink } as CSSProperties}>{me.initials}</span>
    </div>
  );
}

function StampView({ o, selected, ops }: ViewProps & { o: StampObj }) {
  const by = ops.person(o.by);
  return (
    <div
      className="ck2-o ck2-stamp"
      data-ck-obj={o.id} data-id={o.id} data-kind="stamp" data-selected={sel(selected)}
      tabIndex={0} role="img" aria-label={`${stampLabel(o.stamp)}, stamped by ${by.name}`}
      style={{ left: o.x - 24, top: o.y - 24 }}
    >
      <span className={`ck2-stampface is-${o.stamp}`}><CkIcon name={o.stamp} /></span>
      <span className="ck2-stamp-by" style={{ '--av-bg': by.color, '--av-ink': by.ink } as CSSProperties} aria-hidden="true">{by.initials}</span>
    </div>
  );
}

/* ====================================================================================================
   screen-space cards: the comment thread and the selection toolbar
   ==================================================================================================== */

export function ThreadCard({ comment, me, canModerate, ops, onSend, onResolve, onDelete, onClose }: {
  /** undefined while a new comment is being written */
  comment?: CommentObj;
  me: Person;
  canModerate: boolean;
  ops: ObjOps;
  onSend: (text: string) => void;
  onResolve: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const draft = !comment;
  const n = comment?.thread.length ?? 0;
  useEffect(() => {
    const t = window.setTimeout(() => ta.current?.focus({ preventScroll: true }), 0);
    return () => window.clearTimeout(t);
  }, [comment?.id]);
  useLayoutEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [n]);

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const v = text.trim();
    if (!v) return;
    onSend(v);
    setText('');
  };

  return (
    <section
      className="ck2-thread"
      role="dialog"
      aria-label={comment ? `Comment by ${ops.person(comment.by).name}` : 'New comment'}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}
    >
      <header className="ck2-thread-h">
        <span className="ck2-thread-k">{comment ? (comment.resolved ? 'Resolved' : 'Comment') : 'New comment'}</span>
        {comment && canModerate ? (
          <>
            <button type="button" className="ck2-tbb" aria-pressed={!!comment.resolved} aria-label={comment.resolved ? 'Reopen' : 'Resolve'} title={comment.resolved ? 'Reopen' : 'Resolve'} onClick={onResolve}>
              <CkIcon name="checkCircle" />
            </button>
            <button type="button" className="ck2-tbb" aria-label="Delete comment" title="Delete comment" onClick={onDelete}><CkIcon name="trash" /></button>
          </>
        ) : null}
        <button type="button" className="ck2-tbb" aria-label="Close" title="Close  Esc" onClick={onClose}><CkIcon name="close" /></button>
      </header>
      {comment ? (
        <ol className="ck2-thread-l" ref={list}>
          {comment.thread.map((m) => {
            const p = ops.person(m.by);
            return (
              <li key={m.id} className="ck2-msg" data-id={m.id}>
                <Avatar person={p} size="xs" />
                <div className="ck2-msg-b">
                  <p className="ck2-msg-h"><b>{p.id === me.id ? 'You' : p.short}</b><span>{fmtAgo(m.at)}</span></p>
                  <p className="ck2-msg-t">{m.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      <form className="ck2-thread-f" onSubmit={send}>
        <Avatar person={me} size="xs" />
        <textarea
          ref={ta}
          className="ck2-thread-in"
          rows={1}
          value={text}
          maxLength={2000}
          placeholder={draft ? 'Add a comment' : 'Reply'}
          aria-label={draft ? 'Comment' : 'Reply'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
        />
        <button type="submit" className="ck2-send" disabled={!text.trim()} aria-label={draft ? 'Post comment' : 'Send reply'} title="Send  ↵">
          <CkIcon name="send" />
        </button>
      </form>
    </section>
  );
}

export function SelToolbar({ objs, extra, onColor, onDuplicate, onForward, onBackward, onLock, onDelete }: {
  objs: BoardObject[];
  /** the host's own verbs for this selection: they lead, and the toolbar keeps to Duplicate and Delete beside them */
  extra?: ReactNode;
  onColor: (c: ColorKey) => void;
  onDuplicate: () => void;
  onForward: () => void;
  onBackward: () => void;
  onLock: () => void;
  onDelete: () => void;
}) {
  const [palette, setPalette] = useState(false);
  const colorable = objs.filter(hasColor);
  const locked = objs.every((o) => o.locked);
  const stampsOnly = objs.every((o) => o.kind === 'stamp');
  const cur = colorable.length ? colorable[0].color ?? (colorable[0].kind === 'sticky' ? 'yellow' : 'none') : 'none';
  const ids = objs.map((o) => o.id).join(',');
  useEffect(() => { setPalette(false); }, [ids]);

  if (locked) {
    return (
      <div className="ck2-tb" role="toolbar" aria-label="Selection">
        <button type="button" className="ck2-tbb is-wide" onClick={onLock}><CkIcon name="unlock" /><span>Unlock</span></button>
      </div>
    );
  }
  if (palette) {
    return (
      <div className="ck2-tb" role="toolbar" aria-label="Colour" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setPalette(false); } }}>
        {COLORS.map((c) => (
          <button
            key={c.key} type="button" className="ck2-sw" data-color={c.key} aria-pressed={cur === c.key} aria-label={c.label} title={c.label}
            onClick={() => { onColor(c.key); setPalette(false); }}
          />
        ))}
        <span className="ck2-tb-sep" aria-hidden="true" />
        <button type="button" className="ck2-tbb" aria-label="Done" title="Done  Esc" onClick={() => setPalette(false)}><CkIcon name="check" /></button>
      </div>
    );
  }
  return (
    <div className="ck2-tb" role="toolbar" aria-label="Selection">
      {colorable.length ? (
        <button type="button" className="ck2-tbb" aria-label="Colour" title="Colour" onClick={() => setPalette(true)}>
          <span className="ck2-sw is-cur" data-color={cur} aria-hidden="true" />
        </button>
      ) : null}
      {extra ? <>{extra}<span className="ck2-tb-sep" aria-hidden="true" /></> : null}
      {stampsOnly ? null : extra ? (
        <button type="button" className="ck2-tbb" aria-label="Duplicate" title="Duplicate  ⌘D" onClick={onDuplicate}><CkIcon name="duplicate" /></button>
      ) : (
        <>
          <button type="button" className="ck2-tbb" aria-label="Duplicate" title="Duplicate  ⌘D" onClick={onDuplicate}><CkIcon name="duplicate" /></button>
          <button type="button" className="ck2-tbb" aria-label="Bring forward" title="Bring forward  ]" onClick={onForward}><CkIcon name="forward" /></button>
          <button type="button" className="ck2-tbb" aria-label="Send backward" title="Send backward  [" onClick={onBackward}><CkIcon name="backward" /></button>
          <button type="button" className="ck2-tbb" aria-label="Lock" title="Lock" onClick={onLock}><CkIcon name="lock" /></button>
        </>
      )}
      <span className="ck2-tb-sep" aria-hidden="true" />
      <button type="button" className="ck2-tbb is-danger" aria-label="Delete" title="Delete  ⌫" onClick={onDelete}><CkIcon name="trash" /></button>
    </div>
  );
}

/** a hint pill at the top of the canvas while a tool waits for a click or a drag */
export function ToolHint({ children }: { children: ReactNode }) {
  return <div className="ck2-hint" role="status">{children}<span className="ck2-hint-k"><kbd>Esc</kbd> to cancel</span></div>;
}
