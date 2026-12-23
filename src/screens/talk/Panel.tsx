/* A conversation's right side (prefix tp-): its working memory, made visible.

   A conversation with AVA is two things at once: what is being said, and what the two of you are holding while you
   say it. The page has always shown the first. This shows the second, as three lines of one drawing:
   - space: what AVA holds in mind for this conversation, as one bar. Each stretch of the bar is a thing (what the
     organization knows, a connected project, what you shared, the conversation so far) and its length is the room
     it takes in the window, so "how full is it" and "full of what" are one look. A thing can be let go; "Connect"
     brings another one in. While AVA answers, what it reads lights up, and an answer keeps what it read;
   - time: the conversation as a strip with a playhead, like the cut it is about. Each stretch of work is a segment;
     the playhead is where you are reading. Press or drag to go there;
   - work: everything made here (and everything you brought), as pictures under the stretch it belongs to. A clip
     plays under the pointer; a press looks at it closely, goes to its moment, sends it on or brings it back into
     the conversation. It can also be dragged onto the field.

   It is not there until there is something to hold: a question and its answer stay a plain page. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent as RPointerEvent } from 'react';
import { actions, fmtAgo, sel, useAppState } from '@/data/store';
import type { AvaMessage, Ref, State, Talk } from '@/data/types';
import { navigate } from '@/app/router';
import { factsAt } from '@/data/knowledge';
import { Icon } from '@/ui/Icon';
import { Menu, Sheet } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { RefPicker } from '@/ui/RefPicker';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { MiniPlayer } from '@/ui/MiniPlayer';
import { pointing } from '@/ava/picks';
import { useRunning } from '@/ava/engine';
import { ASSET_MIME } from '@/screens/project/media/assets';
import { WINDOW, madeIn, mindOf, sharedIn, stretchesOf, type Made, type MadeKind, type Mind, type MindItem, type Shared, type Stretch } from './mind';
import './panel.css';

const still = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const K = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
const day = (iso: string) => {
  const d = new Date(iso), now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString('en-US', { weekday: 'long' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const LINES = '.talk-body .cm-said[data-id], .talk-body .av-m[data-id]';
const KIND: Record<string, string> = { all: 'Everything', video: 'Footage', image: 'Pictures', writing: 'Writing', numbers: 'Numbers' };
const KIND_ICON: Record<string, string> = { video: 'film', image: 'image', writing: 'text', numbers: 'chart' };

/* ---------- reading what the conversation holds ---------- */

export interface Memory { mind: Mind; made: Made[]; shared: Shared[]; stretches: Stretch[]; has: boolean }

export function useMemory(s: State, talk: Talk | undefined, msgs: AvaMessage[]): Memory {
  const known = useMemo(() => factsAt(s, { kind: 'org' }).length, [s.context, s.connections, s.projects.length, s.notes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => {
    const made = madeIn(s, talk, msgs);
    const shared = sharedIn(talk, msgs);
    const mind = talk ? mindOf(s, talk, msgs, known) : { items: [], used: 0, pct: 0 };
    const has = !!talk && msgs.length > 0 && (made.length > 0 || shared.length > 0 || (talk.context?.length ?? 0) > 0 || !!talk.place);
    return { mind, made, shared, stretches: stretchesOf(talk, msgs), has };
  }, [s, talk, msgs, known]);
}

/** where in the conversation the person is reading: the line at the top of the page, and how far down that is */
function useReading(count: number): { id: string | null; at: number } {
  const [r, setR] = useState<{ id: string | null; at: number }>({ id: null, at: 1 });
  useEffect(() => {
    const sc = document.querySelector<HTMLElement>('.talk-body .av-scroll');
    if (!sc) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const top = sc.getBoundingClientRect().top + 96;
      let id: string | null = null;
      for (const el of sc.querySelectorAll<HTMLElement>(LINES)) { id = el.dataset.id ?? id; if (el.getBoundingClientRect().bottom > top) break; }
      const max = sc.scrollHeight - sc.clientHeight;
      const at = max > 4 ? Math.max(0, Math.min(1, sc.scrollTop / max)) : 1;
      setR((p) => (p.id === id && Math.abs(p.at - at) < 0.003 ? p : { id, at }));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    sc.addEventListener('scroll', on, { passive: true });
    read();
    const t = window.setTimeout(read, 500);
    return () => { sc.removeEventListener('scroll', on); if (raf) cancelAnimationFrame(raf); window.clearTimeout(t); };
  }, [count]);
  return r;
}

/** go to a line of the conversation, and show which one it is */
export function jumpTo(id: string, smooth = true) {
  const sc = document.querySelector<HTMLElement>('.talk-body .av-scroll');
  const el = [...document.querySelectorAll<HTMLElement>(LINES)].find((x) => x.dataset.id === id);
  if (!sc || !el) return;
  const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 36;
  sc.scrollTo({ top, behavior: smooth && !still() ? 'smooth' : 'auto' });
  if (!smooth) return;
  el.classList.remove('is-found');
  void el.offsetWidth;
  el.classList.add('is-found');
  window.setTimeout(() => el.classList.remove('is-found'), 1900);
}

/** what an answer reads: the organization and the conversation always, a connected thing when the words touch it */
function readsFor(items: MindItem[], words: string): string[] {
  const w = words.toLowerCase();
  const refs = items.filter((i) => i.kind === 'ref');
  const named = refs.filter((i) => i.name.toLowerCase().split(/[^a-z0-9#]+/).some((x) => x.length > 3 && w.includes(x)) || (i.info?.source && /slack|client|feedback|said|discord|ads?\b/.test(w)));
  return items.filter((i) => i.kind === 'org' || i.kind === 'place' || (i.kind === 'shared' && /footage|file|brief|shoot|plan|read\b/.test(w)) || (i.kind === 'summary' && /first|earlier|before|began|start|original|weeks/.test(w)) || (named.length ? named : refs.slice(0, 1)).includes(i)).map((i) => i.key);
}

/* ---------- the mark of a thing ---------- */

function Mark({ i }: { i: MindItem }) {
  if (i.info?.source) return <span className="tp-m"><IntegrationMark id={i.info.source.id} size={15} /></span>;
  if (i.image) return <span className="tp-m is-pic"><img src={i.image} alt="" draggable={false} /></span>;
  return <span className="tp-m"><Icon name={i.icon} size={15} /></span>;
}

/* ---------- the panel ---------- */

export function TalkPanel({ talk, msgs, memory, onFold }: { talk: Talk; msgs: AvaMessage[]; memory: Memory; onFold: () => void }) {
  const busy = useRunning(talk.id);
  const reading = useReading(msgs.length);
  const { mind, made, shared, stretches } = memory;
  const [hot, setHot] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  /* the wall opens on what was made as soon as there is any; a tab the person chose stays chosen */
  const [chose, setSide] = useState<'made' | 'shared' | null>(null);
  const side: 'made' | 'shared' = chose ?? (made.length || !shared.length ? 'made' : 'shared');
  const [kind, setKind] = useState<MadeKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [look, setLook] = useState<Made | Shared | null>(null);
  const connectRef = useRef<HTMLButtonElement>(null);
  const wallRef = useRef<HTMLDivElement>(null);

  // an answer keeps what it read
  const was = useRef(busy);
  const lastAsk = [...msgs].reverse().find((m) => m.role === 'user')?.text ?? '';
  useEffect(() => {
    if (was.current && !busy) {
      const last = [...msgs].reverse().find((m) => m.role === 'ava' && (m.text || m.parts?.length));
      if (last) actions.talkUsed(talk.id, last.id, readsFor(mind.items, `${lastAsk} ${last.text}`));
    }
    was.current = busy;
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // the stretch being read, and what the answer in view read
  const end = reading.at >= 0.995;
  const here = (end ? undefined : stretches.find((st) => reading.id && st.ids.has(reading.id))) ?? stretches[stretches.length - 1];
  // the playhead stands on the line being read, so it is always inside the stretch that is named under it
  const ix = reading.id ? msgs.findIndex((m) => m.id === reading.id) : -1;
  const pos = end || ix < 0 ? reading.at : (ix + 0.5) / msgs.length;
  // what was put in fewer words, and where the work was made
  const cut = talk.summary ? msgs.findIndex((m) => m.id === talk.summary!.upTo) : -1;
  const marks = useMemo(() => {
    const at = new Map(msgs.map((m, i) => [m.id, i] as const));
    const n = new Map<number, number>();
    made.forEach((x) => { const i = at.get(x.msgId); if (i !== undefined) n.set(i, (n.get(i) ?? 0) + 1); });
    return [...n].map(([i, k]) => ({ i, k }));
  }, [msgs, made]);
  const lit = useMemo(() => {
    if (busy) return new Set(readsFor(mind.items, lastAsk));
    const used = talk.used ?? {};
    const i = reading.id ? msgs.findIndex((m) => m.id === reading.id) : -1;
    const near = i < 0 ? undefined : msgs.slice(i).find((m) => used[m.id]) ?? [...msgs.slice(0, i)].reverse().find((m) => used[m.id]);
    return new Set(near ? used[near.id] : []);
  }, [busy, mind.items, talk.used, reading.id, msgs, lastAsk]);

  // the wall follows the reading: the stretch in view is brought into sight
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const sc = wallRef.current;
    if (!here || !sc) return;
    const first = seen.current === null;
    seen.current = here.id;
    const work = sc.querySelector<HTMLElement>('.tp-work');
    if (first || !work || sc.scrollTop < work.offsetTop - sc.clientHeight * 0.6) return; // only while the wall is what is being looked at
    const el = sc.querySelector<HTMLElement>(`[data-st="${here.id}"]`);
    if (el) sc.scrollTo({ top: Math.max(0, el.offsetTop - 14), behavior: still() ? 'auto' : 'smooth' });
  }, [here?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = (talk.context ?? []).map((r) => `${r.kind}:${r.id}`);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: made.length };
    made.forEach((m) => { c[m.kind] = (c[m.kind] ?? 0) + 1; });
    return c;
  }, [made]);
  const find = q.trim().toLowerCase();
  const shownMade = made.filter((m) => (kind === 'all' || m.kind === kind) && (!find || m.title.toLowerCase().includes(find) || (m.text ?? '').toLowerCase().includes(find)));
  const shownShared = shared.filter((x) => !find || x.name.toLowerCase().includes(find));

  /* ---------- time: press or drag along the strip ---------- */
  const go = (e: RPointerEvent<HTMLDivElement>, smooth: boolean) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const m = msgs[Math.round(p * (msgs.length - 1))];
    if (m) jumpTo(m.id, smooth);
  };

  const free = Math.max(0, WINDOW - mind.used);
  return (
    <aside className="tp" aria-label="What this conversation holds" data-busy={busy || undefined}>
      <div className="tp-scroll" ref={wallRef}>
        {/* space */}
        <section className="tp-mind" aria-label="In mind">
          <div className="tp-h">
            <h2>In mind</h2>
            <span className="tp-pct" data-tip={`${K(mind.used)} of ${K(WINDOW)} tokens`}><b>{mind.pct}</b>%</span>
            <button type="button" className="ib sm tp-fold" onClick={onFold} aria-label="Fold away" data-tip="Fold away"><Icon name="chevronRight" size={16} /></button>
          </div>
          <div className="tp-bar" role="img" aria-label={`${mind.pct}% of the window is in use`}>
            {mind.items.map((i) => (
              <i key={i.key} data-kind={i.kind} data-hot={hot === i.key || undefined} data-lit={lit.has(i.key) || undefined} style={{ flexGrow: Math.max(i.tokens, WINDOW * 0.012) } as CSSProperties}
                data-tip={`${i.name} · ${K(i.tokens)}`} onPointerEnter={() => setHot(i.key)} onPointerLeave={() => setHot(null)} />
            ))}
            <i className="tp-free" style={{ flexGrow: free } as CSSProperties} />
          </div>
          <ul className="tp-things">
            {mind.items.map((i) => (
              <li key={i.key} data-kind={i.kind} data-hot={hot === i.key || undefined} data-lit={lit.has(i.key) || undefined} onPointerEnter={() => setHot(i.key)} onPointerLeave={() => setHot(null)}>
                <button type="button" className="tp-thing" disabled={!i.href} onClick={() => i.href && navigate(i.href)}>
                  <Mark i={i} />
                  <span className="tp-thing-t"><b className="ellipsis">{i.name}</b><span className="ellipsis">{i.note}</span></span>
                </button>
                <span className="tp-n">{K(i.tokens)}</span>
                {i.ref ? <button type="button" className="tp-x" aria-label={`Let go of ${i.name}`} data-tip="Let go" onClick={() => { const r = i.ref as Ref; actions.talkDisconnect(talk.id, r); toast(`${i.name} is out of mind`, { action: { label: 'Undo', run: () => actions.talkConnect(talk.id, r) } }); }}><Icon name="close" size={12} /></button> : <span className="tp-x-gap" />}
              </li>
            ))}
          </ul>
          <button type="button" ref={connectRef} className="tp-connect" aria-haspopup="dialog" aria-expanded={pick} onClick={() => setPick((v) => !v)}><Icon name="plus" size={14} />Connect</button>
          {pick ? (
            <RefPicker
              anchor={connectRef.current} width={Math.min(560, window.innerWidth - 24)} picked={keys} multi label="Connect a project, a board, the Library, a source"
              onPick={(info) => { if (keys.includes(info.key)) actions.talkDisconnect(talk.id, info.ref); else actions.talkConnect(talk.id, info.ref); }}
              onClose={() => setPick(false)}
            />
          ) : null}
        </section>

        {/* time */}
        {msgs.length > 3 ? (
          <section className="tp-time" aria-label="Where you are in the conversation">
            {marks.length ? <div className="tp-marks" aria-hidden="true">{marks.map(({ i, k }) => <i key={i} style={{ left: `${((i + 0.5) / msgs.length) * 100}%`, height: Math.min(14, 3 + k * 1.5) }} />)}</div> : null}
            <div className="tp-strip" role="slider" aria-label="Position in the conversation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pos * 100)}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); go(e, false); }} onPointerMove={(e) => { if (e.buttons & 1) go(e, false); }}>
              {stretches.map((st) => <i key={st.id} data-on={here?.id === st.id || undefined} data-short={(cut >= 0 && st.to <= cut) || undefined} data-tip={`${st.title} · ${day(st.at)}`} style={{ flexGrow: st.to - st.from + 1 } as CSSProperties} />)}
              <span className="tp-head" style={{ left: `${pos * 100}%` }} />
            </div>
            {here ? <p className="tp-now"><b className="ellipsis">{here.title}</b><span>{day(here.at)}</span></p> : null}
          </section>
        ) : null}

        {/* work */}
        <section className="tp-work" aria-label="Made here and shared">
          <div className="tp-work-h">
            <div className="tp-sides" role="tablist">
              <button type="button" role="tab" aria-selected={side === 'made'} onClick={() => setSide('made')}>Made here<i>{made.length}</i></button>
              <button type="button" role="tab" aria-selected={side === 'shared'} onClick={() => setSide('shared')}>Shared<i>{shared.length}</i></button>
            </div>
            <label className="tp-find"><Icon name="search" size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find" aria-label="Find in what was made" spellCheck={false} /></label>
          </div>
          {side === 'made' && made.length > 6 ? (
            <div className="tp-kinds" role="group" aria-label="Kind">
              {(['all', 'video', 'image', 'writing', 'numbers'] as const).filter((k) => k === 'all' || counts[k]).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} aria-label={KIND[k]} data-tip={k === 'all' ? undefined : KIND[k]}>{k === 'all' ? 'All' : <><Icon name={KIND_ICON[k]} size={14} /><i>{counts[k]}</i></>}</button>
              ))}
            </div>
          ) : null}
          {side === 'made' ? (
            shownMade.length ? [...stretches].reverse().map((st) => {
              const mine = shownMade.filter((m) => st.ids.has(m.msgId)).reverse();
              if (!mine.length) return null;
              return (
                <div key={st.id} className="tp-st" data-st={st.id} data-on={here?.id === st.id || undefined}>
                  <button type="button" className="tp-st-h" onClick={() => jumpTo(st.id)} data-tip="Go to this part of the conversation"><b className="ellipsis">{st.title}</b><span>{day(st.at)}</span></button>
                  <div className="tp-wall">{mine.map((m) => <Tile key={m.id} m={m} onOpen={() => setLook(m)} />)}</div>
                </div>
              );
            }) : <p className="tp-none">Nothing{find ? ` called “${q.trim()}”` : ' made yet'}</p>
          ) : (
            shownShared.length ? <div className="tp-wall is-shared">{[...shownShared].reverse().map((x) => <SharedTile key={x.id} x={x} onOpen={() => setLook(x)} />)}</div> : <p className="tp-none">Nothing{find ? ` called “${q.trim()}”` : ' shared yet'}</p>
          )}
        </section>
      </div>
      {look ? <Viewer item={look} talk={talk} msgs={msgs} stretch={stretches.find((st) => st.ids.has(look.msgId))} onClose={() => setLook(null)} /> : null}
    </aside>
  );
}

/* ---------- the rail: the same three lines, folded ---------- */

export function TalkRail({ memory, onOpen }: { memory: Memory; onOpen: () => void }) {
  const { mind, made, shared } = memory;
  return (
    <button type="button" className="tp-rail" onClick={onOpen} aria-label="Show what this conversation holds" data-tip="What this conversation holds">
      <span className="tp-rail-bar" aria-hidden="true"><i style={{ height: `${mind.pct}%` }} /></span>
      <span className="tp-rail-n"><b>{mind.pct}</b>%</span>
      {made.length ? <span className="tp-rail-c"><Icon name="sparkle" size={15} /><b>{made.length}</b></span> : null}
      {shared.length ? <span className="tp-rail-c"><Icon name="attach" size={15} /><b>{shared.length}</b></span> : null}
    </button>
  );
}

/** the ring in the bar of the page: how full the window is, and the way to the panel on a small screen */
export function MindRing({ pct, on, onClick }: { pct: number; on: boolean; onClick: () => void }) {
  const c = 2 * Math.PI * 7;
  return (
    <button type="button" className="ib tp-ring" aria-pressed={on} onClick={onClick} aria-label={`What this conversation holds: ${pct}% of the window`} data-tip={`In mind · ${pct}%`}>
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" opacity=".22" />
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 10 10)" />
      </svg>
    </button>
  );
}

/* ---------- one thing on the wall ---------- */

function drag(e: DragEvent<HTMLElement>, m: { id: string; title?: string; name?: string; src?: string; poster?: string; kind: string }) {
  if (!m.src || (m.kind !== 'video' && m.kind !== 'image')) { e.preventDefault(); return; }
  e.dataTransfer.setData(ASSET_MIME, JSON.stringify({ id: m.id, kind: m.kind, src: m.src, poster: m.poster, name: m.title ?? m.name ?? '', from: 'chat' }));
  e.dataTransfer.setData('text/plain', m.title ?? m.name ?? '');
  e.dataTransfer.effectAllowed = 'copy';
}

function Tile({ m, onOpen }: { m: Made; onOpen: () => void }) {
  const [over, setOver] = useState(false);
  const pic = m.kind === 'image' ? m.src : m.poster;
  return (
    <button type="button" className="tp-tile" data-kind={m.kind} draggable={m.kind === 'video' || m.kind === 'image'} onDragStart={(e) => drag(e, m)}
      style={m.ar ? ({ aspectRatio: String(Math.max(0.5625, Math.min(1.78, m.ar))) } as CSSProperties) : undefined}
      onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)} onClick={onOpen} aria-label={m.title} data-tip={m.title}>
      {m.kind === 'writing' ? (
        <span className="tp-page"><b>{m.title}</b><span>{(m.text ?? '').replace(/[*_>#`-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150)}</span></span>
      ) : m.kind === 'numbers' ? (
        <span className="tp-fig"><b>{m.figures?.[0]?.value}</b><span>{m.figures?.[0]?.label}</span>{(m.figures?.length ?? 0) > 1 ? <i>+{(m.figures?.length ?? 1) - 1}</i> : null}</span>
      ) : (
        <>
          {pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : null}
          {m.kind === 'video' && over && m.src ? <video src={m.src} muted loop playsInline autoPlay /> : null}
          {m.kind === 'video' ? <i className="tp-play" aria-hidden="true" /> : null}
          {m.kind === 'cut' ? <span className="tp-cut"><Icon name="scissors" size={14} /></span> : null}
        </>
      )}
    </button>
  );
}

function SharedTile({ x, onOpen }: { x: Shared; onOpen: () => void }) {
  const [over, setOver] = useState(false);
  const pic = x.kind === 'image' ? x.src : x.poster;
  const media = x.kind === 'video' || x.kind === 'image';
  return (
    <button type="button" className="tp-tile" data-kind={media ? x.kind : 'file'} draggable={media} onDragStart={(e) => drag(e, x)} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)} onClick={onOpen} aria-label={x.name} data-tip={x.name}>
      {media ? (
        <>
          {pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : null}
          {x.kind === 'video' && over && x.src ? <video src={x.src} muted loop playsInline autoPlay /> : null}
          {x.kind === 'video' ? <i className="tp-play" aria-hidden="true" /> : null}
        </>
      ) : (
        <span className="tp-file"><Icon name={x.kind === 'audio' ? 'wave' : x.kind === 'sheet' ? 'grid' : 'doc'} size={18} /><b>{x.name}</b><span>{x.note}</span></span>
      )}
    </button>
  );
}

/* ---------- a close look ---------- */

function Viewer({ item, talk, msgs, stretch, onClose }: { item: Made | Shared; talk: Talk; msgs: AvaMessage[]; stretch?: Stretch; onClose: () => void }) {
  const s = useAppState();
  // the words that asked for it
  const at = msgs.findIndex((m) => m.id === item.msgId);
  const asked = ('title' in item ? [...msgs.slice(0, Math.max(0, at))].reverse().find((m) => m.role === 'user')?.text : msgs[at]?.text)?.replace(/[@/]\[([^\]]+)\]/g, '$1').trim();
  const made = 'title' in item ? item : null;
  const name = made ? made.title : (item as Shared).name;
  const kind = item.kind;
  const media = kind === 'video' || kind === 'image';
  const src = item.src;
  const poster = made ? made.poster : (item as Shared).poster;
  const ref = item.ref;
  const projects = sel.projects(s).filter((p) => p.workspaceId === talk.workspaceId).slice(0, 8);
  const use = () => {
    if (!ref) return;
    pointing.add(talk.id, ref);
    onClose();
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.talk-body .av-comp textarea')?.focus(), 60);
  };
  const keep = () => {
    if (!src) return;
    actions.addLibraryItem({ kind: 'file', name, description: `Made in the conversation “${talk.title}”.`, images: kind === 'image' ? [src] : poster ? [poster] : [], video: kind === 'video' ? src : undefined, file: { type: kind === 'video' ? 'video' : 'image', ext: src.split('.').pop() ?? '' } });
    toast(`“${name}” is in the Library`, { action: { label: 'Open the Library', run: () => navigate('/library') } });
  };
  const send = (pid: string, title: string) => {
    if (!src || !media) return;
    actions.bringIn(pid, [{ kind: kind as 'video' | 'image', name, src, poster }]);
    toast(`Sent to ${title}`, { action: { label: 'Open', run: () => navigate(`/p/${pid}`) } });
  };
  return (
    <Sheet open onClose={onClose} label={name} className="tv">
      <div className="tv-stage" data-kind={kind}>
        {kind === 'video' && src ? <MiniPlayer src={src} poster={poster} className="tv-player" />
          : kind === 'image' && src ? <img src={src} alt={name} />
          : made?.kind === 'writing' ? <article className="tv-page"><h3>{name}</h3>{(made.text ?? '').split(/\n+/).map((l, i) => <p key={i}>{l.replace(/\*\*/g, '').replace(/^>\s?/, '').replace(/^- /, '· ')}</p>)}</article>
          : made?.kind === 'numbers' ? <dl className="tv-figs">{made.figures?.map((f) => <div key={f.label}><dd>{f.value}</dd><dt>{f.label}</dt></div>)}</dl>
          : kind === 'audio' && src ? <audio src={src} controls />
          : <div className="tv-file"><Icon name={kind === 'sheet' ? 'grid' : kind === 'cut' ? 'scissors' : 'doc'} size={30} /></div>}
      </div>
      <div className="tv-side">
        <button type="button" className="ib sm tv-close" onClick={onClose} aria-label="Close"><Icon name="close" size={16} /></button>
        <h2 className="tv-name">{name}</h2>
        <p className="tv-when">{stretch ? `${stretch.title} · ` : ''}{fmtAgo(item.at)}{'note' in item && item.note ? ` · ${item.note}` : ''}</p>
        {asked ? <p className="tv-asked">{asked}</p> : null}
        <div className="tv-acts">
          {ref ? <button type="button" className="btn pri tv-use" onClick={use}>Use it here</button> : null}
          <button type="button" className="tv-act" onClick={() => { onClose(); window.setTimeout(() => jumpTo(item.msgId), 80); }}><Icon name="chat" size={16} />Go to the moment</button>
          {made?.kind === 'writing' ? <button type="button" className="tv-act" onClick={() => { void navigator.clipboard?.writeText(made.text ?? ''); toast('Copied'); }}><Icon name="copy" size={16} />Copy the words</button> : null}
          {media && src ? <button type="button" className="tv-act" onClick={keep}><Icon name="library" size={16} />Keep in the Library</button> : null}
          {media && src ? (
            <Menu width={260} align="start" items={projects.map((p) => ({ label: p.title, onSelect: () => send(p.id, p.title) }))}
              trigger={(p) => <button type="button" className="tv-act" {...p}><Icon name="projects" size={16} />Send to a project</button>} />
          ) : null}
          {made?.href ? <button type="button" className="tv-act" onClick={() => navigate(made.href!)}><Icon name="arrowRight" size={16} />Open it</button> : null}
        </div>
      </div>
    </Sheet>
  );
}
